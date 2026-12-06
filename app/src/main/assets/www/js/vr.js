/* ======================================================= v22: MODO ÓCULOS OTIMIZADO (Cardboard impresso) */
/* Com a correção de lente ligada, tudo é desenhado num passo só, num único WebGL:
   câmera + modelo 3D (holograma) + textos do HUD, com a deformação inversa das lentes (a imagem fica reta
   através do óculos), a distância entre os olhos e a altura ajustáveis por voz.
   Mais leve que a v21: o modelo é desenhado numa textura com menos pixels, a câmera vai direto para a GPU
   e o texto do HUD só é redesenhado quando muda (até 4 vezes por segundo).
   “Alinhar o óculos” abre a tela de alinhamento: “olhos mais perto/longe”, “lente mais forte/fraca”,
   “imagem para cima/baixo”, “maior/menor”, “padrão”, “pronto”. */
function vrCfg(){cfg.vr=Object.assign({lens:true,ipd:64,k1:.34,k2:.55,dy:0,zoom:1,pxmm:0,res:.75},cfg.vr&&typeof cfg.vr==='object'?cfg.vr:{});cfg.vrIpd=cfg.vr.ipd;return cfg.vr;}
vrCfg();
const VRL={on:false,gl:null,cv:null,prog:null,tCam:null,tHud:null,tReg:null,fbo:null,prev:null,hc:null,hudT:0,hudKey:'',camNew:true,align:false,fail:'',hudEvery:250,ft:0};
const vrPxmm=()=>{const v=vrCfg();return v.pxmm>0?v.pxmm:160/25.4;};/* px de CSS por milímetro (Android: 160 por polegada) */
coreCSS(`#vrgl{position:fixed;inset:0;width:100%;height:100%;z-index:5;display:none;background:#000}
body.vr.vrlens #vrgl{display:block}body.vr.vrlens #vrbg,body.vr.vrlens #vrhud,body.vr.vrlens #h3c{display:none!important}
body.vr .v22p,body.vr #memv{display:none!important}`);

const VR_FS=`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D cam;uniform sampler2D mdl;uniform sampler2D hud;uniform sampler2D creg;
uniform vec2 scr;uniform float eye;uniform vec2 lc;uniform float R;uniform vec2 k;uniform float zoom;uniform vec2 vd;uniform float hasCam;uniform float hasMdl;uniform float hasCreg;uniform vec2 ho;
varying vec2 vp;
void main(){
  vec2 d=(vp-lc)/R;float r2=dot(d,d);vec2 e=d*(1.0+k.x*r2+k.y*r2*r2)/zoom*R;
  vec2 hv=vec2(scr.x*0.5,scr.y);vec2 ep=e+hv*0.5;
  if(ep.x<0.0||ep.y<0.0||ep.x>hv.x||ep.y>hv.y){gl_FragColor=vec4(0.0,0.0,0.0,1.0);return;}
  vec3 col=vec3(0.0);
  vec2 c=(ep-hv*0.5)/vd+0.5;bool inC=c.x>=0.0&&c.y>=0.0&&c.x<=1.0&&c.y<=1.0;
  if(hasCam>0.5&&inC)col=texture2D(cam,c).rgb;
  if(hasCreg>0.5&&inC){vec4 r=texture2D(creg,c);col=col*(1.0-r.a)+r.rgb;}
  if(hasMdl>0.5){vec4 m=texture2D(mdl,vec2((eye*hv.x+ep.x)/scr.x,1.0-ep.y/scr.y));col=col*(1.0-clamp(m.a,0.0,1.0))+m.rgb;}
  vec2 hp=ep-ho;if(hp.x>=0.0&&hp.y>=0.0&&hp.x<=hv.x&&hp.y<=hv.y){vec4 h=texture2D(hud,hp/hv);col=col*(1.0-h.a)+h.rgb;}
  gl_FragColor=vec4(min(col,vec3(1.0)),1.0);}`;
