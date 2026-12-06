/* ======================================================= v28: MODO DE COMBATE (visão nativa, validação, modo análise)
   • Visão nativa: no app Android, a câmera e os 33 pontos do corpo rodam no lado nativo (Camera2 + MediaPipe com a
     placa gráfica), até 60 quadros por segundo, com o tempo de cada quadro medido pela própria câmera. A tela recebe
     a imagem (para mãos, rosto, fluxo óptico e replay) e os pontos prontos. Se algo falhar, volta sozinho para a
     câmera normal e avisa. Com o ARCore (distância real), o ARCore continua sendo a câmera.
   • Só pessoa confirmada vira lutador: o detector precisa ver "pessoa" no mesmo lugar, o esqueleto precisa ter
     proporções de gente por alguns quadros e não pode ser uma figura parada (pôster, tela). Assim um cabideiro não
     "arma um direto".
   • Modo análise (liga ao entrar no combate): contorno brilhante, linha de alcance, etiquetas curtas e a previsão do
     próximo golpe (linha tracejada que some em ~0,5 s se o golpe não vem). Pontos do corpo e das mãos ficam invisíveis.
   • Sem falas de golpes e guarda (as dicas ficam na tela). Continuam falados: sino, tempo do round, resumo, a
     descrição de quem entra (quantas pessoas, estatura e porte em categorias, sempre "aparenta") e o alerta de objeto. */
const NV={on:false,starting:false,cv:null,cx:null,stream:null,res:null,resNow:0,seq:0,done:0,fseq:0,objs:null,objsT:0,objsNew:false,off:null,camFps:0,th:0,err:'',meta:null,fps:0,ft:[],want:false};
const nvNative=()=>typeof NATIVE!=='undefined'&&NATIVE&&typeof AurenNative.nvStart==='function';
const NV_WHY={camera_denied:'sem permissão de câmera',camera:'a câmera está ocupada',nomp:'o MediaPipe nativo não veio neste APK',model:'não consegui baixar o modelo (na primeira vez precisa de internet)',gpu:'a placa gráfica e o processador falharam',timeout:'demorou para abrir',bridge:'ponte nativa indisponível'};
window.__nvState=j=>{let o={};try{o=JSON.parse(j);}catch(e){}if(NV.waiter){const w=NV.waiter;NV.waiter=null;w(o);}
  if(o.state==='stopped'&&NV.on){nvOff(true);if(typeof CB!=='undefined'&&CB.on&&!document.hidden)toast('A visão nativa parou. Voltei para a câmera normal.',6000);}};
async function nvOn(){
  if(NV.on)return 'ok';if(NV.starting)return 'abrindo';if(!nvNative())return 'nonative';
  NV.starting=true;try{camStop();}catch(e){}HUD.paused.add('nv');await pause(300);
  const P=cbProf();const o=await new Promise(res=>{NV.waiter=res;
    try{AurenNative.nvStart(JSON.stringify({pose:P.pose==='poseFull'?'full':'lite',fps:cfg.cb.perfil==='economia'?30:60,objEvery:cfg.cb.perfil==='economia'?12:6,poses:2,
      urls:{lite:MP_URL.poseLite,full:MP_URL.poseFull,obj:MP_URL.obj}}));}catch(e){res({state:'error',why:'bridge'});}
    setTimeout(()=>res({state:'error',why:'timeout'}),30000);});
  NV.waiter=null;NV.starting=false;HUD.paused.delete('nv');
  if(o.state!=='running'){try{AurenNative.nvStop();}catch(e){}NV.err=o.why||'erro';try{camSync();}catch(e){}return NV.err;}
  NV.on=true;NV.err='';NV.seq=NV.done=0;NV.off=null;NV.meta=o;
  if(!NV.cv){NV.cv=document.createElement('canvas');NV.cx=NV.cv.getContext('2d');}NV.cv.width=o.h||480;NV.cv.height=o.w||640;NV.cx.fillStyle='#000';NV.cx.fillRect(0,0,NV.cv.width,NV.cv.height);
  NV.stream=NV.cv.captureStream(30);nvLoop();try{camSync();}catch(e){}
  return 'ok';}
function nvOff(fromNative){
  if(!NV.on&&!NV.starting)return;NV.on=false;if(!fromNative){try{AurenNative.nvStop();}catch(e){}}
  try{camStop();}catch(e){}if(NV.stream){try{NV.stream.getTracks().forEach(t=>t.stop());}catch(e){}NV.stream=null;}NV.res=null;setTimeout(()=>{try{camSync();}catch(e){}},400);}
