/* ======================================================= v24: GESTOS AVANÇADOS (21 pontos por mão, duas mãos) */
/* O reconhecedor agora vê as duas mãos e usa os 21 pontos de cada uma para entender muito mais gestos:
   • parados (segurar um instante): ✋ ☝ 👍 👎 ✊ ✌ 🤟 (os de antes) + 👌 OK, 🤘 chifrinho, 🤙 telefone, L, 3 dedos, 4 dedos, dedinho
     e a contagem 1 a 5 (escolhe a imagem N quando a grade está aberta);
   • em movimento: deslizar ← → ↑ ↓, círculo horário/anti-horário, empurrar, puxar, acenar, toque no ar,
     toque duplo no ar, girar a pinça (botão de volume), palmas;
   • modelo 3D: pinça (girar e escala), agarrar com a mão fechada e mover, duas pinças (escala e giro), apontar (marcar peça);
   • sequências: ✊→✋, ✋→✊, ✌→✊, ☝→✋;
   • desenho no ar (🤙 ou “desenhar no ar”): C, M, Z, ✓, X, triângulo, círculo, quadrado, S e setas.
   Nenhum gesto confirma ação sensível: essas continuam pedindo o “sim” por voz. Diga “quais são os gestos?”. */
if(!cfg.g24||typeof cfg.g24!=='object')cfg.g24={mov:true,seq:true,draw:true,duas:true};
const G24={tr:[],seq:[],stab:{g:'',t:0,done:false},taps:[],tip:[],circT:0,pushT:0,waveT:0,clapT:0,clapD:[],two:null,grab:null,draw:null,knob:null,pinch0:0,pinchXY:null,lastAct:0,frameT:0};
Object.assign(G_HOLD,{OK:650,Rock:800,Call:900,L:900,Three:700,Four:900,Pinky:900});
Object.assign(G_LABEL,{OK:'👌 OK',Rock:'🤘 PRÓXIMA MÚSICA',Call:'🤙 DESENHAR NO AR',L:'L · LEMBRETES',Three:'3 · VOLTAR',Four:'4 · LISTA DE GESTOS',Pinky:'DEDINHO · REPETIR'});

/* duas mãos no reconhecedor */
gestLoad=async function(){
  if(GST.rec)return GST.rec;if(GST.loading)return GST.loading;
  GST.loading=(async()=>{const mod=await import(MP_BASE+'/vision_bundle.mjs');const fs=await mod.FilesetResolver.forVisionTasks(MP_BASE+'/wasm');let last=null;
    for(const url of MP_MODELS)for(const delegate of ['GPU','CPU']){
      try{return await mod.GestureRecognizer.createFromOptions(fs,{baseOptions:{modelAssetPath:url,delegate},runningMode:'VIDEO',numHands:cfg.g24.duas===false?1:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5});}catch(e){last=e;}}
    throw last||new Error('sem modelo');})();
  try{GST.rec=await GST.loading;return GST.rec;}catch(e){GST.loading=null;throw e;}
};

/* ---------- leitura de uma mão: dedos esticados, pinça, tamanho, centro ---------- */
const d2=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function g24Hand(L,res,i,s){
  const P=L.map(p=>gestMap(p,s.v,s.mirror));const size=d2(P[0],P[9])||40;
  const top=res.gestures&&res.gestures[i]&&res.gestures[i][0];const mp=top&&top.score>=.55?top.categoryName:'None';
  const fing=[[5,6,8],[9,10,12],[13,14,16],[17,18,20]];
  const ext=[d2(P[4],P[9])>d2(P[3],P[9])*1.12&&d2(P[4],P[5])>size*.42,...fing.map(([m,p,t])=>d2(P[0],P[t])>d2(P[0],P[p])*1.22&&d2(P[t],P[m])>size*.45)];
  const pinchD=d2(P[4],P[8])/size;
  const c={x:(P[0].x+P[5].x+P[9].x+P[13].x+P[17].x)/5,y:(P[0].y+P[5].y+P[9].y+P[13].y+P[17].y)/5};
  const h={P,L,size,mp,ext,pinchD,c,roll:Math.atan2(P[9].y-P[0].y,P[9].x-P[0].x),side:(res.handedness&&res.handedness[i]&&res.handedness[i][0]&&res.handedness[i][0].categoryName)||''};
  h.pinch=pinchD<.33&&mp!=='Closed_Fist'&&mp!=='Open_Palm';h.g=g24Static(h);h.count=ext.filter(Boolean).length;return h;
}
function g24Static(h){
  const [t,i,m,r,p]=h.ext;
  if(h.pinchD<.3&&m&&r&&p)return 'OK';
  if(h.mp!=='None')return h.mp;
  if(i&&p&&!m&&!r&&!t)return 'Rock';
  if(t&&p&&!i&&!m&&!r)return 'Call';
  if(t&&i&&!m&&!r&&!p){const a=Math.atan2(h.P[8].y-h.P[5].y,h.P[8].x-h.P[5].x),b=Math.atan2(h.P[4].y-h.P[2].y,h.P[4].x-h.P[2].x);let d=Math.abs(a-b);if(d>Math.PI)d=2*Math.PI-d;if(d>.95&&d<2.2)return 'L';}
  if(i&&m&&r&&!p)return 'Three';
  if(i&&m&&r&&p&&!t)return 'Four';
  if(p&&!i&&!m&&!r&&!t)return 'Pinky';
  return 'None';
}

