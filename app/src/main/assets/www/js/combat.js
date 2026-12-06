/* ======================================================= v24: MODO DE COMBATE (treino combinado, em tempo real) */
/* A câmera acompanha o corpo do parceiro (e o seu, com a câmera no tripé) e o Gênesis dá dicas curtas na hora:
   • corpo: 33 pontos (MediaPipe Pose, até 2 pessoas) com filtro de suavização e um rastreador que não troca as pessoas;
   • mãos: 21 pontos (mão fechada ou aberta, luvas prováveis); rosto: para onde olha, olhos fechados, cansaço;
   • objetos: obstáculos na área e mais gente entrando; silhueta: contorno da pessoa;
   • fluxo óptico: velocidade fina dos golpes, início de golpe, fintas, impacto, aproximação e mapa de movimento;
   • sons (opcional): impacto, gongo e respiração forte; relógio: seus batimentos;
   • ARCore (opcional): distância real pela profundidade.
   Golpes: jab, direto, gancho, uppercut, cotovelada, chute frontal, chute circular (baixo, médio, alto) e joelhada.
   Guarda, base (ortodoxa/canhota), peso na frente/atrás, distância e alcance, estado (guarda, armando, golpe,
   recuperação), padrões (“jab, jab, direto”), próximo golpe provável, ritmo e cansaço, rounds com gongo,
   replay em câmera lenta, resumo entre rounds (Groq) e histórico no banco do celular.
   HUD próprio, na tela e no modo óculos. As dicas são regras automáticas, não de um treinador: use só em treino combinado. */
if(!cfg.cb||typeof cfg.cb!=='object')cfg.cb={};
cfg.cb=Object.assign({perfil:'equilibrado',voz:false,vib:false,audio:false,rounds:3,dur:180,descanso:60,altOp:0,altEu:0,idade:0,peso:0,sexo:'',cam:'oculos',lado:'esquerda',fonte:'camera',fluxo:true,silhueta:true,fov:68,auto:true,aviso:false},cfg.cb);
const CB={on:false,raf:0,last:0,ft:[],fps:0,ms:0,frame:0,tracks:[],nid:1,ev:[],cues:[],cue:null,cueAt:0,lastSay:0,cd:{},
  round:{st:'parado',n:0,end:0,left:0,restEnd:0},rs:null,rounds:[],session:null,replay:[],repOn:false,face:null,handInfo:null,objs:[],seg:null,
  ready:{},err:'',warn:{},down:0,lastDown:0,hudT:0,hudKey:'',patt:new Map(),pattSaid:new Set(),bi:new Map(),combo:null,audio:null,heard:[],
  reg:null,info:null,pred:null,openings:[],state:'—',prevMs:0,dist:0,fpx:0,depth:false,gyroWarn:0};
const CB_PROF={completo:{pose:'poseFull',fps:30,hand:2,face:3,seg:3,obj:30,dense:1,rep:2,audio:true,nome:'completo'},
  equilibrado:{pose:'pose',fps:24,hand:3,face:5,seg:0,obj:45,dense:2,rep:2,audio:false,nome:'equilibrado'},
  economia:{pose:'pose',fps:15,hand:0,face:0,seg:0,obj:90,dense:0,rep:3,audio:false,nome:'economia'}};
const cbProf=()=>CB_PROF[cfg.cb.perfil]||CB_PROF.equilibrado;
const PL={nose:0,le:2,re:5,lear:7,rear:8,ls:11,rs:12,lel:13,rel:14,lw:15,rw:16,lh:23,rh:24,lk:25,rk:26,la:27,ra:28,lheel:29,rheel:30};
const BONES=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[28,30],[29,31],[30,32],[27,31],[28,32],[0,11],[0,12]];
const LIMBS=[{k:'LW',j:15,el:13,sh:11,arm:true,side:'L'},{k:'RW',j:16,el:14,sh:12,arm:true,side:'R'},{k:'LA',j:27,kn:25,hip:23,leg:true,side:'L'},{k:'RA',j:28,kn:26,hip:24,leg:true,side:'R'}];
const CB_PLUR={jab:'jabs',direto:'diretos',gancho:'ganchos',uppercut:'uppercuts',cotovelada:'cotoveladas',frontal:'chutes frontais',circular:'chutes circulares',joelhada:'joelhadas',finta:'fintas'};
const CB_NOME={jab:'jab',direto:'direto',gancho:'gancho',uppercut:'uppercut',cotovelada:'cotovelada',frontal:'chute frontal',circular:'chute circular',joelhada:'joelhada',finta:'finta'};

/* ---------- filtro One Euro (suaviza sem atrasar os movimentos rápidos) ---------- */
class OneEuro{constructor(mc=1.4,b=.012,dc=1){this.mc=mc;this.b=b;this.dc=dc;this.x=null;this.dx=0;this.t=0;}
  a(c,dt){const r=2*Math.PI*c*dt;return r/(r+1);}
  f(x,t){if(this.x==null){this.x=x;this.t=t;return x;}const dt=Math.max(1e-3,(t-this.t)/1000);this.t=t;const d=(x-this.x)/dt;this.dx+=this.a(this.dc,dt)*(d-this.dx);
    const c=this.mc+this.b*Math.abs(this.dx);this.x+=this.a(c,dt)*(x-this.x);return this.x;}}
const v3=(a,b)=>[a.x-b.x,a.y-b.y,a.z-b.z],len3=v=>Math.hypot(v[0],v[1],v[2]);
function ang3(a,b,c){const u=v3(a,b),w=v3(c,b);const d=(u[0]*w[0]+u[1]*w[1]+u[2]*w[2])/((len3(u)*len3(w))||1);return Math.acos(Math.max(-1,Math.min(1,d)))*180/Math.PI;}
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:((a.z||0)+(b.z||0))/2});

/* ---------- fonte da imagem ---------- */
const cbVid=()=>$('#hudcam');
function cbReady(){const v=cbVid();return !!(HUD.stream&&v&&v.videoWidth&&v.readyState>=2);}

/* ======================================================= ligar e desligar */
async function cbStart(){
  if(CB.on)return `O modo de combate já está ligado, ${U()}.`;
  if(!HUDAR())return `O modo de combate usa a interface com câmera, ${U()}. Ligue “Interface HUD em realidade aumentada” nas configurações.`;
  CB.on=true;CB.err='';document.body.classList.add('combat');gestStop();if(typeof objOverlay==='function'&&OBJ.on)objOverlay(false);
  if(cfg.cb.fonte==='arcore'&&typeof arcOn==='function'){const r=await arcOn();if(r!=='ok'){cfg.cb.fonte='camera';toast(r,8000);}}
  camResume('combate');HUD.paused.delete('combate');if(!cfg.hudCam){CB.camWas=false;cfg.hudCam=true;camLook();}else CB.camWas=true;camSync();
  cbLayers(true);CB.tracks=[];CB.ev=[];CB.patt=new Map();CB.bi=new Map();CB.pattSaid=new Set();CB.replay=[];CB.combo=null;CB.cd={};CB.cues=[];
  CB.session={id:'c'+Date.now().toString(36),t:Date.now(),rounds:[],perfil:cfg.cb.perfil,cam:cfg.cb.cam};CB.rs=cbNewStats();CB.down=0;
  holoText&&holoText('MODO DE COMBATE');
  const P=cbProf();
  try{await mpTask(P.pose);CB.ready.pose=true;}catch(e){CB.on=false;cbLayers(false);document.body.classList.remove('combat');return `Não consegui carregar o rastreamento do corpo, ${U()}${navigator.onLine?'':': na primeira vez ele precisa de internet para baixar o modelo'}.`;}
  /* os outros modelos carregam em segundo plano; se algum falhar, o modo segue sem ele */
  if(P.hand)mpTask('hand').then(()=>CB.ready.hand=true).catch(()=>{});
  if(P.face)mpTask('face').then(()=>CB.ready.face=true).catch(()=>{});
  if(P.seg&&cfg.cb.silhueta)mpTask('seg').then(()=>CB.ready.seg=true).catch(()=>{});
  mpTask('obj').then(()=>CB.ready.obj=true).catch(()=>{});
  if(cfg.cb.audio&&P.audio)cbAudioStart();
  if(typeof VRL!=='undefined')VRL.hudEvery=80;
  CB.raf=requestAnimationFrame(cbTick);
  const first=!cfg.cb.aviso;if(first){cfg.cb.aviso=true;saveCfg();}
  return (first?`Modo de combate ligado, ${U()}. Use só em treino combinado: as dicas são regras automáticas, não de um treinador. `:`Modo de combate ligado. `)+
    `Perfil ${P.nome}${cfg.cb.fonte==='arcore'?', com a profundidade do ARCore':''}. Diga “começar o round” quando estiver pronto.`;
}
function cbStop(){
  if(!CB.on)return `O modo de combate já está desligado, ${U()}.`;
  if(CB.round.st==='round'||CB.round.st==='descanso')cbRoundEnd(true);
  CB.on=false;cancelAnimationFrame(CB.raf);cbLayers(false);document.body.classList.remove('combat');cbAudioStop();
  if(typeof VRL!=='undefined')VRL.hudEvery=250;if(CB.camWas===false){cfg.hudCam=false;camLook();}
  if(typeof arcOff==='function'&&typeof ARC!=='undefined'&&ARC.on)arcOff();
  cbSessionSave();setTimeout(gestKick,600);
  const n=CB.session&&CB.session.rounds.length;return `Modo de combate desligado${n?`. Guardei ${n} round${n>1?'s':''} no histórico`:''}, ${U()}.`;
}
function cbToggle(){return CB.on?cbStop():cbStart();}
function cbLayers(on){
  for(const id of ['cbreg','cbinfo']){let c=$('#'+id);if(!c&&on){c=document.createElement('canvas');c.id=id;document.body.appendChild(c);}if(c)c.hidden=!on;}
  CB.reg=$('#cbreg');CB.info=$('#cbinfo');
}
coreCSS(`#cbreg{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:2;pointer-events:none}
#cbinfo{position:fixed;inset:0;width:100%;height:100%;z-index:6;pointer-events:none}
body.combat #hret,body.combat #hudfx .hinfo,body.combat #hchips,body.combat #hudfx .hname,body.combat .atomwrap{display:none!important}
body.vr #cbreg,body.vr #cbinfo{display:none!important}
#cbrp{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;background:#000;border:1px solid rgba(110,240,255,.5);border-radius:12px;box-shadow:0 0 30px rgba(60,200,255,.3);max-width:94vw}
#cbrp[hidden]{display:none}#cbrp canvas{display:block;max-width:94vw;max-height:70vh;border-radius:12px}`);