async function nvLoop(){let seq=0;
  while(NV.on){try{const r=await fetch('/nv/frame?after='+seq,{cache:'no-store'});
      if(r.status===204){await pause(6);continue;}if(!r.ok){await pause(120);continue;}
      const m=JSON.parse(r.headers.get('X-Meta')||'{}');seq=m.seq||seq+1;const b=await createImageBitmap(await r.blob());
      const rot=((m.rot||0)%360+360)%360,sw=b.width,sh=b.height,dw=rot%180?sh:sw,dh=rot%180?sw:sh;const cv=NV.cv,x=NV.cx;
      if(cv.width!==dw||cv.height!==dh){cv.width=dw;cv.height=dh;}
      x.save();if(rot===90){x.translate(dw,0);x.rotate(Math.PI/2);}else if(rot===180){x.translate(dw,dh);x.rotate(Math.PI);}else if(rot===270){x.translate(0,dh);x.rotate(-Math.PI/2);}x.drawImage(b,0,0);x.restore();b.close();
      NV.fseq++;NV.meta=Object.assign(NV.meta||{},m);const now=performance.now();NV.ft.push(now);while(NV.ft.length&&now-NV.ft[0]>1000)NV.ft.shift();NV.fps=NV.ft.length;
    }catch(e){await pause(150);}}}
/* a câmera do HUD vira a imagem da visão nativa enquanto ela estiver ligada */
{const _cs28=camStart,_ct28=camStop;
  camStart=async function(){if(!NV.on)return _cs28.apply(this,arguments);if(HUD.stream===NV.stream&&HUD.stream)return;
    HUD.stream=NV.stream;HUD.facing='environment';HUD.err='';const v=$('#hudcam');v.srcObject=NV.stream;v.classList.remove('mirror');try{await v.play();}catch(e){}camLook();};
  camStop=function(){if(HUD.stream&&NV.stream&&HUD.stream===NV.stream){HUD.stream=null;const v=$('#hudcam');try{v.pause();}catch(e){}v.srcObject=null;camLook();return;}return _ct28.apply(this,arguments);};}
/* pontos que chegam do lado nativo (normalizados na imagem em pé) */
window.__nvPose=j=>{let o;try{o=JSON.parse(j);}catch(e){return;}const pr=performance.now();
  NV.camFps=o.fps||0;NV.th=o.th||0;const ts=+o.ts||pr;const off=pr-ts;NV.off=NV.off==null?off:Math.min(NV.off+0.2,off);NV.resNow=ts+NV.off;
  const lm=(o.poses||[]).map(p=>{const L=[],a=p.lm||[];for(let i=0;i+3<a.length;i+=4)L.push({x:a[i],y:a[i+1],z:a[i+2],visibility:a[i+3]});return L;});
  const wl=(o.poses||[]).map(p=>{const L=[],a=p.wl||[],v=p.lm||[];for(let i=0,k=0;i+2<a.length;i+=3,k++)L.push({x:a[i],y:a[i+1],z:a[i+2],visibility:v[k*4+3]});return L;});
  NV.res={landmarks:lm,worldLandmarks:wl};NV.seq++;
  if(o.objs){NV.objs=o.objs.map(a=>({n:a[0],s:a[1],x:a[2],y:a[3],w:a[4],h:a[5]}));NV.objsT=pr;NV.objsNew=true;}};
document.addEventListener('visibilitychange',()=>{if(typeof CB==='undefined'||!CB.on)return;
  if(document.hidden){if(NV.on){NV.want=true;nvOff();}}else if(NV.want&&!NV.on){NV.want=false;setTimeout(()=>{if(CB.on)nvOn();},500);}});