/* ---------- processamento de cada quadro ---------- */
gestProcess=function(res,s,now){
  const LL=res&&res.landmarks||[];
  if(!LL.length){if(++GST.miss>3){g24EndAll();GST.hold=null;GST.track=[];GST.pinch=null;GST.tip=null;g24Draw(null);}return;}
  GST.miss=0;
  let hands=LL.map((L,i)=>g24Hand(L,res,i,s));
  if(G24.draw){g24DrawStep(hands[0],now);return;}
  /* duas mãos */
  if(hands.length>=2&&cfg.g24.duas!==false){hands.sort((a,b)=>a.c.x-b.c.x);if(g24Two(hands,now))return;}
  else if(G24.two)g24TwoEnd();
  const h=hands.slice().sort((a,b)=>b.size-a.size)[0];
  GST.tip=h.P[8];const P=h.P,g=h.g,cx=h.c.x,cy=h.c.y,size=h.size;
  /* agarrar o modelo 3D com a mão fechada e mover */
  if(G24.grab){if(g==='Closed_Fist'||h.mp==='Closed_Fist'){g24GrabMove(h);g24Draw(hands,'Grab',0);return;}g24GrabEnd();}
  else if(g==='Closed_Fist'&&h3Free()&&H3.mode!=='tela'&&g24OverModel(h)){g24GrabStart(h);g24Draw(hands,'Grab',0);return;}
  GST.track.push({t:now,x:cx,y:cy,g,s:size,tx:P[8].x,ty:P[8].y});while(GST.track.length&&now-GST.track[0].t>1300)GST.track.shift();
  /* movimentos */
  if(cfg.g24.mov!==false&&now-G24.lastAct>700&&g24Moves(h,now)){GST.hold=null;g24Draw(hands,g,0);return;}
  /* pinça: modelo 3D / imagem; toque no ar; botão de volume */
  if(h.pinch){
    if(!GST.pinch){G24.pinch0=now;G24.pinchXY={x:P[8].x,y:P[8].y,roll:h.roll};G24.knob=null;}
    const moved=d2(P[8],G24.pinchXY)/size;
    if(h3Free()){h3HandPinch(GST.pinch?'move':'start',(P[4].x+P[8].x)/2,(P[4].y+P[8].y)/2);}
    else if(GST.pinch){gestPinch(cx-GST.pinch.x,cy-GST.pinch.y);if(!IV.open&&now-G24.pinch0>380&&moved<.6)g24Knob(h);}
    GST.pinch={x:cx,y:cy};GST.hold=null;g24Draw(hands,'Pinch',0);return;
  }
  if(GST.pinch){
    const dur=now-G24.pinch0,moved=G24.pinchXY?d2(P[8],G24.pinchXY)/size:9;
    if(H3.on)h3HandPinch('end');GST.pinch=null;
    if(dur<360&&moved<.35&&!G24.knob)g24Tap(P[8],now);G24.knob=null;
  }
  /* sequências: um gesto parado seguido de outro */
  g24SeqFeed(g,now);
  /* gestos parados: segurar um instante (sem mexer muito a mão) */
  let prog=0;
  if(g!=='None'&&G_HOLD[g]){
    if(!GST.hold||GST.hold.g!==g)GST.hold={g,t0:now,fired:false,x:cx,y:cy};
    if(Math.hypot(cx-GST.hold.x,cy-GST.hold.y)>size*.9){GST.hold={g,t0:now,fired:false,x:cx,y:cy};}
    prog=Math.min(1,(now-GST.hold.t0)/G_HOLD[g]);
    if(!GST.hold.fired&&prog>=1){GST.hold.fired=true;if(now-GST.lastFire>900){GST.lastFire=now;g24FireStatic(g,h);}}
  }else if(h.count>=1&&IV.open&&IV.grid&&!h.pinch){/* contagem com a grade de imagens aberta */
    const k='N'+h.count;if(!GST.hold||GST.hold.g!==k)GST.hold={g:k,t0:now,fired:false,x:cx,y:cy};prog=Math.min(1,(now-GST.hold.t0)/1100);
    if(!GST.hold.fired&&prog>=1){GST.hold.fired=true;GST.lastFire=now;ivShow(h.count-1);gestLab(`${h.count} · imagem ${h.count}`);}
  }else GST.hold=null;
  g24Draw(hands,g,GST.hold&&!GST.hold.fired?prog:0);
};
function g24EndAll(){if(GST.pinch&&H3.on)h3HandPinch('end');if(G24.grab)g24GrabEnd();if(G24.two)g24TwoEnd();G24.knob=null;}
function g24Do(lab,f){G24.lastAct=performance.now();try{navigator.vibrate&&navigator.vibrate(20);}catch(e){}gestLab(lab);try{const r=f&&f();if(r&&r.then)r.then(t=>{if(typeof t==='string'&&t)showSub(t);}).catch(()=>{});}catch(e){console.warn('gesto',e);}}
const g24Say=t=>{if(busy)return;handleUser(t);};