/* ======================================================= laço principal */
async function cbTick(now){
  if(!CB.on)return;CB.raf=requestAnimationFrame(cbTick);
  const P=cbProf();if(now-CB.last<1000/P.fps-2||CB.busy||offScreen())return;if(!cbReady())return;
  CB.busy=true;const t0=performance.now();const dtf=CB.last?now-CB.last:33;CB.last=now;CB.frame++;
  try{await cbFrame(now,P);}catch(e){console.warn('combate',e);CB.err=String(e.message||e).slice(0,100);}
  finally{CB.busy=false;}
  const ms=performance.now()-t0;CB.ms=CB.ms*.9+ms*.1;CB.ft.push(now);while(CB.ft.length&&now-CB.ft[0]>1000)CB.ft.shift();CB.fps=CB.ft.length;
  /* desempenho: se o quadro demora demais por 3 segundos, baixa o perfil para o celular não esquentar */
  if(CB.ms>1000/P.fps*1.35){CB.down+=dtf;if(CB.down>3000&&now-CB.lastDown>15000&&cfg.cb.perfil!=='economia'){CB.lastDown=now;CB.down=0;const nx=cfg.cb.perfil==='completo'?'equilibrado':'economia';cfg.cb.perfil=nx;saveCfg();cbCue('perfil',`Baixei para o perfil ${nx}, para o celular não esquentar.`,3,{cd:20000});}}else CB.down=Math.max(0,CB.down-dtf);
}
async function cbFrame(now,P){
  const v=cbVid(),vw=v.videoWidth,vh=v.videoHeight;
  /* corpo */
  const pose=MPV.task[P.pose]||MPV.task.pose||MPV.task.poseFull;if(!pose)return;
  const res=pose.detectForVideo(v,mpTs());
  /* fluxo óptico (antes de tudo, para usar o quadro anterior) */
  const opp0=CB.tracks.find(t=>t.role==='op');
  if(cfg.cb.fluxo!==false){const fs=FLOW.W/vw;const box=opp0&&opp0.box?{x:opp0.box.x*fs,y:opp0.box.y*fs,w:opp0.box.w*fs,h:opp0.box.h*fs}:null;
    flowStep(v,vw,vh,{dense:P.dense>0&&CB.frame%P.dense===0,box,mask:CB.seg&&CB.seg.fn});}
  cbTrack(res,now,vw,vh);
  for(const t of CB.tracks)if(t.seen===now)cbAnalyze(t,now,vw,vh);
  /* mãos, rosto, silhueta, objetos: em quadros alternados */
  const op=CB.tracks.find(t=>t.role==='op');
  if(P.hand&&CB.ready.hand&&CB.frame%P.hand===0&&op)cbHands(v,op,vw,vh);
  if(P.face&&CB.ready.face&&CB.frame%P.face===1&&op)cbFace(v,op,now,vw,vh);
  if(P.seg&&CB.ready.seg&&cfg.cb.silhueta&&CB.frame%P.seg===2)cbSeg(v);
  if(CB.ready.obj&&CB.frame%P.obj===5)cbObjects(v,vw,vh);
  if(CB.frame%P.rep===0)cbReplayPush(v,now);
  cbRoundTick(now);cbPatterns(now);cbCoach(now);
  cbDrawReg(vw,vh,now);if(now-CB.hudT>50){CB.hudT=now;cbDrawInfo(now);}
}

/* ---------- rastreador: mantém o mesmo número para a mesma pessoa ---------- */
function cbTrack(res,now,vw,vh){
  const L=res&&res.landmarks||[],W=res&&res.worldLandmarks||[];
  const dets=L.map((lm,i)=>{const img=lm.map(p=>({x:p.x*vw,y:p.y*vh,z:p.z,v:p.visibility==null?1:p.visibility}));const w=(W[i]||[]).map(p=>({x:p.x,y:p.y,z:p.z,v:p.visibility==null?1:p.visibility}));
    const c=mid(mid(img[11],img[12]),mid(img[23],img[24]));const tor=Math.hypot(mid(img[11],img[12]).x-mid(img[23],img[24]).x,mid(img[11],img[12]).y-mid(img[23],img[24]).y);return {img,w,c,tor};}).filter(d=>d.tor>8);
  const used=new Set();
  for(const t of CB.tracks){let best=-1,bd=1e9;dets.forEach((d,i)=>{if(used.has(i))return;const dd=Math.hypot(d.c.x-t.c.x,d.c.y-t.c.y);if(dd<bd&&dd<Math.max(vw,vh)*.3){bd=dd;best=i;}});
    if(best>=0){used.add(best);cbTrackUpd(t,dets[best],now);}}
  dets.forEach((d,i)=>{if(used.has(i))return;const t={id:CB.nid++,f:[],lim:{},hist:[],guard:{L:100,R:100},gh:[],face:null,role:'?',first:now,mpp:0,dist:0,st:'guarda',stT:now,sp:{},fl:{},trail:{}};cbTrackUpd(t,d,now);CB.tracks.push(t);});
  CB.tracks=CB.tracks.filter(t=>now-t.seen<1200);
  /* papéis: óculos = o maior é o parceiro; tripé = você do lado escolhido */
  const vis=CB.tracks.filter(t=>t.seen===now);
  if(cfg.cb.cam==='tripe'&&vis.length>=2){const s=vis.slice().sort((a,b)=>a.c.x-b.c.x);const mine=cfg.cb.lado==='direita'?s[s.length-1]:s[0];for(const t of vis)t.role=t===mine?'me':'op';}
  else if(vis.length){const big=vis.slice().sort((a,b)=>b.tor-a.tor)[0];for(const t of vis)t.role=t===big?'op':'?';}
}
function cbTrackUpd(t,d,now){
  if(!t.f.length)for(let i=0;i<33;i++)t.f.push([new OneEuro(1.6,.01),new OneEuro(1.6,.01)]);
  t.img=d.img.map((p,i)=>({x:t.f[i][0].f(p.x,now),y:t.f[i][1].f(p.y,now),z:p.z,v:p.v}));t.w=d.w;t.c=d.c;t.tor=d.tor;t.seen=now;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of t.img)if(p.v>.4){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}
  t.box={x:x0,y:y0,w:Math.max(1,x1-x0),h:Math.max(1,y1-y0)};
  t.hist.push({t:now,w:t.w.map(p=>({x:p.x,y:p.y,z:p.z})),img:[15,16,27,28,25,26,13,14,11,12].map(i=>({i,x:t.img[i].x,y:t.img[i].y}))});while(t.hist.length&&now-t.hist[0].t>1500)t.hist.shift();
}