/* ======================================================= laço do combate com a visão nativa */
cbTick=async function(now){
  if(!CB.on)return;CB.raf=requestAnimationFrame(cbTick);
  const P=cbProf();
  if(NV.on){if(NV.seq===NV.done||CB.busy||offScreen())return;}else if(now-CB.last<1000/P.fps-2||CB.busy||offScreen())return;
  if(!cbReady())return;
  CB.busy=true;const t0=performance.now();const dtf=CB.last?now-CB.last:33;CB.last=now;CB.frame++;
  try{await cbFrame(now,P);}catch(e){console.warn('combate',e);CB.err=String(e.message||e).slice(0,100);}finally{CB.busy=false;}
  const ms=performance.now()-t0;CB.ms=CB.ms*.9+ms*.1;CB.ft.push(now);while(CB.ft.length&&now-CB.ft[0]>1000)CB.ft.shift();CB.fps=CB.ft.length;
  if(!NV.on&&CB.ms>1000/P.fps*1.35){CB.down+=dtf;if(CB.down>3000&&now-CB.lastDown>15000&&cfg.cb.perfil!=='economia'){CB.lastDown=now;CB.down=0;const nx=cfg.cb.perfil==='completo'?'equilibrado':'economia';cfg.cb.perfil=nx;saveCfg();cbCue('perfil',`Baixei para o perfil ${nx}, para o celular não esquentar.`,3,{cd:20000});}}else CB.down=Math.max(0,CB.down-dtf);
};
cbFrame=async function(now,P){
  const v=cbVid(),vw=v.videoWidth,vh=v.videoHeight;const nat=NV.on&&NV.res;
  let res;if(nat){res=NV.res;now=NV.resNow||now;NV.done=NV.seq;}
  else{const pose=MPV.task[P.pose]||MPV.task.pose||MPV.task.poseFull;if(!pose)return;res=pose.detectForVideo(v,mpTs());}
  /* imagem nova? (na visão nativa a imagem chega a 30 por segundo e os pontos a até 60) */
  const newVid=nat?NV.fseq!==CB.vseq28:true;if(nat)CB.vseq28=NV.fseq;
  const opp0=CB.tracks.find(t=>t.role==='op');
  if(cfg.cb.fluxo!==false&&newVid){const fs=FLOW.W/vw;const box=opp0&&opp0.box?{x:opp0.box.x*fs,y:opp0.box.y*fs,w:opp0.box.w*fs,h:opp0.box.h*fs}:null;
    flowStep(v,vw,vh,{dense:P.dense>0&&CB.frame%P.dense===0,box,mask:CB.seg&&CB.seg.fn});}
  /* objetos: os do lado nativo, ou o detector da tela de tempos em tempos */
  if(nat&&NV.objsNew){NV.objsNew=false;CB.objs=NV.objs.map(o=>({n:o.n,s:o.s,b:{originX:o.x*vw,originY:o.y*vh,width:o.w*vw,height:o.h*vh}}));CB.objsT=now;CB.objsNew28=true;cb28Objects(now,vw,vh);}
  else if(!nat&&CB.ready.obj){/* alguém ainda não confirmado: olha mais vezes até confirmar */
    const every=CB.tracks.some(t=>!t.detOk&&now-t.seen<400)?8:P.obj;if(CB.frame%every===5%every){cbObjects(v,vw,vh);CB.objsT=now;CB.objsNew28=true;cb28Objects(now,vw,vh);}}
  cbTrack(res,now,vw,vh);CB.objsNew28=false;
  for(const t of CB.tracks)if(t.seen===now&&t.valid)cbAnalyze(t,now,vw,vh);
  const op=CB.tracks.find(t=>t.role==='op');
  if(newVid){if(P.hand&&CB.ready.hand&&CB.frame%P.hand===0&&op)cbHands(v,op,vw,vh);
    if(P.face&&CB.ready.face&&CB.frame%P.face===1&&op)cbFace(v,op,now,vw,vh);
    if(P.seg&&CB.ready.seg&&cfg.cb.silhueta&&CB.frame%P.seg===2)cbSeg(v);
    if(CB.frame%P.rep===0)cbReplayPush(v,now);}
  cbRoundTick(performance.now());cbPatterns(now);cbCoach(now);cb28People(now,v,vw,vh);
  cbDrawReg(vw,vh,now);if(now-CB.hudT>50){CB.hudT=now;cbDrawInfo(now);}
};
/* ======================================================= só pessoa confirmada vira lutador */
function cb28Plaus(I){const vis=i=>I[i]&&I[i].v>.5;if(!(vis(11)&&vis(12)&&vis(23)&&vis(24)))return false;
  const m=(a,b)=>({x:(I[a].x+I[b].x)/2,y:(I[a].y+I[b].y)/2});const sh=m(11,12),hp=m(23,24);const tor=Math.hypot(sh.x-hp.x,sh.y-hp.y);if(tor<12)return false;
  const sw=Math.hypot(I[11].x-I[12].x,I[11].y-I[12].y)/tor;if(sw<.12||sw>1.7)return false;
  for(const [a,b] of [[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]])if(I[a].v>.5&&I[b].v>.5&&Math.hypot(I[a].x-I[b].x,I[a].y-I[b].y)/tor>1.7)return false;
  if(I[0].v>.5&&I[0].y>hp.y)return false;/* cabeça abaixo do quadril: não é alguém em pé ou em guarda */
  return true;}
{const _cbTrack28=cbTrack;cbTrack=function(res,now,vw,vh){_cbTrack28.apply(this,arguments);cb28Validate(now,vw,vh);};}
function cb28Validate(now,vw,vh){
  const persons=CB.objs&&now-(CB.objsT||0)<2500?CB.objs.filter(d=>d.n==='person'&&(d.s==null||d.s>=.4)):null;
  for(const t of CB.tracks){if(t.seen!==now)continue;const I=t.img;
    t.nPl=cb28Plaus(I)?(t.nPl||0)+1:0;
    if(persons&&CB.objsNew28){const hit=persons.some(d=>{const b=d.b,p=.18;return t.c.x>=b.originX-b.width*p&&t.c.x<=b.originX+b.width*(1+p)&&t.c.y>=b.originY-b.height*p&&t.c.y<=b.originY+b.height*(1+p);});if(hit){t.detOk=true;t.detMiss=0;}else t.detMiss=(t.detMiss||0)+1;}
    /* figura parada (pôster, foto, tela desligada mostrando alguém): as juntas não se mexem entre si */
    const rel=[11,12,13,14,15,16,23,24,25,26].map(i=>[(I[i].x-t.c.x)/Math.max(1,t.tor),(I[i].y-t.c.y)/Math.max(1,t.tor)]);
    /* compara com a pose de ~0,3 s atrás (assim não depende de quantos quadros por segundo chegam) */
    const H=t.relH||(t.relH=[]);H.push({t:now,rel});while(H.length>2&&now-H[1].t>=300)H.shift();
    if(now-H[0].t>=250){const o=H[0].rel;let d=0;for(let i=0;i<rel.length;i++)d+=Math.abs(rel[i][0]-o[i][0])+Math.abs(rel[i][1]-o[i][1]);d/=rel.length;
      const dt=Math.max(0,(now-(t.liveT||now))/1000);t.live=t.live==null?d:Math.max(t.live*Math.pow(.55,dt),d);t.liveT=now;}
    const age=now-(t.first||now);t.figura=age>3500&&(t.live||0)<0.003;
    /* com o detector disponível, precisa de pelo menos uma confirmação de "pessoa" no mesmo lugar */
    const detReady=CB.ready.obj||(NV.on&&NV.objsT);
    t.valid=t.nPl>=5&&!t.figura&&(detReady?(!!t.detOk&&(t.detMiss||0)<2):true);}
  const vis=CB.tracks.filter(t=>t.seen===now),val=vis.filter(t=>t.valid);for(const t of vis)if(!t.valid)t.role='x';
  if(cfg.cb.cam==='tripe'&&val.length>=2){const s=val.slice().sort((a,b)=>a.c.x-b.c.x);const mine=cfg.cb.lado==='direita'?s[s.length-1]:s[0];for(const t of val)t.role=t===mine?'me':'op';}
  else if(val.length){const big=val.slice().sort((a,b)=>b.tor-a.tor)[0];for(const t of val)t.role=t===big?'op':'?';}}