/* ---------- gestos parados novos ---------- */
function g24FireStatic(g,h){
  if(['Open_Palm','Pointing_Up','Thumb_Up','Thumb_Down','Closed_Fist','Victory','ILoveYou'].includes(g)){gestFire(g);return;}
  try{navigator.vibrate&&navigator.vibrate(25);}catch(e){}
  switch(g){
    case 'OK':if(confirmAct&&Date.now()<confirmAct.until){if(confirmAct.sec)gestLab('🎙 Diga “sim” para confirmar');else{handleUser('sim');gestLab('👌 Confirmado');}}else{$('#sub')&&($('#sub').textContent='');gestLab('👌 OK');}break;
    case 'Rock':if(DEV){devDo('media','next');gestLab('🤘 Próxima música');}else gestLab('🤘');break;
    case 'Call':if(cfg.g24.draw!==false)g24DrawStart();else gestLab('🤙');break;
    case 'L':gestLab('L · Lembretes');g24Say('quais são meus lembretes?');break;
    case 'Three':gestLab('3 · Voltar');if(!(window.__back&&__back()))gestLab('3');break;
    case 'Four':gestLab('4 · Gestos');g24ListOpen();break;
    case 'Pinky':if(lastReply){gestLab('Repetindo');speak(lastReply);}else gestLab('Nada para repetir');break;
  }
}

