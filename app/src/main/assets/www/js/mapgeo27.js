/* ======================================================= v27: GEOMETRIA DO MAPA (sem tela)
   Funções puras do mapa 3D (v26), separadas para rodar também no worker (js/work27.js):
   ler o OpenStreetMap, triangular prédios, ruas e parques e montar o .ply do mapa do ambiente.
   Assim a tela não congela enquanto a cidade é montada. */
/* tipo de lugar → categoria, cor e prioridade (o que aparece primeiro quando há muitos) */
const MP_CAT=[
 ['hospital',/^(hospital)$/,'#9b4dff',10],['hospital',/^(clinic|doctors)$/,'#9b4dff',7],['parque',/^(park|garden)$/,'#22c55e',8],
 ['compras',/^(mall|supermarket|department_store)$/,'#8b5cf6',8],['escola',/^(school|university|college)$/,'#3b82f6',6],['farmacia',/^(pharmacy)$/,'#10b981',6],
 ['seguranca',/^(police|fire_station)$/,'#ef4444',6],['combustivel',/^(fuel)$/,'#f59e0b',4],['banco',/^(bank)$/,'#0ea5e9',4],['cultura',/^(museum|attraction|theatre|library)$/,'#ec4899',5],
 ['hotel',/^(hotel)$/,'#6366f1',3],['comida',/^(restaurant|cafe|fast_food)$/,'#f97316',2]];
const MP_NOME={hospital:'hospital',parque:'parque',compras:'compras',escola:'escola',farmacia:'farmácia',seguranca:'segurança',combustivel:'posto',banco:'banco',cultura:'cultura',hotel:'hotel',comida:'restaurante'};
function mpCat(t){t=t||{};for(const k of ['amenity','shop','leisure','tourism']){const v=t[k];if(!v)continue;for(const [c,re,col,pr] of MP_CAT)if(re.test(v))return {c,col,pr};}return null;}
/* ---------- geometria auxiliar ---------- */
function mpArea(P){let a=0;for(let i=0,j=P.length-1;i<P.length;j=i++)a+=(P[j][0]-P[i][0])*(P[j][1]+P[i][1]);return a/2;}
function mpInPoly(x,y,P){let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1]+1e-12)+a[0])c=!c;}return c;}
/* triangulação por orelhas (polígonos simples, como plantas de prédios e parques) */
function mpEarcut(P0){let P=P0.slice();if(P.length>2&&P[0][0]===P[P.length-1][0]&&P[0][1]===P[P.length-1][1])P.pop();if(P.length<3)return [];if(mpArea(P)<0)P=P.reverse();
  const idx=P.map((_,i)=>i),T=[];let guard=0;
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const inside=(p,a,b,c)=>cross(a,b,p)>=0&&cross(b,c,p)>=0&&cross(c,a,p)>=0;
  while(idx.length>3&&guard++<P.length*P.length){let cut=false;
    for(let i=0;i<idx.length;i++){const ia=idx[(i+idx.length-1)%idx.length],ib=idx[i],ic=idx[(i+1)%idx.length],a=P[ia],b=P[ib],c=P[ic];
      if(cross(a,b,c)<=1e-9)continue;let ok=true;for(const j of idx){if(j===ia||j===ib||j===ic)continue;if(inside(P[j],a,b,c)){ok=false;break;}}
      if(ok){T.push([a,b,c]);idx.splice(i,1);cut=true;break;}}
    if(!cut)break;}
  if(idx.length===3)T.push([P[idx[0]],P[idx[1]],P[idx[2]]]);return T;}
/* acumuladores de geometria */
function mpGeo(){return {sP:[],sC:[],sU:[],L:[]};}
function mpTri(G,a,b,c,col,al,uv){G.sP.push(...a,...b,...c);for(let k=0;k<3;k++)G.sC.push(col[0],col[1],col[2],al);if(uv)G.sU.push(...uv);else G.sU.push(-1,0,0,-1,0,0,-1,0,0);}
function mpQuad(G,a,b,c,d,col,al,uv){mpTri(G,a,b,c,col,al,uv?[...uv[0],...uv[1],...uv[2]]:null);mpTri(G,a,c,d,col,al,uv?[...uv[0],...uv[2],...uv[3]]:null);}
/* fita (rua, rio) com largura em metros sobre o chão */
function mpRibbon(G,pts,w,z,col,al){for(let i=0;i+1<pts.length;i++){const a=pts[i],b=pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,nx=-dy/l*w/2,ny=dx/l*w/2;
  mpQuad(G,[a[0]+nx,a[1]+ny,z],[a[0]-nx,a[1]-ny,z],[b[0]-nx,b[1]-ny,z],[b[0]+nx,b[1]+ny,z],col,al);}}