/* ---------- análise de uma pessoa ---------- */
function cbAnalyze(t,now,vw,vh){
  const I=t.img,W=t.w;if(!W||W.length<33)return;
  /* escala: altura informada (se houver) corrige o tamanho que o MediaPipe imagina */
  const hEst=Math.abs(mid(W[29],W[30]).y-W[0].y)/0.9||1.6;const alt=t.role==='me'?cfg.cb.altEu:cfg.cb.altOp;const k=alt>1?alt/hEst:1;t.k=k;
  const shW=mid(W[11],W[12]),hpW=mid(W[23],W[24]);const torM=len3(v3(shW,hpW))*k;const shI=mid(I[11],I[12]),hpI=mid(I[23],I[24]);const torPx=Math.hypot(shI.x-hpI.x,shI.y-hpI.y);
  const mppNow=torM/Math.max(1,torPx);t.mpp=t.mpp?t.mpp*.85+mppNow*.15:mppNow;
  /* distância: profundidade do ARCore, ou pelo tamanho do tronco e o ângulo de visão da câmera */
  let dist=0;const ld=Math.max(vw,vh);CB.fpx=typeof ARC!=='undefined'&&ARC.on&&ARC.fpx?ARC.fpx*(ld/ARC.ld):typeof NV!=='undefined'&&NV.on&&NV.meta&&NV.meta.fx?NV.meta.fx*(ld/Math.max(NV.meta.iw||ld,NV.meta.ih||ld)):(ld/2)/Math.tan((cfg.cb.fov||68)*Math.PI/360);
  if(typeof ARC!=='undefined'&&ARC.on){const dd=arcDepthAt(mid(shI,hpI).x/vw,mid(shI,hpI).y/vh);if(dd>0){dist=dd;CB.depth=true;}}
  if(!dist){dist=CB.fpx*torM/Math.max(1,torPx);CB.depth=false;}
  const pd=t.dist;t.dist=t.dist?t.dist*.8+dist*.2:dist;
  t.vDist=pd?(t.dist-pd)/Math.max(.01,(now-(t.lastA||now-33))/1000):0;t.vDistS=(t.vDistS||0)*.8+t.vDist*.2;t.lastA=now;
  t.lat=((t.latPrev!=null)?((t.c.x-t.latPrev)*t.mpp)/Math.max(.01,(now-(t.latT||now-33))/1000):0);t.latS=(t.latS||0)*.8+t.lat*.2;t.latPrev=t.c.x;t.latT=now;
  /* guarda: altura de cada punho em relação ao queixo */
  const chin=I[0].y+.28*(shI.y-I[0].y);
  for(const [s,w] of [['L',15],['R',16]]){const dy=(I[w].y-chin)/Math.max(1,torPx);const g=Math.max(0,Math.min(1,1-(dy-.05)/.55))*100;t.guard[s]=t.guard[s]*.75+g*.25;}
  t.gh.push({t:now,L:t.guard.L,R:t.guard.R});while(t.gh.length&&now-t.gh[0].t>2500)t.gh.shift();
  /* base: pé da frente (mais perto da câmera), ortodoxa/canhota, peso */
  const zl=W[27].z,zr=W[28].z;t.lead=Math.abs(zl-zr)<.06?(t.lead||'L'):(zl<zr?'L':'R');t.stance=t.lead==='L'?'ortodoxa':'canhota';t.square=Math.abs(zl-zr)<.06;
  const fr=t.lead==='L'?W[27]:W[28],bk=t.lead==='L'?W[28]:W[27];const ax=fr.x-bk.x,az=fr.z-bk.z,L2=ax*ax+az*az;
  const wf=L2>1e-4?Math.max(0,Math.min(1,((hpW.x-bk.x)*ax+(hpW.z-bk.z)*az)/L2)):.5;t.wf=t.wf==null?wf:t.wf*.8+wf*.2;
  const shA=Math.atan2(W[12].z-W[11].z,W[12].x-W[11].x),hpA=Math.atan2(W[24].z-W[23].z,W[24].x-W[23].x);t.twist=(shA-hpA)*180/Math.PI;t.facing=Math.abs(shA*180/Math.PI);
  /* alcance: braço (ombro→cotovelo→punho) + meio passo */
  const arm=(len3(v3(W[11],W[13]))+len3(v3(W[13],W[15]))+len3(v3(W[12],W[14]))+len3(v3(W[14],W[16])))/2*k;t.reach=t.reach?t.reach*.95+(arm+.35)*.05:arm+.35;
  /* golpes */
  cbLimbs(t,now,vw,vh);
  /* estado */
  const act=Object.values(t.lim).some(l=>l.st==='on');const sinceStrike=now-(t.lastStrike||0);
  let st=act?'golpe':sinceStrike<350?'recuperação':t.arm&&now-t.arm.t<450?'armando':(Math.abs(t.vDistS)>.6||Math.abs(t.latS)>.7)?'movendo':(t.guard.L+t.guard.R)/2>50?'guarda':'guarda baixa';
  if(st!==t.st){t.st=st;t.stT=now;}
  if(t.role==='op'||t.role==='me')cbStatsFrame(t,now);
}
/* ---------- golpes: velocidade (pontos + fluxo óptico), extensão e direção ---------- */
function cbLimbs(t,now,vw,vh){
  const W=t.w,k=t.k||1,H=t.hist;if(H.length<3)return;const a=H[H.length-1],b=H[H.length-3];const dt=Math.max(.01,(a.t-b.t)/1000);
  const rel=(h,i)=>{const p=h.w[i],c=mid(mid(h.w[23],h.w[24]),mid(h.w[11],h.w[12]));return {x:(p.x-c.x)*k,y:(p.y-c.y)*k,z:(p.z-c.z)*k};};
  /* armando: ombro de trás vai para trás, ou o joelho começa a subir */
  const rearSh=t.lead==='L'?12:11;const zs=rel(a,rearSh).z-rel(b,rearSh).z;
  for(const L of LIMBS){
    const pa=rel(a,L.j),pb=rel(b,L.j);let sp=len3([pa.x-pb.x,pa.y-pb.y,pa.z-pb.z])/dt;
    /* fluxo óptico do mesmo ponto (mais rápido e fino); px/s da imagem pequena → m/s */
    let fsp=null;if(cfg.cb.fluxo!==false&&FLOW.P){const p=t.img[L.j];const f=flowPoint(p.x/vw,p.y/vh);if(f&&f.conf>.5){fsp=f.sp*(vw/f.w)*t.mpp;t.fl[L.k]=f;}}
    /* o fluxo só vê o movimento na imagem (de lado); o soco em direção à câmera quase não aparece nele.
       Então ele só pode aumentar a velocidade medida pelos pontos (golpes de lado), nunca inventar um golpe. */
    if(fsp!=null)sp=Math.max(sp,Math.min(fsp,sp*2+1));
    const s0=t.sp[L.k]||0;t.sp[L.k]=s0*.4+sp*.6;sp=t.sp[L.k];
    const tr=t.trail[L.k]||(t.trail[L.k]=[]);tr.push({t:now,x:t.img[L.j].x,y:t.img[L.j].y,s:sp});while(tr.length&&now-tr[0].t>500)tr.shift();
    const on=L.arm?2.3:2.7,off=L.arm?1.0:1.2;const S=t.lim[L.k]||(t.lim[L.k]={st:'off'});
    /* início do golpe visto primeiro pelo fluxo (avisa antes) */
    if(S.st==='off'&&fsp!=null&&fsp>on*.85&&!FLOW.gyroFast&&t.role==='op'&&now-(t.onsetT||0)>700){t.onsetT=now;CB.onset={t:now,limb:L.k};}
    if(S.st==='off'&&sp>on){Object.assign(S,{st:'on',t0:now,peak:sp,p0:pb,pk:pa,ext:0,kneeA:180,elb:0,el0:L.arm?len3(v3(W[L.el],W[L.sh])):0,low:0});}
    else if(S.st==='on'){
      if(sp>S.peak){S.peak=sp;S.pk=pa;}
      if(L.arm){S.ext=Math.max(S.ext,ang3(W[L.sh],W[L.el],W[L.j]));const ea=rel(a,L.el),eb=rel(b,L.el);S.elb=Math.max(S.elb,len3([ea.x-eb.x,ea.y-eb.y,ea.z-eb.z])/dt);}
      else{S.kneeA=Math.max(S.kneeA===180?0:S.kneeA,ang3(W[L.hip],W[L.kn],W[L.j]));S.minY=Math.min(S.minY==null?9:S.minY,W[L.j].y-mid(W[23],W[24]).y);}
      if(sp<off)S.low++;else S.low=0;
      if(S.low>=2||now-S.t0>650){S.st='off';const e=cbClassify(t,L,S,pa,now);if(e)cbStrike(t,e,now);}
    }
  }
  /* joelhada: joelho sobe acima do quadril depressa, perna dobrada */
  for(const [kn,hip,an,side] of [[25,23,27,'L'],[26,24,28,'R']]){const ka=rel(a,kn),kb=rel(b,kn);const up=-(ka.y-kb.y)/dt;const S=t.lim['K'+side]||(t.lim['K'+side]={st:'off'});
    if(S.st==='off'&&up>1.8&&W[kn].y<W[hip].y+.02&&ang3(W[hip],W[kn],W[an])<100&&!(t.lim[side+'A']&&t.lim[side+'A'].st==='on')){S.st='on';S.t0=now;S.peak=up;}
    else if(S.st==='on'&&(up<.6||now-S.t0>500)){S.st='off';cbStrike(t,{type:'joelhada',limb:'K'+side,side,lead:side===t.lead,speed:Math.max(S.peak,2),h:'médio'},now);}
    if(t.role==='op'&&up>1.1&&W[kn].y>W[hip].y-.05&&now-(t.kneeWarn||0)>1200){t.kneeWarn=now;t.arm={t:now,what:'chute'};}}
  if(zs/dt>.5&&t.role==='op'){t.arm={t:now,what:'direto'};}
}
function cbClassify(t,L,S,pa,now){
  const dur=now-S.t0,d={x:S.pk.x-S.p0.x,y:S.pk.y-S.p0.y,z:S.pk.z-S.p0.z};const fwd=-d.z,lat=Math.abs(d.x),up=-d.y;const lead=L.side===t.lead;
  /* braço ou perna voltando para a guarda não é golpe */
  const tot=Math.hypot(d.x,d.y,d.z)||1e-6;
  if(L.arm&&(fwd<-.55*tot||up<-.6*tot))return null;
  if(!L.arm&&up<-.55*tot)return null;
  if(L.arm){
    const armLen=(len3(v3(t.w[L.sh],t.w[L.el]))+len3(v3(t.w[L.el],t.w[L.j])))*(t.k||1);const reach=len3([d.x,d.y,d.z]);
    if(S.peak<3.2&&dur<300&&reach<armLen*.45&&S.ext<140)return {type:'finta',limb:L.k,side:L.side,lead,speed:S.peak,h:''};
    if(S.elb>S.peak*.85&&S.ext<85&&t.w[L.el].y<t.w[L.sh].y+.12)return {type:'cotovelada',limb:L.k,side:L.side,lead,speed:S.peak,h:'alto'};
    if(up>Math.max(fwd,lat)*.9&&S.ext<135)return {type:'uppercut',limb:L.k,side:L.side,lead,speed:S.peak,h:'alto'};
    if(lat>fwd*1.1&&S.ext<145)return {type:'gancho',limb:L.k,side:L.side,lead,speed:S.peak,h:'alto'};
    return {type:lead?'jab':'direto',limb:L.k,side:L.side,lead,speed:S.peak,h:'alto'};
  }
  const W=t.w;const ay=W[L.j].y,hy=mid(W[23],W[24]).y,sy=mid(W[11],W[12]).y;
  /* pé que não subiu (passo, troca de base) não é chute */
  if(S.minY==null||S.minY>.32||S.kneeA<125)return null;
  /* altura pelo ponto mais alto que o pé chegou */
  const top=S.minY,sh=sy-hy;const h=top<sh+.05?'alto':top<.12?'médio':'baixo';
  return {type:fwd>lat?'frontal':'circular',limb:L.k,side:L.side,lead,speed:S.peak,h};
}
function cbStrike(t,e,now){
  e.t=now;e.who=t.role==='me'?'me':'op';e.id=t.id;e.landed=false;
  /* finta: só conta */
  if(e.type!=='finta'){t.lastStrike=now;}
  /* combinação: golpes com menos de 1,2 s entre eles */
  const prev=CB.ev.filter(x=>x.who===e.who&&x.type!=='finta').pop();
  if(e.type!=='finta'){if(prev&&now-prev.t<1200&&CB.combo&&CB.combo.who===e.who)CB.combo.L.push(e.type);else{cbComboClose();CB.combo={who:e.who,L:[e.type],t:now};}}
  /* impacto ouvido logo depois (sons) */
  if(CB.heard.some(h=>h.k==='impacto'&&Math.abs(h.t-now)<350))e.landed=true;
  CB.ev.push(e);if(CB.ev.length>400)CB.ev.shift();
  const st=CB.rs;if(st&&CB.round.st==='round'){const S=st[e.who];if(e.type==='finta')S.fintas++;else{S.n++;S.tipos[e.type]=(S.tipos[e.type]||0)+1;S.vmax=Math.max(S.vmax,e.speed);S.vsum+=e.speed;if(e.landed)S.acertos++;}}
  /* telegrafou? olhou para baixo antes do chute */
  if(e.who==='op'&&/frontal|circular/.test(e.type)&&CB.face&&now-CB.face.t<700){cbPattCount('olha para baixo antes de chutar',CB.face.gaze==='baixo');}
  if(e.who==='op'&&e.type!=='finta'&&CB.face&&now-CB.face.t<500)cbPattCount('fecha os olhos ao atacar',CB.face.closed);
  if(e.who==='op'&&/frontal|circular/.test(e.type)){t.kickT=now;t.kickG=Math.min(t.guard.L,t.guard.R);}
}
function cbComboClose(){const c=CB.combo;if(!c)return;CB.combo=null;if(c.L.length<1)return;
  /* contagem de sequências (2 e 3 golpes) e de “golpe seguinte” (para prever) */
  for(let n=2;n<=3;n++)for(let i=0;i+n<=c.L.length;i++){const k=c.who+':'+c.L.slice(i,i+n).join(', ');CB.patt.set(k,(CB.patt.get(k)||0)+1);}
  for(let i=0;i+1<c.L.length;i++){const k=c.who+':'+c.L[i];const m=CB.bi.get(k)||new Map();m.set(c.L[i+1],(m.get(c.L[i+1])||0)+1);CB.bi.set(k,m);}
  const k0=c.who+':fim:'+c.L[c.L.length-1];CB.bi.set(k0,(CB.bi.get(k0)||0)+1);}
const CB_PC=new Map();
function cbPattCount(name,hit){const r=CB_PC.get(name)||{n:0,h:0};r.n++;if(hit)r.h++;CB_PC.set(name,r);}

/* ---------- mãos (punho fechado, mão aberta, luvas prováveis) ---------- */
function cbHands(v,op,vw,vh){
  let r;try{r=MPV.task.hand.detectForVideo(v,mpTs());}catch(e){return;}
  const L=r&&r.landmarks||[];const out={};
  for(const lm of L){const P=lm.map(p=>({x:p.x*vw,y:p.y*vh}));const wr=P[0];
    const near=[['L',15],['R',16]].map(([s,j])=>({s,d:Math.hypot(op.img[j].x-wr.x,op.img[j].y-wr.y)})).sort((a,b)=>a.d-b.d)[0];if(near.d>op.tor*.6)continue;
    const size=Math.hypot(P[0].x-P[9].x,P[0].y-P[9].y)||1;const ext=[[5,6,8],[9,10,12],[13,14,16],[17,18,20]].filter(([m,p,tp])=>Math.hypot(P[tp].x-P[0].x,P[tp].y-P[0].y)>Math.hypot(P[p].x-P[0].x,P[p].y-P[0].y)*1.22).length;
    const j=near.s==='L'?[13,15]:[14,16];const fore=Math.hypot(op.img[j[0]].x-op.img[j[1]].x,op.img[j[0]].y-op.img[j[1]].y)||1;
    out[near.s]={aberta:ext>=3,fechada:ext<=1,luva:size/fore>.62};}
  CB.handInfo={t:performance.now(),...out};
}
/* ---------- rosto: olhar, olhos fechados, boca aberta, cansaço ---------- */
function cbFace(v,op,now,vw,vh){
  const I=op.img;if(I[0].v<.5)return;const ew=Math.hypot(I[7].x-I[8].x,I[7].y-I[8].y);const s=Math.max(ew*2.6,op.tor*.55,40);
  const c=CB.fc||(CB.fc=document.createElement('canvas'));c.width=c.height=192;const x=c.getContext('2d');
  try{x.drawImage(v,I[0].x-s/2,I[0].y-s*.55,s,s,0,0,192,192);}catch(e){return;}
  let r;try{r=MPV.task.face.detectForVideo(c,mpTs());}catch(e){return;}
  const B=r&&r.faceBlendshapes&&r.faceBlendshapes[0];if(!B){CB.face=null;return;}const m={};for(const k of B.categories)m[k.categoryName]=k.score;
  const blink=((m.eyeBlinkLeft||0)+(m.eyeBlinkRight||0))/2,down=((m.eyeLookDownLeft||0)+(m.eyeLookDownRight||0))/2,upv=((m.eyeLookUpLeft||0)+(m.eyeLookUpRight||0))/2;
  /* esquerda dele = sua direita (ele está de frente para você) */
  const toHisLeft=((m.eyeLookOutLeft||0)+(m.eyeLookInRight||0))/2,toHisRight=((m.eyeLookInLeft||0)+(m.eyeLookOutRight||0))/2;
  const noseDown=(I[0].y-(I[7].y+I[8].y)/2)/Math.max(1,op.tor);
  const gaze=down>.45||noseDown>.22?'baixo':upv>.5?'cima':toHisLeft>.5?'sua direita':toHisRight>.5?'sua esquerda':'você';
  const F=CB.face||{};const closed=blink>.55;const hist=(F.hist||[]).filter(h=>now-h.t<60000);hist.push({t:now,c:closed});
  let blinks=F.blinks||[];if(closed&&!F.closed)blinks.push(now);blinks=blinks.filter(t=>now-t<60000);
  CB.face={t:now,gaze,closed,blink,jaw:m.jawOpen||0,hist,blinks,perclos:hist.filter(h=>h.c).length/Math.max(1,hist.length)};
}
/* ---------- silhueta (segmentação) ---------- */
function cbSeg(v){
  let r;try{r=MPV.task.seg.segmentForVideo(v,mpTs());}catch(e){return;}
  try{const M=r.confidenceMasks&&r.confidenceMasks[0];if(M){const w=M.width,h=M.height,a=M.getAsFloat32Array().slice();CB.seg={w,h,a,t:performance.now(),fn:(nx,ny)=>a[Math.min(h-1,(ny*h)|0)*w+Math.min(w-1,(nx*w)|0)]>.5};}}
  finally{try{r.close();}catch(e){}}
}
/* ---------- objetos: obstáculos e mais gente ---------- */
const CB_OBST=new Set(['chair','bench','couch','bed','dining table','potted plant','bottle','cup','tv','laptop','backpack','suitcase','dog','cat','bicycle','sports ball','handbag','vase','toilet']);
function cbObjects(v,vw,vh){
  let r;try{r=MPV.task.obj.detectForVideo(v,mpTs());}catch(e){return;}
  const D=(r&&r.detections||[]).map(d=>({n:d.categories[0].categoryName,s:d.categories[0].score,b:d.boundingBox}));CB.objs=D;
  const people=D.filter(d=>d.n==='person').length,exp=cfg.cb.cam==='tripe'?2:1;
  if(people>exp)cbCue('gente','Tem mais alguém na área.',6,{cd:20000});
  for(const d of D){if(!CB_OBST.has(d.n))continue;const b=d.b;const bottom=(b.originY+b.height)/vh,cx=(b.originX+b.width/2)/vw;
    if(bottom>.62&&b.width*b.height/(vw*vh)>.015)cbCue('obj:'+d.n,`Cuidado: ${ptObj(d.n)} ${cx<.35?'à esquerda':cx>.65?'à direita':'na frente'}.`,6,{cd:25000});}
}