/* ---------- movimentos: deslizar, círculo, empurrar/puxar, acenar ---------- */
function g24Moves(h,now){
  const T=GST.track;if(T.length<4)return false;const g=h.g,size=h.size,last=T[T.length-1];
  /* deslizar com a mão aberta (4 direções) */
  if(g==='Open_Palm'&&now-GST.lastSwipe>1000){
    const o=T.find(p=>p.g==='Open_Palm'&&now-p.t<480);if(o){const dx=last.x-o.x,dy=last.y-o.y;
      if(Math.abs(dx)>innerWidth*.28&&Math.abs(dy)<innerHeight*.12){GST.lastSwipe=now;GST.track=[];G24.lastAct=now;gestSwipe(dx<0?'left':'right');return true;}
      if(Math.abs(dy)>innerHeight*.22&&Math.abs(dx)<innerWidth*.14){GST.lastSwipe=now;GST.track=[];g24Do(dy<0?'👆 Volume +':'👇 Volume −',()=>{if(IV.open&&!IV.grid)return ivZoom(dy<0?1.25:.8);if(DEV){devDo('volume',dy<0?'up':'down');devDo('volume',dy<0?'up':'down');}});return true;}}}
  /* acenar (tchau): a mão aberta vai e volta 3 vezes */
  if(g==='Open_Palm'&&now-G24.waveT>1500){const W=T.filter(p=>p.g==='Open_Palm'&&now-p.t<1300);let turns=0,dir=0,ext=W.length?W[0].x:0;
    for(let i=1;i<W.length;i++){const d=W[i].x-W[i-1].x;if(Math.abs(d)<2)continue;const sd=Math.sign(d);if(dir&&sd!==dir){if(Math.abs(W[i-1].x-ext)>size*.35)turns++;ext=W[i-1].x;}dir=sd;}
    if(turns>=3){G24.waveT=now;GST.track=[];g24Do('👋 Tchau',()=>{if(state==='speaking')stopSpeaking();if(listening)stopListening();objOverlay&&OBJ.on&&objOverlay(false);const c=$('#calw');if(c&&!c.hidden&&typeof calClose==='function')calClose();});return true;}}
  /* empurrar e puxar (a mão aberta cresce ou diminui depressa, sem andar muito) */
  if(g==='Open_Palm'&&now-G24.pushT>1000){const o=T.find(p=>p.g==='Open_Palm'&&now-p.t<480);if(o&&now-o.t>180){const r=last.s/o.s,mv=Math.hypot(last.x-o.x,last.y-o.y);
    if(mv<size*.9&&(r>1.35||r<.72)){G24.pushT=now;GST.track=[];if(r>1)g24Do('🫸 Empurrar',()=>g24Click(last.x,last.y,true));else g24Do('🫷 Puxar · voltar',()=>{window.__back&&__back();});return true;}}}
  /* círculo com o indicador */
  if((g==='Pointing_Up'||h.ext[1]&&!h.ext[2])&&now-G24.circT>1200){const W=T.filter(p=>now-p.t<1250);if(W.length>=10){
    const mx=W.reduce((a,p)=>a+p.tx,0)/W.length,my=W.reduce((a,p)=>a+p.ty,0)/W.length;let tot=0,rad=0;
    for(let i=1;i<W.length;i++){let a=Math.atan2(W[i].ty-my,W[i].tx-mx)-Math.atan2(W[i-1].ty-my,W[i-1].tx-mx);if(a>Math.PI)a-=2*Math.PI;if(a<-Math.PI)a+=2*Math.PI;tot+=a;rad+=Math.hypot(W[i].tx-mx,W[i].ty-my);}
    rad/=W.length;if(Math.abs(tot)>Math.PI*1.65&&rad>Math.min(innerWidth,innerHeight)*.07){G24.circT=now;GST.track=[];GST.hold=null;const cw=tot>0;
      g24Do(cw?'🔃 Círculo · ampliar':'🔄 Círculo · reduzir',()=>{if(h3Free()){H3.scale=clampN(H3.scale*(cw?1.25:.8),.05,20);return;}if(IV.open&&!IV.grid)return ivZoom(cw?1.3:.77);if(DEV)devDo('volume',cw?'up':'down');});return true;}}}
  return false;
}
/* toque no ar (pinça rápida) e toque duplo */
function g24Tap(p,now){
  G24.taps=G24.taps.filter(t=>now-t<560);G24.taps.push(now);
  if(G24.taps.length>=2){G24.taps=[];g24Do('✨ Toque duplo · gestos',g24ListOpen);return;}
  setTimeout(()=>{if(G24.taps.length===1&&performance.now()-G24.taps[0]>=540){G24.taps=[];g24Do('👆 Toque',()=>g24Click(p.x,p.y,false));}},580);
}
function g24Click(x,y,push){
  if(h3Free()&&h3Pick(x,y)){h3SelectAt(x,y);return H3.sel.size?'Parte marcada.':'';}
  if(IV.open){if(IV.grid){return;}if(IV.z>1.01)ivFitView();else ivZoom(2,x,y);return;}
  if(push&&DEV){devDo('media','toggle');return;}
}
/* botão de volume: girar a pinça */
function g24Knob(h){
  if(!G24.knob)G24.knob={roll:h.roll,acc:0};let d=h.roll-G24.knob.roll;if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;G24.knob.roll=h.roll;G24.knob.acc+=d;
  const step=.42;while(Math.abs(G24.knob.acc)>step){const up=G24.knob.acc>0;G24.knob.acc-=Math.sign(G24.knob.acc)*step;if(DEV)devDo('volume',up?'up':'down');gestLab(up?'🎛 Volume +':'🎛 Volume −');try{navigator.vibrate&&navigator.vibrate(8);}catch(e){}}
}

