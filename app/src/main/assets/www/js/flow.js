/* ======================================================= v24: FLUXO ÓPTICO (movimento da imagem, código próprio, sem OpenCV) */
/* Lucas–Kanade em pirâmide (3 níveis) sobre uma cópia pequena da câmera, em tons de cinza:
   • pontos: segue punhos, cotovelos, joelhos e tornozelos entre um quadro e outro (velocidade mais rápida e mais
     fina que a dos pontos do corpo sozinhos) e o rastro de cada um;
   • campo denso: o movimento de cada bloco da imagem (mapa de calor do movimento);
   • movimento da câmera: o fundo (fora da pessoa) diz quanto a câmera se mexeu; isso é descontado,
     e o giroscópio avisa quando a cabeça girou rápido demais para confiar;
   • aproximação: a pessoa “crescendo” na imagem (divergência) mostra que ela avança ou recua;
   • início de golpe, finta (começa e para no meio) e impacto (freada brusca).
   Só trabalha em áreas pequenas para não esquentar o celular. */
const FLOW={W:192,H:0,cv:null,cx:null,P:null,C:null,t:0,dt:.033,n:0,grid:null,ego:[0,0],egoOk:false,gyroFast:false,div:0,energy:0,bgEnergy:0,ms:0};
/* imagem em cinza + pirâmide (cada nível com metade do tamanho) */
function flowGray(src,sw,sh){
  const W=FLOW.W,H=Math.max(16,Math.round(W*sh/sw));FLOW.H=H;
  if(!FLOW.cv){FLOW.cv=document.createElement('canvas');FLOW.cx=FLOW.cv.getContext('2d',{willReadFrequently:true});}
  if(FLOW.cv.width!==W||FLOW.cv.height!==H){FLOW.cv.width=W;FLOW.cv.height=H;FLOW.P=null;}
  FLOW.cx.drawImage(src,0,0,W,H);const d=FLOW.cx.getImageData(0,0,W,H).data;const g=new Float32Array(W*H);
  for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=d[j]*.299+d[j+1]*.587+d[j+2]*.114;
  return flowPyr(g,W,H);
}
function flowPyr(g,W,H){
  const L=[{g,w:W,h:H}];
  /* cada nível: suaviza (Gauss 1-4-6-4-1, evita serrilhado) e reduz pela metade */
  for(let k=1;k<3;k++){const p=L[k-1],w=p.w>>1,h=p.h>>1;if(w<8||h<8)break;const o=new Float32Array(w*h),t=new Float32Array(p.w*h);const pw=p.w,ph=p.h,g0=p.g;
    const cl=(v,m)=>v<0?0:v>m?m:v;
    for(let y=0;y<h;y++){const yy=y*2;for(let x=0;x<pw;x++){t[y*pw+x]=(g0[cl(yy-2,ph-1)*pw+x]+4*g0[cl(yy-1,ph-1)*pw+x]+6*g0[yy*pw+x]+4*g0[cl(yy+1,ph-1)*pw+x]+g0[cl(yy+2,ph-1)*pw+x])/16;}}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const xx=x*2,r=y*pw;o[y*w+x]=(t[r+cl(xx-2,pw-1)]+4*t[r+cl(xx-1,pw-1)]+6*t[r+xx]+4*t[r+cl(xx+1,pw-1)]+t[r+cl(xx+2,pw-1)])/16;}
    L.push({g:o,w,h});}
  for(const l of L){/* gradientes (diferença central) */const {g,w,h}=l;const ix=new Float32Array(w*h),iy=new Float32Array(w*h);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;/* Scharr: derivada já suavizada, converge melhor */
      ix[i]=(3*(g[i-w+1]-g[i-w-1])+10*(g[i+1]-g[i-1])+3*(g[i+w+1]-g[i+w-1]))/32;iy[i]=(3*(g[i+w-1]-g[i-w-1])+10*(g[i+w]-g[i-w])+3*(g[i+w+1]-g[i-w+1]))/32;}l.ix=ix;l.iy=iy;}
  return L;
}
const flowAt=(l,x,y)=>{if(x<0)x=0;if(y<0)y=0;if(x>l.w-1.001)x=l.w-1.001;if(y>l.h-1.001)y=l.h-1.001;const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,i=y0*l.w+x0,g=l.g;
  return g[i]*(1-fx)*(1-fy)+g[i+1]*fx*(1-fy)+g[i+l.w]*(1-fx)*fy+g[i+l.w+1]*fx*fy;};