const mpHash=s=>{let h=2166136261;s=String(s);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0)/4294967295;};
const q2m27=q=>{const [x,y,z,w]=q;return [1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y),2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x),2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];};
function mpInvPose(mp){const t=mp.slice(0,3),M=q2m27(mp.slice(3));return p=>{const d=[p[0]-t[0],p[1]-t[1],p[2]-t[2]];return [M[0]*d[0]+M[3]*d[1]+M[6]*d[2],M[1]*d[0]+M[4]*d[1]+M[7]*d[2],M[2]*d[0]+M[5]*d[1]+M[8]*d[2]];};}
function plyMeshBlob(P,I,inMarker){
  const V=[],Fc=[],col=[];const vtx=(x,y,z,c)=>{V.push(x,y,z);col.push(c[0],c[1],c[2]);return V.length/3-1;};
  const N=P.length/4,st=Math.max(1,Math.ceil(N/15000)),s=0.018;
  const ys=[];for(let i=0;i<N;i+=Math.max(1,Math.floor(N/3000)))ys.push(P[i*4+1]);ys.sort((a,b)=>a-b);const y0=ys[Math.floor(ys.length*0.03)]||0,y1=ys[Math.floor(ys.length*0.97)]||1;
  const cube=(x,y,z,h,c)=>{const b=V.length/3;for(const [dx,dy,dz] of [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]])vtx(x+dx*h,y+dy*h,z+dz*h,c);
    for(const f of [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]])Fc.push([b+f[0],b+f[1],b+f[2]]);};
  for(let i=0;i<N;i+=st){const t=Math.max(0,Math.min(1,(P[i*4+1]-y0)/((y1-y0)||1)));cube(P[i*4],P[i*4+1],P[i*4+2],s,[Math.round(60+150*t),Math.round(130+110*t),255]);}
  const tf=inMarker&&I&&I.mpose?mpInvPose(I.mpose):(p=>p);
  for(const p of (I&&I.planes)||[]){const poly=(p.poly||[]).map(tf);if(poly.length<3)continue;const c=p.t==='parede'?[230,236,255]:p.t==='chao'?[70,140,255]:[200,255,220];
    if(p.t==='parede'){/* parede: quadrilátero vertical do chão até o alto do contorno */let A=null,B=null,best=-1;for(const a of poly)for(const b of poly){const d=Math.hypot(a[0]-b[0],a[2]-b[2]);if(d>best){best=d;A=a;B=b;}}
      const lo=Math.min(y0,...poly.map(q=>q[1])),hi=Math.max(...poly.map(q=>q[1]));const i0=vtx(A[0],lo,A[2],c),i1=vtx(B[0],lo,B[2],c),i2=vtx(B[0],hi,B[2],c),i3=vtx(A[0],hi,A[2],c);Fc.push([i0,i1,i2],[i0,i2,i3],[i0,i2,i1],[i0,i3,i2]);}
    else{const T=mpEarcut(poly.map(q=>[q[0],q[2]]));const yy=poly.reduce((a,q)=>a+q[1],0)/poly.length;for(const t of T){const a=vtx(t[0][0],yy,t[0][1],c),b=vtx(t[1][0],yy,t[1][1],c),cc=vtx(t[2][0],yy,t[2][1],c);Fc.push([a,cc,b],[a,b,cc]);}}}
  const nv=V.length/3,nf=Fc.length;
  const head=`ply\nformat binary_little_endian 1.0\ncomment Genesis SLAM v26: malha (metros, Y para cima). Pontos viram cubinhos de 3,6 cm; paredes e chão do ARCore.\nelement vertex ${nv}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face ${nf}\nproperty list uchar int vertex_indices\nend_header\n`;
  const buf=new ArrayBuffer(nv*15+nf*13),dv=new DataView(buf);let o=0;
  for(let i=0;i<nv;i++){dv.setFloat32(o,V[i*3],true);dv.setFloat32(o+4,V[i*3+1],true);dv.setFloat32(o+8,V[i*3+2],true);dv.setUint8(o+12,col[i*3]);dv.setUint8(o+13,col[i*3+1]);dv.setUint8(o+14,col[i*3+2]);o+=15;}
  for(const f of Fc){dv.setUint8(o,3);dv.setInt32(o+1,f[0],true);dv.setInt32(o+5,f[1],true);dv.setInt32(o+9,f[2],true);o+=13;}
  return new Blob([head,buf],{type:'application/octet-stream'});
}