/* ---------- duas mãos: palmas, moldura (foto), duas pinças ---------- */
function g24Two(H,now){
  const [a,b]=H,sz=(a.size+b.size)/2,dist=d2(a.c,b.c);
  G24.clapD.push({t:now,d:dist/sz});while(G24.clapD.length&&now-G24.clapD[0].t>420)G24.clapD.shift();
  if(dist/sz<1.1&&now-G24.clapT>1600&&G24.clapD.some(x=>x.d>2.6)){G24.clapT=now;G24.clapD=[];g24Do('👏 Palmas · pode falar',()=>{if(state==='speaking')stopSpeaking();if(!listening&&!busy){beep(1);setTimeout(startListening,200);}});g24Draw(H,'Two',0);return true;}
  /* moldura com dois L: foto */
  if(a.g==='L'&&b.g==='L'){if(!G24.frameT)G24.frameT=now;const pr=Math.min(1,(now-G24.frameT)/700);if(pr>=1&&now-G24.lastAct>2000){G24.frameT=0;g24Do('📸 Foto',g24Photo);}g24Draw(H,'Frame',pr<1?pr:0);return true;}else G24.frameT=0;
  /* duas pinças: escala e giro */
  if(a.pinch&&b.pinch){
    const ang=Math.atan2(b.c.y-a.c.y,b.c.x-a.c.x),mid={x:(a.c.x+b.c.x)/2,y:(a.c.y+b.c.y)/2};
    if(!G24.two){if(GST.pinch&&H3.on)h3HandPinch('end');GST.pinch=null;G24.two={d0:dist,a0:ang,s0:H3.scale,y0:H3.yaw,z0:IV.z,m0:mid};gestLab('🙌 Duas mãos');}
    const T=G24.two,k=dist/Math.max(1,T.d0);let da=ang-T.a0;if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;
    if(h3Free()){H3.scale=clampN(T.s0*k,.05,20);H3.yaw=T.y0-da;}
    else if(IV.open&&!IV.grid){const f=clampN(T.z0*k,1,8)/IV.z;if(Math.abs(f-1)>.01)ivZoom(f,mid.x,mid.y);}
    g24Draw(H,'Two',0);return true;
  }
  if(G24.two)g24TwoEnd();
  return false;
}
function g24TwoEnd(){G24.two=null;if(H3.on&&typeof h3UI==='function')h3UI();}
async function g24Photo(){const u=hudShot(1920);if(!u)return 'A câmera não está pronta.';const blob=await (await fetch(u)).blob();const name=`Genesis_foto_${new Date().toISOString().replace(/[:.]/g,'-').slice(0,19)}.jpg`;const w=await deliver(blob,name,'img');return `Foto guardada${w?' ('+w+')':''}.`;}

/* ---------- agarrar e mover o modelo 3D ---------- */
function g24OverModel(h){if(!H3.A)return false;for(const p of [h.c,h.P[9],h.P[5]])if(h3Pick(p.x,p.y))return true;return false;}
function g24GrabStart(h){G24.grab={yaw:H3.yaw,dx:0,dy:0};const R=h3R();if(R){const pr=h3Proj(R,H3.C,H3.A);if(pr){G24.grab.dx=pr.x-h.c.x;G24.grab.dy=pr.y-h.c.y;}}gestLab('✊ Segurando o modelo');try{navigator.vibrate&&navigator.vibrate(30);}catch(e){}}
function g24GrabMove(h){const R=h3R();if(!R)return;const y=H3.yaw;h3Place(R,h.c.x+G24.grab.dx,h.c.y+G24.grab.dy);H3.yaw=y;}
function g24GrabEnd(){G24.grab=null;gestLab('✋ Solto');if(typeof h3UI==='function')h3UI();}

/* ---------- sequências ---------- */
const G24_SEQ={'Closed_Fist>Open_Palm':['✊→✋ Lanterna',()=>typeof torchSay==='function'?torchSay('toggle'):null],
  'Open_Palm>Closed_Fist':['✋→✊ Silêncio',()=>{if(state==='speaking')stopSpeaking();if(listening)stopListening();if(DEV&&typeof devDo==='function')devDo('media','pause');}],
  'Victory>Closed_Fist':['✌→✊ Foto',g24Photo],
  'Pointing_Up>Open_Palm':['☝→✋ Repetir',()=>{if(lastReply)speak(lastReply);}]};
function g24SeqFeed(g,now){
  if(cfg.g24.seq===false)return;const S=G24.stab;
  if(g!==S.g){S.g=g;S.t=now;S.done=false;return;}
  if(S.done||g==='None'||now-S.t<140)return;S.done=true;
  const prev=G24.seq[G24.seq.length-1];G24.seq.push({g,t:now});if(G24.seq.length>6)G24.seq.shift();
  if(prev&&prev.g!==g&&now-prev.t<950){const k=prev.g+'>'+g;const a=G24_SEQ[k];if(a&&now-G24.lastAct>1200){
    if(combatOn&&combatOn())return;GST.hold={g,t0:now,fired:true,x:0,y:0};G24.seq=[];g24Do(a[0],a[1]);}}
}
const combatOn=()=>typeof CB!=='undefined'&&CB.on;

