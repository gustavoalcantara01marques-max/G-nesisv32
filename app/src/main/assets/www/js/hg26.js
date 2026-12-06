/* ======================================================= v26: Gênesis HOLO (motor de holograma translúcido)
   Um desenho próprio em WebGL, separado do modelo 3D de sempre (que continua igual):
   • corpo quase transparente, a luz se acumula nas bordas (fresnel) e onde as camadas se sobrepõem;
   • malha fina de linhas, contornos fortes onde a peça dobra, varredura subindo e leve tremulação;
   • peças de cor viva (ciano, branco) brilham como núcleo de luz;
   • brilho suave em volta (bloom) e fundo preto.
   O mesmo motor desenha o mapa holográfico (map26.js): pontos, linhas de neon, superfícies translúcidas.
   “Gere um holograma de …” usa o mesmo gerador dos modelos 3D e mostra o resultado aqui. */
const HGE={list:new Set(),hand:null};
HGE.SH={
 mesh:['attribute vec3 p;attribute vec3 n;attribute vec3 b;attribute vec3 c;uniform mat4 VP;uniform mat4 M;uniform float zmin;uniform float zh;varying vec3 vn;varying vec3 vb;varying vec3 vc;varying vec3 vw;varying float vh;'+
  'void main(){vec4 w=M*vec4(p,1.0);vw=w.xyz;vn=(M*vec4(n,0.0)).xyz;vb=b;vc=c;vh=(w.z-zmin)/max(zh,0.0001);gl_Position=VP*w;}',
  '#DER\nprecision mediump float;varying vec3 vn;varying vec3 vb;varying vec3 vc;varying vec3 vw;varying float vh;uniform vec3 eye;uniform float tm;uniform vec3 base;uniform float gain;uniform float wireK;'+
  'void main(){vec3 N=normalize(vn);vec3 V=normalize(eye-vw);float ndv=abs(dot(N,V));float fres=pow(1.0-ndv,2.2);'+
  '#FW\nvec3 e=smoothstep(vec3(0.0),w*1.5,vb);float ed=1.0-min(min(e.x,e.y),e.z);'+
  'vec3 e2=smoothstep(vec3(0.0),w*1.1,fract(vb));float wire=(1.0-min(min(e2.x,e2.y),e2.z))*clamp(1.0-max(max(w.x,w.y),w.z)*5.0,0.0,1.0)*wireK;'+
  'float scan=0.86+0.14*sin(vh*140.0-tm*3.0);float q=(fract(vh*0.55-tm*0.11)-0.5)*12.0;float band=exp(-q*q);'+
  'float mx=max(max(vc.r,vc.g),vc.b),mn=min(min(vc.r,vc.g),vc.b);float emis=smoothstep(0.72,0.95,mx)*smoothstep(0.35,0.6,mx-mn+0.25*step(0.9,mn));'+
  'vec3 col=mix(base,vc,0.2+0.55*emis);'+
  'float a=0.022+0.40*fres+0.55*ed+0.16*wire+0.22*band*(0.35+fres)+0.6*emis*(0.6+0.4*fres);'+
  'a*=scan*(0.94+0.06*sin(tm*23.0+vh*9.0));gl_FragColor=vec4(col*a*gain,1.0);}'],
 line:['attribute vec3 p;attribute vec3 q;attribute vec3 s;attribute vec4 c;attribute float d;uniform mat4 VP;uniform mat4 M;uniform vec2 vp;varying vec4 vc;varying float vs;varying float vd;'+
  'void main(){vec4 P=VP*(M*vec4(p,1.0));vec4 Q=VP*(M*vec4(q,1.0));vec2 a=P.xy/max(P.w,0.0001);vec2 b=Q.xy/max(Q.w,0.0001);vec2 dd=(b-a)*s.y*vp;'+
  'vec2 dir=length(dd)>0.0001?normalize(dd):vec2(1.0,0.0);vec2 nr=vec2(-dir.y,dir.x);P.xy+=nr*s.x*s.z/vp*2.0*P.w;gl_Position=P;vc=c;vs=s.x;vd=d;}',
  'precision mediump float;varying vec4 vc;varying float vs;varying float vd;uniform float tm;uniform float flow;'+
  'void main(){float f=1.0-abs(vs);float core=smoothstep(0.45,0.95,f);float glow=f*f;float pl=1.0;'+
  'if(flow>0.0){float z=fract(vd*0.012-tm*flow);pl=0.55+1.6*pow(1.0-abs(z-0.5)*2.0,10.0);}'+
  'gl_FragColor=vec4(vc.rgb*(0.28*glow+core)*vc.a*pl,1.0);}'],
 pts:['attribute vec3 p;attribute vec4 c;attribute float z;uniform mat4 VP;uniform mat4 M;uniform float ps;uniform float tm;varying vec4 vc;'+
  'void main(){vec4 P=VP*(M*vec4(p,1.0));gl_Position=P;gl_PointSize=clamp(z*ps/max(P.w,0.05),1.0,48.0);vc=c;vc.a*=0.8+0.2*sin(tm*3.0+p.x*7.0+p.y*5.0);}',
  'precision mediump float;varying vec4 vc;void main(){vec2 u=gl_PointCoord-0.5;float d=length(u)*2.0;if(d>1.0)discard;float a=(1.0-d);a=a*a*(0.6+0.4*a);gl_FragColor=vec4(vc.rgb*vc.a*a*1.6,1.0);}'],
 surf:['attribute vec3 p;attribute vec4 c;attribute vec3 uv;uniform mat4 VP;uniform mat4 M;varying vec4 vc;varying vec3 vu;void main(){gl_Position=VP*(M*vec4(p,1.0));vc=c;vu=uv;}',
  'precision mediump float;varying vec4 vc;varying vec3 vu;uniform float tm;'+
  'void main(){float a=vc.a;if(vu.x>=0.0){float fy=abs(fract(vu.y/3.2)-0.5);float fx=abs(fract(vu.x/2.6)-0.5);float g=smoothstep(0.42,0.5,fy)*0.9+smoothstep(0.44,0.5,fx)*0.5;'+
  'float win=step(0.18,fy)*step(0.16,fx)*step(fy,0.40)*step(fx,0.40);a=vc.a*(0.45+0.9*vu.z)+vc.a*1.2*g+vc.a*0.5*win*(0.6+0.4*sin(vu.x*1.7+vu.y*2.3));}'+
  'else if(vu.x<-1.5){float r=length(vu.yz);a=vc.a*(1.0-smoothstep(0.0,1.0,r))*(0.85+0.15*sin(tm*2.0-r*9.0));}'+
  'gl_FragColor=vec4(vc.rgb*a,1.0);}'],
 quad:['attribute vec2 p;varying vec2 v;void main(){v=p*0.5+0.5;gl_Position=vec4(p,0.0,1.0);}',''],
 bright:'precision mediump float;varying vec2 v;uniform sampler2D t;void main(){vec3 c=texture2D(t,v).rgb;float l=max(max(c.r,c.g),c.b);gl_FragColor=vec4(c*smoothstep(0.12,0.6,l),1.0);}',
 blur:'precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec2 dir;void main(){vec3 s=texture2D(t,v).rgb*0.2270270;'+
  's+=texture2D(t,v+dir*1.3846153).rgb*0.3162162;s+=texture2D(t,v-dir*1.3846153).rgb*0.3162162;s+=texture2D(t,v+dir*3.2307692).rgb*0.0702702;s+=texture2D(t,v-dir*3.2307692).rgb*0.0702702;gl_FragColor=vec4(s,1.0);}',
 comp:'precision mediump float;varying vec2 v;uniform sampler2D t;uniform sampler2D bl;uniform float bk;uniform float tm;uniform vec2 res;'+
  'void main(){vec3 c=texture2D(t,v).rgb+texture2D(bl,v).rgb*bk;float vg=1.0-0.55*pow(length(v-0.5)*1.25,2.2);float sl=0.965+0.035*sin(v.y*res.y*1.6+tm*4.0);'+
  'float nz=fract(sin(dot(v*res+tm,vec2(12.9898,78.233)))*43758.5453);c=c*vg*sl+vec3(0.006,0.012,0.02)*nz;gl_FragColor=vec4(1.0-exp(-c*1.25),1.0);}'
};
HGE.create=function(cv,opt){
  opt=opt||{};let gl=null;try{gl=cv.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:!!opt.keep})||cv.getContext('experimental-webgl');}catch(e){}
  if(!gl)return null;
  const der=!!gl.getExtension('OES_standard_derivatives');
  const E={gl,cv,der,objs:[],cam:{yaw:-0.85,pitch:0.42,dist:4,tgt:[0,0,0.6],fov:0.82,near:0.02,far:400},home:null,auto:opt.auto||0,t0:performance.now(),
    raf:0,on:true,bk:opt.bloom==null?1.15:opt.bloom,fb:null,dirty:true,onFrame:null,lim:{d0:0.3,d1:60,p0:-0.2,p1:1.5},clear:opt.clear||[0,0,0],last:0};
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))console.warn('hg26 shader',gl.getShaderInfoLog(o));return o;};
  const prog=(vs,fs)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))console.warn('hg26 link',gl.getProgramInfoLog(p));p.u={};p.a={};return p;};
  const S=HGE.SH,mfs=S.mesh[1].replace('#DER\n',der?'#extension GL_OES_standard_derivatives : enable\n':'').replace('#FW\n',der?'vec3 w=max(fwidth(vb),vec3(0.0001));':'vec3 w=vec3(0.02);');
  E.P={mesh:prog(S.mesh[0],mfs),line:prog(S.line[0],S.line[1]),pts:prog(S.pts[0],S.pts[1]),surf:prog(S.surf[0],S.surf[1]),
    bright:prog(S.quad[0],S.bright),blur:prog(S.quad[0],S.blur),comp:prog(S.quad[0],S.comp)};
  const U=(p,n)=>p.u[n]!==undefined?p.u[n]:(p.u[n]=gl.getUniformLocation(p,n)),A=(p,n)=>p.a[n]!==undefined?p.a[n]:(p.a[n]=gl.getAttribLocation(p,n));
  E.U=U;E.A=A;
  E.buf=(d)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,gl.STATIC_DRAW);b.n=d.length;return b;};
  E.qb=E.buf(new Float32Array([-1,-1,1,-1,-1,1,1,1]));
  /* ---------- objetos ---------- */
  E.add=o=>{o.vis=o.vis!==false;o.M=o.M||m4I();E.objs.push(o);E.dirty=true;return o;};
  E.remove=o=>{E.objs=E.objs.filter(x=>x!==o);E.free(o);};
  E.free=o=>{if(!o||!o.bufs)return;for(const k in o.bufs){try{gl.deleteBuffer(o.bufs[k]);}catch(e){}}o.bufs={};};
  E.clearObjs=()=>{E.objs.forEach(E.free);E.objs=[];};
  /* malha de holograma: v,f,cores (modelo do Gênesis), com bordas e malha fina */
  E.mesh=(m,o={})=>{const T=m.f.length,pos=new Float32Array(T*9),nor=new Float32Array(T*9),col=new Float32Array(T*9);
    const rgb=(m.colors||['#9AA5C0']).map(h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255]);
    let SN=null;try{SN=typeof g3normals==='function'?g3normals(m,40):null;}catch(e){SN=null;}
    for(let i=0;i<T;i++){const f=m.f[i],r=rgb[f[3]]||rgb[0];
      let fn=null;if(!SN){const a=m.v[f[0]],b=m.v[f[1]],c=m.v[f[2]];const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];fn=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];}
      for(let k=0;k<3;k++){const q=m.v[f[k]],j=i*9+k*3;pos[j]=q[0];pos[j+1]=q[1];pos[j+2]=q[2];
        if(SN){nor[j]=SN[j];nor[j+1]=SN[j+1];nor[j+2]=SN[j+2];}else{nor[j]=fn[0];nor[j+1]=fn[1];nor[j+2]=fn[2];}col[j]=r[0];col[j+1]=r[1];col[j+2]=r[2];}}
    let B;try{B=T>450000?null:(typeof holoBary==='function'?holoBary(m,T):null);}catch(e){B=null;}
    if(!B){B=new Float32Array(T*9);for(let t=0;t<T;t++)for(let k=0;k<3;k++)B[t*9+k*3+k]=1;}
    let z0=Infinity,z1=-Infinity;for(const q of m.v){if(q[2]<z0)z0=q[2];if(q[2]>z1)z1=q[2];}
    return E.add(Object.assign({k:'mesh',n:T*3,bufs:{p:E.buf(pos),n:E.buf(nor),b:E.buf(B),c:E.buf(col)},zmin:z0,zh:(z1-z0)||1,base:[0.56,0.96,0.92],gain:1,wireK:1},o));};
  /* linhas grossas com brilho: lista de polilinhas [[x,y,z],...], cor [r,g,b,a], largura em px */
  E.lines=(L,o={})=>{let ns=0;for(const pl of L)ns+=Math.max(0,pl.pts.length-1);
    const P=new Float32Array(ns*18),Q=new Float32Array(ns*18),SS=new Float32Array(ns*18),C=new Float32Array(ns*24),D=new Float32Array(ns*6);let i=0;
    for(const pl of L){const c=pl.c||o.c||[0.4,0.8,1,1],w=pl.w||o.w||2;let acc=0;
      for(let k=0;k+1<pl.pts.length;k++){const a=pl.pts[k],b=pl.pts[k+1],len=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
        const V=[[a,b,1,1,acc],[a,b,-1,1,acc],[b,a,1,-1,acc+len],[a,b,-1,1,acc],[b,a,-1,-1,acc+len],[b,a,1,-1,acc+len]];
        for(const [x,y,sd,kk,dd] of V){P.set(x,i*3);Q.set(y,i*3);SS[i*3]=sd;SS[i*3+1]=kk;SS[i*3+2]=w;C.set(c,i*4);D[i]=dd;i++;}acc+=len;}}
    return E.add(Object.assign({k:'line',n:i,bufs:{p:E.buf(P),q:E.buf(Q),s:E.buf(SS),c:E.buf(C),d:E.buf(D)},flow:0},o));};
  E.points=(P,C,Z,o={})=>E.add(Object.assign({k:'pts',n:P.length/3,bufs:{p:E.buf(P),c:E.buf(C),z:E.buf(Z)},ps:o.ps||1},o));
  E.surf=(P,C,UV,o={})=>E.add(Object.assign({k:'surf',n:P.length/3,bufs:{p:E.buf(P),c:E.buf(C),uv:E.buf(UV)}},o));
  E.update=(o,k,d)=>{gl.bindBuffer(gl.ARRAY_BUFFER,o.bufs[k]);gl.bufferData(gl.ARRAY_BUFFER,d,gl.DYNAMIC_DRAW);};
  /* ---------- câmera ---------- */
  E.eye=()=>{const c=E.cam,cp=Math.cos(c.pitch);return [c.tgt[0]+c.dist*cp*Math.cos(c.yaw),c.tgt[1]+c.dist*cp*Math.sin(c.yaw),c.tgt[2]+c.dist*Math.sin(c.pitch)];};
  E.vp=(w,h)=>{const c=E.cam;return m4.mul(m4.persp(c.fov,w/h,c.near,c.far),m4.look(E.eye(),c.tgt,[0,0,1]));};
  E.project=(p,o)=>{const w=E.cv.clientWidth,h=E.cv.clientHeight;const M=E.VPc||E.vp(w,h);const q=o&&o.M?m4x(o.M,p):p;
    const x=M[0]*q[0]+M[4]*q[1]+M[8]*q[2]+M[12],y=M[1]*q[0]+M[5]*q[1]+M[9]*q[2]+M[13],ww=M[3]*q[0]+M[7]*q[1]+M[11]*q[2]+M[15];
    if(ww<=0.001)return null;return {x:(x/ww*0.5+0.5)*w,y:(0.5-y/ww*0.5)*h,w:ww};};
  E.fit=(cx,cy,cz,R)=>{E.cam.tgt=[cx,cy,cz];const asp=(cv.clientWidth||1)/(cv.clientHeight||1),fy=E.cam.fov/2,fx=Math.atan(Math.tan(fy)*asp);E.cam.dist=R/Math.sin(Math.min(fx,fy))*1.08;E.lim.d0=R*0.25;E.lim.d1=R*9;E.cam.near=Math.max(0.005,R*0.01);E.cam.far=R*40;E.home={tgt:[cx,cy,cz],dist:E.cam.dist,yaw:E.cam.yaw,pitch:E.cam.pitch};E.dirty=true;};
  E.rot=(dy,dp)=>{E.cam.yaw+=dy;E.cam.pitch=Math.max(E.lim.p0,Math.min(E.lim.p1,E.cam.pitch+dp));E.dirty=true;};
  E.zoom=f=>{E.cam.dist=Math.max(E.lim.d0,Math.min(E.lim.d1,E.cam.dist*f));E.dirty=true;};
  E.pan=(dx,dy)=>{const c=E.cam,k=c.dist*0.0016,sy=Math.sin(c.yaw),cy=Math.cos(c.yaw);c.tgt[0]+=(sy*dx-cy*dy*Math.sin(c.pitch))*k*-1;c.tgt[1]+=(-cy*dx-sy*dy*Math.sin(c.pitch))*k*-1;c.tgt[2]+=dy*Math.cos(c.pitch)*k*0.3;E.dirty=true;};
  E.reset=()=>{if(E.home){E.cam.tgt=E.home.tgt.slice();E.cam.dist=E.home.dist;E.cam.yaw=E.home.yaw;E.cam.pitch=E.home.pitch;}E.dirty=true;};
  /* toque: um dedo gira, dois dedos aproximam/afastam e arrastam; duplo toque volta ao início */
  const ptr=new Map();let lastD=0,lastM=null,lastTap=0;
  cv.style.touchAction='none';
  cv.addEventListener('pointerdown',e=>{try{cv.setPointerCapture(e.pointerId);}catch(_){}ptr.set(e.pointerId,[e.clientX,e.clientY]);E.auto=0;lastD=0;lastM=null;
    if(ptr.size===1){const t=Date.now();if(t-lastTap<300)E.reset();lastTap=t;}});
  cv.addEventListener('pointermove',e=>{const o=ptr.get(e.pointerId);if(!o)return;const nw=[e.clientX,e.clientY];ptr.set(e.pointerId,nw);
    if(ptr.size===1)E.rot(-(nw[0]-o[0])*0.008,(nw[1]-o[1])*0.006);
    else if(ptr.size===2){const [a,b]=[...ptr.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      if(lastD)E.zoom(lastD/d);if(lastM)E.pan(mid[0]-lastM[0],mid[1]-lastM[1]);lastD=d;lastM=mid;}});
  const up=e=>{ptr.delete(e.pointerId);lastD=0;lastM=null;};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{e.preventDefault();E.zoom(1+Math.sign(e.deltaY)*0.1);},{passive:false});
  /* ---------- quadro ---------- */
  const tex=(w,h)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
    const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);return ok?{t,f,w,h}:null;};
  const fbs=(w,h)=>{if(E.fb&&E.fb.w===w&&E.fb.h===h)return E.fb;if(E.fb){for(const k of ['s','a','b'])if(E.fb[k]){gl.deleteTexture(E.fb[k].t);gl.deleteFramebuffer(E.fb[k].f);}}
    if(!E.bk){E.fb={w,h};return E.fb;}const bw=Math.max(8,w>>2),bh=Math.max(8,h>>2);const s=tex(w,h),a=tex(bw,bh),b=tex(bw,bh);E.fb=s&&a&&b?{w,h,s,a,b}:{w,h};return E.fb;};
  const quad=(p)=>{const l=A(p,'p');gl.bindBuffer(gl.ARRAY_BUFFER,E.qb);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.disableVertexAttribArray(l);};
  const bind=(p,list)=>list.map(([n,b,sz])=>{const l=A(p,n);if(l<0||!b)return -1;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,sz,gl.FLOAT,false,0,0);return l;});
  const unbind=L=>L.forEach(l=>{if(l>=0)gl.disableVertexAttribArray(l);});
  E.draw=(now)=>{
    const dpr=Math.min(opt.dpr||1.75,devicePixelRatio||1)*(typeof cfg!=='undefined'&&cfg.eco?0.7:1);
    const w=Math.max(2,Math.round(cv.clientWidth*dpr)),h=Math.max(2,Math.round(cv.clientHeight*dpr));if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
    const t=(now-E.t0)/1000,VP=E.vp(w,h),eye=E.eye();E.VPc=E.vp(cv.clientWidth||w,cv.clientHeight||h);
    const F=fbs(w,h),useB=!!(F.s);
    gl.bindFramebuffer(gl.FRAMEBUFFER,useB?F.s.f:null);gl.viewport(0,0,w,h);gl.clearColor(E.clear[0],E.clear[1],E.clear[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    for(const o of E.objs){if(!o.vis||!o.n)continue;const p=E.P[o.k];gl.useProgram(p);
      gl.uniformMatrix4fv(U(p,'VP'),false,new Float32Array(VP));gl.uniformMatrix4fv(U(p,'M'),false,new Float32Array(o.M));gl.uniform1f(U(p,'tm'),t);let L;
      if(o.k==='mesh'){gl.uniform3f(U(p,'eye'),eye[0],eye[1],eye[2]);gl.uniform1f(U(p,'zmin'),o.zmin);gl.uniform1f(U(p,'zh'),o.zh);gl.uniform3f(U(p,'base'),o.base[0],o.base[1],o.base[2]);
        gl.uniform1f(U(p,'gain'),o.gain);gl.uniform1f(U(p,'wireK'),o.wireK);L=bind(p,[['p',o.bufs.p,3],['n',o.bufs.n,3],['b',o.bufs.b,3],['c',o.bufs.c,3]]);gl.drawArrays(gl.TRIANGLES,0,o.n);}
      else if(o.k==='line'){gl.uniform2f(U(p,'vp'),w/dpr,h/dpr);gl.uniform1f(U(p,'flow'),o.flow||0);L=bind(p,[['p',o.bufs.p,3],['q',o.bufs.q,3],['s',o.bufs.s,3],['c',o.bufs.c,4],['d',o.bufs.d,1]]);gl.drawArrays(gl.TRIANGLES,0,o.n);}
      else if(o.k==='pts'){gl.uniform1f(U(p,'ps'),(o.ps||1)*h*0.5);L=bind(p,[['p',o.bufs.p,3],['c',o.bufs.c,4],['z',o.bufs.z,1]]);gl.drawArrays(gl.POINTS,0,o.n);}
      else{L=bind(p,[['p',o.bufs.p,3],['c',o.bufs.c,4],['uv',o.bufs.uv,3]]);gl.drawArrays(gl.TRIANGLES,0,o.n);}
      unbind(L);}
    gl.disable(gl.BLEND);
    if(useB){const P=E.P;
      gl.bindFramebuffer(gl.FRAMEBUFFER,F.a.f);gl.viewport(0,0,F.a.w,F.a.h);gl.useProgram(P.bright);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,F.s.t);gl.uniform1i(U(P.bright,'t'),0);quad(P.bright);
      for(let k=0;k<2;k++){gl.bindFramebuffer(gl.FRAMEBUFFER,F.b.f);gl.useProgram(P.blur);gl.bindTexture(gl.TEXTURE_2D,F.a.t);gl.uniform1i(U(P.blur,'t'),0);gl.uniform2f(U(P.blur,'dir'),(1.5+k)/F.a.w,0);quad(P.blur);
        gl.bindFramebuffer(gl.FRAMEBUFFER,F.a.f);gl.bindTexture(gl.TEXTURE_2D,F.b.t);gl.uniform2f(U(P.blur,'dir'),0,(1.5+k)/F.a.h);quad(P.blur);}
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.useProgram(P.comp);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,F.s.t);gl.uniform1i(U(P.comp,'t'),0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,F.a.t);gl.uniform1i(U(P.comp,'bl'),1);
      gl.uniform1f(U(P.comp,'bk'),E.bk);gl.uniform1f(U(P.comp,'tm'),t);gl.uniform2f(U(P.comp,'res'),w,h);quad(P.comp);gl.activeTexture(gl.TEXTURE0);}
  };
  const loop=now=>{if(!E.on)return;E.raf=requestAnimationFrame(loop);
    if(document.hidden)return;const hot=typeof HG26!=='undefined'&&HG26.hot;const minDt=(typeof cfg!=='undefined'&&cfg.eco)||hot?32:15;if(now-E.last<minDt)return;const dt=Math.min(100,now-(E.last||now));E.last=now;
    if(E.auto)E.rot(E.auto*dt/1000,0);if(E.onFrame)try{E.onFrame(now,dt);}catch(e){console.warn('hg26 frame',e);}
    try{E.draw(now);}catch(e){console.warn('hg26 draw',e);}};
  E.start=()=>{E.on=true;cancelAnimationFrame(E.raf);E.raf=requestAnimationFrame(loop);HGE.list.add(E);};
  E.stop=()=>{E.on=false;cancelAnimationFrame(E.raf);HGE.list.delete(E);};
  E.destroy=()=>{E.stop();E.clearObjs();try{const x=gl.getExtension('WEBGL_lose_context');x&&x.loseContext();}catch(e){}};
  return E;
};
function m4I(){return [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];}
function m4x(M,p){return [M[0]*p[0]+M[4]*p[1]+M[8]*p[2]+M[12],M[1]*p[0]+M[5]*p[1]+M[9]*p[2]+M[13],M[2]*p[0]+M[6]*p[1]+M[10]*p[2]+M[14]];}
function m4ST(s,tx,ty,tz){return [s,0,0,0,0,s,0,0,0,0,s,0,tx,ty,tz,1];}
/* círculo (para anéis e base) */
function hgCircle(cx,cy,z,r,n){const P=[];for(let i=0;i<=n;i++){const a=i/n*Math.PI*2;P.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r,z]);}return P;}
/* disco de luz (gradiente do centro para a borda): uv.x=-2 liga o gradiente radial do sombreador */
function hgDisc(E,cx,cy,z,r,col,a){const P=[],C=[],UV=[],n=72;for(let i=0;i<n;i++){const a0=i/n*Math.PI*2,a1=(i+1)/n*Math.PI*2;
  P.push(cx,cy,z,cx+Math.cos(a0)*r,cy+Math.sin(a0)*r,z,cx+Math.cos(a1)*r,cy+Math.sin(a1)*r,z);
  for(const [u,v] of [[0,0],[Math.cos(a0),Math.sin(a0)],[Math.cos(a1),Math.sin(a1)]]){C.push(col[0],col[1],col[2],a);UV.push(-2,u,v);}}
  return E.surf(new Float32Array(P),new Float32Array(C),new Float32Array(UV));}