/* Lucas–Kanade em pirâmide: posição (x,y) no quadro anterior → deslocamento até o atual (pixels da imagem pequena) */
function flowLK(A,B,x,y,r=4,it=6){
  let gx=0,gy=0;const top=Math.min(A.length,B.length)-1;
  for(let k=top;k>=0;k--){
    const a=A[k],b=B[k],s=1/(1<<k),px=x*s,py=y*s;let G11=0,G12=0,G22=0;
    const xs=[],ys=[],I0=[],IX=[],IY=[];
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const qx=px+dx,qy=py+dy;if(qx<1||qy<1||qx>=a.w-2||qy>=a.h-2)continue;
      /* janela na posição exata (sub-pixel), como no OpenCV */
      const x0=qx|0,y0=qy|0,fx=qx-x0,fy=qy-y0,i=y0*a.w+x0,w00=(1-fx)*(1-fy),w10=fx*(1-fy),w01=(1-fx)*fy,w11=fx*fy,W=a.w;
      const bl=A_=>A_[i]*w00+A_[i+1]*w10+A_[i+W]*w01+A_[i+W+1]*w11;
      const ix=bl(a.ix),iy=bl(a.iy);G11+=ix*ix;G12+=ix*iy;G22+=iy*iy;xs.push(qx);ys.push(qy);I0.push(bl(a.g));IX.push(ix);IY.push(iy);}
    const det=G11*G22-G12*G12;if(det<1e-3||xs.length<9){gx*=2;gy*=2;if(k===0)return null;continue;}
    let vx=0,vy=0;
    for(let n=0;n<it;n++){let b1=0,b2=0;for(let m=0;m<xs.length;m++){const d=I0[m]-flowAt(b,xs[m]+gx+vx,ys[m]+gy+vy);b1+=d*IX[m];b2+=d*IY[m];}
      const ex=(G22*b1-G12*b2)/det,ey=(G11*b2-G12*b1)/det;vx+=ex;vy+=ey;if(ex*ex+ey*ey<.0009)break;}
    gx+=vx;gy+=vy;if(k>0){gx*=2;gy*=2;}
    if(k===0){/* qualidade: menor autovalor da janela e erro final */const tr=G11+G22,mn=(tr-Math.sqrt(Math.max(0,tr*tr-4*det)))/2;
      let e=0;for(let m=0;m<xs.length;m++)e+=Math.abs(I0[m]-flowAt(b,xs[m]+gx,ys[m]+gy));return {dx:gx,dy:gy,q:mn/xs.length,err:e/xs.length};}
  }
  return null;
}
/* um novo quadro: guarda o anterior e calcula o campo denso */
function flowStep(src,sw,sh,o={}){
  const t0=performance.now();const C=flowGray(src,sw,sh);const P=FLOW.C;FLOW.P=P;FLOW.C=C;
  const now=performance.now();FLOW.dt=FLOW.t?Math.max(.008,Math.min(.2,(now-FLOW.t)/1000)):.033;FLOW.t=now;FLOW.n++;
  FLOW.gyroFast=typeof SF!=='undefined'&&sfFresh()&&Math.hypot(...SF.rate)>2.2;
  if(!P||P[0].w!==C[0].w||P[0].h!==C[0].h){FLOW.grid=null;FLOW.ms=performance.now()-t0;return false;}
  if(o.dense!==false)flowDense(o.box,o.mask);
  FLOW.ms=performance.now()-t0;return true;
}
/* campo denso em blocos (só no nível do meio da pirâmide, janela pequena) */
function flowDense(box,mask){
  const P=FLOW.P,C=FLOW.C;if(!P||!C)return;const W=C[0].w,H=C[0].h,step=12,gw=Math.floor((W-12)/step),gh=Math.floor((H-12)/step);
  const g={gw,gh,step,u:new Float32Array(gw*gh),v:new Float32Array(gw*gh),ok:new Uint8Array(gw*gh),fg:new Uint8Array(gw*gh)};
  const bx=[],by=[];
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const x=8+i*step,y=8+j*step,k=j*gw+i;const r=flowLK(P,C,x,y,3,4);if(!r||r.q<.8||r.err>18)continue;g.u[k]=r.dx;g.v[k]=r.dy;g.ok[k]=1;
    const inP=box&&x>=box.x&&y>=box.y&&x<=box.x+box.w&&y<=box.y+box.h||mask&&mask(x/W,y/H);g.fg[k]=inP?1:0;if(!inP){bx.push(r.dx);by.push(r.dy);}}
  /* movimento da câmera = mediana do fundo */
  const med=a=>{if(!a.length)return 0;const s=a.slice().sort((p,q)=>p-q);return s[s.length>>1];};
  FLOW.egoOk=bx.length>=8;FLOW.ego=FLOW.egoOk?[med(bx),med(by)]:[0,0];
  /* energia do movimento (dentro e fora da pessoa) e divergência (aproximação) */
  let e=0,ne=0,be=0,nb=0,cx=0,cy=0,nf=0;for(let k=0;k<g.u.length;k++){if(!g.ok[k])continue;const u=g.u[k]-FLOW.ego[0],v=g.v[k]-FLOW.ego[1],m=Math.hypot(u,v);if(g.fg[k]){e+=m;ne++;cx+=k%gw;cy+=(k/gw)|0;nf++;}else{be+=m;nb++;}}
  FLOW.energy=ne?e/ne/FLOW.dt:0;FLOW.bgEnergy=nb?be/nb/FLOW.dt:0;
  if(nf>=6){cx/=nf;cy/=nf;let num=0,den=0;for(let k=0;k<g.u.length;k++){if(!g.ok[k]||!g.fg[k])continue;const rx=(k%gw)-cx,ry=((k/gw)|0)-cy;num+=(g.u[k]-FLOW.ego[0])*rx*step+(g.v[k]-FLOW.ego[1])*ry*step;den+=(rx*rx+ry*ry)*step*step;}
    const d=den>0?num/den/FLOW.dt:0;FLOW.div=FLOW.div*.7+d*.3;}else FLOW.div*=.8;
  FLOW.grid=g;
}
/* velocidade de um ponto (coordenadas 0..1 do vídeo) entre o quadro anterior e o atual, já sem o movimento da câmera.
   Usa a mediana de 5 pontinhos ao redor (pele lisa tem pouca textura). Devolve px/s da imagem pequena e a confiança. */