/* ======================================================= sons (opcional): impacto, gongo, respiração */
const CB_SND={impacto:/slap|smack|whack|thwack|thump|thud|punch|knock|bang|clap/i,gongo:/bell|gong|ding|chime/i,respira:/breath|gasp|pant|wheeze|sigh/i,grito:/grunt|shout|yell|groan/i};
async function cbAudioStart(){
  if(CB.audio)return;try{await mpAudio();}catch(e){CB.audioErr='não carregou';return;}
  let st;try{st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});}catch(e){CB.audioErr='sem microfone';return;}
  const ac=new (window.AudioContext||window.webkitAudioContext)();const src=ac.createMediaStreamSource(st);const sp=ac.createScriptProcessor(4096,1,1);const N=Math.round(ac.sampleRate*.975);const buf=new Float32Array(N);let w=0,last=0;
  sp.onaudioprocess=e=>{const d=e.inputBuffer.getChannelData(0);for(let i=0;i<d.length;i++){buf[w]=d[i];w=(w+1)%N;}const now=performance.now();if(now-last<500||!CB.on||state==='listening')return;last=now;
    const lin=new Float32Array(N);lin.set(buf.subarray(w));lin.set(buf.subarray(0,w),N-w);
    try{const r=MPV.audio.classify(lin,ac.sampleRate);const C=r&&r[0]&&r[0].classifications&&r[0].classifications[0]&&r[0].classifications[0].categories||[];
      for(const c of C){for(const k in CB_SND)if(CB_SND[k].test(c.categoryName)&&c.score>.25)cbHeard(k,now);}}catch(err){}};
  src.connect(sp);sp.connect(ac.destination);CB.audio={st,ac,sp};
}
function cbAudioStop(){const a=CB.audio;CB.audio=null;if(!a)return;try{a.sp.disconnect();a.st.getTracks().forEach(t=>t.stop());a.ac.close();}catch(e){}}
function cbHeard(k,now){
  CB.heard.push({k,t:now});CB.heard=CB.heard.filter(h=>now-h.t<5000);
  if(k==='impacto'){const e=CB.ev.slice().reverse().find(x=>now-x.t<400&&x.type!=='finta');if(e&&!e.landed){e.landed=true;if(CB.rs&&CB.round.st==='round')CB.rs[e.who].acertos++;}if(CB.rs&&CB.round.st==='round')CB.rs.impactos++;}
  if(k==='gongo'&&cfg.cb.auto&&now-(CB.gongT||0)>8000){CB.gongT=now;if(CB.round.st==='parado'||CB.round.st==='descanso')cbRoundStart();}
  if(k==='respira'&&CB.rs&&CB.round.st==='round')CB.rs.respira++;
}
/* microfone livre quando o Gênesis vai ouvir você */
const _setState24=setState;setState=function(s){if(s==='listening'&&CB.audio){cbAudioStop();CB.audioPaused=true;}else if(s==='idle'&&CB.audioPaused&&CB.on){CB.audioPaused=false;setTimeout(()=>{if(CB.on&&cfg.cb.audio&&cbProf().audio&&state!=='listening')cbAudioStart();},1200);}return _setState24(s);};

/* ======================================================= rounds */
function cbNewStats(){const z=()=>({n:0,tipos:{},vmax:0,vsum:0,fintas:0,acertos:0,guarda:[0,0,0],alcance:0,frames:0,dist:0,base:{ortodoxa:0,canhota:0},peso:0,avanco:0});
  return {op:z(),me:z(),t0:Date.now(),impactos:0,respira:0,hr:[],cansaco:0,quarter:[]};}
function cbStatsFrame(t,now){const st=CB.rs;if(!st||CB.round.st!=='round')return;const S=st[t.role==='me'?'me':'op'];S.frames++;S.guarda[0]+=t.guard.L;S.guarda[1]+=t.guard.R;S.dist+=t.dist;S.base[t.stance]++;S.peso+=t.wf;
  if(t.role==='op'&&t.dist<t.reach)S.alcance++;if(t.vDistS<-.4)S.avanco++;}
function cbBell(n=3){try{const a=actx();if(!a)return;for(let i=0;i<n;i++){const t0=a.currentTime+i*.38;for(const [f,g] of [[523,.25],[1046,.12],[1569,.08],[2092,.05]]){const o=a.createOscillator(),v=a.createGain();o.frequency.value=f*1.003;o.connect(v);v.connect(a.destination);v.gain.setValueAtTime(.0001,t0);v.gain.exponentialRampToValueAtTime(g,t0+.01);v.gain.exponentialRampToValueAtTime(.0001,t0+1.4);o.start(t0);o.stop(t0+1.5);}}}catch(e){}}
function cbRoundStart(){
  const R=CB.round;if(R.st==='round')return `O round ${R.n} já está rolando.`;
  if(R.st==='pausa')R.end=performance.now()+R.left;
  else{if(R.st==='parado'&&cfg.cb.rounds&&R.n>=cfg.cb.rounds)R.n=0;R.n=(R.n||0)+1;CB.rs=cbNewStats();R.end=performance.now()+cfg.cb.dur*1000;}
  R.st='round';R.said10=false;cbBell(1);try{navigator.vibrate&&navigator.vibrate([200,100,200]);}catch(e){}
  if(typeof WATCH!=='undefined')WATCH.roundStart=WATCH.hr||0;
  return `Round ${R.n}${cfg.cb.rounds?` de ${cfg.cb.rounds}`:''}! Valendo.`;
}
function cbRoundPause(){const R=CB.round;if(R.st!=='round')return `Não há round rolando, ${U()}.`;R.left=Math.max(0,R.end-performance.now());R.st='pausa';return `Round pausado. Diga “continuar o round”.`;}
function cbRoundEnd(quiet){
  const R=CB.round;if(R.st!=='round'&&R.st!=='pausa'){if(R.st==='descanso'&&quiet)R.st='parado';return `Não há round rolando, ${U()}.`;}
  cbComboClose();const st=CB.rs;st.dur=Math.round((Date.now()-st.t0)/1000);st.n=R.n;st.padroes=cbPattList().slice(0,4);st.cansaco=cbFatigue();
  if(typeof WATCH!=='undefined'&&WATCH.hist.length){const H=WATCH.hist.filter(h=>h.t>=st.t0).map(h=>h.hr);if(H.length){st.hrMed=Math.round(H.reduce((a,b)=>a+b,0)/H.length);st.hrMax=Math.max(...H);}WATCH.roundEnd={t:Date.now(),hr:WATCH.hr||0};}
  CB.rounds.push(st);CB.session&&CB.session.rounds.push(cbRoundCompact(st));
  cbBell(3);const last=cfg.cb.rounds&&R.n>=cfg.cb.rounds;
  if(quiet){R.st='parado';return '';}
  const txt=cbRoundText(st);
  if(last){R.st='parado';cbSessionSave();setTimeout(()=>cbGroqSummary(st,true),300);return `Fim do treino! ${txt}`;}
  R.st='descanso';R.restEnd=performance.now()+cfg.cb.descanso*1000;setTimeout(()=>cbGroqSummary(st,false),300);
  return `Fim do round ${R.n}. ${txt} Descanso de ${cfg.cb.descanso} segundos.`;
}
function cbRoundTick(now){
  const R=CB.round;
  if(R.st==='round'){const left=R.end-now;R.left=left;if(left<=10500&&!R.said10){R.said10=true;beep(2);cbSay('Dez segundos!',9,true);}
    if(left<=0){const t=cbRoundEnd(false);cbSay(t,10,true);}}
  else if(R.st==='descanso'){const left=R.restEnd-now;R.left=left;
    if(typeof WATCH!=='undefined'&&WATCH.roundEnd&&!WATCH.recSaid&&Date.now()-WATCH.roundEnd.t>60000&&WATCH.hr){WATCH.recSaid=true;const d=WATCH.roundEnd.hr-WATCH.hr;if(CB.rounds.length)CB.rounds[CB.rounds.length-1].recup=d;cbCue('recup',`Recuperação: seu coração caiu ${d} batidas em 1 minuto.`,5,{cd:30000});}
    if(left<=10500&&!R.said10r){R.said10r=true;cbSay('Dez segundos para o próximo round.',8,true);}
    if(left<=0){R.said10r=false;if(typeof WATCH!=='undefined')WATCH.recSaid=false;if(cfg.cb.auto){cbSay(cbRoundStart(),10,true);}else{R.st='parado';cbSay('Descanso acabou. Diga “começar o round”.',8,true);}}}
}
function cbRoundCompact(st){return {n:st.n,dur:st.dur,op:cbSide(st.op),me:st.me.frames?cbSide(st.me):null,impactos:st.impactos,padroes:st.padroes,cansaco:st.cansaco,hrMed:st.hrMed||0,hrMax:st.hrMax||0,recup:st.recup||0};}
function cbSide(S){const f=Math.max(1,S.frames);return {golpes:S.n,tipos:S.tipos,porMin:Math.round(S.n/Math.max(.2,(Date.now()-CB.rs.t0)/60000)*10)/10,vmax:Math.round(S.vmax*10)/10,vmed:S.n?Math.round(S.vsum/S.n*10)/10:0,fintas:S.fintas,acertos:S.acertos,
  guardaE:Math.round(S.guarda[0]/f),guardaD:Math.round(S.guarda[1]/f),noAlcance:Math.round(S.alcance/f*100),dist:Math.round(S.dist/f*10)/10,base:S.base.canhota>S.base.ortodoxa?'canhota':'ortodoxa',pesoFrente:Math.round(S.peso/f*100)};}
