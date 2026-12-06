/* ======================================================= v25: Genesis SLAM (mapa do ambiente) + FLUXO ÓPTICO AMPLIADO
   SLAM: o ARCore já calcula onde o celular está no espaço; o Gênesis junta os pontos que ele vê num mapa 3D
   (cubinhos de 5 cm), o caminho que você fez e as superfícies (chão, mesas, paredes).
   • “mapear o ambiente” liga; o mini-mapa (vista de cima) aparece no canto do HUD.
   • “salvar o mapa” grava um arquivo .ply (abre no Blender, MeshLab, CloudCompare) e guarda no SQLite.
   • “imprimir o marcador”: imprima com 15 cm e cole na parede. Mapas salvos com o marcador à vista voltam
     para o lugar certo na próxima vez (“carregar o mapa” + aponte para o marcador). Sem nuvem.
   Fluxo óptico (código próprio da v24) agora também:
   • “o que está se movendo?”: junta o detector de objetos com o movimento da imagem (direção e velocidade);
   • deslizar a mão rápido (quando o desfoque esconde os dedos) ainda vira o gesto de deslizar. */
const SLM={on:false,cv:null,cx:null,t:0,info:null,pts:null,ptsT:0,old:null,oldW:null};
async function slamStart(){
  if(typeof arcNative!=='function'||!arcNative())return `O mapa do ambiente precisa do app Android com ARCore, ${U()}.`;
  ARC.wantSlam=true;if(ARC.on&&!ARC.slam){arcOff();await pause(900);}
  const r=await arcOn();if(r!=='ok'&&!ARC.on)return r;ARC.slam=true;SLM.on=true;slamHud(true);
  return `Mapeando, ${U()}: ande devagar e aponte a câmera para o chão, as paredes e os móveis. O mini-mapa fica no canto. Diga “salvar o mapa” quando terminar.${r==='ok'?'':' '+r}`;
}
function slamStop(){SLM.on=false;ARC.wantSlam=false;slamHud(false);if(ARC.on&&ARC.slam){ARC.slam=false;arcOff();}}
function slamInfo(){try{return JSON.parse(AurenNative.slamInfo());}catch(e){return null;}}
async function slamPoints(inMarker){try{const r=await fetch('/ar/map'+(inMarker?'?after=1':''));if(!r.ok)return null;return new Float32Array(await r.arrayBuffer());}catch(e){return null;}}
function slamHud(on){
  if(!SLM.cv){SLM.cv=document.createElement('canvas');SLM.cv.id='slm25';SLM.cv.style.cssText='position:fixed;left:10px;top:calc(env(safe-area-inset-top) + 118px);width:150px;height:150px;z-index:55;border-radius:12px;border:1px solid rgba(127,243,255,.5);background:rgba(4,10,20,.6);pointer-events:none';document.body.appendChild(SLM.cv);SLM.cx=SLM.cv.getContext('2d');}
  SLM.cv.hidden=!on;if(on&&!SLM.t)SLM.t=setInterval(slamTick,1000);if(!on&&SLM.t){clearInterval(SLM.t);SLM.t=0;}
}
/* quaternion → matriz (para trazer o mapa salvo para o lugar do marcador) */
function q2m(q){const [x,y,z,w]=q;return [1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y),2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x),2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];}
async function slamTick(){
  if(!SLM.on||!ARC.on)return;const I=slamInfo();if(!I)return;SLM.info=I;
  if(Date.now()-SLM.ptsT>4000){SLM.ptsT=Date.now();SLM.pts=await slamPoints(false);}
  /* mapa antigo: aparece quando o marcador foi visto */
  if(SLM.old&&I.marker&&I.mpose&&!SLM.oldW){const M=q2m(I.mpose.slice(3)),t=I.mpose.slice(0,3),P=SLM.old,o=new Float32Array(P.length);
    for(let i=0;i<P.length;i+=4){const x=P[i],y=P[i+1],z=P[i+2];o[i]=M[0]*x+M[1]*y+M[2]*z+t[0];o[i+1]=M[3]*x+M[4]*y+M[5]*z+t[1];o[i+2]=M[6]*x+M[7]*y+M[8]*z+t[2];o[i+3]=P[i+3];}
    SLM.oldW=o;toast('Achei o marcador: o mapa salvo voltou para o lugar.',5000);}
  const c=SLM.cv,x=SLM.cx,d=Math.min(2,devicePixelRatio||1),S=150;if(c.width!==S*d){c.width=S*d;c.height=S*d;}x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,S,S);
  const cam=I.cam||[0,0,0],sc=S/8;/* 8 m de lado, centrado no celular, vista de cima (X e Z do ARCore) */
  const P=(px,pz)=>[S/2+(px-cam[0])*sc,S/2+(pz-cam[2])*sc];
  const dots=(A,col)=>{if(!A)return;x.fillStyle=col;for(let i=0;i<A.length;i+=4){if(A[i+1]<cam[1]-1.4||A[i+1]>cam[1]+0.8)continue;const [u,v]=P(A[i],A[i+2]);if(u<0||v<0||u>S||v>S)continue;x.fillRect(u,v,1.6,1.6);}};
  dots(SLM.oldW,'rgba(160,170,190,.55)');dots(SLM.pts,'rgba(127,243,255,.85)');
  for(const p of (I.planes||[])){const [u,v]=P(p.c[0],p.c[2]);x.strokeStyle=p.t==='parede'?'#ffd166':p.t==='chao'?'rgba(127,243,255,.35)':'#9effa8';x.lineWidth=1;x.strokeRect(u-p.ex*sc/2,v-p.ez*sc/2,p.ex*sc,p.ez*sc);}
  x.strokeStyle='#7ff3ff';x.lineWidth=1.2;x.beginPath();(I.path||[]).forEach((q,i)=>{const [u,v]=P(q[0],q[2]);i?x.lineTo(u,v):x.moveTo(u,v);});x.stroke();
  /* posição e direção do celular */
  const q=cam.slice(3);let hd=0;if(q.length===4){const M=q2m(q);hd=Math.atan2(-M[2],-M[8]);}
  x.save();x.translate(S/2,S/2);x.rotate(hd);x.fillStyle='#ffd166';x.beginPath();x.moveTo(0,-8);x.lineTo(5,5);x.lineTo(-5,5);x.closePath();x.fill();x.restore();
  x.fillStyle='#cfefff';x.font='10px Inter,sans-serif';x.fillText(`${(I.voxels||0).toLocaleString('pt-BR')} pts · ${I.marker?'marcador ✓':'sem marcador'}`,6,S-6);
}
function plyBlob(P){const n=P.length/4;const head=`ply\nformat binary_little_endian 1.0\ncomment Genesis SLAM (metros)\nelement vertex ${n}\nproperty float x\nproperty float y\nproperty float z\nproperty float confidence\nend_header\n`;
  return new Blob([head,P.buffer],{type:'application/octet-stream'});}