function flowPoint(nx,ny){
  const P=FLOW.P,C=FLOW.C;if(!P||!C)return null;const W=C[0].w,H=C[0].h,x=nx*W,y=ny*H;if(x<4||y<4||x>W-4||y>H-4)return null;
  const us=[],vs=[];for(const [ox,oy] of [[0,0],[-3,0],[3,0],[0,-3],[0,3]]){const r=flowLK(P,C,x+ox,y+oy,4,6);if(r&&r.q>.5&&r.err<25){us.push(r.dx);vs.push(r.dy);}}
  if(us.length<2)return null;us.sort((a,b)=>a-b);vs.sort((a,b)=>a-b);const u=us[us.length>>1]-FLOW.ego[0],v=vs[vs.length>>1]-FLOW.ego[1];
  return {vx:u/FLOW.dt,vy:v/FLOW.dt,sp:Math.hypot(u,v)/FLOW.dt,conf:us.length/5*(FLOW.gyroFast?.3:1),w:W};
}
/* mapa de calor do movimento (para o HUD): desenha no contexto x, no tamanho W×H */
function flowHeat(x,W,H,alpha=.5){
  const g=FLOW.grid;if(!g)return;const sx=W/FLOW.C[0].w,sy=H/FLOW.C[0].h,bw=g.step*sx,bh=g.step*sy;
  for(let j=0;j<g.gh;j++)for(let i=0;i<g.gw;i++){const k=j*g.gw+i;if(!g.ok[k])continue;const m=Math.hypot(g.u[k]-FLOW.ego[0],g.v[k]-FLOW.ego[1]);if(m<.6)continue;
    const a=Math.min(1,m/6);x.fillStyle=`hsla(${200-a*200},100%,55%,${(alpha*a).toFixed(2)})`;x.fillRect((8+i*g.step)*sx-bw/2,(8+j*g.step)*sy-bh/2,bw,bh);}
}