const VR_VS='attribute vec2 p;uniform vec2 scr;varying vec2 vp;void main(){gl_Position=vec4(p,0.0,1.0);vp=vec2((p.x*0.5+0.5)*scr.x,(0.5-p.y*0.5)*scr.y);}';

/* programas do modelo (iguais aos da v20) no WebGL do óculos */
function vrMakeG(gl){
  const mk=(vs,fs)=>{const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o;};const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);return p;};
  const G={
    prog:mk('attribute vec3 p;attribute vec3 n;attribute vec3 c;attribute float s;uniform mat4 u;uniform mat4 mm;varying vec3 vn;varying vec3 vc;varying float vs;void main(){gl_Position=u*vec4(p,1.0);vn=(mm*vec4(n,0.0)).xyz;vc=c;vs=s;}',
      'precision mediump float;varying vec3 vn;varying vec3 vc;varying float vs;uniform float tm;void main(){vec3 n=normalize(vn);float d=max(dot(n,normalize(vec3(0.3,-0.4,1.0))),0.0)*0.6+max(dot(n,normalize(vec3(-0.5,0.6,0.4))),0.0)*0.2+0.38;vec3 col=vc*d;if(vs>0.5){col=mix(col,vec3(1.0,0.13,0.1)*(0.55+0.45*d),0.82)+vec3(0.18,0.0,0.0)*(0.5+0.5*sin(tm*6.0));}gl_FragColor=vec4(col,1.0);}'),
    sprog:mk('attribute vec3 p;uniform mat4 u;varying vec2 v;void main(){gl_Position=u*vec4(p,1.0);v=p.xy;}','precision mediump float;varying vec2 v;void main(){gl_FragColor=vec4(0.0,0.0,0.0,0.42*(1.0-smoothstep(0.25,1.0,length(v))));}'),
    lprog:mk('attribute vec3 p;uniform mat4 u;void main(){gl_Position=u*vec4(p,1.0);}','precision mediump float;uniform vec4 col;void main(){gl_FragColor=col;}')
  };
  const b=d=>{const x=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,x);gl.bufferData(gl.ARRAY_BUFFER,d,gl.STATIC_DRAW);return x;};
  G.bs=b(new Float32Array([-1,-1,0,1,-1,0,-1,1,0,1,1,0]));
  const ring=[];for(let i=0;i<64;i++){const a=i/64*Math.PI*2;ring.push(Math.cos(a),Math.sin(a),0);}G.br=b(new Float32Array(ring));
  return G;
}
function vrTex(gl){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));return t;}
function vrLensStart(){
  if(VRL.on)return true;
  let cv=$('#vrgl');if(!cv){cv=document.createElement('canvas');cv.id='vrgl';document.body.appendChild(cv);}
  let gl=null;try{gl=cv.getContext('webgl',{alpha:false,antialias:false,depth:true,premultipliedAlpha:true,preserveDrawingBuffer:false});}catch(e){}
  if(!gl){VRL.fail='sem WebGL';return false;}
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  try{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VR_VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,VR_FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));VRL.prog=p;}
  catch(e){VRL.fail=String(e.message||e).slice(0,100);console.warn('óculos',e);return false;}
  VRL.gl=gl;VRL.cv=cv;VRL.quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,VRL.quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  VRL.tCam=vrTex(gl);VRL.tHud=vrTex(gl);VRL.tReg=vrTex(gl);VRL.fbo=null;VRL.hc=document.createElement('canvas');VRL.hudKey='';
  /* o modelo passa a ser desenhado neste mesmo WebGL (sem copiar imagens entre a GPU e o WebGPU) */
  VRL.prev={gl:H3.gl,api:H3.api,G:H3.G};
  H3.gl=gl;H3.api='webgl';H3.G=vrMakeG(gl);H3.tgt=null;
  if(H3.on&&H3.m){const sel=new Set(H3.sel);try{h3Build();H3.sel=sel;h3SelSync();}catch(e){console.warn('óculos modelo',e);}}
  const v=$('#hudcam');if(v&&v.requestVideoFrameCallback){const f=()=>{VRL.camNew=true;if(VRL.on)v.requestVideoFrameCallback(f);};v.requestVideoFrameCallback(f);}
  VRL.on=true;document.body.classList.add('vrlens');return true;
}
function vrLensStop(){
  if(!VRL.on)return;VRL.on=false;document.body.classList.remove('vrlens');H3.tgt=null;
  const p=VRL.prev;VRL.prev=null;
  if(p){H3.gl=p.gl;H3.api=p.api;H3.G=p.G||(p.api==='webgpu'?{}:null);
    if(H3.on&&H3.m&&H3.gl){const sel=new Set(H3.sel);try{h3Build();H3.sel=sel;h3SelSync();}catch(e){console.warn('voltar do óculos',e);H3.gl=null;H3.api='';try{h3GL();h3Build();}catch(_){}}}}
  try{const e=VRL.gl.getExtension('WEBGL_lose_context');e&&e.loseContext();}catch(e){}
  VRL.gl=null;VRL.fbo=null;
}
function vrFboFor(w,h){
  const gl=VRL.gl,s=Math.max(.4,Math.min(1,vrCfg().res)),fw=Math.max(64,Math.round(w*s)),fh=Math.max(64,Math.round(h*s));
  if(VRL.fbo&&VRL.fbo.w===fw&&VRL.fbo.h===fh)return VRL.fbo;
  if(VRL.fbo){try{gl.deleteFramebuffer(VRL.fbo.fb);gl.deleteTexture(VRL.fbo.tex);gl.deleteRenderbuffer(VRL.fbo.rb);}catch(e){}}
  const tex=vrTex(gl);gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,fw,fh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,fw,fh);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);VRL.fbo={fb,tex,rb,w:fw,h:fh};return VRL.fbo;
}