const cbNum=x=>String(x).replace('.',',');
function cbRoundText(st){
  const o=cbSide(st.op);const tipos=Object.entries(o.tipos).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,n])=>`${n} ${n>1?CB_PLUR[k]||k:CB_NOME[k]||k}`).join(', ');
  let t=o.golpes?`Ele lançou ${o.golpes} golpes${tipos?` (${tipos})`:''}, ${cbNum(o.porMin)} por minuto, o mais rápido a ${cbNum(o.vmax)} metros por segundo.`:'Não contei golpes dele.';
  t+=` Guarda média: esquerda ${o.guardaE}%, direita ${o.guardaD}%. Você ficou no alcance dele ${o.noAlcance}% do tempo.`;
  if(st.padroes&&st.padroes.length)t+=` Padrão: ${st.padroes[0]}.`;
  if(st.cansaco>.55)t+=' Ele terminou cansado.';if(st.hrMax)t+=` Seu coração: média ${st.hrMed}, máximo ${st.hrMax}.`;
  return t;
}
async function cbGroqSummary(st,end){
  if(!hasGroq()||!navigator.onLine||!CB.on&&!end)return;
  try{const t=await groqCall([{role:'system',content:'Você é um treinador de luta experiente analisando um TREINO COMBINADO (sparring entre parceiros). Português do Brasil, no máximo 3 frases curtas e práticas: o que o parceiro faz de previsível, onde ele abre a guarda e o que treinar no próximo round. Nada de incentivar violência fora do treino. Use só os números recebidos.'},
      {role:'user',content:JSON.stringify(cbRoundCompact(st))}],{max:180,temp:.4,ms:20000});
    const s=String(t||'').trim();if(s&&CB.on){CB.lastTip=s;cbSay(s,4,cfg.cb.resumoVoz!==false);addMsg('assistant',s,'treinador · combate');}}catch(e){}
}
function cbFatigue(){
  const st=CB.rs;if(!st)return 0;let f=0,n=0;const op=CB.tracks.find(t=>t.role==='op');
  const ev=CB.ev.filter(e=>e.who==='op'&&e.type!=='finta'&&e.t>performance.now()-(Date.now()-st.t0));
  if(ev.length>=8){const h=Math.floor(ev.length/2);const v1=ev.slice(0,h).reduce((a,e)=>a+e.speed,0)/h,v2=ev.slice(h).reduce((a,e)=>a+e.speed,0)/(ev.length-h);f+=Math.max(0,Math.min(1,(v1-v2)/v1*4));n++;}
  if(op&&op.gh.length){const g=(op.guard.L+op.guard.R)/2;f+=Math.max(0,Math.min(1,(70-g)/50));n++;}
  if(CB.face){f+=Math.min(1,CB.face.perclos*3+(CB.face.jaw>.35?.4:0));n++;}
  if(st.respira>3){f+=Math.min(1,st.respira/12);n++;}
  return n?f/n:0;
}

/* ======================================================= padrões e previsão */
function cbPattList(){return [...CB.patt].filter(([k,n])=>k.startsWith('op:')&&n>=3).sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).map(([k,n])=>`${k.slice(3)} (${n} vezes)`)
  .concat([...CB_PC].filter(([k,r])=>r.n>=3&&r.h/r.n>=.6).map(([k,r])=>`${k} (${r.h} de ${r.n})`));}
function cbPatterns(now){
  if(CB.combo&&now-CB.combo.t>1500&&CB.ev.length&&now-CB.ev[CB.ev.length-1].t>1250)cbComboClose();
  /* previsão: depois do último golpe do combo atual, qual vem? */
  CB.pred=null;const c=CB.combo;
  if(c&&c.who==='op'){const m=CB.bi.get('op:'+c.L[c.L.length-1]);if(m){let tot=0,best=null;for(const [k,n] of m){tot+=n;if(!best||n>best[1])best=[k,n];}const fin=CB.bi.get('op:fim:'+c.L[c.L.length-1])||0;tot+=fin;
    if(best&&best[1]>=3&&best[1]/tot>=.4)CB.pred={type:best[0],p:best[1]/tot};}}
  /* padrões novos viram dica (uma vez cada) */
  for(const [k,n] of CB.patt){if(!k.startsWith('op:')||n<3||CB.pattSaid.has(k)||k.split(',').length<2)continue;CB.pattSaid.add(k);cbCue('padrao',`Padrão: ele repete ${k.slice(3)}.`,5,{cd:15000});break;}
  for(const [k,r] of CB_PC){if(r.n>=3&&r.h/r.n>=.6&&!CB.pattSaid.has(k)){CB.pattSaid.add(k);cbCue('padrao2',`Padrão: ele ${k}.`,5,{cd:15000});}}
  /* baixa a guarda depois de chutar */
  const op=CB.tracks.find(t=>t.role==='op');if(op&&op.kickT&&now-op.kickT>800&&now-op.kickT<900){cbPattCount('baixa a guarda depois de chutar',Math.min(...op.gh.filter(g=>g.t>op.kickT).map(g=>Math.min(g.L,g.R)),100)<40);op.kickT=0;}
}

/* ======================================================= dicas (voz, vibração e HUD) */
function cbCue(key,text,prio,o={}){
  const now=performance.now();const cd=o.cd||6000;if(now-(CB.cd[key]||-1e9)<cd)return;CB.cd[key]=now;
  CB.cues.push({key,text,prio,t:now,vib:o.vib});CB.cues.sort((a,b)=>b.prio-a.prio);if(CB.cues.length>6)CB.cues.length=6;
}
function cbSay(text,prio=5,force){
  CB.cue={text,t:performance.now(),prio};if(!cfg.cb.voz&&!force)return;
  if(state==='speaking'){if(prio>=9)stopSpeaking();else if(!force)return;}
  CB.lastSay=performance.now();speak(text);
}
function cbCoach(now){
  const op=CB.tracks.find(t=>t.role==='op'),me=CB.tracks.find(t=>t.role==='me');
  if(op&&CB.round.st!=='descanso'){
    /* golpe vindo: início visto pelo fluxo, ou armando */
    if(CB.onset&&now-CB.onset.t<120){const leg=/A$/.test(CB.onset.limb);cbCue('vindo',leg?'Chute vindo!':'Golpe vindo!',10,{cd:1500,vib:[60,40,60]});CB.onset=null;}
    else if(op.arm&&now-op.arm.t<150&&op.st!=='golpe'){cbCue('arma',op.arm.what==='chute'?'Chute vindo!':'Ele está armando o direto.',9,{cd:2200,vib:[60,40,60]});}
    /* guarda baixa: a mão dele do lado X (do seu ponto de vista fica do outro lado) */
    for(const [s,nome] of [['L','esquerda'],['R','direita']]){const g=op.guard[s];const g0=op.gh.find(x=>now-x.t<450);if(g<35&&g0&&g0[s]<40){const lead=s===op.lead;cbCue('guarda'+s,`Mão ${nome} dele baixa: ${lead?'abre para o seu cruzado':'abre para o seu jab'}.`,7,{cd:5000,vib:[30]});}}
    /* olhar */
    if(CB.face&&now-CB.face.t<300){if(CB.face.gaze==='baixo')cbCue('olhar','Ele olhou para baixo: cuidado com o chute.',6,{cd:7000});if(CB.face.closed&&op.st==='golpe')cbCue('olhos','Ele fecha os olhos quando ataca.',5,{cd:15000});}
    /* distância e alcance */
    const inR=op.dist<op.reach;
    if(inR&&op.st!=='golpe'&&now-(op.inT||0)>1600&&op.inT)cbCue('alcance',`Você está no alcance dele, ${cbNum(op.dist.toFixed(1))} metro${op.dist>=2?'s':''}. Ataque ou saia.`,6,{cd:7000,vib:[15,30,15]});
    if(inR){if(!op.inT)op.inT=now;}else op.inT=0;
    if(op.dist>op.reach+1.2&&CB.round.st==='round')cbCue('longe','Longe demais: feche a distância.',4,{cd:12000});
    if(op.vDistS<-.9)cbCue('avanca','Ele está avançando.',6,{cd:5000});
    /* base e peso */
    if(op.wf<.3)cbCue('peso','Peso na perna de trás: o chute de trás dele fica lento.',4,{cd:15000});
    if(op.square&&op.st==='guarda')cbCue('quadrado','Ele está de frente, sem base: a linha do meio está aberta.',4,{cd:15000});
    /* mão aberta perto de você: vai agarrar */
    if(CB.handInfo&&now-CB.handInfo.t<400&&op.dist<1&&((CB.handInfo.L||{}).aberta||(CB.handInfo.R||{}).aberta))cbCue('agarrar','Mão aberta: ele pode tentar agarrar.',5,{cd:8000});
    /* cansaço */
    if(CB.round.st==='round'&&CB.frame%30===0){const f=cbFatigue();if(f>.62)cbCue('cansado','Ele está cansando: pressione.',5,{cd:25000});}
  }
  if(me){for(const [s,nome] of [['L','esquerda'],['R','direita']])if(me.guard[s]<35)cbCue('minha'+s,`Sua guarda ${nome} caiu.`,7,{cd:5000,vib:[30]});}
  /* coração (relógio) */
  if(typeof WATCH!=='undefined'&&WATCH.hr&&WATCH.zone()>=5&&CB.round.st==='round')cbCue('fc',`Seu coração está a ${WATCH.hr}: respire.`,6,{cd:30000,vib:[100]});
  /* entrega a dica mais importante */
  const c=CB.cues.shift();CB.cues=CB.cues.filter(x=>now-x.t<(x.prio>=8?800:3000));
  if(c&&now-c.t<(c.prio>=8?800:3000)&&(c.prio>=9||now-CB.lastSay>1500)){if(cfg.cb.vib&&c.vib){try{navigator.vibrate&&navigator.vibrate(c.vib);}catch(e){}}cbSay(c.text,c.prio);}
}

/* ======================================================= replay em câmera lenta */
function cbReplayPush(v,now){
  if(!window.createImageBitmap||CB.repOn)return;const vw=v.videoWidth,vh=v.videoHeight,s=320/Math.max(vw,vh);
  const op=CB.tracks.find(t=>t.role==='op'&&t.seen===CB.tracks.reduce((a,x)=>Math.max(a,x.seen),0));
  createImageBitmap(v,{resizeWidth:Math.round(vw*s),resizeHeight:Math.round(vh*s)}).then(b=>{CB.replay.push({t:now,b,s,P:op?op.img.map(p=>({x:p.x*s,y:p.y*s,v:p.v})):null,sp:op?Math.max(...Object.values(op.sp)):0});
    while(CB.replay.length&&now-CB.replay[0].t>4500){const o=CB.replay.shift();try{o.b.close();}catch(e){}}}).catch(()=>{});
}
async function cbReplay(){
  if(CB.replay.length<8)return `Ainda não tenho imagens para o replay, ${U()}.`;
  const e=CB.ev.slice().reverse().find(x=>x.who==='op'&&x.type!=='finta');const t1=e?e.t+600:CB.replay[CB.replay.length-1].t,t0=t1-(e?1600:3000);
  const F=CB.replay.filter(f=>f.t>=t0&&f.t<=t1);if(F.length<4)return `O último golpe já saiu do replay, ${U()}.`;
  let p=$('#cbrp');if(!p){p=document.createElement('div');p.id='cbrp';p.innerHTML='<canvas></canvas>';document.body.appendChild(p);p.onclick=()=>{p.hidden=true;CB.repOn=false;};}
  const c=p.querySelector('canvas');c.width=F[0].b.width;c.height=F[0].b.height;const x=c.getContext('2d');p.hidden=false;CB.repOn=true;
  for(let loop=0;loop<2&&CB.repOn;loop++)for(let i=0;i<F.length&&CB.repOn;i++){const f=F[i];x.drawImage(f.b,0,0);
    if(f.P){x.strokeStyle='rgba(127,243,255,.9)';x.lineWidth=2;x.beginPath();for(const [a,b] of BONES){if(f.P[a].v<.4||f.P[b].v<.4)continue;x.moveTo(f.P[a].x,f.P[a].y);x.lineTo(f.P[b].x,f.P[b].y);}x.stroke();}
    x.fillStyle='rgba(0,0,0,.6)';x.fillRect(0,0,c.width,22);x.fillStyle='#ffe08a';x.font='600 13px Inter,sans-serif';
    x.fillText(`REPLAY 0,25×${e?` · ${CB_NOME[e.type]} ${cbNum(e.speed.toFixed(1))} m/s`:''} · ${cbNum((f.sp||0).toFixed(1))} m/s`,8,15);
    await pause(Math.max(40,(F[Math.min(F.length-1,i+1)].t-f.t)*4));}
  p.hidden=true;CB.repOn=false;
  return e?`Replay do último golpe: ${CB_NOME[e.type]} a ${cbNum(e.speed.toFixed(1))} metros por segundo.`:'Replay dos últimos 3 segundos.';
}