/* ======================================================= 2) CIDADE 3D */
function mpParse(J,lat0,lon0,R){
  const kx=Math.cos(lat0*Math.PI/180)*111320,ky=110574,P=g=>[(g.lon-lon0)*kx,(g.lat-lat0)*ky];
  const out={b:[],r:[],w:[],wl:[],g:[],poi:[],R,lat:lat0,lon:lon0,t:Date.now(),raw:{way:0,rel:0,pt:0}};const poiSeen=new Set();
  const num=v=>{const m=String(v||'').replace(',','.').match(/[\d.]+/);return m?parseFloat(m[0]):NaN;};
  /* altura: medida, andares ou um palpite pelo tipo de prédio */
  const hOf=(t,pts,id)=>{let h=num(t.height);if(!(h>0)){const lv=num(t['building:levels']);h=lv>0?lv*3.1+1:NaN;}
    if(!(h>0)){const a=pts?Math.abs(mpArea(pts)):60;const ty=t.building||'yes';h=/^(house|detached|residential|bungalow|garage|shed|hut|roof|semidetached_house|terrace)$/.test(ty)?5+mpHash(id)*3:/^(apartments|office|hotel|commercial)$/.test(ty)?12+mpHash(id)*24:a>1500?10+mpHash(id)*8:6+mpHash(id)*6;}
    return Math.min(320,+h.toFixed(1));};
  const addB=(pts,t,id,k)=>{if(pts.length<4)return false;let cx=0,cy=0;for(const q of pts){cx+=q[0];cy+=q[1];}cx/=pts.length;cy/=pts.length;if(Math.hypot(cx,cy)>R)return false;
    const h=hOf(t,pts,id);out.b.push({p:pts.map(q=>[+q[0].toFixed(1),+q[1].toFixed(1)]),h,id,src:k});out.raw[k]++;
    const c=mpCat(t);if(c&&!poiSeen.has(id)){poiSeen.add(id);out.poi.push({x:cx,y:cy,n:t.name||MP_NOME[c.c],c:c.c,col:c.col,pr:c.pr+(t.name?1:0),h});}return true;};
  const pts0=[];/* v28: casas marcadas só por um ponto (prédio ou endereço sem contorno) */
  for(const e of (J&&J.elements)||[]){const t=e.tags||{};
    if(e.type==='node'){if((t.building||t['addr:housenumber'])&&!t.amenity&&!t.shop){const [x,y]=P(e);if(Math.hypot(x,y)<=R)pts0.push({x,y,t,id:e.id});}
      const c=mpCat(t);if(!c)continue;const [x,y]=P(e);if(Math.hypot(x,y)>R)continue;out.poi.push({x,y,n:t.name||MP_NOME[c.c],c:c.c,col:c.col,pr:c.pr+(t.name?1:0)});continue;}
    /* v28: prédios cadastrados como relação (multipolígono): cada contorno externo vira um prédio */
    if(e.type==='relation'){if(!t.building&&t.type!=='building')continue;const rings=mpStitch((e.members||[]).filter(m=>m.type==='way'&&(m.role==='outer'||m.role===''||m.role==null)&&m.geometry&&m.geometry.length>1).map(m=>m.geometry.map(P)));
      let k=0;for(const r of rings)if(addB(r,Object.assign({building:'yes'},t),e.id+'.'+(k++),'rel'));continue;}
    if(e.type!=='way'||!e.geometry||e.geometry.length<2)continue;const pts=e.geometry.map(P);
    if(t.building){addB(pts,t,e.id,'way');continue;}
    if(t.highway){out.r.push({p:pts.map(q=>[+q[0].toFixed(1),+q[1].toFixed(1)]),k:t.highway,n:t.name||''});continue;}
    if(t.natural==='water'){out.w.push({p:pts});continue;}
    if(t.waterway){out.wl.push({p:pts,k:t.waterway});continue;}
    if(t.leisure||t.landuse){out.g.push({p:pts,n:t.name||''});
      if(t.leisure==='park'&&t.name){let cx=0,cy=0;for(const q of pts){cx+=q[0];cy+=q[1];}cx/=pts.length;cy/=pts.length;if(Math.hypot(cx,cy)<R&&!poiSeen.has(e.id)){poiSeen.add(e.id);out.poi.push({x:cx,y:cy,n:t.name,c:'parque',col:'#22c55e',pr:9});}}continue;}
    const c=mpCat(t);if(c){let cx=0,cy=0;for(const q of pts){cx+=q[0];cy+=q[1];}cx/=pts.length;cy/=pts.length;if(Math.hypot(cx,cy)<R)out.poi.push({x:cx,y:cy,n:t.name||MP_NOME[c.c],c:c.c,col:c.col,pr:c.pr+(t.name?1:0)});}
  }
  /* pontos de casa: só os que não caem dentro de um prédio com contorno (nem colados em outro ponto) */
  if(pts0.length){const ix=mpBIndex(out.b),acc=[];
    for(const q of pts0){if(mpBHit(ix,q.x,q.y,1.5))continue;if(acc.some(a=>Math.hypot(a.x-q.x,a.y-q.y)<6))continue;acc.push(q);
      const s=4.5,a=mpHash(q.id)*0.6;const ca=Math.cos(a),sa=Math.sin(a);const box=[[-s,-s],[s,-s],[s,s],[-s,s],[-s,-s]].map(([u,v])=>[+(q.x+u*ca-v*sa).toFixed(1),+(q.y+u*sa+v*ca).toFixed(1)]);
      out.b.push({p:box,h:hOf(Object.assign({building:'house'},q.t),null,q.id),id:'n'+q.id,src:'pt'});out.raw.pt++;}}
  /* lugares repetidos (mesmo nome a menos de 60 m) viram um */
  const P2=[];for(const p of out.poi.sort((a,b)=>b.pr-a.pr)){if(P2.some(q=>q.n===p.n&&Math.hypot(q.x-p.x,q.y-p.y)<60))continue;p.d=Math.hypot(p.x,p.y);P2.push(p);}out.poi=P2;
  return out;
}
/* v28: junta pedaços de contorno (membros de relação) em anéis fechados */
function mpStitch(parts){
  const rings=[],open=parts.map(p=>p.slice()).filter(p=>p.length>1),eq=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<0.6;
  while(open.length){let r=open.shift();let grew=true;
    while(!eq(r[0],r[r.length-1])&&grew){grew=false;for(let i=0;i<open.length;i++){const q=open[i];
      if(eq(r[r.length-1],q[0])){r=r.concat(q.slice(1));}else if(eq(r[r.length-1],q[q.length-1])){r=r.concat(q.slice(0,-1).reverse());}
      else if(eq(r[0],q[q.length-1])){r=q.concat(r.slice(1));}else if(eq(r[0],q[0])){r=q.slice().reverse().concat(r.slice(1));}else continue;open.splice(i,1);grew=true;break;}}
    if(r.length>=4&&eq(r[0],r[r.length-1]))rings.push(r);}
  return rings;}