/* ---------- HUD de um olho (texto), só redesenha quando muda ---------- */
function vrHudDraw(Wc,Hc){
  const c=VRL.hc,W=Math.round(Wc/2),H=Math.round(Hc);if(c.width!==W||c.height!==H){c.width=W;c.height=H;VRL.hudKey='';}
  const sub=String(($('#sub')&&$('#sub').textContent)||'').slice(0,220),time=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  const k=typeof k1Info==='function'&&typeof K1S!=='undefined'&&K1S.link?k1Info():null,kt=k&&(k.st==='imprimindo'||k.st==='pausada')?`🖨 ${Math.round(k.prog||0)}%${k.left?' · '+k1Dur(k.left):''}`:'';
  const mt=H3.on?`${H3.title} · ${(H3_ST[H3.status]||'').replace(/^\S+\s/,'')}`:'';const st=HUD_ST[state]||'';const v=vrCfg();
  const ag=typeof AG!=='undefined'&&AG.on&&AG.steps.length?`TAREFA ${Math.min(AG.i+1,AG.steps.length)}/${AG.steps.length}`:'';
  const key=[W,H,sub,time,kt,mt,st,ag,VRL.align,v.ipd,v.k1,v.dy,v.zoom].join('|');if(key===VRL.hudKey)return false;VRL.hudKey=key;
  const y=c.getContext('2d');y.clearRect(0,0,W,H);const cx=W/2,pad=W*.16,L=Math.round(H*.05);
  y.strokeStyle='rgba(127,243,255,.85)';y.lineWidth=Math.max(2,H*.006);
  [[pad,H*.14,1,1],[W-pad,H*.14,-1,1],[pad,H*.86,1,-1],[W-pad,H*.86,-1,-1]].forEach(([a,b,sx,sy])=>{y.beginPath();y.moveTo(a,b+sy*L);y.lineTo(a,b);y.lineTo(a+sx*L,b);y.stroke();});
  y.textAlign='center';y.shadowColor='#000';y.shadowBlur=6;
  /* com modelo na frente, os textos sobem para não cobrir o holograma */
  const top=H3.on?.17:.24,fs=H3.on?.05:.07;
  y.fillStyle='#fff';y.font='600 '+Math.round(H*fs)+'px Orbitron,Inter,sans-serif';y.fillText(time,cx,H*top);
  y.fillStyle='#a8ffef';y.font=Math.round(H*.035)+'px Inter,sans-serif';y.fillText(st,cx,H*(top+.06));
  let ly=H*(top+.115);if(mt){y.fillStyle='#dff8ff';y.fillText(mt,cx,ly);ly+=H*.06;}if(kt){y.fillStyle='#ffe08a';y.fillText(kt,cx,ly);ly+=H*.06;}if(ag){y.fillStyle='#ffb86b';y.fillText(ag,cx,ly);}
  if(VRL.align){
    /* grade: através das lentes as linhas devem parecer retas e a cruz no centro do olho */
    y.shadowBlur=0;y.strokeStyle='rgba(127,243,255,.55)';y.lineWidth=1.5;const step=W/8;
    for(let x=step/2;x<W;x+=step){y.beginPath();y.moveTo(x,0);y.lineTo(x,H);y.stroke();}for(let yy=(H/2)%step;yy<H;yy+=step){y.beginPath();y.moveTo(0,yy);y.lineTo(W,yy);y.stroke();}
    y.strokeStyle='#ff5a6a';y.lineWidth=3;y.beginPath();y.moveTo(cx-W*.08,H/2);y.lineTo(cx+W*.08,H/2);y.moveTo(cx,H/2-W*.08);y.lineTo(cx,H/2+W*.08);y.stroke();
    y.fillStyle='rgba(0,0,0,.6)';y.fillRect(W*.12,H*.62,W*.76,H*.2);y.fillStyle='#ffe08a';y.font='600 '+Math.round(H*.035)+'px Inter,sans-serif';
    y.fillText(`ALINHAMENTO · olhos ${v.ipd} mm · lente ${v.k1.toFixed(2)}`,cx,H*.68);y.fillText(`altura ${v.dy>0?'+':''}${v.dy} mm · tamanho ${Math.round(v.zoom*100)}%`,cx,H*.73);
    y.fillStyle='#dff8ff';y.font=Math.round(H*.03)+'px Inter,sans-serif';y.fillText('Diga: olhos mais perto/longe · lente mais forte/fraca',cx,H*.78);y.fillText('imagem para cima/baixo · maior/menor · pronto',cx,H*.81);
  }else if(sub){y.fillStyle='#e9fdff';y.font=Math.round(H*.04)+'px Inter,sans-serif';const words=sub.split(' '),lines=[];let l='';const max=W-pad*2;
    for(const w of words){const t=l?l+' '+w:w;if(y.measureText(t).width>max&&l){lines.push(l);l=w;}else l=t;}if(l)lines.push(l);
    lines.slice(-3).forEach((t,i,a)=>y.fillText(t,cx,H*(H3.on?.84:.8)-(a.length-1-i)*H*.055));}
  return true;
}
/* ---------- composição final: os dois olhos com a correção de lente ---------- */
function vrLensFrame(now){
  const gl=VRL.gl,cv=VRL.cv;if(!gl||gl.isContextLost())return;
  const d=Math.min(1.75,window.devicePixelRatio||1),W=Math.max(2,Math.round(innerWidth*d)),H=Math.max(2,Math.round(innerHeight*d));
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  const v=$('#hudcam'),camOk=!!(HUD.stream&&v&&v.videoWidth&&v.readyState>=2);
  if(camOk&&VRL.camNew){VRL.camNew=!v.requestVideoFrameCallback;gl.bindTexture(gl.TEXTURE_2D,VRL.tCam);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,v);}catch(e){}}
  if(now-VRL.hudT>VRL.hudEvery||VRL.align){VRL.hudT=now;if(vrHudDraw(W,H)){gl.bindTexture(gl.TEXTURE_2D,VRL.tHud);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,VRL.hc);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);}}
  const fbo=vrFboFor(W,H),hasMdl=H3.on&&H3.m&&H3.G&&H3.G.bp;H3.tgt=fbo;
  const c=vrCfg(),px=vrPxmm()*d,ipd=Math.max(50,Math.min(78,c.ipd))*px,R=39*px,dy=c.dy*px;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.enable(gl.SCISSOR_TEST);
  const P=VRL.prog;gl.useProgram(P);const u=n=>gl.getUniformLocation(P,n);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,VRL.tCam);gl.uniform1i(u('cam'),0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,fbo.tex);gl.uniform1i(u('mdl'),1);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,VRL.tHud);gl.uniform1i(u('hud'),2);
  /* v24: camada do modo de combate (presa à imagem da câmera) */
  const creg=typeof CB!=='undefined'&&CB.on&&CB.reg&&CB.reg.width>2;gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,VRL.tReg);
  if(creg){gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,CB.reg);}catch(e){}gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);}
  gl.uniform1i(u('creg'),3);gl.uniform1f(u('hasCreg'),creg?1:0);gl.activeTexture(gl.TEXTURE0);
  /* v24: HUD que segue a cabeça (fusão de sensores) */
  const fdt=VRL.ft?Math.min(.1,(now-VRL.ft)/1000):.016;VRL.ft=now;const off=typeof sfHudOffset==='function'&&!VRL.align?sfHudOffset(fdt):[0,0];const fpx=W/2*.62;
  gl.uniform2f(u('ho'),off[0]*fpx,-off[1]*fpx);
  gl.uniform2f(u('scr'),W,H);gl.uniform1f(u('R'),R);gl.uniform2f(u('k'),c.k1,c.k2);gl.uniform1f(u('zoom'),Math.max(.6,Math.min(1.6,c.zoom)));
  if(camOk){const s=Math.max(W/v.videoWidth,H/v.videoHeight);gl.uniform2f(u('vd'),v.videoWidth*s,v.videoHeight*s);}else gl.uniform2f(u('vd'),W,H);
  gl.uniform1f(u('hasCam'),camOk?1:0);gl.uniform1f(u('hasMdl'),hasMdl?1:0);
  const a=gl.getAttribLocation(P,'p');gl.bindBuffer(gl.ARRAY_BUFFER,VRL.quad);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  for(let e=0;e<2;e++){const half=W/2;gl.scissor(Math.round(e*half),0,Math.round(half),H);
    const lcx=Math.max(e*half+half*.2,Math.min(e*half+half*.8,W/2+(e?1:-1)*ipd/2));
    gl.uniform1f(u('eye'),e);gl.uniform2f(u('lc'),lcx,H/2+dy);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
  gl.disableVertexAttribArray(a);gl.disable(gl.SCISSOR_TEST);
}
/* o modelo é desenhado pelo laço do H3 (na textura); a composição roda aqui, junto com a câmera */
const _vrLoopV21=vrLoop;
vrLoop=function(now){
  if(!VR.on)return;
  if(!VRL.on)return _vrLoopV21(now);
  VR.raf=requestAnimationFrame(vrLoop);
  if(offScreen())return;
  if(!H3.on)H3.tgt=null;
  try{vrLensFrame(now);}catch(e){console.warn('óculos',e);}
};
const _vrOnV21=vrOn,_vrOffV21=vrOff;
vrOn=function(){const was=VR.on;_vrOnV21();if(!was&&VR.on&&vrCfg().lens){if(!vrLensStart())toast('Correção de lente indisponível ('+VRL.fail+'): usando a tela dividida simples.');}};
vrOff=function(){if(!VR.on)return false;VRL.align=false;vrLensStop();return _vrOffV21();};