/* ---------- desenho no ar ($1 Unistroke, sem girar: setas à esquerda e à direita ficam diferentes) ---------- */
const G24_TPL=(()=>{const T=[];const add=(n,pts)=>T.push({n,p:g24Norm(pts.map(([x,y])=>({x,y})))});
  const arc=(a0,a1,st)=>{const o=[];for(let a=a0;st>0?a<=a1:a>=a1;a+=st)o.push([Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180)]);return o;};
  add('C',arc(-40,-320,-10));add('O',arc(-90,-450,-10));add('O',arc(-90,270,10));
  add('M',[[0,1],[0,0],[.5,.6],[1,0],[1,1]]);add('Z',[[0,0],[1,0],[0,1],[1,1]]);add('V',[[0,.5],[.35,1],[1,0]]);
  add('X',[[0,0],[1,1],[1,0],[0,1]]);add('triangulo',[[.5,0],[0,1],[1,1],[.5,0]]);add('triangulo',[[.5,0],[1,1],[0,1],[.5,0]]);
  add('quadrado',[[0,0],[0,1],[1,1],[1,0],[0,0]]);add('quadrado',[[0,0],[1,0],[1,1],[0,1],[0,0]]);
  add('S',[[.9,.1],[.5,0],[.1,.15],[.1,.4],[.5,.5],[.9,.6],[.9,.85],[.5,1],[.1,.9]]);return T;})();
function g24Resample(pts,n=48){
  const len=pts.reduce((a,p,i)=>i?a+d2(p,pts[i-1]):0,0);if(len<=0)return Array(n).fill(pts[0]);const I=len/(n-1);let D=0;const out=[pts[0]];const q=pts.slice();
  for(let i=1;i<q.length;i++){const d=d2(q[i-1],q[i]);if(D+d>=I&&d>0){const t=(I-D)/d;const nq={x:q[i-1].x+t*(q[i].x-q[i-1].x),y:q[i-1].y+t*(q[i].y-q[i-1].y)};out.push(nq);q.splice(i,0,nq);D=0;}else D+=d;}
  while(out.length<n)out.push(q[q.length-1]);return out.slice(0,n);
}
function g24Norm(pts){const r=g24Resample(pts);let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of r){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}
  const s=Math.max(x1-x0,y1-y0)||1;const cx=(x0+x1)/2,cy=(y0+y1)/2;return r.map(p=>({x:(p.x-cx)/s,y:(p.y-cy)/s}));}
function g24Recognize(pts){
  if(pts.length<6)return null;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of pts){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}
  const w=x1-x0,h=y1-y0;if(Math.max(w,h)<40)return null;
  /* traço reto: seta */
  if(Math.min(w,h)/Math.max(w,h)<.28){const a=pts[0],b=pts[pts.length-1];return {n:w>h?(b.x>a.x?'direita':'esquerda'):(b.y<a.y?'cima':'baixo'),s:1};}
  const P=g24Norm(pts);let best=null;
  for(const t of G24_TPL){let d=0;for(let i=0;i<P.length;i++)d+=d2(P[i],t.p[i]);d/=P.length;if(!best||d<best.d)best={n:t.n,d};}
  const score=1-best.d/.5;return score>.55?{n:best.n,s:score}:{n:null,s:score};
}
const G24_DRAW={C:['C · câmera ao fundo',()=>{cfg.hudCam=!cfg.hudCam;saveCfg();camSync();camLook();return cfg.hudCam?'Câmera ao fundo ligada.':'Câmera ao fundo desligada.';}],
  M:['M · memória',()=>{typeof memvOpen==='function'&&memvOpen('mems');}],Z:['Z · silêncio',()=>{if(state==='speaking')stopSpeaking();if(listening)stopListening();}],
  V:['✓ · confirmar',()=>{if(confirmAct&&Date.now()<confirmAct.until){if(confirmAct.sec)return 'Para isso, diga “sim” por voz.';handleUser('sim');}}],
  X:['✗ · cancelar',()=>{if(confirmAct){confirmAct=null;return 'Cancelado.';}if(window.__back)__back();}],
  triangulo:['△ · modo de combate',()=>typeof cbToggle==='function'?cbToggle():null],O:['○ · o que é isso?',()=>g24Say('o que é isso?')],
  quadrado:['□ · foto',g24Photo],S:['S · configurações',()=>openSettings()],
  direita:['→ · próximo',()=>gestSwipe('left')],esquerda:['← · anterior',()=>gestSwipe('right')],
  cima:['↑ · volume +',()=>{if(DEV){devDo('volume','up');devDo('volume','up');}}],baixo:['↓ · volume −',()=>{if(DEV){devDo('volume','down');devDo('volume','down');}}]};