/* comandos de voz comuns às telas de holograma (girar, aproximar, vistas) */
function hgVoiceCtl(E,n){
  if(!E)return null;const deg=(n.match(/(\d{1,3})\s*(graus|°)/)||[])[1];const ang=deg?(+deg)*Math.PI/180:Math.PI/4;
  if(/\b(pare|para|parar) de girar\b|\bfique parado\b|\btrav\w* (a rotacao|o giro)\b/.test(n)){E.auto=0;return 'Parei de girar.';}
  if(/\bgir\w* (sozinho|devagar|sem parar)\b|\bcontinu\w* girando\b|\bmodo vitrine\b/.test(n)){E.auto=0.35;return 'Girando sozinho.';}
  if(/\b(gir\w*|rod\w*|vir\w*)\b/.test(n)&&/\b(esquerda)\b/.test(n)){E.auto=0;E.rot(ang,0);return 'Girei para a esquerda.';}
  if(/\b(gir\w*|rod\w*|vir\w*)\b/.test(n)){E.auto=0;E.rot(-ang,0);return deg?`Girei ${deg} graus.`:'Girei.';}
  if(/\b(aproxim\w*|zoom|amplia\w*|chegue? mais perto|mais perto|aument\w*)\b/.test(n)){E.zoom(0.7);return 'Aproximei.';}
  if(/\b(afast\w*|mais longe|diminu\w*|reduz\w*)\b/.test(n)){E.zoom(1.4);return 'Afastei.';}
  if(/\bvista de cima\b|\bde cima\b/.test(n)){E.cam.pitch=E.lim.p1;E.dirty=true;return 'Vista de cima.';}
  if(/\bvista de frente\b|\bde frente\b/.test(n)){E.cam.pitch=0.12;E.cam.yaw=-Math.PI/2;return 'Vista de frente.';}
  if(/\bvista (de|do) lado\b|\bde lado\b|\blateral\b/.test(n)){E.cam.pitch=0.12;E.cam.yaw=0;return 'Vista de lado.';}
  if(/\b(centraliz\w*|recentraliz\w*|volt\w* ao (inicio|normal)|vista (inicial|normal))\b/.test(n)){E.reset();return 'Voltei para a vista inicial.';}
  return null;
}
/* mãos (câmera do HUD): pinça e arraste gira; pinça com as duas mãos aproxima/afasta; punho fechado 1 s fecha */
if(typeof gestProcess==='function'){const _gp26=gestProcess;gestProcess=function(res,s,now){
  const T=HGE.hand;if(!T||!T.E||!T.E.on)return _gp26.apply(this,arguments);
  const LL=res&&res.landmarks||[];if(!LL.length){T.p=null;T.two=0;return;}
  const H=LL.map((l,i)=>{try{return g24Hand(l,res,i,s);}catch(e){return null;}}).filter(Boolean);if(!H.length)return;
  if(H[0].mp==='Closed_Fist'){if(!T.fist)T.fist=now;if(now-T.fist>1000){T.fist=0;try{T.close&&T.close();}catch(e){}showSub&&showSub('Fechado.');}return;}T.fist=0;
  const pin=H.filter(h=>h.pinch);
  if(pin.length>=2){const d=Math.hypot(pin[0].P[8].x-pin[1].P[8].x,pin[0].P[8].y-pin[1].P[8].y);if(T.two)T.E.zoom(T.two/d);T.two=d;T.p=null;return;}T.two=0;
  if(pin.length===1){const h=pin[0],pt={x:(h.P[4].x+h.P[8].x)/2,y:(h.P[4].y+h.P[8].y)/2};if(T.p){T.E.auto=0;T.E.rot(-(pt.x-T.p.x)*0.01,(pt.y-T.p.y)*0.008);}T.p=pt;return;}
  T.p=null;
};}