/* ---------- alinhamento por voz ---------- */
function vrAdj(n){
  const c=vrCfg();let t='';
  if(/\b(padrao|resetar|reset|original|de fabrica)\b/.test(n)){Object.assign(c,{ipd:64,k1:.34,k2:.55,dy:0,zoom:1});t='Valores padrão do Cardboard.';}
  else if(/\bolhos?\b.*\b(mais )?(perto|junt\w*|aproxim\w*)\b|\b(aproxim\w*|junt\w*) (os )?olhos\b/.test(n)){c.ipd=Math.max(54,c.ipd-1);t=`Olhos ${c.ipd} milímetros.`;}
  else if(/\bolhos?\b.*\b(mais )?(longe|afastad\w*|separad\w*|abert\w*)\b|\b(afast\w*|separ\w*) (os )?olhos\b/.test(n)){c.ipd=Math.min(74,c.ipd+1);t=`Olhos ${c.ipd} milímetros.`;}
  else if(/\blente\b.*\b(mais forte|forte|mais curva|aument\w*)\b|\bmais (curva|correcao)\b/.test(n)){c.k1=Math.min(.9,+(c.k1+.04).toFixed(2));c.k2=Math.min(1.2,+(c.k2+.05).toFixed(2));t=`Lente ${c.k1.toFixed(2)}.`;}
  else if(/\blente\b.*\b(mais fraca|fraca|menos curva|diminu\w*)\b|\bmenos (curva|correcao)\b/.test(n)){c.k1=Math.max(0,+(c.k1-.04).toFixed(2));c.k2=Math.max(0,+(c.k2-.05).toFixed(2));t=`Lente ${c.k1.toFixed(2)}.`;}
  else if(/\b(para cima|pra cima|sub\w*|mais alto)\b/.test(n)){c.dy=Math.max(-15,c.dy-1);t=`Altura ${c.dy}.`;}
  else if(/\b(para baixo|pra baixo|desc\w*|mais baixo)\b/.test(n)){c.dy=Math.min(15,c.dy+1);t=`Altura ${c.dy}.`;}
  else if(/\b(maior|aument\w*|mais zoom|amplia\w*)\b/.test(n)){c.zoom=Math.min(1.6,+(c.zoom+.05).toFixed(2));t=`Tamanho ${Math.round(c.zoom*100)}%.`;}
  else if(/\b(menor|diminu\w*|menos zoom|reduz\w*)\b/.test(n)){c.zoom=Math.max(.6,+(c.zoom-.05).toFixed(2));t=`Tamanho ${Math.round(c.zoom*100)}%.`;}
  else{const m=n.match(/\b(?:distancia (?:dos|entre os) olhos|olhos)\b\D*(\d{2})\b/);if(m){c.ipd=Math.max(54,Math.min(74,+m[1]));t=`Olhos ${c.ipd} milímetros.`;}}
  if(t){cfg.vrIpd=c.ipd;saveCfg();VRL.hudKey='';}
  return t;
}
const _vuiRouteVR=vuiRoute;
vuiRoute=async function(raw,n){
  if(VR.on){
    if(/\b(alinh\w*|ajust\w* (as |a )?lentes?|calibr\w* (o |os )?oculos)\b/.test(n)){if(!VRL.on)return `A correção de lente está desligada, ${U()}. Diga “ligar correção de lente”.`;VRL.align=true;VRL.hudKey='';return `Alinhamento aberto. Olhe a cruz vermelha: ela deve ficar no centro e as linhas retas. Diga olhos mais perto ou mais longe, lente mais forte ou mais fraca, imagem para cima ou para baixo, e pronto.`;}
    if(/\b(lig\w*|ativ\w*) (a )?correc\w* (de |da )?lente\b/.test(n)){vrCfg().lens=true;saveCfg();if(!VRL.on&&!vrLensStart())return `Não consegui ligar a correção de lente: ${VRL.fail}.`;return `Correção de lente ligada, ${U()}.`;}
    if(/\b(deslig\w*|tir\w*|desativ\w*) (a )?correc\w* (de |da )?lente\b/.test(n)){vrCfg().lens=false;saveCfg();VRL.align=false;vrLensStop();return `Correção de lente desligada, ${U()}.`;}
    if(VRL.align){
      if(/^(pronto|ok|salv\w*|fech\w*|terminei|concluido|esta bom|ficou bom|perfeito)\b/.test(n)){VRL.align=false;VRL.hudKey='';saveCfg();const c=vrCfg();return `Alinhamento salvo: olhos ${c.ipd} milímetros, lente ${c.k1.toFixed(2)}.`;}
      const t=vrAdj(n);if(t)return t;
    }else if(/\b(olhos? (mais )?(perto|longe|junt\w*|afastad\w*|separad\w*)|lente (mais )?(forte|fraca))\b/.test(n)){const t=vrAdj(n);if(t)return t;}
  }
  return _vuiRouteVR(raw,n);
};
const _backVR=window.__back;
window.__back=()=>{if(VR.on&&VRL.align){VRL.align=false;VRL.hudKey='';return true;}return _backVR();};