function g24DrawStart(){G24.draw={pts:[],t0:performance.now(),still:0,lastMove:performance.now(),started:false};GST.hold=null;gestLab('🤙 Desenhe no ar com o indicador');}
function g24DrawStep(h,now){
  const D=G24.draw;const tip=h.P[8];
  if(now-D.t0>9000){G24.draw=null;gestLab('Desenho cancelado');g24Draw(null);return;}
  const drawing=h.ext[1]&&!h.ext[3]&&h.g!=='Open_Palm';
  if(drawing){const l=D.pts[D.pts.length-1];if(!l||d2(l,tip)>3){D.pts.push({x:tip.x,y:tip.y});D.lastMove=now;D.started=D.pts.length>3;}}
  const end=D.started&&(h.g==='Open_Palm'||now-D.lastMove>550||D.pts.length>400);
  g24Draw([h],'Draw',0);
  if(end){const r=g24Recognize(D.pts);G24.draw=null;setTimeout(()=>g24Draw(null),400);
    if(!r||!r.n){gestLab('Não reconheci o desenho');return;}const a=G24_DRAW[r.n];if(a)g24Do(a[0],a[1]);}
}

/* ---------- desenho das mãos na tela ---------- */
function g24Draw(H,g,prog){
  if(!H){gestDraw(null);return;}
  gestDraw(H[0].P,g==='Pinch'||g==='Grab'||g==='Two'?'Pinch':g,prog);
  const c=$('#hgc'),x=c.getContext('2d');
  for(let i=1;i<H.length;i++){const P=H[i].P;x.strokeStyle='rgba(127,243,255,.75)';x.lineWidth=2.2;x.beginPath();HAND.forEach(([a,b])=>{x.moveTo(P[a].x,P[a].y);x.lineTo(P[b].x,P[b].y);});x.stroke();}
  if(H.length>1&&(g==='Two'||g==='Frame')){x.strokeStyle=g==='Frame'?'rgba(255,224,138,.9)':'rgba(255,220,120,.8)';x.setLineDash([6,6]);x.beginPath();x.moveTo(H[0].c.x,H[0].c.y);x.lineTo(H[1].c.x,H[1].c.y);x.stroke();x.setLineDash([]);
    if(prog>0){const m={x:(H[0].c.x+H[1].c.x)/2,y:(H[0].c.y+H[1].c.y)/2};x.lineWidth=4;x.beginPath();x.arc(m.x,m.y,30,-Math.PI/2,-Math.PI/2+prog*Math.PI*2);x.stroke();}}
  if(G24.draw&&G24.draw.pts.length>1){const p=G24.draw.pts;x.strokeStyle='#ffe08a';x.shadowColor='#ffb84a';x.shadowBlur=14;x.lineWidth=5;x.beginPath();x.moveTo(p[0].x,p[0].y);for(const q of p)x.lineTo(q.x,q.y);x.stroke();x.shadowBlur=0;}
  if(g==='Grab'){const p=H[0].c;x.strokeStyle='rgba(255,224,138,.95)';x.lineWidth=3;x.beginPath();x.arc(p.x,p.y,40,0,7);x.stroke();}
}

/* ---------- lista de gestos ---------- */
const G24_LIST=[['Parados (segure um instante)',[['✋','Parar de falar ou de ouvir'],['☝','Falar (ouvir você) · marcar peça do modelo'],['👍','Confirmar (não sensível) · volume +'],['👎','Cancelar · volume − · desfazer no modelo'],['✊','Fechar / voltar'],['✌','O que é isso?'],['🤟','Play / pausa'],['👌','OK: confirmar (não sensível) ou limpar a legenda'],['🤘','Próxima música'],['🤙','Desenhar no ar'],['L','Lembretes'],['3 dedos','Voltar'],['4 dedos','Esta lista'],['Dedinho','Repetir a última resposta'],['1 a 5 dedos','Com a grade de imagens: abre a imagem N']]],
  ['Movimento',[['Deslizar ← →','Próxima / anterior (imagem, música, girar o modelo)'],['Deslizar ↑ ↓','Volume + / − (zoom na imagem)'],['Círculo ↻ ↺','Ampliar / reduzir (modelo, imagem, volume)'],['Empurrar','Clicar onde a mão está · play/pausa'],['Puxar','Voltar'],['Acenar','Tchau: para de falar e fecha painéis'],['Pinça rápida','Toque no ar'],['Duas pinças rápidas','Esta lista'],['Girar a pinça','Botão de volume'],['Palmas','Chamar o Gênesis (começa a ouvir)']]],
  ['Modelo 3D',[['Pinça e mover','Girar e mudar o tamanho'],['Pinça na peça marcada','Arrastar a peça'],['Mão fechada sobre o modelo','Agarrar e mover o modelo'],['Duas pinças','Afastar/aproximar: tamanho · girar as mãos: girar o modelo']]],
  ['Duas mãos',[['Moldura com dois L','Tirar foto'],['Palmas','Chamar o Gênesis']]],
  ['Sequências',[['✊ → ✋','Lanterna liga/desliga'],['✋ → ✊','Silêncio (para fala e música)'],['✌ → ✊','Tirar foto'],['☝ → ✋','Repetir a última resposta']]],
  ['Desenho no ar (🤙)',[['C','Câmera ao fundo'],['M','Memória'],['Z','Silêncio'],['✓','Confirmar (não sensível)'],['X','Cancelar'],['△','Modo de combate'],['○','O que é isso?'],['□','Foto'],['S','Configurações'],['→ ← ↑ ↓','Próximo, anterior, volume']]]];