/* v28: índice simples (grade de 40 m) para saber se um ponto cai dentro de algum prédio */
function mpBIndex(B){const G=new Map(),S=40;B.forEach((b,i)=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const q of b.p){x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}
  b._bb=[x0,y0,x1,y1];for(let gx=Math.floor(x0/S);gx<=Math.floor(x1/S);gx++)for(let gy=Math.floor(y0/S);gy<=Math.floor(y1/S);gy++){const k=gx+','+gy;if(!G.has(k))G.set(k,[]);G.get(k).push(i);}});return {G,S,B};}
function mpBHit(ix,x,y,pad){const L=ix.G.get(Math.floor(x/ix.S)+','+Math.floor(y/ix.S))||[];pad=pad||0;
  for(const i of L){const b=ix.B[i],bb=b._bb;if(x<bb[0]-pad||x>bb[2]+pad||y<bb[1]-pad||y>bb[3]+pad)continue;if(mpInPoly(x,y,b.p))return true;if(pad&&(Math.abs(x-(bb[0]+bb[2])/2)<pad&&Math.abs(y-(bb[1]+bb[3])/2)<pad))return true;}return false;}
const MP_RW={motorway:16,trunk:14,primary:12,secondary:10,tertiary:9,motorway_link:8,trunk_link:8,primary_link:8,secondary_link:7,tertiary_link:7,unclassified:7,residential:7,living_street:6,service:4.5,pedestrian:5,footway:2,cycleway:2,path:1.6,steps:2};
function mpClipR(pts,R){/* corta a linha na borda do disco (também segmentos longos que atravessam o disco) */
  const out=[];let cur=[];const inn=q=>q[0]*q[0]+q[1]*q[1]<=R*R;
  const hit=(a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],A=dx*dx+dy*dy,B=2*(a[0]*dx+a[1]*dy),C=a[0]*a[0]+a[1]*a[1]-R*R,D=B*B-4*A*C;if(A<1e-9||D<0)return [];const s=Math.sqrt(D);return [(-B-s)/(2*A),(-B+s)/(2*A)].filter(t=>t>0&&t<1).map(t=>[a[0]+dx*t,a[1]+dy*t]);};
  for(let i=0;i<pts.length;i++){const q=pts[i];if(i===0){if(inn(q))cur.push(q);continue;}const p=pts[i-1],a=inn(p),b=inn(q),X=hit(p,q);
    if(a&&b){cur.push(q);}else if(a&&!b){if(X[0])cur.push(X[0]);if(cur.length>1)out.push(cur);cur=[];}
    else if(!a&&b){cur=[X[0]||q,q];}else if(X.length===2){out.push([X[0],X[1]]);}}
  if(cur.length>1)out.push(cur);return out;}