/* ======================================================= holograma de objetos */
const HG26={on:false,E:null,el:null,m:null,title:'',pending:0,obj:null,hot:false,base:null,parts:null};
if(typeof cfg!=='undefined'&&!cfg.hg26)cfg.hg26={cor:'verde'};
const HG_COR={verde:[0.56,0.96,0.92],azul:[0.36,0.72,1.0],ciano:[0.40,0.92,1.0],roxo:[0.70,0.55,1.0],dourado:[1.0,0.82,0.45]};
coreCSS(`#hg26{position:fixed;inset:0;z-index:72;background:#000;display:none;color:#dffcff;font-family:Inter,sans-serif}
#hg26.on{display:block}#hg26 canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#hg26 .hgx{position:absolute;right:14px;top:calc(env(safe-area-inset-top) + 12px);width:42px;height:42px;border-radius:50%;border:1px solid rgba(127,243,255,.45);background:rgba(4,20,28,.55);color:#bff;font-size:20px;line-height:40px;text-align:center;backdrop-filter:blur(6px)}
#hg26 .hgt{position:absolute;left:16px;top:calc(env(safe-area-inset-top) + 14px);pointer-events:none;text-shadow:0 0 10px rgba(80,240,255,.7)}
#hg26 .hgt b{display:block;font:700 15px/1.2 Orbitron,Inter,sans-serif;letter-spacing:.12em;color:#e8ffff}#hg26 .hgt small{font-size:12px;color:#8ff3f0;letter-spacing:.04em}
#hg26 .hgh{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 14px);text-align:center;font-size:11.5px;color:rgba(170,255,250,.72);pointer-events:none;letter-spacing:.03em}
#hg26 .hgb{position:absolute;right:14px;bottom:calc(env(safe-area-inset-bottom) + 42px);display:flex;flex-direction:column;gap:8px}
#hg26 .hgb button{border:1px solid rgba(127,243,255,.4);background:rgba(4,20,28,.55);color:#cfffff;border-radius:12px;padding:8px 10px;font-size:12px;backdrop-filter:blur(6px)}`);
function hgEl(){
  if(HG26.el)return HG26.el;const el=document.createElement('div');el.id='hg26';
  el.innerHTML=`<canvas></canvas><div class="hgt"><b id="hg26t">HOLOGRAMA</b><small id="hg26s"></small></div><div class="hgx" id="hg26x" role="button" aria-label="Fechar">✕</div>
   <div class="hgb"><button data-a="spin">⟳ girar</button><button data-a="cor">◐ cor</button><button data-a="print">⎙ imprimir</button></div>
   <div class="hgh">Arraste para girar · dois dedos aproximam · diga “fechar o holograma”</div>`;
  document.body.appendChild(el);HG26.el=el;
  el.querySelector('#hg26x').onclick=()=>hgClose();
  el.querySelector('.hgb').onclick=e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset.a;
    if(a==='spin'){if(HG26.E)HG26.E.auto=HG26.E.auto?0:0.35;}else if(a==='cor'){const k=Object.keys(HG_COR),i=(k.indexOf(cfg.hg26.cor)+1)%k.length;hgCor(k[i]);}
    else if(a==='print'){hgClose();handleUser('imprimir');}};
  return el;
}
function hgCor(c){if(!HG_COR[c])return false;cfg.hg26.cor=c;saveCfg();if(HG26.obj)HG26.obj.base=HG_COR[c];if(HG26.parts){for(const o of HG26.parts)if(o.baseCol)o.c0=HG_COR[c];hgBaseRebuild();}return true;}
function hgBaseRebuild(){const E=HG26.E;if(!E||!HG26.base)return;for(const o of HG26.base)E.remove(o);hgBaseMake();}
function hgBaseMake(){
  const E=HG26.E,R=HG26.R||1,c=HG_COR[cfg.hg26.cor]||HG_COR.verde,L=[];
  for(const [f,a,w] of [[1.0,0.85,1.6],[1.18,0.55,1.3],[1.4,0.32,1.1]])L.push({pts:hgCircle(0,0,0.002,R*f,96),c:[c[0],c[1],c[2],a],w});
  const ticks=[];for(let i=0;i<48;i++){const a=i/48*Math.PI*2,r0=R*1.46,r1=R*(i%4?1.5:1.56);ticks.push({pts:[[Math.cos(a)*r0,Math.sin(a)*r0,0.002],[Math.cos(a)*r1,Math.sin(a)*r1,0.002]],c:[c[0],c[1],c[2],0.4],w:1});}
  const o1=E.lines(L.concat(ticks)),o2=hgDisc(E,0,0,0,R*1.45,c,0.35);
  /* faixa de varredura que sobe e desce */
  const sc=E.lines([{pts:hgCircle(0,0,0,R*1.05,96),c:[c[0],c[1],c[2],0.55],w:1.4}]);
  /* partículas subindo */
  const N=260,P=new Float32Array(N*3),C=new Float32Array(N*4),Z=new Float32Array(N);HG26.pp=[];
  for(let i=0;i<N;i++){const a=Math.random()*Math.PI*2,r=Math.sqrt(Math.random())*R*1.3;HG26.pp.push([Math.cos(a)*r,Math.sin(a)*r,Math.random()*HG26.H,0.15+Math.random()*0.5]);C.set([c[0],c[1],c[2],0.35+Math.random()*0.4],i*4);Z[i]=0.012+Math.random()*0.02;}
  const pt=E.points(P,C,Z,{ps:1});HG26.base=[o1,o2,sc,pt];HG26.scan=sc;HG26.ptO=pt;HG26.ptA=P;
}
function hgOpen(m,title,opt={}){
  if(!m||!m.v||!m.f||!m.f.length)return `Não há modelo para mostrar como holograma, ${U()}.`;
  const el=hgEl();el.classList.add('on');document.body.classList.add('hg26on');
  if(HG26.E){HG26.E.destroy();HG26.E=null;}
  const cv0=el.querySelector('canvas'),cv=cv0.cloneNode();cv0.replaceWith(cv);
  const E=HGE.create(cv,{auto:0.3});if(!E){hgClose();return `Este celular não conseguiu desenhar o holograma, ${U()}.`;}
  HG26.E=E;HG26.on=true;HG26.opened=(HG26.opened||0)+1;HG26.m=m;HG26.title=title||m.name||'Holograma';
  /* modelo em metros "de vitrine": 1,6 unidade de altura, apoiado no disco */
  let mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];for(const q of m.v)for(let k=0;k<3;k++){if(q[k]<mn[k])mn[k]=q[k];if(q[k]>mx[k])mx[k]=q[k];}
  const dx=mx[0]-mn[0],dy=mx[1]-mn[1],dz=mx[2]-mn[2],big=Math.max(dx,dy,dz)||1,s=1.6/big;
  HG26.H=dz*s;HG26.R=Math.max(0.35,Math.hypot(dx,dy)*s*0.5*0.85);
  const o=E.mesh(m,{base:HG_COR[cfg.hg26.cor]||HG_COR.verde,M:m4ST(s,-(mn[0]+dx/2)*s,-(mn[1]+dy/2)*s,-mn[2]*s+0.02),gain:m.f.length>150000?0.75:1,wireK:m.f.length>120000?0.6:1});
  o.zmin=0.02;o.zh=HG26.H||1;HG26.obj=o;hgBaseMake();
  E.fit(0,0,HG26.H*0.48,Math.max(HG26.H*0.62,HG26.R*1.1));E.cam.pitch=0.32;E.home.pitch=0.32;E.lim.p0=-0.15;
  const tsc=performance.now();
  E.onFrame=(now,dt)=>{const t=(now-tsc)/1000;
    if(HG26.scan){const z=HG26.H*(0.5-0.5*Math.cos(t*0.9));HG26.scan.M=m4ST(1,0,0,z);}
    if(HG26.pp){const P=HG26.ptA;for(let i=0;i<HG26.pp.length;i++){const q=HG26.pp[i];q[2]+=q[3]*dt/1000*0.5;if(q[2]>HG26.H*1.15)q[2]=0;P[i*3]=q[0];P[i*3+1]=q[1];P[i*3+2]=q[2];}E.update(HG26.ptO,'p',P);}
    if(++HG26.fc%120===0)hgThermal();};
  HG26.fc=0;E.start();HGE.hand={E,close:hgClose};
  const f=x=>x>=100?Math.round(x):Math.round(x*10)/10;
  el.querySelector('#hg26t').textContent=String(HG26.title).toUpperCase().slice(0,32);
  el.querySelector('#hg26s').textContent=`${f(dx)} × ${f(dy)} × ${f(dz)} mm · ${m.f.length.toLocaleString('pt-BR')} triângulos`;
  return null;
}
function hgThermal(){try{if(typeof AurenNative!=='undefined'&&typeof AurenNative.thermal==='function'){const t=+AurenNative.thermal();HG26.hot=t>=2;}}catch(e){}}
function hgClose(){HG26.on=false;if(HG26.E){HG26.E.destroy();HG26.E=null;}if(HG26.el)HG26.el.classList.remove('on');document.body.classList.remove('hg26on');HG26.obj=null;HG26.base=null;HG26.pp=null;if(HGE.hand&&HGE.hand.close===hgClose)HGE.hand=null;}
const _back26=window.__back;window.__back=()=>{if(HG26.on){hgClose();return true;}return _back26?_back26():false;};
/* o último modelo (do HUD, do visualizador ou da memória) */
function hgLast(){if(typeof H3!=='undefined'&&H3.on&&(H3.full||H3.m))return {m:H3.full||H3.m,t:H3.title};if(typeof lastModel!=='undefined'&&lastModel&&lastModel.mesh)return {m:lastModel.mesh,t:lastModel.title};
  if(typeof v3Model!=='undefined'&&v3Model)return {m:v3Model,t:v3Title};return null;}