/* ======================================================= HUD do combate */
/* camada presa à imagem (esqueleto, rastros, alvos, alcance, olhar, silhueta, mapa de movimento) */
function cbDrawReg(vw,vh,now){
  const c=CB.reg;if(!c)return;const s=Math.min(1,960/Math.max(vw,vh));const W=Math.round(vw*s),H=Math.round(vh*s);if(c.width!==W||c.height!==H){c.width=W;c.height=H;}
  c.style.transform=HUD.facing==='user'?'scaleX(-1)':'';
  const x=c.getContext('2d');x.clearRect(0,0,W,H);x.lineCap='round';x.lineJoin='round';
  if(cfg.cb.fluxo!==false&&cfg.cb.mapa)flowHeat(x,W,H,.45);
  if(CB.seg&&cfg.cb.silhueta&&now-CB.seg.t<500)cbDrawSil(x,W,H);
  const pts28=!!cfg.cb.pontos,ana28=cfg.cb.analise!==false&&typeof cb28Ana==='function';
  for(const t of CB.tracks){if(now-t.seen>300)continue;if(t.valid===false&&!pts28)continue;const P=t.img.map(p=>({x:p.x*s,y:p.y*s,v:p.v}));const op=t.role==='op';const col=op?'127,243,255':t.role==='me'?'255,200,90':'170,170,190';
    /* v28: pontos, ossos e rastros só quando pedidos ("mostrar os pontos") */
    if(pts28){
    /* rastros dos punhos e pés */
    for(const k in t.trail){const tr=t.trail[k];for(let i=1;i<tr.length;i++){const a=1-(now-tr[i].t)/500;if(a<=0)continue;x.strokeStyle=`rgba(${tr[i].s>2.5?'255,110,90':col},${(a*.8).toFixed(2)})`;x.lineWidth=2+a*5*Math.min(1,tr[i].s/6);x.beginPath();x.moveTo(tr[i-1].x*s,tr[i-1].y*s);x.lineTo(tr[i].x*s,tr[i].y*s);x.stroke();}}
    x.shadowColor=`rgb(${col})`;x.shadowBlur=10;x.strokeStyle=`rgba(${col},.9)`;x.lineWidth=3;x.beginPath();for(const [a,b] of BONES){if(P[a].v<.4||P[b].v<.4)continue;x.moveTo(P[a].x,P[a].y);x.lineTo(P[b].x,P[b].y);}x.stroke();x.shadowBlur=0;
    x.fillStyle='#fff';for(const i of [0,11,12,13,14,15,16,23,24,25,26,27,28])if(P[i].v>.4){x.beginPath();x.arc(P[i].x,P[i].y,i===15||i===16||i===27||i===28?4.5:3,0,7);x.fill();}
    }
    /* golpe agora: explosão no membro */
    const e=CB.ev.slice().reverse().find(z=>z.id===t.id&&now-z.t<600);
    if(e){const j=e.limb==='LW'?15:e.limb==='RW'?16:e.limb==='LA'?27:e.limb==='RA'?28:e.limb==='KL'?25:26;const p=P[j];const a=1-(now-e.t)/600;
      x.strokeStyle=`rgba(255,90,80,${a})`;x.lineWidth=3;x.beginPath();x.arc(p.x,p.y,14+(1-a)*30,0,7);x.stroke();x.fillStyle=`rgba(255,230,200,${a})`;x.font='700 15px Orbitron,Inter,sans-serif';x.textAlign='center';
      x.fillText(`${(CB_NOME[e.type]||e.type).toUpperCase()} ${cbNum(e.speed.toFixed(1))} m/s`,p.x,p.y-22-(1-a)*14);x.textAlign='left';}
    if(op){
      /* alvos abertos: guarda baixa → cabeça do lado aberto */
      const head=P[0];for(const [s,w] of [['L',11],['R',12]])if(t.guard[s]<40&&head.v>.4){const sx=P[w].x*.35+head.x*.65,sy=head.y;x.strokeStyle='rgba(255,80,80,.95)';x.lineWidth=2;x.beginPath();x.arc(sx,sy,12,0,7);x.moveTo(sx-18,sy);x.lineTo(sx-6,sy);x.moveTo(sx+6,sy);x.lineTo(sx+18,sy);x.moveTo(sx,sy-18);x.lineTo(sx,sy-6);x.moveTo(sx,sy+6);x.lineTo(sx,sy+18);x.stroke();}
      if(ana28){cb28Ana(x,P,t,s,W,H,now);continue;}
      /* anel de alcance no chão, aos pés dele */
      const fl=P[29],fr=P[30];if(fl.v>.3&&fr.v>.3){const fx=(fl.x+fr.x)/2,fy=(fl.y+fr.y)/2,rw=Math.max(30,t.reach/Math.max(1e-3,t.mpp)*s*.9);const inR=t.dist<t.reach;
        x.strokeStyle=inR?'rgba(255,80,80,.8)':'rgba(127,243,255,.55)';x.lineWidth=2;x.setLineDash([8,6]);x.beginPath();x.ellipse(fx,fy,rw,rw*.22,0,0,7);x.stroke();x.setLineDash([]);}
      /* olhar */
      if(CB.face&&now-CB.face.t<500&&head.v>.4){const d={baixo:[0,1],cima:[0,-1],'sua direita':[1,0],'sua esquerda':[-1,0],'você':[0,0]}[CB.face.gaze]||[0,0];if(d[0]||d[1]){x.strokeStyle='rgba(255,224,138,.9)';x.lineWidth=2;x.beginPath();x.moveTo(head.x,head.y);x.lineTo(head.x+d[0]*50,head.y+d[1]*50);x.stroke();}
        if(CB.face.closed){x.fillStyle='rgba(255,224,138,.95)';x.font='600 12px Inter,sans-serif';x.fillText('OLHOS FECHADOS',head.x+16,head.y-14);}}
      /* caixa com número e distância */
      x.strokeStyle='rgba(127,243,255,.35)';x.lineWidth=1;const b=t.box;x.strokeRect(b.x*s,b.y*s,b.w*s,b.h*s);
      x.fillStyle='rgba(4,20,36,.8)';x.fillRect(b.x*s,b.y*s-20,150,18);x.fillStyle='#dff8ff';x.font='600 12px Inter,sans-serif';x.fillText(`#${t.id} · ${cbNum(t.dist.toFixed(1))} m${CB.depth?' (ARCore)':''} · ${t.st.toUpperCase()}`,b.x*s+5,b.y*s-6);
    }
  }
  /* obstáculos */
  for(const d of CB.objs||[]){if(!CB_OBST.has(d.n))continue;const b=d.b;x.strokeStyle='rgba(255,184,107,.8)';x.lineWidth=2;x.strokeRect(b.originX*s,b.originY*s,b.width*s,b.height*s);x.fillStyle='#ffb86b';x.font='600 11px Inter,sans-serif';x.fillText(ptObj(d.n),b.originX*s+4,b.originY*s+13);}
}
function cbDrawSil(x,W,H){const S=CB.seg;const c=CB.silc||(CB.silc=document.createElement('canvas'));if(c.width!==S.w){c.width=S.w;c.height=S.h;}const y=c.getContext('2d');const im=y.createImageData(S.w,S.h);const a=S.a,w=S.w;
  for(let j=1;j<S.h-1;j++)for(let i=1;i<w-1;i++){const k=j*w+i;const inn=a[k]>.5;if(inn&&(a[k-1]<=.5||a[k+1]<=.5||a[k-w]<=.5||a[k+w]<=.5)){im.data[k*4]=127;im.data[k*4+1]=243;im.data[k*4+2]=255;im.data[k*4+3]=230;}else if(inn){im.data[k*4+2]=255;im.data[k*4+1]=200;im.data[k*4+3]=26;}}
  y.putImageData(im,0,0);x.imageSmoothingEnabled=true;x.drawImage(c,0,0,W,H);}
/* camada de informações (painéis) — também usada no óculos */
function cbDrawInfo(now){const c=CB.info;if(!c||c.hidden)return;const d=Math.min(2,devicePixelRatio||1),W=innerWidth,H=innerHeight;if(c.width!==Math.round(W*d)||c.height!==Math.round(H*d)){c.width=Math.round(W*d);c.height=Math.round(H*d);}
  const x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);cbInfoPaint(x,W,H,now,false);}