/* detector da tela também marca a hora (para a validação) */
/* ======================================================= objetos: entidades e "objeto vindo" */
function cb28Objects(now,vw,vh){
  const D=(CB.objs||[]).map(d=>({n:d.n,s:d.s==null?.6:d.s,x:d.b.originX/vw,y:d.b.originY/vh,w:d.b.width/vw,h:d.b.height/vh}));
  const dist=typeof ARC!=='undefined'&&ARC.on?(d=>arcDepthAt(d.x+d.w/2,d.y+d.h/2)):null;
  ent28Update(D,now,{dist});
  if(cfg.cb.alertaObj!==false){const e=ttc28Check(now);if(e&&now-W28.lastAlert>4000){W28.lastAlert=now;try{navigator.vibrate&&navigator.vibrate([80,40,80]);}catch(_){}cbSay('Objeto vindo!',10,true);CB.cue={text:'OBJETO VINDO',t:performance.now(),prio:10};}}}
/* ======================================================= descrição de quem entra (falada, só no combate) */
const P28={cnt:-1,cntT:0,stable:-1,sayT:0,said:new Set(),grav:null,segBusy:false};
addEventListener('devicemotion',e=>{if(typeof CB==='undefined'||!CB.on)return;const a=e.accelerationIncludingGravity;if(!a||a.x==null)return;const g=P28.grav||[a.x,a.y,a.z];P28.grav=[g[0]*.9+a.x*.1,g[1]*.9+a.y*.1,g[2]*.9+a.z*.1];},{passive:true});
function cb28Stature(t,vw,vh){
  const I=t.img;if(!(I[0].v>.5&&(I[29].v>.5||I[30].v>.5)))return null;
  const heel=Math.max(I[29].v>.5?I[29].y:0,I[30].v>.5?I[30].y:0),Hpx=heel-I[0].y;if(Hpx<40)return null;
  const me=CB.tracks.find(q=>q.role==='me'&&q.valid&&q!==t);
  if(t.role==='op'&&cfg.cb.altOp>1)return {h:cfg.cb.altOp,how:'informada'};
  if(CB.depth&&t.dist>0&&CB.fpx>0)return {h:Hpx*t.dist/CB.fpx+0.11,how:'arcore'};
  if(me&&cfg.cb.altEu>1){const I2=me.img,h2=Math.max(I2[29].y,I2[30].y)-I2[0].y;const fy=Math.abs(heel-Math.max(I2[29].y,I2[30].y))/vh;if(h2>40&&fy<.08)return {h:cfg.cb.altEu*Hpx/h2,how:'comparada'};}
  if(cfg.cb.cam!=='tripe'&&P28.grav&&CB.fpx>0){/* chão: celular na altura dos olhos, inclinação pela gravidade */
    const g=P28.grav,gm=Math.hypot(...g)||9.8;const pitch=Math.asin(Math.max(-1,Math.min(1,g[2]/gm)));const hc=(cfg.cb.altEu>1?cfg.cb.altEu:1.7)*0.93;
    const af=pitch+Math.atan((heel-vh/2)/CB.fpx),an=pitch+Math.atan((I[0].y-vh/2)/CB.fpx);if(af<0.02)return null;const d=hc/Math.tan(af);
    const hn=hc-d*Math.tan(an);const h=hn+0.11;if(h>1.2&&h<2.3)return {h,how:'chao'};}
  return null;}
