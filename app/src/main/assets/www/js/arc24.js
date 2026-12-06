/* ======================================================= v24: ARCORE COM PROFUNDIDADE NA CÂMERA DO Gênesis */
/* O ARCore e a câmera do Gênesis não podem usar a câmera ao mesmo tempo. Com a profundidade ligada, o ARCore
   passa a ser a câmera: o app Android manda cada quadro (e o mapa de profundidade em milímetros) para cá, e a
   interface inteira (HUD, gestos, óculos, modo de combate) usa essa imagem como se fosse a câmera normal.
   A profundidade dá a distância real até o parceiro no modo de combate. A tela de “AR completo” (régua,
   modelo na mesa, oclusão e superfícies) continua sendo aberta à parte. */
const ARC={on:false,starting:false,cv:null,cx:null,stream:null,meta:null,depth:null,dw:0,dh:0,dseq:-1,fpx:0,ld:0,err:'',fps:0,ft:[],depthOk:false};
const arcNative=()=>NATIVE&&typeof AurenNative.arcStart==='function';
window.__arcState=j=>{let o={};try{o=JSON.parse(j);}catch(e){}if(ARC.waiter){const w=ARC.waiter;ARC.waiter=null;w(o);}
  if(o.state==='stopped'&&ARC.on){arcOff(true);if(typeof CB!=='undefined'&&CB.on)toast('O ARCore parou. Voltei para a câmera normal.',6000);}};