/* geometria da cidade (prédios, ruas, água e parques): roda no worker; a tela só desenha */
function mpCityGeom(C){
  const R=C.R,G=mpGeo(),EL=[],RL=[],FL=[];
  const BLU=[0.30,0.58,1.0],CY=[0.35,0.85,1.0],VI=[0.55,0.42,1.0];
  /* água e verde */
  for(const w of C.w){const pts=w.p.filter(q=>Math.hypot(q[0],q[1])<R*1.2);if(pts.length<3)continue;for(const t of mpEarcut(pts))mpTri(G,[t[0][0],t[0][1],0.2],[t[1][0],t[1][1],0.2],[t[2][0],t[2][1],0.2],[0.08,0.32,0.95],0.30);
    for(const s of mpClipR(w.p,R))EL.push({pts:s.map(q=>[q[0],q[1],0.3]),c:[...BLU,0.7],w:1.2});}
  for(const w of C.wl){for(const s of mpClipR(w.p,R)){mpRibbon(G,s,w.k==='stream'?4:14,0.25,[0.08,0.32,0.95],0.32);EL.push({pts:s.map(q=>[q[0],q[1],0.35]),c:[...BLU,0.6],w:1});}}
  const TP=[],TC=[],TZ=[];
  for(const g of C.g){const pts=g.p;if(pts.length<3)continue;for(const t of mpEarcut(pts)){if(t.some(q=>Math.hypot(q[0],q[1])>R))continue;mpTri(G,[t[0][0],t[0][1],0.15],[t[1][0],t[1][1],0.15],[t[2][0],t[2][1],0.15],[0.12,0.85,0.45],0.12);}
    for(const s of mpClipR(pts,R))EL.push({pts:s.map(q=>[q[0],q[1],0.2]),c:[0.2,0.95,0.55,0.6],w:1});
    /* árvores: pontos verdes dentro do parque */
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const q of pts){x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}
    const n=Math.min(260,Math.round(Math.abs(mpArea(pts))/160));let seed=mpHash(g.n+x0)*1000;const rnd=()=>{seed=(seed*9301+49297)%233280;return seed/233280;};
    for(let i=0,tries=0;i<n&&tries<n*4;tries++){const x=x0+rnd()*(x1-x0),y=y0+rnd()*(y1-y0);if(!mpInPoly(x,y,pts)||Math.hypot(x,y)>R)continue;i++;const h=3+rnd()*4;
      TP.push(x,y,h*0.6);TC.push(0.25,1.0,0.55,0.75);TZ.push(h*0.9);TP.push(x,y,0.4);TC.push(0.2,0.8,0.5,0.35);TZ.push(1.2);}}
  /* ruas: fita azul e linha de neon no meio (as principais com luz correndo) */
  let km=0;
  for(const r of C.r){const w=MP_RW[r.k]||5,major=w>=9,foot=w<=2;
    for(const s of mpClipR(r.p,R)){for(let i=1;i<s.length;i++)km+=Math.hypot(s[i][0]-s[i-1][0],s[i][1]-s[i-1][1]);
      if(!foot)mpRibbon(G,s,w,0.35,[0.18,0.42,1.0],major?0.30:0.18);
      const L={pts:s.map(q=>[q[0],q[1],0.5]),c:foot?[0.45,0.6,1,0.35]:major?[0.45,0.78,1,1]:[0.35,0.62,1,0.75],w:foot?0.7:major?2.2:1.3};(major?FL:RL).push(L);}}
  /* prédios: paredes translúcidas com janelas, telhado e contornos luminosos */
  let nb=0;
  for(const b of C.b){let pts=b.p.slice();if(pts.length>2&&pts[0][0]===pts[pts.length-1][0]&&pts[0][1]===pts[pts.length-1][1])pts.pop();if(pts.length<3)continue;
    if(pts.some(q=>Math.hypot(q[0],q[1])>R))continue;nb++;
    const h=b.h,tone=mpHash(b.id),col=tone<0.62?[0.30+0.1*tone,0.62+0.2*tone,1.0]:[0.55,0.45+0.1*tone,1.0],tall=h>=30;
    let u=0;for(let i=0;i<pts.length;i++){const a=pts[i],c=pts[(i+1)%pts.length],len=Math.hypot(c[0]-a[0],c[1]-a[1]);
      mpQuad(G,[a[0],a[1],0],[c[0],c[1],0],[c[0],c[1],h],[a[0],a[1],h],col,tall?0.055:0.045,[[u,0,0],[u+len,0,0],[u+len,h,1],[u,h,1]]);u+=len;}
    for(const t of mpEarcut(pts))mpTri(G,[t[0][0],t[0][1],h],[t[1][0],t[1][1],h],[t[2][0],t[2][1],h],col,0.10);
    const top=pts.map(q=>[q[0],q[1],h]);top.push(top[0]);EL.push({pts:top,c:[col[0]+0.25,col[1]+0.2,1,tall?1:0.8],w:tall?1.5:1.1});
    if(h>8){const bot=pts.map(q=>[q[0],q[1],0.4]);bot.push(bot[0]);EL.push({pts:bot,c:[...col,0.3],w:0.8});}
    for(let i=0;i<pts.length;i++){const a=pts[(i+pts.length-1)%pts.length],b2=pts[i],c=pts[(i+1)%pts.length];const v1=[b2[0]-a[0],b2[1]-a[1]],v2=[c[0]-b2[0],c[1]-b2[1]];
      const ang=Math.abs(Math.atan2(v1[0]*v2[1]-v1[1]*v2[0],v1[0]*v2[0]+v1[1]*v2[1]));if(ang>0.35||pts.length<=6)EL.push({pts:[[b2[0],b2[1],0],[b2[0],b2[1],h]],c:[...col,tall?0.7:0.5],w:tall?1.1:0.8});}
    if(h>=60){let cx=0,cy=0;for(const q of pts){cx+=q[0];cy+=q[1];}cx/=pts.length;cy/=pts.length;EL.push({pts:[[cx,cy,h],[cx,cy,h+h*0.18]],c:[0.8,0.9,1,0.9],w:1.2});}}
  return {G,EL,RL,FL,TP,TC,TZ,km,nb};
}