function cb28Build(t,v,vw,vh){
  /* porte pela silhueta: largura da cintura ÷ altura do corpo (só de frente e de corpo inteiro) */
  const I=t.img;const heel=Math.max(I[29].y,I[30].y),Hpx=(heel-I[0].y)*1.07;if(Hpx<60)return null;
  const sw=Math.hypot(I[11].x-I[12].x,I[11].y-I[12].y)/Hpx;if(sw<.12)return null;/* de lado: não opina */
  const hy=(I[23].y+I[24].y)/2,sy=(I[11].y+I[12].y)/2,wy=hy-(hy-sy)*.12,cx=(I[23].x+I[24].x)/2;
  let M=null,mw=0,mh=0,close=null;
  if(CB.seg&&performance.now()-CB.seg.t<600){M=CB.seg.a;mw=CB.seg.w;mh=CB.seg.h;}
  else if(MPV.task.seg){try{const r=MPV.task.seg.segmentForVideo(v,mpTs());const m=r&&r.confidenceMasks&&r.confidenceMasks[r.confidenceMasks.length>1?1:0];if(m){M=m.getAsFloat32Array();mw=m.width;mh=m.height;close=()=>{try{r.close&&r.close();}catch(e){}};}}catch(e){}}
  if(!M)return null;
  try{const row=Math.round(wy/vh*mh),c0=Math.round(cx/vw*mw);if(row<0||row>=mh||c0<0||c0>=mw||M[row*mw+c0]<.5)return null;
    let a=c0,b=c0;while(a>0&&M[row*mw+a-1]>.5)a--;while(b<mw-1&&M[row*mw+b+1]>.5)b++;
    const wpx=(b-a+1)/mw*vw,idx=wpx/Hpx;return {idx,cat:idx<.15?'magro':idx>.2?'robusto':'médio'};}finally{close&&close();}}