async function slamSave(){
  if(!SLM.on||!ARC.on)return `Primeiro diga “mapear o ambiente”, ${U()}.`;
  const I=slamInfo()||{};const P=await slamPoints(!!I.marker);if(!P||!P.length)return `O mapa ainda está vazio, ${U()}: ande um pouco apontando para o ambiente.`;
  const st=new Date().toISOString().slice(0,16).replace(/[-:T]/g,''),name=`mapa_${st}.ply`;let pb=null;if(typeof w27==='function')try{pb=await w27('plyMesh',{P,I,m:!!I.marker},60000);}catch(e){console.warn('ply worker',e&&e.message);}
  if(!(pb instanceof Blob))pb=typeof plyMeshBlob==='function'?plyMeshBlob(P,I,!!I.marker):plyBlob(P);const w=await deliver(pb,name,'ply');
  /* guarda no SQLite (até 60 mil pontos) para recarregar depois */
  const keep=P.length/4>60000?(()=>{const k=Math.ceil(P.length/4/60000),o=[];for(let i=0;i<P.length;i+=4*k)o.push(P[i],P[i+1],P[i+2],P[i+3]);return new Float32Array(o);})():P;
  let b='';const u=new Uint8Array(keep.buffer);for(let i=0;i<u.length;i+=8192)b+=String.fromCharCode.apply(null,u.subarray(i,i+8192));
  kvPut('mapa:'+st,{t:Date.now(),marker:!!I.marker,mpose:I.mpose||null,planes:I.planes||[],path:(I.path||[]).slice(-400),dist:I.dist||0,pts:btoa(b)});
  return `Mapa salvo, ${U()}: ${(P.length/4).toLocaleString('pt-BR')} pontos, ${(I.planes||[]).length} superfícies e ${String(Math.round((I.dist||0)*10)/10).replace('.',',')} m andados. Arquivo ${name}${w?' '+w:''}.`
    +(I.marker?' Ele está preso ao marcador: dá para recarregar no lugar certo.':' Sem o marcador à vista, ele não volta para o mesmo lugar depois. Diga “imprimir o marcador” para isso.');
}
async function slamLoad(){
  const L=kvList('mapa:').sort().reverse();if(!L.length)return `Nenhum mapa salvo ainda, ${U()}.`;
  const M=kvGet(L[0]);if(!M||!M.pts)return `Não consegui ler o mapa salvo, ${U()}.`;
  const s=atob(M.pts),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);SLM.old=new Float32Array(u.buffer);SLM.oldW=null;
  if(!M.marker)return `Esse mapa foi salvo sem o marcador, ${U()}, então não sei onde ele fica no ambiente.`;
  if(!SLM.on){const r=await slamStart();if(!SLM.on)return r;}
  return `Mapa carregado, ${U()}. Aponte a câmera para o marcador: quando eu achar, o mapa antigo aparece em cinza no mini-mapa.`;
}
async function slamMarker(){
  if(!NATIVE||typeof AurenNative.slamMarkerPng!=='function')return `Só no app Android, ${U()}.`;
  const b=AurenNative.slamMarkerPng();if(!b)return `Não consegui gerar o marcador, ${U()}.`;const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);
  const w=await deliver(new Blob([u],{type:'image/png'}),'marcador_auren.png','png');
  return `Salvei o marcador${w?' '+w:''}, ${U()}. Imprima com exatamente 15 centímetros de lado, cole numa parede bem iluminada e deixe ele à vista quando salvar e quando carregar um mapa.`;
}
function slamWhere(){const I=slamInfo();if(!I||!I.cam)return `Ainda não sei onde estou, ${U()}: diga “mapear o ambiente” e ande um pouco.`;
  const c=I.cam,st=(I.path&&I.path[0])||c,dist=Math.hypot(c[0]-st[0],c[2]-st[2]);
  let wall=null;for(const p of (I.planes||[]))if(p.t==='parede'){const d=Math.hypot(p.c[0]-c[0],p.c[2]-c[2]);if(wall==null||d<wall)wall=d;}
  const floor=(I.planes||[]).filter(p=>p.t==='chao').map(p=>c[1]-p.c[1]).sort((a,b)=>a-b)[0];
  return `Estou a ${String(Math.round(dist*10)/10).replace('.',',')} m de onde o mapa começou, andei ${String(Math.round((I.dist||0)*10)/10).replace('.',',')} m${floor>0?`, o celular está a ${Math.round(floor*100)} cm do chão`:''}${wall!=null?` e a parede mais perto fica a uns ${String(Math.round(wall*10)/10).replace('.',',')} m`:''}. O mapa tem ${(I.voxels||0).toLocaleString('pt-BR')} pontos.`;}