/* ---------- configurações ---------- */
(function(){const g=$('#setHolo');if(!g)return;g.insertAdjacentHTML('beforeend',`
  <label class="set-row"><span class="t">Correção de lente no modo óculos<small>Deixa a imagem reta através das lentes do Cardboard e economiza bateria</small></span><input type="checkbox" class="sw" id="vrLens"></label>
  <div class="set-row"><span class="t">Distância entre os olhos<small id="vrIpdV"></small></span><input type="range" id="vrIpdR" min="54" max="74" step="1"></div>
  <div class="set-row"><span class="t">Força da lente<small id="vrK1V"></small></span><input type="range" id="vrK1R" min="0" max="0.9" step="0.02"></div>
  <div class="set-row"><span class="t">Altura da imagem<small id="vrDyV"></small></span><input type="range" id="vrDyR" min="-15" max="15" step="1"></div>
  <div class="set-row"><span class="t">Tamanho da imagem<small id="vrZV"></small></span><input type="range" id="vrZR" min="0.6" max="1.6" step="0.05"></div>`);
  const lab=()=>{$('#vrIpdV').textContent=$('#vrIpdR').value+' mm';$('#vrK1V').textContent=(+$('#vrK1R').value).toFixed(2);$('#vrDyV').textContent=$('#vrDyR').value+' mm';$('#vrZV').textContent=Math.round($('#vrZR').value*100)+'%';};
  ['#vrIpdR','#vrK1R','#vrDyR','#vrZR'].forEach(s=>$(s).addEventListener('input',lab));
  CORE.onSettings.push(()=>{const c=vrCfg();$('#vrLens').checked=c.lens!==false;$('#vrIpdR').value=c.ipd;$('#vrK1R').value=c.k1;$('#vrDyR').value=c.dy;$('#vrZR').value=c.zoom;lab();});
  CORE.onSave.push(()=>{const c=vrCfg();c.lens=$('#vrLens').checked;c.ipd=+$('#vrIpdR').value;const k=+$('#vrK1R').value;if(Math.abs(k-c.k1)>.001){c.k2=+(Math.max(0,.55+(k-.34)*1.25)).toFixed(2);c.k1=k;}c.dy=+$('#vrDyR').value;c.zoom=+$('#vrZR').value;cfg.vrIpd=c.ipd;VRL.hudKey='';});
})();
AUREN.reg('dispositivos','Dispositivos','Android, PC e óculos',()=>{const p=['Android'];
  if(typeof PC!=='undefined')p.push(PC.link?'PC conectado ('+(cfg.pc.name||cfg.pc.host)+')':cfg.pc&&cfg.pc.token?'PC sem resposta':'PC não pareado');
  p.push(VR.on?(VRL.on?'óculos com correção de lente':'óculos (tela dividida)'):'óculos pronto');
  return {s:typeof PC!=='undefined'&&cfg.pc&&cfg.pc.token&&!PC.link?'warn':'ok',d:p.join(' · ')};});

/* v24: no modo de combate o HUD do óculos mostra os painéis do combate */
const _vrHudDraw24=vrHudDraw;
vrHudDraw=function(Wc,Hc){
  if(typeof CB==='undefined'||!CB.on||VRL.align)return _vrHudDraw24(Wc,Hc);
  const c=VRL.hc,W=Math.round(Wc/2),H=Math.round(Hc);if(c.width!==W||c.height!==H){c.width=W;c.height=H;}
  const y=c.getContext('2d');y.clearRect(0,0,W,H);cbInfoPaint(y,W,H,performance.now(),true);VRL.hudKey='cb';return true;
};