function cb28People(now,v,vw,vh){
  if(cfg.cb.pessoas===false||now-(P28.chk||0)<250)return;P28.chk=now;
  const val=CB.tracks.filter(t=>t.valid&&now-t.seen<400);const k=val.length;
  if(k!==P28.cnt){P28.cnt=k;P28.cntT=now;}
  const stableK=now-P28.cntT>1500?k:-1;if(stableK<0)return;/* espera a contagem firmar (1,5 s) para falar tudo junto */
  let say='',newCnt=null;
  if(stableK!==P28.stable&&(P28.stable!==-1||stableK>0)){newCnt=stableK;say=stableK===0?'Ninguém na câmera.':stableK===1?'Uma pessoa.':`${['','','Duas','Três','Quatro','Cinco'][stableK]||stableK} pessoas.`;}
  else if(stableK!==P28.stable)P28.stable=stableK;
  const descr=[];
  for(const t of val){if(P28.said.has(t.id)||now-(t.first||now)<1000)continue;const I=t.img;
    if(!(I[0].v>.5&&I[27].v>.5&&I[28].v>.5))continue;
    if(now-P28.sayT<2500)break;const S=cb28Stature(t,vw,vh),B=cb28Build(t,v,vw,vh);
    const parts=[];
    if(S){const h=S.h,cat=h>=1.8+.02?'alta':h<1.63-.02?'baixa':'média';let rel='';if(cfg.cb.altEu>1&&t.role!=='me'){const d=h-cfg.cb.altEu;rel=d>.07?', mais alta que você':d<-.07?', mais baixa que você':', altura parecida com a sua';}
      parts.push(`estatura ${cat}${rel}`);}
    if(B)parts.push(`porte ${B.cat}`);
    if(parts.length){const lado=t.c.x<vw*.38?'à esquerda':t.c.x>vw*.62?'à direita':'à frente';descr.push({id:t.id,txt:` ${val.length>1?`A pessoa ${lado}`:'Ela'} aparenta ${parts.join(' e ')}.`});}
    else descr.push({id:t.id,txt:''});
    break;}
  if(!say&&!descr.length)return;
  if(now-P28.sayT<2500)return;/* fala depois (nada se perde: só marca como dito quando fala) */
  for(const d of descr){P28.said.add(d.id);say+=d.txt;}if(newCnt!=null)P28.stable=newCnt;
  if(say.trim()){P28.sayT=now;cbSay(say.trim(),6,true);}
  if(!CB.tracks.length&&P28.said.size>50)P28.said.clear();}
/* ======================================================= desenho do modo análise */
const CB28C={oc:null};
function cb28Contour(x,P,t,s,W,H,k){k=k||1;
  if(!CB28C.oc){CB28C.oc=document.createElement('canvas');}const oc=CB28C.oc;if(oc.width!==W||oc.height!==H){oc.width=W;oc.height=H;}
  const o=oc.getContext('2d');o.clearRect(0,0,W,H);o.lineCap='round';o.lineJoin='round';
  const ok=i=>P[i].v>.4,m=(a,b)=>({x:(P[a].x+P[b].x)/2,y:(P[a].y+P[b].y)/2});const tor=Math.max(8,Math.hypot(m(11,12).x-m(23,24).x,m(11,12).y-m(23,24).y));
  const shape=(grow,col)=>{o.strokeStyle=o.fillStyle=col;
    if(ok(11)&&ok(12)&&ok(23)&&ok(24)){o.beginPath();o.moveTo(P[11].x,P[11].y);o.lineTo(P[12].x,P[12].y);o.lineTo(P[24].x,P[24].y);o.lineTo(P[23].x,P[23].y);o.closePath();o.lineWidth=tor*.3+grow;o.stroke();o.fill();}
    for(const [a,b,w] of [[11,13,.3],[13,15,.25],[12,14,.3],[14,16,.25],[23,25,.4],[25,27,.3],[24,26,.4],[26,28,.3],[0,11,.22],[0,12,.22]]){if(!ok(a)||!ok(b))continue;o.lineWidth=tor*w+grow;o.beginPath();o.moveTo(P[a].x,P[a].y);o.lineTo(P[b].x,P[b].y);o.stroke();}
    if(ok(0)){o.beginPath();o.arc(P[0].x,P[0].y-tor*.05,tor*.26+grow/2,0,7);o.fill();}};
  shape(Math.max(2.5,5/k),'rgba(127,243,255,1)');o.globalCompositeOperation='destination-out';shape(0,'#000');o.globalCompositeOperation='source-over';
  x.save();x.shadowColor='rgba(63,216,255,.95)';x.shadowBlur=14;x.globalAlpha=.95;x.drawImage(oc,0,0);x.restore();}