function g24ListOpen(){
  let m=$('#g24l');
  if(!m){m=document.createElement('div');m.className='modal v22m';m.id='g24l';
    m.innerHTML=`<div class="card"><div class="set-h"><h2>GESTOS</h2><button type="button" class="set-x" id="g24x">×</button></div><div class="hint">Gestos parados: segure meio segundo. Nenhum gesto confirma ação sensível: para isso, diga “sim”.</div><div id="g24b"></div><div class="set-foot"><button class="btn pri" id="g24ok">Fechar</button></div></div>`;
    document.body.appendChild(m);m.onclick=e=>{if(e.target.id==='g24l')m.classList.remove('open');};$('#g24x').onclick=$('#g24ok').onclick=()=>m.classList.remove('open');}
  $('#g24b').innerHTML=G24_LIST.map(([t,L])=>`<div class="calm">${escAttr(t.toUpperCase())}</div><div class="v22list">${L.map(([a,b])=>`<div class="v22it"><span style="min-width:64px;font-weight:700;color:#7ff3ff">${escAttr(a)}</span><span class="tx">${escAttr(b)}</span></div>`).join('')}</div>`).join('');
  m.classList.add('open');return 'Aqui estão os gestos.';
}
SKILLS.unshift({n:'gestos24',t:/\b(gestos?|desenh\w* no ar)\b/,run:(m,raw,n)=>{
  if(/\bdesenh\w* no ar\b/.test(n)){if(!GST.on)return `Ligue os gestos primeiro, ${U()}: diga “ligar gestos”.`;g24DrawStart();return `Desenhe no ar com o indicador, ${U()}: C, M, Z, visto, X, triângulo, círculo, quadrado, S ou uma seta.`;}
  if(/\b(quais|lista|liste|mostr\w*|ver|veja|ensin\w*|como (uso|usar|funcionam))\b/.test(n)){g24ListOpen();return `São ${G24_LIST.reduce((a,x)=>a+x[1].length,0)} gestos, ${U()}. Abri a lista na tela.`;}
  return null;}});

/* ---------- configurações ---------- */
coreSettingsGroup('setG24','Gestos (v24)',`<div class="hint">Duas mãos, 21 pontos por mão. Diga “quais são os gestos?”.</div>
  <label class="set-row"><span class="t">Gestos de movimento<small>Deslizar, círculo, empurrar, puxar, acenar, toque no ar, girar a pinça</small></span><input type="checkbox" class="sw" id="g24mov"></label>
  <label class="set-row"><span class="t">Duas mãos<small>Palmas, moldura para foto, duas pinças no modelo</small></span><input type="checkbox" class="sw" id="g24two"></label>
  <label class="set-row"><span class="t">Sequências<small>✊→✋ lanterna, ✋→✊ silêncio, ✌→✊ foto, ☝→✋ repetir</small></span><input type="checkbox" class="sw" id="g24seq"></label>
  <label class="set-row"><span class="t">Desenho no ar<small>🤙 e desenhe: C, M, Z, ✓, X, △, ○, □, S, setas</small></span><input type="checkbox" class="sw" id="g24drw"></label>`);
CORE.onSettings.push(()=>{$('#g24mov').checked=cfg.g24.mov!==false;$('#g24two').checked=cfg.g24.duas!==false;$('#g24seq').checked=cfg.g24.seq!==false;$('#g24drw').checked=cfg.g24.draw!==false;});
CORE.onSave.push(()=>{const two=$('#g24two').checked;if(two!==(cfg.g24.duas!==false)){GST.rec=null;GST.loading=null;if(GST.on){gestStop();setTimeout(gestKick,300);}}cfg.g24={mov:$('#g24mov').checked,duas:two,seq:$('#g24seq').checked,draw:$('#g24drw').checked};});