/* “gere um holograma de …”: o mesmo gerador dos modelos 3D; o resultado abre aqui em vez do visualizador comum */
if(typeof openViewer==='function'){const _ov26=openViewer;openViewer=function(m,title,name){
  if(HG26.pending&&Date.now()<HG26.pending){HG26.pending=0;try{if(typeof memProjectSave==='function')memProjectSave(m,title,{file:name});}catch(e){}v3Model=m;v3Title=title||'Modelo 3D';v3Name=name||null;hgOpen(m,title);return;}
  return _ov26.apply(this,arguments);};}
/* holograma: uma passada do gerador (o modo “projeto grande”, em lotes, fica para quando você pede um projeto) */
if(typeof bpWanted==='function'){const _bw26=bpWanted;bpWanted=function(n){if(HG26.pending&&Date.now()<HG26.pending)return false;return _bw26.apply(this,arguments);};}
const HG_DETALHE=' (vai ser exibido como holograma: capriche nos detalhes que aparecem de longe; use de 30 a 90 peças, quinas arredondadas com "raio" e frisos de painel: caixas finas de 0,8 mm de relevo sobre as superfícies grandes)';
async function hgMake(obj,raw){
  if(typeof make3D!=='function')return `O gerador 3D não está disponível, ${U()}.`;
  if(HG26.on)hgClose();const n0=HG26.opened||0;
  HG26.pending=Date.now()+15*60000;holoText&&holoText('GERANDO O HOLOGRAMA');
  let r;try{r=await make3D(`modelo 3D de ${obj}${HG_DETALHE}`,false);}finally{HG26.pending=0;}
  const txt=typeof r==='string'?r:(r&&r.text)||'';
  if((HG26.opened||0)===n0||!HG26.on)return txt||`Não consegui gerar o holograma, ${U()}.`;
  return txt.replace(/^Peça pronta,/,'Holograma pronto,').replace(/\s*Arquivo\s+\S+.*$/,'')+' Diga “fechar o holograma” para sair, ou “imprimir” para mandar para a impressora.';
}
SKILLS.unshift({n:'holo26',t:/\bholograma\b|\bholografic\w*\b/,run:async(m,raw,n)=>{
  if(/\b(cidade|bairro|mapa|ambiente|sala|casa|comodo)\b/.test(n))return null; /* o mapa holográfico cuida */
  if(/\b(modo|estilo|efeito|visual) (de )?(holograma|holografico)\b/.test(n)&&!/\bholograma (de|do|da)\b/.test(n))return null;
  if(/\b(fech\w*|sai\w*|tir\w*|escond\w*|desliga\w*) (o |do |esse |este )?holograma\b/.test(n)){if(!HG26.on)return null;hgClose();return `Holograma fechado, ${U()}.`;}
  const cor=(n.match(/\b(verde|azul|ciano|roxo|dourado)\b/)||[])[1];
  if(HG26.on&&cor&&/\b(cor|deix\w*|mud\w*|troc\w*|fica\w*)\b/.test(n)){hgCor(cor);return `Holograma ${cor}, ${U()}.`;}
  const gm=raw.match(/holograma\s+(?:de|do|da|dos|das|com)\s+(.+)$/i),obj=gm?gm[1].replace(/[.!?]+$/,'').trim():'';
  const isLast=!obj||/^(o |a )?(ultim[oa]|ess[ea]|est[ea]|isso|isto|disso|disto|modelo|peca|objeto)( (modelo|peca|objeto|que (fizemos|fiz|voce fez|criamos)))?$/.test(norm(obj));
  const vGen=/\b(gere|gera|gerar|crie|cria|criar|faca|faz|fazer|monte|montar|modele|modelar|projete|desenhe|quero|preciso|me de)\b/.test(n),vShow=/\b(mostr\w*|abr\w*|exib\w*|ver|veja|coloqu\w*|coloca|transform\w*|vir\w*)\b/.test(n);
  if(obj&&!isLast&&(vGen||vShow)){if(obj.length<2)return `Holograma de quê, ${U()}?`;return hgMake(obj,raw);}
  if(vGen||vShow||/\b(como|em|num) holograma\b/.test(n)){
    const L=hgLast();if(!L)return `Ainda não há um modelo para mostrar, ${U()}. Diga, por exemplo: “gere um holograma de uma nave espacial”.`;
    const e=hgOpen(L.m,L.t);return e||`Aqui está ${L.t||'o modelo'} como holograma, ${U()}. Arraste para girar ou diga “gire 90 graus”.`;}
  if(HG26.on){const r=hgVoiceCtl(HG26.E,n);if(r)return r;}
  return null;}});