const cbMMSS=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
function cbInfoPaint(x,W,H,now,vr){
  const op=CB.tracks.find(t=>t.role==='op'&&now-t.seen<600),me=CB.tracks.find(t=>t.role==='me'&&now-t.seen<600);const R=CB.round;
  const u=Math.min(W,H)/(vr?26:30),F=(w,s)=>`${w} ${Math.round(u*s)}px Inter,system-ui,sans-serif`;const pad=vr?W*.17:u*.8;
  const panel=(px,py,pw,ph)=>{x.fillStyle='rgba(4,16,30,.62)';x.strokeStyle='rgba(110,240,255,.35)';x.lineWidth=1;x.beginPath();x.roundRect?x.roundRect(px,py,pw,ph,u*.5):x.rect(px,py,pw,ph);x.fill();x.stroke();};
  const bar=(px,py,pw,v,col)=>{x.fillStyle='rgba(255,255,255,.12)';x.fillRect(px,py,pw,u*.35);x.fillStyle=col;x.fillRect(px,py,pw*Math.max(0,Math.min(1,v)),u*.35);x.fillStyle='#dff8ff';};
  x.textBaseline='alphabetic';x.shadowColor='#000';x.shadowBlur=vr?4:0;
  /* topo: relógio do round */
  const top=vr?H*.13:u*2.2;x.textAlign='center';
  const tm=R.st==='round'||R.st==='pausa'?cbMMSS(R.left):R.st==='descanso'?cbMMSS(R.left):'--:--';
  x.fillStyle=R.st==='round'?(R.left<10500?'#ff6b6b':'#fff'):R.st==='descanso'?'#8dffb8':'#9fb';x.font=`700 ${Math.round(u*(vr?2.2:2.4))}px Orbitron,Inter,sans-serif`;x.fillText(tm,W/2,top+u*1.6);
  x.font=F('600',.75);x.fillStyle='#7ff3ff';x.fillText(R.st==='parado'?'MODO DE COMBATE · DIGA “COMEÇAR O ROUND”':`${R.st==='descanso'?'DESCANSO':R.st==='pausa'?'PAUSA':'ROUND'} ${R.n}${cfg.cb.rounds?'/'+cfg.cb.rounds:''}`,W/2,top+u*2.5);
  /* dica do momento */
  if(CB.cue&&now-CB.cue.t<1800){x.font=F('700',vr?1:1.05);const tw=x.measureText(CB.cue.text).width+u*1.4;const cy=vr?H*.5:H*.42;x.fillStyle=CB.cue.prio>=9?'rgba(120,10,20,.82)':'rgba(10,40,60,.82)';x.fillRect(W/2-tw/2,cy-u*1.2,tw,u*1.7);x.fillStyle=CB.cue.prio>=9?'#ffd0d0':'#e9fdff';x.fillText(CB.cue.text,W/2,cy);}
  x.textAlign='left';
  const colW=vr?W*.3:Math.min(W*.42,u*11);
  /* esquerda: guarda, base, peso, distância */
  if(op){let py=vr?H*.3:top+u*3.6;const px=pad;panel(px,py,colW,u*(vr?7.6:8.6));py+=u*1.1;const ix=px+u*.5,iw=colW-u;
    x.fillStyle='#7ff3ff';x.font=F('700',.62);x.fillText(`PARCEIRO #${op.id} · ${op.st.toUpperCase()}`,ix,py);py+=u*.9;
    x.font=F('500',.62);x.fillStyle='#dff8ff';x.fillText(`Guarda E ${Math.round(op.guard.L)}%`,ix,py);bar(ix+iw*.48,py-u*.32,iw*.52,op.guard.L/100,op.guard.L<40?'#ff6b6b':'#5fe39a');py+=u*.8;
    x.fillText(`Guarda D ${Math.round(op.guard.R)}%`,ix,py);bar(ix+iw*.48,py-u*.32,iw*.52,op.guard.R/100,op.guard.R<40?'#ff6b6b':'#5fe39a');py+=u*.8;
    x.fillText(`Base ${op.square?'quadrada':op.stance} · peso ${Math.round((op.wf||.5)*100)}% frente`,ix,py);py+=u*.8;bar(ix,py-u*.32,iw,op.wf||.5,'#ffd166');py+=u*.6;
    const inR=op.dist<op.reach;x.fillStyle=inR?'#ff8a8a':'#dff8ff';x.font=F('700',.8);x.fillText(`${cbNum(op.dist.toFixed(1))} m${inR?' · NO ALCANCE':''}`,ix,py+u*.2);py+=u*.9;
    x.font=F('500',.58);x.fillStyle='#bfe';x.fillText(`Alcance dele ${cbNum(op.reach.toFixed(1))} m · ${CB.depth?'ARCore':'estimado'}`,ix,py);py+=u*.75;
    const mv=op.vDistS<-.4?'avançando':op.vDistS>.4?'recuando':Math.abs(op.latS)>.5?(op.latS>0?'circulando p/ sua direita':'circulando p/ sua esquerda'):'parado';x.fillText(`Movimento: ${mv}${FLOW.div>.3?' (cresce)':FLOW.div<-.3?' (encolhe)':''}`,ix,py);
  }else{x.fillStyle='rgba(255,224,138,.95)';x.font=F('600',.8);x.fillText('Procurando o parceiro na câmera…',pad,vr?H*.32:top+u*4.4);}
  /* direita: golpes */
  const rx=W-pad-colW;let ry=vr?H*.3:top+u*3.6;panel(rx,ry,colW,u*(vr?7.6:8.6));ry+=u*1.1;const rix=rx+u*.5;
  const st=CB.rs&&CB.rs.op;x.fillStyle='#7ff3ff';x.font=F('700',.62);x.fillText(`GOLPES DELE ${st?st.n:0}${st&&st.fintas?` · ${st.fintas} fintas`:''}`,rix,ry);ry+=u*.9;
  x.font=F('500',.62);const evs=CB.ev.filter(e=>e.who==='op').slice(-4).reverse();for(const e of evs){const a=Math.max(.35,1-(now-e.t)/8000);x.fillStyle=`rgba(223,248,255,${a})`;x.fillText(`${CB_NOME[e.type]||e.type}${e.h&&e.type!=='finta'&&/frontal|circular/.test(e.type)?' '+e.h:''} · ${cbNum(e.speed.toFixed(1))} m/s${e.landed?' ✓':''}`,rix,ry);ry+=u*.75;}
  for(let i=evs.length;i<4;i++)ry+=u*.75;
  const pm=st&&CB.rs?st.n/Math.max(.2,(Date.now()-CB.rs.t0)/60000):0;x.fillStyle='#bfe';x.font=F('500',.58);x.fillText(`${cbNum(pm.toFixed(1))}/min · máx ${st?cbNum(st.vmax.toFixed(1)):0} m/s`,rix,ry);ry+=u*.8;
  if(CB.pred){x.fillStyle='#ffd166';x.font=F('700',.62);x.fillText(`PRÓXIMO: ${(CB_NOME[CB.pred.type]||CB.pred.type).toUpperCase()} ${Math.round(CB.pred.p*100)}%`,rix,ry);}
  else{const pl=cbPattList()[0];if(pl){x.fillStyle='#ffd166';x.font=F('600',.55);x.fillText(('PADRÃO: '+pl).slice(0,40),rix,ry);}}
  /* baixo: rosto, cansaço, coração, sistema */
  let by=vr?H*.8:H-u*4.6;x.font=F('500',.6);
  const parts=[];if(CB.face&&now-CB.face.t<1500)parts.push(`👁 ${CB.face.gaze}${CB.face.closed?' · olhos fechados':''}${CB.face.jaw>.35?' · boca aberta':''}`);
  const f=cbFatigue();if(CB.round.st==='round')parts.push(`Cansaço dele ${Math.round(f*100)}%`);
  if(CB.handInfo&&now-CB.handInfo.t<800){const h=CB.handInfo;if((h.L||{}).luva||(h.R||{}).luva)parts.push('luvas prováveis');}
  if(typeof WATCH!=='undefined'&&WATCH.hr)parts.push(`❤ ${WATCH.hr} · zona ${WATCH.zone()}${WATCH.hrv?' · VFC '+WATCH.hrv+' ms':''}`);
  if(me)parts.push(`Você: guarda ${Math.round((me.guard.L+me.guard.R)/2)}%`);
  x.fillStyle='#e9fdff';x.textAlign='center';x.fillText(parts.join('   ·   '),W/2,by);by+=u*.85;
  if(typeof WATCH!=='undefined'&&WATCH.hist.length>3&&!vr){const L=WATCH.hist.slice(-60),w=u*8,h=u*1.2,x0=W/2-w/2;const mn=Math.min(...L.map(q=>q.hr)),mx=Math.max(...L.map(q=>q.hr),mn+1);x.strokeStyle='#ff6b8a';x.lineWidth=1.5;x.beginPath();L.forEach((q,i)=>{const px=x0+i/(L.length-1)*w,py=by+h-(q.hr-mn)/(mx-mn)*h;i?x.lineTo(px,py):x.moveTo(px,py);});x.stroke();by+=h+u*.4;}
  x.font=F('500',.5);x.fillStyle='rgba(191,238,238,.75)';x.fillText(`perfil ${cbProf().nome} · ${CB.fps} fps · ${Math.round(CB.ms)} ms · ${typeof NV!=='undefined'&&NV.on?'nativo '+NV.camFps+' fps'+(NV.th>=2?' · quente':''):typeof ARC!=='undefined'&&ARC.on?'ARCore':'câmera'}${cfg.cb.fluxo!==false?` · fluxo ${FLOW.ms.toFixed(0)} ms`:''}${CB.audio?' · sons':''}${FLOW.gyroFast?' · cabeça girando':''}`,W/2,by);
  x.textAlign='left';x.shadowBlur=0;
}

/* ======================================================= histórico (banco do celular) */
function cbSessionSave(){
  const s=CB.session;if(!s||!s.rounds.length||s.saved===s.rounds.length)return;s.saved=s.rounds.length;
  const j=JSON.stringify({...s,tip:CB.lastTip||''});
  if(NATIVE&&typeof AurenNative.dbFightPut==='function'){try{AurenNative.dbFightPut(s.id,j);return;}catch(e){}}
  try{const L=JSON.parse(localStorage.getItem('auren_fights')||'[]').filter(x=>x.id!==s.id);L.push(JSON.parse(j));localStorage.setItem('auren_fights',JSON.stringify(L.slice(-40)));}catch(e){}
}
function cbSessions(n=20){
  if(NATIVE&&typeof AurenNative.dbFightList==='function'){try{return JSON.parse(AurenNative.dbFightList(n)).map(x=>typeof x==='string'?JSON.parse(x):x);}catch(e){}}
  try{return JSON.parse(localStorage.getItem('auren_fights')||'[]').slice(-n).reverse();}catch(e){return [];}
}
function cbHistText(n){
  const L=cbSessions(30);if(!L.length)return `Ainda não há treinos no histórico, ${U()}.`;
  let pick=L;const day=/\b(ontem|anteontem|hoje|dia \d)/.test(n)?parseDay(n):null;if(day){const k=day.toISOString().slice(0,10);pick=L.filter(s=>new Date(s.t).toISOString().slice(0,10)===k);if(!pick.length)return `Não há treino nesse dia, ${U()}.`;}
  const s=pick[0];const R=s.rounds||[];const g=R.reduce((a,r)=>a+(r.op?r.op.golpes:0),0),vm=Math.max(0,...R.map(r=>r.op?r.op.vmax:0));
  let t=`Treino de ${dayLabel(s.t)} às ${hourLabel(s.t)}: ${R.length} round${R.length>1?'s':''}, ${g} golpes do parceiro, o mais rápido a ${cbNum(vm)} metros por segundo.`;
  const hr=R.filter(r=>r.hrMax);if(hr.length)t+=` Seu coração chegou a ${Math.max(...hr.map(r=>r.hrMax))}.`;
  if(L.length>1&&!day){const p=L[1];const g2=(p.rounds||[]).reduce((a,r)=>a+(r.op?r.op.golpes:0),0);t+=` No treino anterior foram ${(p.rounds||[]).length} rounds e ${g2} golpes.`;}
  if(s.tip)t+=' Dica do treinador: '+s.tip;
  return t;
}