/* ARCore com o mapa ligado: arc24.js manda “slam” no pedido quando ARC.wantSlam */
/* ---------- fluxo óptico: o que está se movendo ---------- */
async function flowMoving(){
  const v=$('#hudcam');if(!v||!v.videoWidth)return `Preciso da câmera do HUD ligada, ${U()}.`;
  if(typeof CB!=='undefined'&&CB.on)return `No modo de combate o fluxo óptico já está medindo os golpes, ${U()}.`;
  let objs=[];try{objs=(await objDetect())||[];}catch(e){}
  const W=FLOW.W,H=Math.round(W*v.videoHeight/v.videoWidth),sx=W/v.videoWidth,sy=H/v.videoHeight;
  flowStep(v,v.videoWidth,v.videoHeight,{dense:false});await pause(140);
  const mask=(nx,ny)=>objs.some(d=>nx*v.videoWidth>=d.x&&nx*v.videoWidth<=d.x+d.w&&ny*v.videoHeight>=d.y&&ny*v.videoHeight<=d.y+d.h);
  if(!flowStep(v,v.videoWidth,v.videoHeight,{dense:true,mask}))return `Não consegui medir o movimento agora, ${U()}.`;
  const g=FLOW.grid;if(!g)return `Não consegui medir o movimento agora, ${U()}.`;
  const res=[];
  for(const d of objs){const us=[],vs=[];for(let k=0;k<g.u.length;k++){if(!g.ok[k])continue;const gx=8+(k%g.gw)*g.step,gy=8+((k/g.gw)|0)*g.step;
      if(gx>=d.x*sx&&gx<=(d.x+d.w)*sx&&gy>=d.y*sy&&gy<=(d.y+d.h)*sy){us.push(g.u[k]-FLOW.ego[0]);vs.push(g.v[k]-FLOW.ego[1]);}}
    if(us.length<2)continue;us.sort((a,b)=>a-b);vs.sort((a,b)=>a-b);const u=us[us.length>>1],w=vs[vs.length>>1],sp=Math.hypot(u,w)/FLOW.dt/W;/* larguras de tela por segundo */
    if(sp>0.08)res.push({n:d.pt,sp,dir:Math.abs(u)>Math.abs(w)?(u>0?'para a direita':'para a esquerda'):(w>0?'para baixo':'para cima')});}
  const cam=Math.hypot(...FLOW.ego)/FLOW.dt/W;
  if(!res.length)return `Nada se movendo agora, ${U()}${objs.length?` (vejo ${objCountText(objs)})`:''}.${cam>0.15?' A câmera está mexendo bastante; segure firme para medir melhor.':''}`;
  return `Em movimento: ${res.sort((a,b)=>b.sp-a.sp).slice(0,4).map(r=>`${r.n} ${r.dir}${r.sp>0.6?', rápido':''}`).join('; ')}, ${U()}.`;
}
/* deslizar rápido sem os dedos visíveis: o movimento coerente no meio da imagem vira o gesto */
const FSW={t:0,last:0};
setInterval(()=>{
  if(typeof GST==='undefined'||!GST.on||GST.miss<2||(typeof CB!=='undefined'&&CB.on)||SPA.on||(cfg.g24&&cfg.g24.fluxo===false))return;
  const v=$('#hudcam');if(!v||!v.videoWidth||document.hidden)return;
  const box={x:FLOW.W*0.25,y:0,w:FLOW.W*0.5,h:9999};
  if(!flowStep(v,v.videoWidth,v.videoHeight,{dense:true,box})||!FLOW.grid||FLOW.gyroFast)return;
  const g=FLOW.grid;let su=0,sv=0,n=0,coh=0;for(let k=0;k<g.u.length;k++){if(!g.ok[k]||!g.fg[k])continue;su+=g.u[k]-FLOW.ego[0];sv+=g.v[k]-FLOW.ego[1];n++;}
  if(n<6)return;su/=n;sv/=n;for(let k=0;k<g.u.length;k++){if(!g.ok[k]||!g.fg[k])continue;const u=g.u[k]-FLOW.ego[0],w=g.v[k]-FLOW.ego[1];if(u*su+w*sv>0)coh++;}
  const sp=Math.hypot(su,sv)/FLOW.dt/FLOW.W,now=performance.now();
  if(sp>1.1&&coh/n>0.75&&Math.abs(su)>Math.abs(sv)*1.6&&now-FSW.last>1500&&now-GST.lastSwipe>1200){FSW.last=now;GST.lastSwipe=now;try{gestSwipe(su<0?'left':'right');}catch(e){}}
},200);
SKILLS.unshift({n:'slam25',t:/\b(mape\w*|mapa|marcador|slam|onde (eu )?estou no mapa|o que (esta|ta) (se )?mov\w*|o que se move|movimento dos objetos)\b/,run:async(m,raw,n)=>{
  if(/\bo que (esta|ta) (se )?mov\w*|o que se move|movimento dos objetos\b/.test(n))return flowMoving();
  if(/\b(imprim\w*|ger\w*|cri\w*|salv\w*) (o )?marcador\b/.test(n))return slamMarker();
  if(/\b(salv\w*|export\w*|grav\w*) (o )?mapa\b/.test(n))return slamSave();
  if(/\b(carreg\w*|abr\w*|recuper\w*) (o )?mapa\b/.test(n))return slamLoad();
  if(/\b(par\w*|deslig\w*|fech\w*|sai\w*) (de |do )?(o )?(mapa|mapeamento|mapear)\b/.test(n)){slamStop();return `Mapeamento desligado, ${U()}.`;}
  if(/\bonde (eu )?estou no mapa\b|\bminha posicao no mapa\b/.test(n))return slamWhere();
  if(/\b(mape\w* (o )?(ambiente|comodo|sala|quarto|casa|lugar)|cri\w* (um )?mapa|lig\w* (o )?mapa|slam)\b/.test(n))return slamStart();
  return null;}});
AUREN.reg('slam25','Genesis SLAM','Mapa 3D do ambiente (ARCore) e marcador',()=>({s:'ok',d:SLM.on?`Mapeando · ${(SLM.info&&SLM.info.voxels||0).toLocaleString('pt-BR')} pontos`:'Diga “mapear o ambiente”'}));