function cb28Ana(x,P,t,s,W,H,now){
  /* a camada é esticada para cobrir a tela: textos em tamanho de tela, não de imagem */
  const k=Math.max(innerWidth/W,innerHeight/H)||1,fz=v=>Math.max(7,Math.round(v/k));
  if(!(CB.seg&&cfg.cb.silhueta&&now-CB.seg.t<500))cb28Contour(x,P,t,s,W,H,k);
  /* linha de alcance no chão, aos pés */
  const fl=P[29],fr=P[30];if(fl.v>.3&&fr.v>.3&&t.mpp>0){const fx=(fl.x+fr.x)/2,fy=(fl.y+fr.y)/2,rw=Math.max(30,t.reach/Math.max(1e-3,t.mpp)*s*.9);const inR=t.dist<t.reach;
    x.strokeStyle=inR?'rgba(255,90,90,.9)':'rgba(127,243,255,.65)';x.lineWidth=1.4;x.beginPath();x.ellipse(fx,fy,rw,rw*.22,0,0,7);x.stroke();
    x.fillStyle=inR?'#ffb0b0':'#bff6ff';x.font=`600 ${fz(11)}px Inter,sans-serif`;x.textAlign='center';x.fillText(`alcance ${cbNum(t.reach.toFixed(1))} m${inR?' · você está dentro':''}`,fx,fy+rw*.22+fz(13));x.textAlign='left';}
  /* etiquetas curtas junto da cabeça */
  const hd=P[0].v>.4?P[0]:{x:(P[11].x+P[12].x)/2,y:(P[11].y+P[12].y)/2-20};const low=t.guard.L<40||t.guard.R<40?(t.guard.L<t.guard.R?'E':'D'):null;
  const tags=[`${cbNum((t.dist||0).toFixed(1))} m${CB.depth?'':' (est.)'}`,low?`guarda ${low} baixa`:'guarda alta',t.square?'base quadrada':t.stance||''].filter(Boolean).slice(0,3);
  const f=fz(12);x.font=`600 ${f}px Inter,sans-serif`;let ty=hd.y-f*1.6;const tx=hd.x+f*2;
  for(const g of tags){const w=x.measureText(g).width+f;x.fillStyle='rgba(4,20,36,.78)';x.strokeStyle=/baixa/.test(g)?'rgba(255,110,110,.8)':'rgba(127,243,255,.55)';x.lineWidth=1;x.beginPath();x.roundRect?x.roundRect(tx,ty-f*1.05,w,f*1.5,f*.6):x.rect(tx,ty-f*1.05,w,f*1.5);x.fill();x.stroke();x.fillStyle=/baixa/.test(g)?'#ffc9c9':'#e9fdff';x.fillText(g,tx+f*.5,ty);ty+=f*1.75;}
  cb28Pred(x,P,t,s,W,H,now);}
const CB28_LIMB={jab:['W',0],direto:['W',1],gancho:['W',0],uppercut:['W',1],cotovelada:['W',1],frontal:['A',0],circular:['A',1],joelhada:['K',1],chute:['A',1]};
function cb28Pred(x,P,t,s,W,H,now){
  if(t.role!=='op')return;let what=null,conf=0;
  if(t.arm&&now-t.arm.t<450){what=t.arm.what;conf=.7;}
  else if(CB.pred&&CB.pred.p>=.5){if(!CB.p28||CB.p28.type!==CB.pred.type)CB.p28={type:CB.pred.type,t0:now};if(now-CB.p28.t0<600){what=CB.pred.type;conf=CB.pred.p;}}
  else CB.p28=null;
  if(!what)return;const last=CB.ev.length&&CB.ev[CB.ev.length-1];if(last&&last.id===t.id&&now-last.t<350)return;/* o golpe já veio */
  const [k,rear]=CB28_LIMB[what]||['W',1];const lead=t.lead||'L',sd=rear?(lead==='L'?'R':'L'):lead;const j={W:{L:15,R:16},A:{L:27,R:28},K:{L:25,R:26}}[k][sd];const p=P[j];if(!p||p.v<.35)return;
  const me=CB.tracks.find(q=>q.role==='me'&&now-q.seen<300);let tx=W/2,ty=k==='W'?P[0].y:(P[23].y+P[24].y)/2;
  if(me){const q=k==='W'?me.img[0]:{x:(me.img[23].x+me.img[24].x)/2,y:(me.img[23].y+me.img[24].y)/2};tx=q.x*s;ty=q.y*s;}
  const ex=p.x+(tx-p.x)*.8,ey=p.y+(ty-p.y)*.8;const col=k==='W'?'255,209,102':'255,140,80';
  x.save();x.strokeStyle=`rgba(${col},${(.35+conf*.6).toFixed(2)})`;x.lineWidth=1.5+conf*3;x.setLineDash([10,7]);x.beginPath();x.moveTo(p.x,p.y);x.lineTo(ex,ey);x.stroke();x.setLineDash([]);
  const a=Math.atan2(ey-p.y,ex-p.x);x.fillStyle=`rgba(${col},.9)`;x.beginPath();x.moveTo(ex,ey);x.lineTo(ex-12*Math.cos(a-.4),ey-12*Math.sin(a-.4));x.lineTo(ex-12*Math.cos(a+.4),ey-12*Math.sin(a+.4));x.closePath();x.fill();
  const kk=Math.max(innerWidth/W,innerHeight/H)||1;x.font=`700 ${Math.max(7,Math.round(11/kk))}px Inter,sans-serif`;x.fillText(`${(CB_NOME[what]||what).toUpperCase()} ${Math.round(conf*100)}%`,p.x+8/kk,p.y-10/kk);x.restore();}