/* com o holograma aberto, girar/aproximar/afastar vão para ele */
SKILLS.unshift({n:'holo26-ctl',t:/\b(gir\w*|rod\w*|vir\w*|aproxim\w*|afast\w*|zoom|amplia\w*|mais perto|mais longe|vista de|de cima|de frente|de lado|pare de girar|centraliz\w*|fech\w*|sai\w*)\b/,run:(m,raw,n)=>{
  if(!HG26.on)return null;if(/\b(fech\w*|sai\w*)\b/.test(n)&&!/\b(mapa|cidade)\b/.test(n)){hgClose();return `Holograma fechado, ${U()}.`;}
  return hgVoiceCtl(HG26.E,n);}});
AUREN.reg('holo26','Gênesis Holo','Holograma translúcido de objetos (v26)',()=>({s:'ok',d:HG26.on?`Mostrando: ${HG26.title}`:'Diga “gere um holograma de …”'}));
/* bordas das peças (antes no holo.js, que saiu na v30 junto com o visualizador antigo) */
function holoBary(m,T){
  const V=m.v,F=m.f,key=new Map(),wid=new Int32Array(V.length);
  for(let i=0;i<V.length;i++){const q=V[i],k=Math.round(q[0]*100)+','+Math.round(q[1]*100)+','+Math.round(q[2]*100);let w=key.get(k);if(w===undefined){w=key.size;key.set(k,w);}wid[i]=w;}
  const NV=key.size||1,fn=new Float32Array(T*3);
  for(let t=0;t<T;t++){const f=F[t],a=V[f[0]],b=V[f[1]],c=V[f[2]];const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;fn[t*3]=nx/l;fn[t*3+1]=ny/l;fn[t*3+2]=nz/l;}
  const E=new Map(),ek=(a,b)=>a<b?a*NV+b:b*NV+a,vid=t=>[wid[F[t][0]],wid[F[t][1]],wid[F[t][2]]];
  for(let t=0;t<T;t++){const w=vid(t);for(let j=0;j<3;j++){const a=w[(j+1)%3],b=w[(j+2)%3];if(a===b)continue;const k=ek(a,b),e=E.get(k);if(e===undefined)E.set(k,[t,1,-1]);else{e[1]++;if(e[2]<0)e[2]=t;}}}
  const B=new Float32Array(T*9);
  for(let t=0;t<T;t++){const w=vid(t),add=[1,1,1];
    for(let j=0;j<3;j++){const a=w[(j+1)%3],b=w[(j+2)%3];if(a===b)continue;const e=E.get(ek(a,b));let feat=true;
      if(e&&e[1]===2){const o=e[0]===t?e[2]:e[0];if(o>=0){const d=fn[t*3]*fn[o*3]+fn[t*3+1]*fn[o*3+1]+fn[t*3+2]*fn[o*3+2];feat=d<0.85;}}
      add[j]=feat?0:1;}
    for(let k=0;k<3;k++){const o=t*9+k*3;for(let j=0;j<3;j++)B[o+j]=(k===j?1:0)+add[j];}}
  return B;
}