const ARC_WHY={unsupported:'Este celular não é compatível com o ARCore',noinstall:'O “Google Play Services para AR” não está instalado. Abra o “AR completo” uma vez para instalar',camera:'A câmera está ocupada por outro app',camera_denied:'Sem permissão de câmera',timeout:'O ARCore demorou para responder',bridge:'Falha na ponte com o Android'};
async function arcOn(){
  if(ARC.on)return 'ok';if(ARC.starting)return 'O ARCore já está abrindo.';
  if(!arcNative())return `O ARCore com profundidade só funciona no app Android, ${U()}.`;
  ARC.starting=true;camStop();HUD.paused.add('arc');await pause(300);
  const o=await new Promise(res=>{ARC.waiter=res;try{AurenNative.arcStart(JSON.stringify({depth:true,hi:cfg.cb&&cfg.cb.perfil==='completo',slam:!!ARC.wantSlam}));}catch(e){res({state:'error',why:'bridge'});}setTimeout(()=>res({state:'error',why:'timeout'}),15000);});
  ARC.waiter=null;ARC.starting=false;HUD.paused.delete('arc');
  if(o.state!=='running'){try{AurenNative.arcStop();}catch(e){}camSync();ARC.err=o.why||'erro';return `${ARC_WHY[o.why]||'O ARCore não abriu ('+(o.why||'erro')+')'}, ${U()}. Continuo com a câmera normal.`;}
  ARC.depthOk=!!o.depth;ARC.on=true;ARC.err='';
  if(!ARC.cv){ARC.cv=document.createElement('canvas');ARC.cx=ARC.cv.getContext('2d');}ARC.cv.width=o.h||480;ARC.cv.height=o.w||640;ARC.cx.fillStyle='#000';ARC.cx.fillRect(0,0,ARC.cv.width,ARC.cv.height);
  ARC.stream=ARC.cv.captureStream(30);arcLoop();camSync();
  return ARC.depthOk?'ok':`O ARCore abriu, mas este celular não deu profundidade agora, ${U()}. Sigo com a imagem do ARCore e a distância estimada.`;
}
function arcOff(fromNative){
  if(!ARC.on)return;ARC.on=false;if(!fromNative){try{AurenNative.arcStop();}catch(e){}}
  camStop();if(ARC.stream){try{ARC.stream.getTracks().forEach(t=>t.stop());}catch(e){}ARC.stream=null;}ARC.depth=null;setTimeout(camSync,400);
}
async function arcLoop(){
  let seq=0;
  while(ARC.on){
    try{const r=await fetch('/ar/frame?after='+seq,{cache:'no-store'});
      if(r.status===204){await pause(8);continue;}if(!r.ok){await pause(120);continue;}
      const m=JSON.parse(r.headers.get('X-Meta')||'{}');seq=m.seq||seq+1;const b=await createImageBitmap(await r.blob());
      const rot=((m.rot||0)%360+360)%360,sw=b.width,sh=b.height,dw=rot%180?sh:sw,dh=rot%180?sw:sh;const cv=ARC.cv,x=ARC.cx;
      if(cv.width!==dw||cv.height!==dh){cv.width=dw;cv.height=dh;}
      x.save();if(rot===90){x.translate(dw,0);x.rotate(Math.PI/2);}else if(rot===180){x.translate(dw,dh);x.rotate(Math.PI);}else if(rot===270){x.translate(0,dh);x.rotate(-Math.PI/2);}x.drawImage(b,0,0);x.restore();b.close();
      ARC.meta=m;ARC.rot=rot;ARC.fpx=m.fx||0;ARC.ld=Math.max(m.iw||sw,m.ih||sh);
      if(m.dseq!=null&&m.dseq!==ARC.dseq&&m.dw){const d=await fetch('/ar/depth',{cache:'no-store'});if(d.ok){ARC.depth=new Uint16Array(await d.arrayBuffer());ARC.dw=m.dw;ARC.dh=m.dh;ARC.dseq=m.dseq;}}
      const now=performance.now();ARC.ft.push(now);while(ARC.ft.length&&now-ARC.ft[0]>1000)ARC.ft.shift();ARC.fps=ARC.ft.length;
    }catch(e){await pause(150);}
  }
}
/* profundidade (metros) num ponto da imagem mostrada (0..1); mediana de 3×3, ignora buracos */
function arcDepthAt(nx,ny){
  const D=ARC.depth;if(!D||!ARC.dw)return 0;let x,y;const r=ARC.rot||0;
  if(r===90){x=ny;y=1-nx;}else if(r===180){x=1-nx;y=1-ny;}else if(r===270){x=1-ny;y=nx;}else{x=nx;y=ny;}
  const cx=Math.round(x*(ARC.dw-1)),cy=Math.round(y*(ARC.dh-1));const L=[];
  for(let j=-2;j<=2;j+=2)for(let i=-2;i<=2;i+=2){const px=cx+i,py=cy+j;if(px<0||py<0||px>=ARC.dw||py>=ARC.dh)continue;const v=D[py*ARC.dw+px];if(v>0&&v<8000)L.push(v);}
  if(!L.length)return 0;L.sort((a,b)=>a-b);return L[L.length>>1]/1000;
}
/* a câmera do HUD vira a imagem do ARCore enquanto ele estiver ligado */
const _camStart24=camStart,_camStop24=camStop;
camStart=async function(){
  if(!ARC.on)return _camStart24();
  if(HUD.stream===ARC.stream&&HUD.stream)return;
  HUD.stream=ARC.stream;HUD.facing='environment';HUD.err='';const v=$('#hudcam');v.srcObject=ARC.stream;v.classList.remove('mirror');try{await v.play();}catch(e){}camLook();gestKick();
};
camStop=function(){
  if(HUD.stream&&HUD.stream===ARC.stream){HUD.stream=null;const v=$('#hudcam');try{v.pause();}catch(e){}v.srcObject=null;camLook();gestStop();return;}
  return _camStop24();
};
/* o “AR completo” precisa da câmera só para ele */
const _arStart24=arStart;arStart=async function(o){if(ARC.on)arcOff();return _arStart24(o);};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&ARC.on)arcOff();else if(!document.hidden&&typeof CB!=='undefined'&&CB.on&&cfg.cb.fonte==='arcore'&&!ARC.on)setTimeout(()=>arcOn(),800);});
AUREN.reg('arcore','ARCore','Profundidade e superfícies',()=>!arcNative()?{s:'ok',d:'Só no app Android'}:ARC.on?{s:'ok',d:`Ligado · ${ARC.fps} quadros/s · profundidade ${ARC.depthOk?'sim':'não'}`}:ARC.err?{s:'warn',d:ARC_WHY[ARC.err]||ARC.err}:{s:'ok',d:'Pronto (modo de combate e AR completo)'});