/* ======================================================= gestos no combate: sem pontos das mãos e sem ligar sozinhos */
if(typeof gestKick==='function'){const _gk28=gestKick;gestKick=async function(){if(typeof CB!=='undefined'&&CB.on)return;return _gk28.apply(this,arguments);};}
if(typeof gestDraw==='function'){const _gd28=gestDraw;gestDraw=function(P){if(typeof CB!=='undefined'&&CB.on&&!cfg.cb.maos){try{const c=$('#hgc');c.getContext('2d').clearRect(0,0,c.width,c.height);}catch(e){}return;}return _gd28.apply(this,arguments);};}
/* ======================================================= ligar e desligar junto com o combate */
{const _cbs=cbStart,_cbe=cbStop;
  cbStart=async function(){const r=await _cbs.apply(this,arguments);
    if(CB.on){P28.cnt=-1;P28.stable=-1;P28.said.clear();W28.ents=[];if(cfg.cb.pessoas!==false)mpTask('seg').catch(()=>{});
      if(cfg.cb.nativo!==false&&cfg.cb.fonte!=='arcore'&&nvNative())setTimeout(async()=>{if(!CB.on)return;const s=await nvOn();if(s!=='ok'&&s!=='abrindo'&&CB.on)toast(`Visão nativa indisponível (${NV_WHY[s]||s}). Sigo com a câmera normal.`,7000);},60);}
    return r;};
  cbStop=function(){nvOff();NV.want=false;return _cbe.apply(this,arguments);};}
/* ======================================================= comandos de voz do combate (v28) */
SKILLS.unshift({n:'combate28',t:/\b(modo analise|analise tatica|pontos|visao nativa|descrever pessoas|descricao de pessoas|alerta de objetos?|objeto vindo|dicas por voz|resumo (falado|por voz))\b/,run:(m,raw,n)=>{
  const off=/\b(deslig\w*|desativ\w*|sai\w*|tir\w*|escond\w*|par\w*|sem)\b/.test(n),on=/\b(lig\w*|ativ\w*|mostr\w*|volt\w*|com)\b/.test(n)&&!off;
  if(/\b(modo analise|analise tatica)\b/.test(n)){if(off){cfg.cb.analise=false;saveCfg();return `Modo análise desligado, ${U()}.`;}cfg.cb.analise=true;saveCfg();return `Modo análise ligado, ${U()}.`;}
  if(/\bpontos\b/.test(n)&&(on||off)){const maos=/\bmaos?\b/.test(n),corpo=/\bcorpo\b/.test(n)||!maos;if(corpo)cfg.cb.pontos=!off;if(maos||!/\bcorpo\b/.test(n))cfg.cb.maos=!off;saveCfg();return off?`Pontos escondidos, ${U()}.`:`Pontos visíveis, ${U()}.`;}
  if(/\bvisao nativa\b/.test(n)){if(off){cfg.cb.nativo=false;saveCfg();if(NV.on)nvOff();return `Visão nativa desligada, ${U()}: uso a câmera normal.`;}cfg.cb.nativo=true;saveCfg();if(CB.on&&!NV.on)nvOn();return `Visão nativa ligada, ${U()}.`;}
  if(/\b(descrever|descricao de) pessoas\b/.test(n)){cfg.cb.pessoas=!off;saveCfg();return off?`Não descrevo mais quem entra, ${U()}.`:`Vou descrever quem entrar na câmera, ${U()}.`;}
  if(/\b(alerta de objetos?|objeto vindo)\b/.test(n)&&(on||off)){cfg.cb.alertaObj=!off;saveCfg();return off?`Alerta de objeto desligado, ${U()}.`:`Alerta de objeto ligado, ${U()}.`;}
  if(/\bresumo (falado|por voz)\b/.test(n)&&(on||off)){cfg.cb.resumoVoz=!off;saveCfg();return off?`Resumo do round só na tela, ${U()}.`:`Resumo do round por voz, ${U()}.`;}
  return null;}});
AUREN.reg('nv28','Visão nativa','Câmera e pontos do corpo no lado nativo, para o modo de combate (v28)',()=>!nvNative()?{s:'warn',d:'Só no app Android'}:NV.on?{s:'ok',d:`Ligada · câmera ${NV.camFps} fps${NV.th>=2?' · celular quente':''}`}:NV.err?{s:'warn',d:'Última tentativa: '+(NV_WHY[NV.err]||NV.err)}:{s:'ok',d:cfg.cb.nativo===false?'Desligada':'Liga com o modo de combate'});