/* ======================================================= voz */
function cbParseHeight(n){const m=n.match(/\b(\d)[,.](\d{1,2})\b/)||n.match(/\b(\d) metros? e (\d{1,2})\b/);if(m){const v=+m[1]+(+m[2])/(m[2].length===1?10:100);return v>1.2&&v<2.3?v:0;}const c=n.match(/\b(1\d\d|2[0-2]\d) ?(cm|centimetros)?\b/);if(c){const v=+c[1]/100;return v>1.2&&v<2.3?v:0;}return 0;}
SKILLS.unshift({n:'combate',t:/\b(combate|luta|lutar|round|rounds|sparring|replay|camera lenta|parceiro|oponente|adversario|golpes?|treino de luta|tripe)\b/,run:async(m,raw,n)=>{
  const onW=/\b(modo (de )?combate|modo luta|treino de luta|sparring)\b/.test(n);
  if(onW&&/\b(deslig\w*|sai\w*|par\w*|fech\w*|encerr\w*|termin\w*|desativ\w*)\b/.test(n))return cbStop();
  if(onW&&/\b(perfil|modo)? ?(completo|equilibrado|economia|economico)\b/.test(n)&&!/\b(lig\w*|ativ\w*|inici\w*|abr\w*|entr\w*)\b/.test(n)){const p=/completo/.test(n)?'completo':/econom/.test(n)?'economia':'equilibrado';cfg.cb.perfil=p;saveCfg();if(CB.on){CB.ready={pose:!!MPV.task[CB_PROF[p].pose]};mpTask(CB_PROF[p].pose).then(()=>CB.ready.pose=true).catch(()=>{});if(CB_PROF[p].hand)mpTask('hand').then(()=>CB.ready.hand=true).catch(()=>{});if(CB_PROF[p].face)mpTask('face').then(()=>CB.ready.face=true).catch(()=>{});if(CB_PROF[p].seg)mpTask('seg').then(()=>CB.ready.seg=true).catch(()=>{});mpTask('obj').then(()=>CB.ready.obj=true).catch(()=>{});}return `Perfil ${p} no modo de combate.`;}
  if(/\b(historico|como foi (o |a )?(meu |minha )?(ultimo |ultima )?(treino|combate|sparring|luta)|ultimo treino|evolucao)\b/.test(n)&&/\b(treino|combate|luta|sparring|historico de)\b/.test(n))return cbHistText(n);
  if(onW&&!CB.on)return cbStart();
  if(!CB.on){if(onW||/\bround\b/.test(n))return `Primeiro diga “modo de combate”, ${U()}.`;return null;}
  if(/\b(replay|camera lenta|repet\w* (o )?(ultimo )?golpe|mostr\w* (o )?ultimo golpe)\b/.test(n))return cbReplay();
  if(/\b(como (estou|ele esta|ele luta|vai)|resumo|padroes|o que ele faz|analise)\b/.test(n)){const st=CB.rs||cbNewStats();let t=cbRoundText(st);const pl=cbPattList();if(pl.length>1)t+=' Outros padrões: '+pl.slice(1,3).join('; ')+'.';return t;}
  if(/\b(comec\w*|inici\w*|valendo|bora|vamos)\b.*\bround\b|^(vamos )?(luta|lutar)$/.test(n)||/\bcontinu\w* (o )?round\b/.test(n))return cbRoundStart();
  if(/\b(paus\w*)\b.*\bround\b|\bround\b.*\bpaus\w*/.test(n))return cbRoundPause();
  if(/\b(termin\w*|acab\w*|encerr\w*|fim do|par\w*)\b.*\bround\b/.test(n))return cbRoundEnd(false);
  let mm=n.match(/\brounds? de (\d+) (minutos?|segundos?)\b/);if(mm){cfg.cb.dur=+mm[1]*(/min/.test(mm[2])?60:1);saveCfg();return `Rounds de ${mm[1]} ${mm[2]}.`;}
  mm=n.match(/\b(\d+|um|dois|tres|quatro|cinco|seis|doze) rounds\b/);if(mm){cfg.cb.rounds=ordNum(mm[1])||3;saveCfg();return `${cfg.cb.rounds} rounds.`;}
  mm=n.match(/\bdescanso de (\d+) (minutos?|segundos?)\b/);if(mm){cfg.cb.descanso=+mm[1]*(/min/.test(mm[2])?60:1);saveCfg();return `Descanso de ${mm[1]} ${mm[2]}.`;}
  if(/\b(camera|celular) (no|em um|num) tripe\b|\bmodo tripe\b/.test(n)){cfg.cb.cam='tripe';saveCfg();return `Câmera no tripé: acompanho vocês dois. Diga “eu sou o da esquerda” ou “da direita”.`;}
  if(/\b(camera|celular) (no|nos) oculos\b|\bmodo oculos\b/.test(n)){cfg.cb.cam='oculos';saveCfg();return `Câmera nos óculos: acompanho só o parceiro.`;}
  if(/\beu sou o (da |de )?(esquerda|direita)\b/.test(n)){cfg.cb.lado=/direita/.test(n)?'direita':'esquerda';saveCfg();return `Certo: você é o da ${cfg.cb.lado} na imagem.`;}
  if(/\b(altura|tem|mede)\b/.test(n)&&/\b(ele|dele|parceiro|oponente|adversario)\b/.test(n)){const h=cbParseHeight(n);if(h){cfg.cb.altOp=h;saveCfg();return `Anotado: o parceiro tem ${cbNum(h.toFixed(2))} metro. As distâncias ficam mais precisas.`;}}
  if(/\b(minha altura|eu tenho|eu meco)\b/.test(n)){const h=cbParseHeight(n);if(h){cfg.cb.altEu=h;saveCfg();return `Anotado: você tem ${cbNum(h.toFixed(2))} metro.`;}}
  if(/\b(arcore|profundidade)\b/.test(n)&&typeof arcOn==='function'){if(/\b(deslig\w*|sem|tir\w*|camera normal)\b/.test(n)){cfg.cb.fonte='camera';saveCfg();arcOff();return `Voltei para a câmera normal.`;}cfg.cb.fonte='arcore';saveCfg();const r=await arcOn();return r==='ok'?`Usando a profundidade do ARCore: a distância agora é medida de verdade.`:r;}
  if(/\b(mapa|fluxo|movimento)\b/.test(n)&&/\b(mostr\w*|lig\w*|escond\w*|deslig\w*|tir\w*)\b/.test(n)){cfg.cb.mapa=/\b(mostr\w*|lig\w*)\b/.test(n);saveCfg();return cfg.cb.mapa?'Mostrando o mapa de movimento.':'Mapa de movimento escondido.';}
  if(/\bsilhueta\b/.test(n)){cfg.cb.silhueta=!/\b(escond\w*|deslig\w*|tir\w*)\b/.test(n);saveCfg();if(cfg.cb.silhueta&&!MPV.task.seg)mpTask('seg').then(()=>CB.ready.seg=true).catch(()=>{});return cfg.cb.silhueta?'Mostrando a silhueta (no perfil completo).':'Silhueta escondida.';}
  if(/\b(sons|som|audio)\b/.test(n)&&/\b(lig\w*|ativ\w*|deslig\w*|desativ\w*)\b/.test(n)){cfg.cb.audio=/\b(lig|ativ)/.test(n)&&!/\bdes/.test(n);saveCfg();if(cfg.cb.audio)cbAudioStart();else cbAudioStop();return cfg.cb.audio?'Ouvindo os sons do treino: impactos, gongo e respiração.':'Parei de ouvir os sons do treino.';}
  if(/\b(dicas|avisos)\b/.test(n)&&/\b(silenci\w*|sem voz|so vibra\w*|deslig\w*|cal\w*)\b/.test(n)){cfg.cb.voz=false;saveCfg();return 'Dicas só na tela e na vibração.';}
  if(/\b(dicas|avisos)\b/.test(n)&&/\b(voz|fal\w*|lig\w*)\b/.test(n)){cfg.cb.voz=true;saveCfg();return 'Dicas por voz ligadas.';}
  if(/\b(zer\w*|limp\w*|reinici\w*)\b.*\b(estatisticas|numeros|padroes)\b/.test(n)){CB.ev=[];CB.patt=new Map();CB.bi=new Map();CB_PC.clear();CB.pattSaid=new Set();CB.rs=cbNewStats();return 'Estatísticas zeradas.';}
  if(/\b(como (estou|ele esta|ele luta|vai)|resumo|padroes|o que ele faz|analise)\b/.test(n)){const st=CB.rs||cbNewStats();let t=cbRoundText(st);const pl=cbPattList();if(pl.length>1)t+=' Outros padrões: '+pl.slice(1,3).join('; ')+'.';return t;}
  return null;}});

/* ======================================================= configurações */
coreSettingsGroup('setCb','Modo de combate (v24)',`<div class="hint">Treino combinado. Diga “modo de combate” e “começar o round”. As dicas são regras automáticas, não de um treinador.</div>
  <div class="set-row"><span class="t">Perfil<small>Completo usa mais modelos e esquenta mais; o Gênesis baixa sozinho se o celular não acompanhar</small></span><select id="cbPerf"><option value="completo">Completo</option><option value="equilibrado">Equilibrado</option><option value="economia">Economia</option></select></div>
  <div class="set-row"><span class="t">Onde fica a câmera</span><select id="cbCam"><option value="oculos">Nos óculos (só o parceiro)</option><option value="tripe">No tripé (vocês dois)</option></select></div>
  <div class="set-row"><span class="t">Imagem</span><select id="cbSrc"><option value="camera">Câmera normal</option><option value="arcore">ARCore com profundidade</option></select></div>
  <div class="set-row"><span class="t">Rounds · duração · descanso (s)</span><span class="set-btns"><input type="number" id="cbRn" min="1" max="12" style="width:54px"><input type="number" id="cbDur" min="30" max="600" step="30" style="width:64px"><input type="number" id="cbRest" min="10" max="300" step="10" style="width:64px"></span></div>
  <div class="set-row"><span class="t">Alturas (m): parceiro · você<small>Deixa a distância e o alcance mais precisos</small></span><span class="set-btns"><input type="number" id="cbAltO" min="0" max="2.3" step=".01" style="width:70px"><input type="number" id="cbAltE" min="0" max="2.3" step=".01" style="width:70px"></span></div>
  <div class="set-row"><span class="t">Para o relógio: idade · peso (kg)<small>Zonas do coração e calorias estimadas</small></span><span class="set-btns"><input type="number" id="cbAge" min="0" max="99" style="width:60px"><input type="number" id="cbKg" min="0" max="250" style="width:64px"></span></div>
  <label class="set-row"><span class="t">Dicas por voz</span><input type="checkbox" class="sw" id="cbVoz"></label>
  <label class="set-row"><span class="t">Vibração nas dicas</span><input type="checkbox" class="sw" id="cbVib"></label>
  <label class="set-row"><span class="t">Fluxo óptico<small>Velocidade fina, início de golpe e fintas</small></span><input type="checkbox" class="sw" id="cbFlow"></label>
  <label class="set-row"><span class="t">Ouvir os sons do treino<small>Impacto, gongo e respiração (perfil completo; pausa quando o Gênesis ouve você)</small></span><input type="checkbox" class="sw" id="cbAud"></label>
  <label class="set-row"><span class="t">Próximo round sozinho</span><input type="checkbox" class="sw" id="cbAuto"></label>`);
CORE.onSettings.push(()=>{const c=cfg.cb;$('#cbPerf').value=c.perfil;$('#cbCam').value=c.cam;$('#cbSrc').value=c.fonte;$('#cbRn').value=c.rounds;$('#cbDur').value=c.dur;$('#cbRest').value=c.descanso;$('#cbAltO').value=c.altOp||'';$('#cbAltE').value=c.altEu||'';$('#cbAge').value=c.idade||'';$('#cbKg').value=c.peso||'';
  $('#cbVoz').checked=c.voz;$('#cbVib').checked=c.vib;$('#cbFlow').checked=c.fluxo!==false;$('#cbAud').checked=!!c.audio;$('#cbAuto').checked=!!c.auto;});
CORE.onSave.push(()=>{const c=cfg.cb,nb=(id,a,b,d)=>{const v=parseFloat($(id).value);return isFinite(v)&&v>=a&&v<=b?v:d;};
  c.perfil=$('#cbPerf').value;c.cam=$('#cbCam').value;c.fonte=$('#cbSrc').value;c.rounds=Math.round(nb('#cbRn',1,12,3));c.dur=Math.round(nb('#cbDur',30,600,180));c.descanso=Math.round(nb('#cbRest',10,300,60));
  c.altOp=nb('#cbAltO',1.2,2.3,0);c.altEu=nb('#cbAltE',1.2,2.3,0);c.idade=Math.round(nb('#cbAge',10,99,0));c.peso=nb('#cbKg',30,250,0);c.voz=$('#cbVoz').checked;c.vib=$('#cbVib').checked;c.fluxo=$('#cbFlow').checked;c.audio=$('#cbAud').checked;c.auto=$('#cbAuto').checked;});
window.addEventListener('visibilitychange',()=>{if(document.hidden&&CB.on&&CB.round.st==='round')cbRoundPause();});
AUREN.reg('combate','Modo de combate','Treino com dicas em tempo real',()=>!CB.on?{s:'ok',d:'Desligado · diga “modo de combate”'}:CB.err?{s:'warn',d:CB.err}:{s:'ok',d:`Ligado · perfil ${cbProf().nome} · ${CB.fps} fps`});
