/* ======================================================= v27: NÚCLEO 3D (sem tela; roda no worker e na página)
   • Malha compacta (arrays tipados): rápida de mandar entre a página e o worker.
   • Importar PLY; exportar OBJ e GLB.
   • Analisador: triângulos, peças soltas, medidas, normais, faces repetidas, buracos, arestas não-manifold,
     auto-interseções (amostra), paredes finas, balanços que pedem suporte, apoio na mesa, K1 Max.
   • Reparo: solda vértices, tira faces ruins/repetidas, acerta o lado das faces, tapa buracos pequenos.
   • Motor orgânico (SDF): partes com união/recorte suaves, ruído e torção; malha por marching tetrahedra
     (variante do marching cubes sem buracos), só perto da superfície; WebAssembly quando disponível.
   • Suavização Taubin, remalha (tira triângulos finos), subdivisão Loop.
   • Interferência e folga entre peças sem o Manifold (amostragem). */
const K1_BED27=[300,300,300];
/* ---------- malha compacta ⇄ modelo do Gênesis ---------- */
function m27fromModel(m){const n=m.f.length,v=new Float32Array(m.v.length*3),f=new Uint32Array(n*3),c=new Uint16Array(n),b=new Uint16Array(n);
  for(let i=0;i<m.v.length;i++){const q=m.v[i];v[3*i]=q[0];v[3*i+1]=q[1];v[3*i+2]=q[2];}
  for(let i=0;i<n;i++){const t=m.f[i];f[3*i]=t[0];f[3*i+1]=t[1];f[3*i+2]=t[2];c[i]=t[3]|0;b[i]=m.fb?m.fb[i]|0:0;}
  return {v,f,c,b,colors:(m.colors||['#9AA5C0']).slice(),bodies:(m.bodies||['']).slice(),name:m.name||''};}
function m27toModel(P){const m={v:[],f:[],fb:[],colors:(P.colors&&P.colors.length?P.colors:['#9AA5C0']).slice(),bodies:(P.bodies&&P.bodies.length?P.bodies:['']).slice()};
  for(let i=0;i<P.v.length;i+=3)m.v.push([P.v[i],P.v[i+1],P.v[i+2]]);
  const nt=P.f.length/3;for(let t=0;t<nt;t++){m.f.push([P.f[3*t],P.f[3*t+1],P.f[3*t+2],P.c?P.c[t]|0:0]);m.fb.push(P.b?P.b[t]|0:0);}
  if(P.name)m.name=P.name;return m;}
function m27new(nv,nt){return {v:new Float32Array(nv*3),f:new Uint32Array(nt*3),c:new Uint16Array(nt),b:new Uint16Array(nt),colors:['#9AA5C0'],bodies:['']};}
function m27bbox(P){const mn=[1e30,1e30,1e30],mx=[-1e30,-1e30,-1e30];for(let i=0;i<P.v.length;i+=3)for(let k=0;k<3;k++){const x=P.v[i+k];if(x<mn[k])mn[k]=x;if(x>mx[k])mx[k]=x;}
  if(!P.v.length)return {mn:[0,0,0],mx:[0,0,0],dims:[0,0,0]};return {mn,mx,dims:[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]]};}
/* M: matriz 3×4 (linhas) */
function m27xf(P,M){const v=new Float32Array(P.v.length);for(let i=0;i<v.length;i+=3){const x=P.v[i],y=P.v[i+1],z=P.v[i+2];
    v[i]=M[0]*x+M[1]*y+M[2]*z+M[3];v[i+1]=M[4]*x+M[5]*y+M[6]*z+M[7];v[i+2]=M[8]*x+M[9]*y+M[10]*z+M[11];}
  const det=M[0]*(M[5]*M[10]-M[6]*M[9])-M[1]*(M[4]*M[10]-M[6]*M[8])+M[2]*(M[4]*M[9]-M[5]*M[8]);
  let f=P.f;if(det<0){f=new Uint32Array(P.f.length);for(let i=0;i<f.length;i+=3){f[i]=P.f[i];f[i+1]=P.f[i+2];f[i+2]=P.f[i+1];}}
  return {...P,v,f:det<0?f:P.f.slice()};}
function m27mat(o){/* {s:[sx,sy,sz]|s, r:[rx,ry,rz] graus (ordem Z·Y·X), t:[x,y,z]} */
  const s=Array.isArray(o.s)?o.s:[o.s||1,o.s||1,o.s||1],D=Math.PI/180,[ax,ay,az]=(o.r||[0,0,0]).map(a=>a*D);
  const cx=Math.cos(ax),sx=Math.sin(ax),cy=Math.cos(ay),sy=Math.sin(ay),cz=Math.cos(az),sz=Math.sin(az);
  const R=[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx, sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx, -sy,cy*sx,cy*cx];const t=o.t||[0,0,0];
  return [R[0]*s[0],R[1]*s[1],R[2]*s[2],t[0], R[3]*s[0],R[4]*s[1],R[5]*s[2],t[1], R[6]*s[0],R[7]*s[1],R[8]*s[2],t[2]];}
function m27concat(L){let nv=0,nt=0;for(const P of L){nv+=P.v.length/3;nt+=P.f.length/3;}const O=m27new(nv,nt);O.colors=[];O.bodies=[];let ov=0,ot=0;
  for(let k=0;k<L.length;k++){const P=L[k];O.v.set(P.v,ov*3);const cmap=(P.colors||['#9AA5C0']).map(c=>{let i=O.colors.indexOf(c);if(i<0){i=O.colors.length;O.colors.push(c);}return i;});
    const bi=O.bodies.length;O.bodies.push(P.name||('peça '+(k+1)));const n=P.f.length/3;
    for(let t=0;t<n;t++){O.f[(ot+t)*3]=P.f[3*t]+ov;O.f[(ot+t)*3+1]=P.f[3*t+1]+ov;O.f[(ot+t)*3+2]=P.f[3*t+2]+ov;O.c[ot+t]=cmap[P.c?P.c[t]:0]||0;O.b[ot+t]=bi;}
    ov+=P.v.length/3;ot+=n;}
  if(!O.colors.length)O.colors=['#9AA5C0'];return O;}
/* separa por corpo (b) */
function m27bodies(P){const nb=Math.max(1,(P.bodies||['']).length),out=[];const nt=P.f.length/3;
  for(let b=0;b<nb;b++){const map=new Map(),V=[],F=[],C=[];for(let t=0;t<nt;t++){if((P.b?P.b[t]:0)!==b)continue;for(let k=0;k<3;k++){const o=P.f[3*t+k];let i=map.get(o);if(i===undefined){i=V.length/3;map.set(o,i);V.push(P.v[3*o],P.v[3*o+1],P.v[3*o+2]);}F.push(i);}C.push(P.c?P.c[t]:0);}
    if(F.length)out.push({v:new Float32Array(V),f:new Uint32Array(F),c:new Uint16Array(C),b:new Uint16Array(C.length),colors:(P.colors||[]).slice(),bodies:[(P.bodies||[])[b]||''],name:(P.bodies||[])[b]||''});}
  return out;}
/* volume (com sinal) e área */
function m27volArea(P){let V=0,A=0;const v=P.v,f=P.f;for(let i=0;i<f.length;i+=3){const a=3*f[i],b=3*f[i+1],c=3*f[i+2];
    const ax=v[a],ay=v[a+1],az=v[a+2],bx=v[b],by=v[b+1],bz=v[b+2],cx=v[c],cy=v[c+1],cz=v[c+2];
    V+=(ax*(by*cz-bz*cy)-ay*(bx*cz-bz*cx)+az*(bx*cy-by*cx))/6;const ux=bx-ax,uy=by-ay,uz=bz-az,wx=cx-ax,wy=cy-ay,wz=cz-az;
    A+=Math.hypot(uy*wz-uz*wy,uz*wx-ux*wz,ux*wy-uy*wx)/2;}return {V,A};}
/* ---------- PLY (texto ou binário) ---------- */
function plyParse(buf){
  const u8=new Uint8Array(buf);let hEnd=-1;const lim=Math.min(u8.length,65536);
  for(let i=0;i<lim-10;i++){if(u8[i]===101&&u8[i+1]===110&&u8[i+2]===100&&u8[i+3]===95&&u8[i+4]===104&&u8[i+5]===101&&u8[i+6]===97&&u8[i+7]===100&&u8[i+8]===101&&u8[i+9]===114){hEnd=i+10;break;}}
  if(hEnd<0)throw new Error('PLY sem cabeçalho');
  while(hEnd<u8.length&&u8[hEnd]!==10)hEnd++;hEnd++;
  const head=new TextDecoder().decode(u8.subarray(0,hEnd));if(!/^ply\s/.test(head))throw new Error('não é PLY');
  const fmt=(head.match(/format\s+(\S+)/)||[])[1]||'ascii';const els=[];let cur=null;
  for(const L of head.split(/\r?\n/)){const s=L.trim().split(/\s+/);if(s[0]==='element'){cur={n:s[1],count:+s[2],props:[]};els.push(cur);}
    else if(s[0]==='property'&&cur){if(s[1]==='list')cur.props.push({list:true,ct:s[2],t:s[3],name:s[4]});else cur.props.push({t:s[1],name:s[2]});}}
  const ev=els.find(e=>e.n==='vertex');if(!ev||!(ev.count>0))throw new Error('PLY sem vértices');
  if(ev.count>6e6)throw new Error('PLY grande demais');
  const fe=els.find(e=>e.n==='face');const SZ={char:1,uchar:1,int8:1,uint8:1,short:2,ushort:2,int16:2,uint16:2,int:4,uint:4,int32:4,uint32:4,float:4,float32:4,double:8,float64:8};
  const V=new Float32Array(ev.count*3);const col=[];const F=[];const ix=ev.props.findIndex(p=>p.name==='x'),iy=ev.props.findIndex(p=>p.name==='y'),iz=ev.props.findIndex(p=>p.name==='z');
  const ir=ev.props.findIndex(p=>/^(red|r|diffuse_red)$/.test(p.name)),ig=ev.props.findIndex(p=>/^(green|g|diffuse_green)$/.test(p.name)),ib=ev.props.findIndex(p=>/^(blue|b|diffuse_blue)$/.test(p.name));
  if(ix<0||iy<0||iz<0)throw new Error('PLY sem x, y, z');
  if(fmt==='ascii'){const txt=new TextDecoder().decode(u8.subarray(hEnd));const tok=txt.split(/\s+/).filter(Boolean);let k=0;
    for(const e of els){for(let i=0;i<e.count;i++){const row=[];for(const p of e.props){if(p.list){const n=+tok[k++];const L=[];for(let j=0;j<n;j++)L.push(+tok[k++]);row.push(L);}else row.push(+tok[k++]);}
        if(e===ev){V[3*i]=row[ix];V[3*i+1]=row[iy];V[3*i+2]=row[iz];if(ir>=0)col.push(row[ir],row[ig],row[ib]);}
        else if(e===fe){const L=row.find(Array.isArray);if(L)for(let j=1;j+1<L.length;j++)F.push(L[0],L[j],L[j+1]);}}}}
  else{const le=fmt==='binary_little_endian';const dv=new DataView(buf);let o=hEnd;
    const rd=t=>{let x;switch(t){case 'char':case 'int8':x=dv.getInt8(o);o+=1;break;case 'uchar':case 'uint8':x=dv.getUint8(o);o+=1;break;case 'short':case 'int16':x=dv.getInt16(o,le);o+=2;break;
      case 'ushort':case 'uint16':x=dv.getUint16(o,le);o+=2;break;case 'int':case 'int32':x=dv.getInt32(o,le);o+=4;break;case 'uint':case 'uint32':x=dv.getUint32(o,le);o+=4;break;
      case 'float':case 'float32':x=dv.getFloat32(o,le);o+=4;break;case 'double':case 'float64':x=dv.getFloat64(o,le);o+=8;break;default:throw new Error('PLY tipo '+t);}return x;};
    for(const e of els){for(let i=0;i<e.count;i++){if(o>buf.byteLength)throw new Error('PLY cortado');const row=[];
        for(const p of e.props){if(p.list){const n=rd(p.ct);if(n>64)throw new Error('PLY face com lados demais');const L=[];for(let j=0;j<n;j++)L.push(rd(p.t));row.push(L);}else row.push(rd(p.t));}
        if(e===ev){V[3*i]=row[ix];V[3*i+1]=row[iy];V[3*i+2]=row[iz];if(ir>=0)col.push(row[ir],row[ig],row[ib]);}
        else if(e===fe){const L=row.find(Array.isArray);if(L)for(let j=1;j+1<L.length;j++)F.push(L[0],L[j],L[j+1]);}}}}
  for(let i=0;i<F.length;i++)if(!(F[i]>=0&&F[i]<ev.count))throw new Error('PLY com índice inválido');
  if(!F.length){const e=new Error('nuvem');e.points=ev.count;throw e;}
  const nt=F.length/3,P={v:V,f:new Uint32Array(F),c:new Uint16Array(nt),b:new Uint16Array(nt),colors:['#9AA5C0'],bodies:['']};
  if(col.length){const pal=new Map();const hex=(r,g,b)=>'#'+[r,g,b].map(x=>Math.max(0,Math.min(255,Math.round(x/32)*32)).toString(16).padStart(2,'0')).join('').toUpperCase();
    for(let t=0;t<nt;t++){const a=P.f[3*t];const h=hex(col[3*a],col[3*a+1],col[3*a+2]);let k=pal.get(h);if(k===undefined){if(pal.size>=24){k=0;}else{k=pal.size;pal.set(h,k);}}P.c[t]=k;}
    P.colors=[...pal.keys()];if(!P.colors.length)P.colors=['#9AA5C0'];}
  return P;}
/* ---------- exportar OBJ (com cor por vértice) e GLB ---------- */
function objWrite(P,title){const L=[`# Gênesis v27 · ${title||'modelo'} · milímetros, Z para cima`,`o ${String(title||'modelo').replace(/\s+/g,'_')}`];
  const nv=P.v.length/3,vc=new Int32Array(nv).fill(-1);const nt=P.f.length/3;for(let t=0;t<nt;t++)for(let k=0;k<3;k++){const i=P.f[3*t+k];if(vc[i]<0)vc[i]=P.c?P.c[t]:0;}
  const rgb=h=>{const s=String(h||'#9AA5C0').replace('#','');return [0,2,4].map(i=>(parseInt(s.slice(i,i+2),16)/255||0.6).toFixed(3));};const pal=(P.colors||['#9AA5C0']).map(rgb);
  const out=[L.join('\n')];const chunk=[];
  for(let i=0;i<nv;i++){const c=pal[Math.max(0,vc[i])]||pal[0];chunk.push(`v ${+P.v[3*i].toFixed(4)} ${+P.v[3*i+1].toFixed(4)} ${+P.v[3*i+2].toFixed(4)} ${c[0]} ${c[1]} ${c[2]}`);if(chunk.length>=20000){out.push(chunk.join('\n'));chunk.length=0;}}
  if(chunk.length){out.push(chunk.join('\n'));chunk.length=0;}
  for(let t=0;t<nt;t++){chunk.push(`f ${P.f[3*t]+1} ${P.f[3*t+1]+1} ${P.f[3*t+2]+1}`);if(chunk.length>=20000){out.push(chunk.join('\n'));chunk.length=0;}}
  if(chunk.length)out.push(chunk.join('\n'));return out.join('\n')+'\n';}
function glbWrite(P,title){
  /* glTF é em metros e com Y para cima: (x, y, z) mm → (x, z, -y)/1000 */
  const nv=P.v.length/3,pos=new Float32Array(nv*3);const mn=[1e30,1e30,1e30],mx=[-1e30,-1e30,-1e30];
  for(let i=0;i<nv;i++){const x=P.v[3*i]/1000,y=P.v[3*i+2]/1000,z=-P.v[3*i+1]/1000;pos[3*i]=x;pos[3*i+1]=y;pos[3*i+2]=z;const q=[x,y,z];for(let k=0;k<3;k++){if(q[k]<mn[k])mn[k]=q[k];if(q[k]>mx[k])mx[k]=q[k];}}
  const nt=P.f.length/3,groups=new Map();for(let t=0;t<nt;t++){const c=P.c?P.c[t]:0;if(!groups.has(c))groups.set(c,[]);groups.get(c).push(P.f[3*t],P.f[3*t+1],P.f[3*t+2]);}
  const views=[],acc=[],prims=[],mats=[];let bin=[pos.buffer];let off=pos.byteLength;views.push({buffer:0,byteOffset:0,byteLength:pos.byteLength,target:34962});
  acc.push({bufferView:0,componentType:5126,count:nv,type:'VEC3',min:mn,max:mx});
  const rgb=h=>{const s=String(h||'#9AA5C0').replace('#','');return [0,2,4].map(i=>Math.pow((parseInt(s.slice(i,i+2),16)/255)||0.6,2.2));};
  for(const [c,idx] of groups){const a=new Uint32Array(idx);const pad=(4-(off%4))%4;if(pad){bin.push(new Uint8Array(pad).buffer);off+=pad;}
    views.push({buffer:0,byteOffset:off,byteLength:a.byteLength,target:34963});bin.push(a.buffer);off+=a.byteLength;
    acc.push({bufferView:views.length-1,componentType:5125,count:a.length,type:'SCALAR'});
    mats.push({name:'cor '+(c+1),pbrMetallicRoughness:{baseColorFactor:[...rgb((P.colors||[])[c]),1],metallicFactor:0,roughnessFactor:0.8}});
    prims.push({attributes:{POSITION:0},indices:acc.length-1,material:mats.length-1});}
  const J={asset:{version:'2.0',generator:'Gênesis v27'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:String(title||'modelo')}],meshes:[{name:String(title||'modelo'),primitives:prims}],materials:mats,accessors:acc,bufferViews:views,buffers:[{byteLength:off}]};
  let js=new TextEncoder().encode(JSON.stringify(J));const jp=(4-(js.length%4))%4;if(jp){const t=new Uint8Array(js.length+jp);t.set(js);t.fill(32,js.length);js=t;}
  const bp=(4-(off%4))%4;const binLen=off+bp;const total=12+8+js.length+8+binLen;const out=new Uint8Array(total);const dv=new DataView(out.buffer);
  dv.setUint32(0,0x46546C67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);dv.setUint32(12,js.length,true);dv.setUint32(16,0x4E4F534A,true);out.set(js,20);
  let o=20+js.length;dv.setUint32(o,binLen,true);dv.setUint32(o+4,0x004E4942,true);o+=8;for(const b of bin){out.set(new Uint8Array(b),o);o+=b.byteLength;}
  return out.buffer;}
/* ---------- grade espacial de triângulos (consultas rápidas) ---------- */
function m27grid(P,cellHint){const bb=m27bbox(P);const nt=P.f.length/3;const diag=Math.hypot(...bb.dims)||1;
  const cs=cellHint||Math.max(diag/Math.cbrt(Math.max(1,nt/2)),diag/200);const n=bb.dims.map(d=>Math.max(1,Math.min(256,Math.ceil(d/cs)+1)));
  const G=new Map();const v=P.v,f=P.f;
  for(let t=0;t<nt;t++){let a=3*f[3*t],b=3*f[3*t+1],c=3*f[3*t+2];const lo=[0,0,0],hi=[0,0,0];
    for(let k=0;k<3;k++){const m0=Math.min(v[a+k],v[b+k],v[c+k]),m1=Math.max(v[a+k],v[b+k],v[c+k]);lo[k]=Math.max(0,Math.floor((m0-bb.mn[k])/cs));hi[k]=Math.min(n[k]-1,Math.floor((m1-bb.mn[k])/cs));}
    if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>4096){hi[0]=lo[0];hi[1]=lo[1];hi[2]=lo[2];}
    for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const key=(z*n[1]+y)*n[0]+x;let L=G.get(key);if(!L){L=[];G.set(key,L);}L.push(t);}}
  return {G,cs,n,mn:bb.mn,bb};}
function m27near(g,x,y,z,r){const out=new Set();const lo=[x-r,y-r,z-r].map((q,k)=>Math.max(0,Math.floor((q-g.mn[k])/g.cs))),hi=[x+r,y+r,z+r].map((q,k)=>Math.min(g.n[k]-1,Math.floor((q-g.mn[k])/g.cs)));
  for(let a=lo[0];a<=hi[0];a++)for(let b=lo[1];b<=hi[1];b++)for(let c=lo[2];c<=hi[2];c++){const L=g.G.get((c*g.n[1]+b)*g.n[0]+a);if(L)for(const t of L)out.add(t);}return out;}
function triOf(P,t){const v=P.v,a=3*P.f[3*t],b=3*P.f[3*t+1],c=3*P.f[3*t+2];return [[v[a],v[a+1],v[a+2]],[v[b],v[b+1],v[b+2]],[v[c],v[c+1],v[c+2]]];}
const s27=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],c27=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],d27=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function rayTri(o,d,T){const e1=s27(T[1],T[0]),e2=s27(T[2],T[0]),h=c27(d,e2),a=d27(e1,h);if(Math.abs(a)<1e-12)return -1;const f=1/a,s=s27(o,T[0]),u=f*d27(s,h);if(u<0||u>1)return -1;
  const q=c27(s,e1),w=f*d27(d,q);if(w<0||u+w>1)return -1;const t=f*d27(e2,q);return t>1e-6?t:-1;}
function ptTriDist(p,T){/* distância de um ponto a um triângulo (Ericson) */
  const [a,b,c]=T,ab=s27(b,a),ac=s27(c,a),ap=s27(p,a);const d1=d27(ab,ap),d2=d27(ac,ap);if(d1<=0&&d2<=0)return Math.hypot(...ap);
  const bp=s27(p,b),d3=d27(ab,bp),d4=d27(ac,bp);if(d3>=0&&d4<=d3)return Math.hypot(...bp);
  const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0){const v=d1/(d1-d3);return Math.hypot(ap[0]-v*ab[0],ap[1]-v*ab[1],ap[2]-v*ab[2]);}
  const cp=s27(p,c),d5=d27(ab,cp),d6=d27(ac,cp);if(d6>=0&&d5<=d6)return Math.hypot(...cp);
  const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0){const w=d2/(d2-d6);return Math.hypot(ap[0]-w*ac[0],ap[1]-w*ac[1],ap[2]-w*ac[2]);}
  const va=d3*d6-d5*d4;if(va<=0&&(d4-d3)>=0&&(d5-d6)>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));const bc=s27(c,b);return Math.hypot(bp[0]-w*bc[0],bp[1]-w*bc[1],bp[2]-w*bc[2]);}
  const den=1/(va+vb+vc),v=vb*den,w=vc*den;return Math.hypot(ap[0]-ab[0]*v-ac[0]*w,ap[1]-ab[1]*v-ac[1]*w,ap[2]-ab[2]*v-ac[2]*w);}
/* ponto dentro da malha fechada: raio em +X/+Y/+Z, maioria de 3 (robusto a bordas) */
function m27inside(P,g,p){let votes=0;const L=Math.hypot(...g.bb.dims)+1;
  for(const d of [[1,0.0013,0.0007],[0.0011,1,0.0009],[0.0007,0.0012,1]]){let hits=0;const seen=new Set();const steps=Math.ceil(L/g.cs)+1;
    for(let s=0;s<=steps;s++){const q=[p[0]+d[0]*s*g.cs,p[1]+d[1]*s*g.cs,p[2]+d[2]*s*g.cs];if(q.some((x,k)=>x<g.mn[k]-g.cs||x>g.mn[k]+g.n[k]*g.cs+g.cs))break;
      for(const t of m27near(g,q[0],q[1],q[2],0)){if(seen.has(t))continue;seen.add(t);if(rayTri(p,d,triOf(P,t))>0)hits++;}}
    if(hits%2)votes++;}
  return votes>=2;}
/* ---------- analisador ---------- */
function analyze27(P,o={}){
  const t0=Date.now(),nv=P.v.length/3,nt=P.f.length/3,v=P.v,f=P.f;const R={tris:nt,verts:nv};const bb=m27bbox(P);R.dims=bb.dims.map(x=>+x.toFixed(2));R.mn=bb.mn;R.mx=bb.mx;
  const {V,A}=m27volArea(P);R.vol=+V.toFixed(1);R.area=+A.toFixed(1);
  /* arestas */
  const E=new Map(),D=new Map();let degen=0;const fk=new Set();let dup=0;
  for(let t=0;t<nt;t++){const a=f[3*t],b=f[3*t+1],c=f[3*t+2];const T=triOf(P,t);const ar=Math.hypot(...c27(s27(T[1],T[0]),s27(T[2],T[0])))/2;if(!(ar>1e-9)||a===b||b===c||a===c)degen++;
    const s=[a,b,c].sort((x,y)=>x-y),k=s[0]*nv*nv+s[1]*nv+s[2];if(fk.has(k))dup++;else fk.add(k);
    for(const [p,q] of [[a,b],[b,c],[c,a]]){const lo=Math.min(p,q),hi=Math.max(p,q),key=lo*nv+hi;E.set(key,(E.get(key)||0)+1);const dk=p*nv+q;D.set(dk,(D.get(dk)||0)+1);}}
  let open=0,nonman=0;const bnd=[];for(const [k,c] of E){if(c===1){open++;bnd.push(k);}else if(c>2)nonman++;}
  let flip=0;for(const [,c] of D)if(c>1)flip+=c-1;
  /* buracos: laços de bordas abertas */
  const nx=new Map();for(const [p] of D){}for(const k of bnd){const a=Math.floor(k/nv),b=k%nv;const ab=D.has(a*nv+b);const [p,q]=ab?[b,a]:[a,b];if(!nx.has(p))nx.set(p,[]);nx.get(p).push(q);}
  let holes=0;const used=new Set();for(const [s] of nx){if(used.has(s))continue;holes++;let x=s,guard=0;while(!used.has(x)&&guard++<1e6){used.add(x);const L=nx.get(x);if(!L)break;x=L[0];}}
  /* peças soltas */
  const par=new Int32Array(nv);for(let i=0;i<nv;i++)par[i]=i;const fd=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;};
  for(let t=0;t<nt;t++){const a=fd(f[3*t]),b=fd(f[3*t+1]),c=fd(f[3*t+2]);if(a!==b)par[a]=b;const b2=fd(f[3*t+1]);if(fd(c)!==b2)par[fd(c)]=b2;}
  const roots=new Set();for(let t=0;t<nt;t++)roots.add(fd(f[3*t]));R.comps=roots.size;
  Object.assign(R,{open,nonman,flip,holes,degen,dup,inverted:V<0});
  /* balanço, apoio na mesa */
  let over=0,foot=0;const z0=bb.mn[2];const cosA=Math.cos(Math.PI/4);
  for(let t=0;t<nt;t++){const T=triOf(P,t);const n=c27(s27(T[1],T[0]),s27(T[2],T[0]));const l=Math.hypot(...n);if(!(l>0))continue;const nz=n[2]/l,ar=l/2;const zl=Math.min(T[0][2],T[1][2],T[2][2]);
    if(nz<-0.999&&zl-z0<0.3)foot+=ar;else if(nz<-cosA&&zl-z0>0.4)over+=ar;}
  R.foot=Math.round(foot);R.overhang=Math.round(over);R.overPct=A>0?+(100*over/A).toFixed(1):0;
  R.fits=bb.dims.every((d,k)=>d<=K1_BED27[k]);
  /* paredes finas e auto-interseção (amostra) */
  const big=nt>400000;const g=nt?m27grid(P):null;let thin=0,tested=0,minW=1e9;
  if(g&&!o.fast){const N=Math.min(o.samples||600,nt);const step=Math.max(1,Math.floor(nt/N));
    for(let t=0;t<nt&&tested<N;t+=step){const T=triOf(P,t);const n=c27(s27(T[1],T[0]),s27(T[2],T[0]));const l=Math.hypot(...n);if(!(l>1e-9))continue;
      const dI=[-n[0]/l,-n[1]/l,-n[2]/l];const c=[(T[0][0]+T[1][0]+T[2][0])/3+dI[0]*1e-4,(T[0][1]+T[1][1]+T[2][1])/3+dI[1]*1e-4,(T[0][2]+T[1][2]+T[2][2])/3+dI[2]*1e-4];
      let best=1e9;const maxT=Math.min(6,Math.max(...bb.dims));for(let s=0;s*g.cs<=maxT+g.cs;s++){const q=[c[0]+dI[0]*s*g.cs,c[1]+dI[1]*s*g.cs,c[2]+dI[2]*s*g.cs];
        for(const u of m27near(g,q[0],q[1],q[2],0)){if(u===t)continue;const d=rayTri(c,dI,triOf(P,u));if(d>0.05&&d<best)best=d;}if(best<1e9&&best<(s+1)*g.cs)break;}
      tested++;if(best<1e9){if(best<minW)minW=best;if(best<(o.minWall||0.8))thin++;}}}
  R.thinPct=tested?+(100*thin/tested).toFixed(1):0;R.minWall=minW<1e9?+minW.toFixed(2):null;
  let inter=0;if(g&&!o.fast&&!big){let pairs=0;const lim=o.pairs||40000;
    outer:for(const [,L] of g.G){if(L.length<2)continue;for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){if(++pairs>lim)break outer;const a=L[i],b=L[j];
        const fa=[f[3*a],f[3*a+1],f[3*a+2]],fb=[f[3*b],f[3*b+1],f[3*b+2]];if(fa.some(x=>fb.includes(x)))continue;if(triTri(triOf(P,a),triOf(P,b))){inter++;if(inter>200)break outer;}}}}
  R.selfX=inter;
  /* relatório */
  const out=[],ok=[];
  if(!R.fits)out.push({s:2,t:`passa da mesa da K1 Max (${R.dims.map(Math.round).join(' × ')} mm; o limite é 300 × 300 × 300)`});else ok.push('cabe na K1 Max');
  if(open)out.push({s:2,t:`malha aberta: ${open} ${open===1?'borda':'bordas'} em ${holes} ${holes===1?'buraco':'buracos'}`});else ok.push('malha fechada');
  if(nonman)out.push({s:2,t:`${nonman} ${nonman===1?'aresta não-manifold':'arestas não-manifold'} (mais de duas faces na mesma aresta)`});
  if(flip)out.push({s:1,t:`${flip} ${flip===1?'face virada':'faces viradas'} do lado errado`});
  if(R.inverted&&!open)out.push({s:1,t:'as normais estão para dentro (malha do avesso)'});
  if(degen)out.push({s:1,t:`${degen} ${degen===1?'triângulo degenerado':'triângulos degenerados'}`});
  if(dup)out.push({s:1,t:`${dup} ${dup===1?'face repetida':'faces repetidas'}`});
  if(inter)out.push({s:1,t:`${inter>200?'mais de 200':inter} ${inter===1?'cruzamento':'cruzamentos'} da malha com ela mesma (amostra)`});
  if(R.comps>1)out.push({s:0,t:`${R.comps} peças soltas no mesmo arquivo`});
  if(R.thinPct>=3)out.push({s:1,t:`paredes finas em cerca de ${Math.round(R.thinPct)}% da superfície (a mais fina tem ${R.minWall} mm; o bico de 0,4 mm pede pelo menos 0,8 mm)`});else if(tested)ok.push('paredes com espessura boa');
  if(R.overPct>=5||R.overhang>150)out.push({s:0,t:`balanços: ${Math.round(R.overPct)}% da superfície fica pendurada (precisa de suporte ou de outra posição)`});else ok.push('quase sem balanços');
  if(R.foot<Math.max(12,R.dims[0]*R.dims[1]*0.01))out.push({s:1,t:`apoia pouco na mesa (${R.foot} mm²): corte a base reta ou acrescente uma base`});else ok.push('apoia bem na mesa');
  if(Math.min(...R.dims)<0.6)out.push({s:1,t:'tem uma medida menor que 0,6 mm: pequena demais para a impressora'});
  let score=100;for(const x of out)score-=x.s===2?25:x.s===1?10:4;R.score=Math.max(0,score);R.out=out;R.ok=ok;R.ms=Date.now()-t0;
  R.ready=!out.some(x=>x.s===2);return R;}
function triTri(A,B){/* teste por arestas: alguma aresta de um cruza o outro */
  const seg=(p,q,T)=>{const d=s27(q,p);const t=rayTri(p,d,T);return t>0&&t<1;};
  for(let i=0;i<3;i++){if(seg(A[i],A[(i+1)%3],B))return true;if(seg(B[i],B[(i+1)%3],A))return true;}return false;}
/* ---------- reparo ---------- */
function repair27(P,o={}){const log=[];const bb=m27bbox(P);const tol=o.tol||Math.max(1e-5,Math.hypot(...bb.dims)*1e-6);
  /* soldar vértices */
  const map=new Map(),V=[],rem=new Uint32Array(P.v.length/3);const q=x=>Math.round(x/tol);
  for(let i=0;i<rem.length;i++){const k=q(P.v[3*i])+','+q(P.v[3*i+1])+','+q(P.v[3*i+2]);let j=map.get(k);if(j===undefined){j=V.length/3;map.set(k,j);V.push(P.v[3*i],P.v[3*i+1],P.v[3*i+2]);}rem[i]=j;}
  if(V.length/3<rem.length)log.push(`soldei ${rem.length-V.length/3} vértices repetidos`);
  const nt=P.f.length/3,F=[],C=[],Bd=[];const seen=new Set();let bad=0,dup=0;const nv=V.length/3;
  for(let t=0;t<nt;t++){const a=rem[P.f[3*t]],b=rem[P.f[3*t+1]],c=rem[P.f[3*t+2]];if(a===b||b===c||a===c){bad++;continue;}
    const A=[V[3*a],V[3*a+1],V[3*a+2]],B=[V[3*b],V[3*b+1],V[3*b+2]],Cc=[V[3*c],V[3*c+1],V[3*c+2]];if(!(Math.hypot(...c27(s27(B,A),s27(Cc,A)))>1e-12)){bad++;continue;}
    const s=[a,b,c].sort((x,y)=>x-y),k=s[0]*nv*nv+s[1]*nv+s[2];if(seen.has(k)){dup++;continue;}seen.add(k);F.push(a,b,c);C.push(P.c?P.c[t]:0);Bd.push(P.b?P.b[t]:0);}
  if(bad)log.push(`tirei ${bad} triângulos degenerados`);if(dup)log.push(`tirei ${dup} faces repetidas`);
  let R={v:new Float32Array(V),f:new Uint32Array(F),c:new Uint16Array(C),b:new Uint16Array(Bd),colors:(P.colors||[]).slice(),bodies:(P.bodies||['']).slice(),name:P.name};
  /* acertar o lado das faces (vizinhas concordam) e virar peças do avesso */
  const fl=orient27(R);if(fl)log.push(`desvirei ${fl} faces`);
  /* tapar buracos pequenos (até 300 bordas por buraco) */
  const h=fillHoles27(R,o.maxHole||300);if(h.n){R=h.P;log.push(`tapei ${h.n} ${h.n===1?'buraco':'buracos'}`);}
  const comps=m27split(R);let inv=0;for(const cp of comps){const {V:vol}=m27volArea(cp);if(vol<0)inv++;}
  if(inv){const ff=R.f;const par=compIndex(R);const vols=new Map();for(let t=0;t<ff.length/3;t++){const k=par[t];const T=triOf(R,t);vols.set(k,(vols.get(k)||0)+(T[0][0]*(T[1][1]*T[2][2]-T[1][2]*T[2][1])-T[0][1]*(T[1][0]*T[2][2]-T[1][2]*T[2][0])+T[0][2]*(T[1][0]*T[2][1]-T[1][1]*T[2][0]))/6);}
    for(let t=0;t<ff.length/3;t++)if(vols.get(par[t])<0){const x=ff[3*t+1];ff[3*t+1]=ff[3*t+2];ff[3*t+2]=x;}log.push(`desvirei ${inv} ${inv===1?'peça que estava do avesso':'peças que estavam do avesso'}`);}
  return {P:R,log};}
function compIndex(P){const nv=P.v.length/3,nt=P.f.length/3;const par=new Int32Array(nv);for(let i=0;i<nv;i++)par[i]=i;const fd=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;};
  for(let t=0;t<nt;t++){const a=fd(P.f[3*t]),b=fd(P.f[3*t+1]);if(a!==b)par[a]=b;const c=fd(P.f[3*t+2]),d=fd(P.f[3*t+1]);if(c!==d)par[c]=d;}
  const out=new Int32Array(nt);for(let t=0;t<nt;t++)out[t]=fd(P.f[3*t]);return out;}
function m27split(P){const ci=compIndex(P);const groups=new Map();for(let t=0;t<ci.length;t++){if(!groups.has(ci[t]))groups.set(ci[t],[]);groups.get(ci[t]).push(t);}
  const out=[];for(const [,T] of groups){const map=new Map(),V=[],F=[],C=[];for(const t of T){for(let k=0;k<3;k++){const o=P.f[3*t+k];let i=map.get(o);if(i===undefined){i=V.length/3;map.set(o,i);V.push(P.v[3*o],P.v[3*o+1],P.v[3*o+2]);}F.push(i);}C.push(P.c?P.c[t]:0);}
    out.push({v:new Float32Array(V),f:new Uint32Array(F),c:new Uint16Array(C),b:new Uint16Array(C.length),colors:(P.colors||[]).slice(),bodies:['']});}
  return out.sort((a,b)=>b.f.length-a.f.length);}
function orient27(P){const nt=P.f.length/3,nv=P.v.length/3,f=P.f;const adj=new Map();
  for(let t=0;t<nt;t++)for(let k=0;k<3;k++){const a=f[3*t+k],b=f[3*t+(k+1)%3],key=Math.min(a,b)*nv+Math.max(a,b);let L=adj.get(key);if(!L){L=[];adj.set(key,L);}L.push(t);}
  const done=new Uint8Array(nt);let flips=0;const has=(t,a,b)=>{for(let k=0;k<3;k++)if(f[3*t+k]===a&&f[3*t+(k+1)%3]===b)return true;return false;};
  for(let s=0;s<nt;s++){if(done[s])continue;done[s]=1;const st=[s];while(st.length){const t=st.pop();for(let k=0;k<3;k++){const a=f[3*t+k],b=f[3*t+(k+1)%3];const L=adj.get(Math.min(a,b)*nv+Math.max(a,b));if(!L||L.length!==2)continue;
        const u=L[0]===t?L[1]:L[0];if(done[u])continue;done[u]=1;if(has(u,a,b)){const x=f[3*u+1];f[3*u+1]=f[3*u+2];f[3*u+2]=x;flips++;}st.push(u);}}}
  return flips;}
function fillHoles27(P,maxE){const nv=P.v.length/3,nt=P.f.length/3,f=P.f;const D=new Set(),cnt=new Map();
  for(let t=0;t<nt;t++)for(let k=0;k<3;k++){const a=f[3*t+k],b=f[3*t+(k+1)%3];D.add(a*nv+b);const key=Math.min(a,b)*nv+Math.max(a,b);cnt.set(key,(cnt.get(key)||0)+1);}
  const nx=new Map();for(const [key,c] of cnt){if(c!==1)continue;const a=Math.floor(key/nv),b=key%nv;const [p,q]=D.has(a*nv+b)?[b,a]:[a,b];if(nx.has(p)){nx.set(p,-1);continue;}nx.set(p,q);}
  const loops=[];const used=new Set();for(const [s,q0] of nx){if(used.has(s)||q0<0)continue;const L=[s];used.add(s);let x=q0,ok=true,g=0;while(x!==s){if(x===undefined||x<0||used.has(x)||g++>maxE){ok=false;break;}L.push(x);used.add(x);x=nx.get(x);}if(ok&&L.length>=3)loops.push(L);}
  if(!loops.length)return {n:0};const V=Array.from(P.v),F=Array.from(f),C=Array.from(P.c||new Uint16Array(nt)),B=Array.from(P.b||new Uint16Array(nt));
  for(const L of loops){let cx=0,cy=0,cz=0;for(const i of L){cx+=V[3*i];cy+=V[3*i+1];cz+=V[3*i+2];}const k=L.length;const c=V.length/3;V.push(cx/k,cy/k,cz/k);
    for(let i=0;i<k;i++){F.push(L[i],L[(i+1)%k],c);C.push(0);B.push(0);}}
  return {n:loops.length,P:{...P,v:new Float32Array(V),f:new Uint32Array(F),c:new Uint16Array(C),b:new Uint16Array(B)}};}
/* ---------- assinatura geométrica (para achar modelos parecidos) ---------- */
function sig27(P){const bb=m27bbox(P);const d=bb.dims.slice().sort((a,b)=>b-a);const {V,A}=m27volArea(P);const vb=d[0]*d[1]*d[2]||1;
  return {r1:+(d[1]/(d[0]||1)).toFixed(3),r2:+(d[2]/(d[0]||1)).toFixed(3),fill:+(Math.abs(V)/vb).toFixed(3),comp:+(A/Math.pow(Math.abs(V)||1,2/3)).toFixed(2),size:+d[0].toFixed(1)};}
function sigDist27(a,b){if(!a||!b)return 1;return Math.min(1,Math.abs(a.r1-b.r1)+Math.abs(a.r2-b.r2)+Math.abs(a.fill-b.fill)*0.8+Math.min(1,Math.abs(Math.log((a.comp||1)/(b.comp||1))))*0.4);}
/* ---------- interferência e folga entre duas peças (sem Manifold) ---------- */
function interf27(A,B,o={}){const ba=m27bbox(A),bb=m27bbox(B);const lo=[0,1,2].map(k=>Math.max(ba.mn[k],bb.mn[k])),hi=[0,1,2].map(k=>Math.min(ba.mx[k],bb.mx[k]));
  const gap=Math.max(0,...[0,1,2].map(k=>lo[k]-hi[k]));const tol=o.tol==null?0.3:o.tol;
  if(gap>tol*4)return {vol:0,minDist:+gap.toFixed(2),touch:false,clash:false,tol};
  const gA=m27grid(A),gB=m27grid(B);let inside=0,tot=0,vol=0;
  if(hi.every((h,k)=>h>lo[k])){const N=o.n||14;const cell=[0,1,2].map(k=>(hi[k]-lo[k])/N);
    for(let i=0;i<N;i++)for(let j=0;j<N;j++)for(let k=0;k<N;k++){const p=[lo[0]+(i+0.5)*cell[0],lo[1]+(j+0.5)*cell[1],lo[2]+(k+0.5)*cell[2]];tot++;if(m27inside(A,gA,p)&&m27inside(B,gB,p))inside++;}
    vol=inside/tot*(hi[0]-lo[0])*(hi[1]-lo[1])*(hi[2]-lo[2]);}
  /* folga: vértices de A perto de B */
  let md=1e9;const nv=A.v.length/3,st=Math.max(1,Math.floor(nv/3000));const r=Math.max(tol*4,2);
  for(let i=0;i<nv;i+=st){const p=[A.v[3*i],A.v[3*i+1],A.v[3*i+2]];if(p.some((x,k)=>x<bb.mn[k]-r||x>bb.mx[k]+r))continue;for(const t of m27near(gB,p[0],p[1],p[2],r)){const d=ptTriDist(p,triOf(B,t));if(d<md)md=d;}}
  const clash=vol>0.5;return {vol:+vol.toFixed(2),minDist:md<1e9?+md.toFixed(2):null,touch:md<1e9&&md<tol,clash,tol};}
/* =================================================== MOTOR ORGÂNICO (SDF) */
const SDF_ST=32,SDF_T={esfera:1,elipsoide:2,caixa:3,capsula:4,cilindro:5,cone:6,toro:7};
function sdfVecs(p){const n=x=>{x=+x;return isFinite(x)?x:0;};return Array.isArray(p)?[n(p[0]),n(p[1]),n(p[2])]:[0,0,0];}
function sdfInv(M){/* inversa de afim 3×4 */const a=M,det=a[0]*(a[5]*a[10]-a[6]*a[9])-a[1]*(a[4]*a[10]-a[6]*a[8])+a[2]*(a[4]*a[9]-a[5]*a[8]);const id=1/(det||1e-12);
  const r=[(a[5]*a[10]-a[6]*a[9])*id,(a[2]*a[9]-a[1]*a[10])*id,(a[1]*a[6]-a[2]*a[5])*id,(a[6]*a[8]-a[4]*a[10])*id,(a[0]*a[10]-a[2]*a[8])*id,(a[2]*a[4]-a[0]*a[6])*id,(a[4]*a[9]-a[5]*a[8])*id,(a[1]*a[8]-a[0]*a[9])*id,(a[0]*a[5]-a[1]*a[4])*id];
  return [r[0],r[1],r[2],-(r[0]*a[3]+r[1]*a[7]+r[2]*a[11]),r[3],r[4],r[5],-(r[3]*a[3]+r[4]*a[7]+r[5]*a[11]),r[6],r[7],r[8],-(r[6]*a[3]+r[7]*a[7]+r[8]*a[11])];}
/* matriz que leva o eixo Z local até a direção d (para cápsula e cone) */
function sdfAlign(a,b){const d=s27(b,a),L=Math.hypot(...d)||1e-9,z=[d[0]/L,d[1]/L,d[2]/L];const up=Math.abs(z[2])<0.9?[0,0,1]:[1,0,0];let x=c27(up,z);const lx=Math.hypot(...x);x=[x[0]/lx,x[1]/lx,x[2]/lx];const y=c27(z,x);
  return {M:[x[0],y[0],z[0],a[0],x[1],y[1],z[1],a[1],x[2],y[2],z[2],a[2]],L};}
/* partes (JSON do Groq ou do escultor) → programa (Float32Array) */
function sdfCompile(S){const parts=[];const L=(S&&Array.isArray(S.partes)?S.partes:[]).slice(0,96);
  for(const p0 of L){const list=[p0];if(/^x$/i.test(String(p0.simetria||'')))list.push({...p0,_mir:true});
    for(const p of list){const t=SDF_T[String(p.forma||'esfera').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')]||1;const mir=p._mir?-1:1;
      const A=new Float32Array(SDF_ST);A[0]=t;A[1]=p.op==='subtrair'?1:p.op==='intersectar'?2:0;A[2]=Math.max(0,Math.min(60,+p.mistura||0));A[15]=1;
      let M;const c=sdfVecs(p.centro);c[0]*=mir;const rot=sdfVecs(p.rot);if(mir<0){rot[1]=-rot[1];rot[2]=-rot[2];}
      const q=A.subarray(16,24);
      if(t===4||(t===6&&Array.isArray(p.a)&&Array.isArray(p.b))){const a=sdfVecs(p.a),b=sdfVecs(p.b);a[0]*=mir;b[0]*=mir;const al=sdfAlign(a,b);M=al.M;
        if(t===4){q[0]=Math.max(0.05,+p.raio||+p.raio1||2);q[1]=Math.max(0.05,+p.raio2||q[0]);q[2]=al.L;}
        else{q[0]=Math.max(0,+p.raio||+p.raio1||3);q[1]=Math.max(0,+p.raio2||0);q[2]=al.L;M=[M[0],M[1],M[2],M[0]*0+ (a[0]+b[0])/2,M[4],M[5],M[6],(a[1]+b[1])/2,M[8],M[9],M[10],(a[2]+b[2])/2];}}
      else{M=m27mat({r:rot,t:c});
        if(t===1)q[0]=Math.max(0.05,+p.raio||5);
        else if(t===2){const r=Array.isArray(p.raio)?sdfVecs(p.raio):[+p.raio||5,+p.raio||5,+p.raio||5];q[0]=Math.max(0.05,r[0]);q[1]=Math.max(0.05,r[1]);q[2]=Math.max(0.05,r[2]);}
        else if(t===3){const s=Array.isArray(p.tamanho)?sdfVecs(p.tamanho):[10,10,10];q[0]=Math.max(0.05,s[0]/2);q[1]=Math.max(0.05,s[1]/2);q[2]=Math.max(0.05,s[2]/2);q[3]=Math.max(0,Math.min(+p.arredondar||0,Math.min(q[0],q[1],q[2])));}
        else if(t===5){q[0]=Math.max(0.05,+p.raio||5);q[1]=Math.max(0.05,+p.altura||10);q[2]=Math.max(0,Math.min(+p.arredondar||0,q[0],q[1]/2));}
        else if(t===6){q[0]=Math.max(0,+p.raio||+p.raio1||5);q[1]=Math.max(0,+p.raio2||0);q[2]=Math.max(0.05,+p.altura||10);}
        else if(t===7){q[0]=Math.max(0.05,+p.raio||10);q[1]=Math.max(0.05,+p.espessura||2);}}
      const inv=sdfInv(M);for(let k=0;k<12;k++)A[3+k]=inv[k];
      A[24]=(+p.torcao||0)*Math.PI/180;const ru=p.ruido||{};A[25]=Math.max(0,Math.min(8,+ru.amp||0));A[26]=Math.max(0,Math.min(3,+ru.escala||+ru.freq||0.3));A[27]=Math.max(0,+p.casca||0);
      parts.push({A,p,ext:sdfExt(t,q,c,p)});}}
  const prog=new Float32Array(parts.length*SDF_ST);parts.forEach((x,i)=>prog.set(x.A,i*SDF_ST));
  let lip=1.6;for(const x of parts){lip+=x.A[25]*x.A[26]*2.2;if(x.A[24])lip+=Math.abs(x.A[24])*20;}
  const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(const x of parts){if(x.A[1]===1)continue;const e=x.ext;for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],e.mn[k]);mx[k]=Math.max(mx[k],e.mx[k]);}}
  return {prog,n:parts.length,lip:Math.min(lip,6),mn,mx,parts};}
function sdfExt(t,q,c,p){let r;if(t===4||((t===6)&&Array.isArray(p.a))){const a=sdfVecs(p.a),b=sdfVecs(p.b);const R=Math.max(q[0],q[1])+(+p.mistura||0)+((p.ruido&&+p.ruido.amp)||0);
    return {mn:[Math.min(a[0],b[0],-Math.abs(a[0]),-Math.abs(b[0]))-R,Math.min(a[1],b[1])-R,Math.min(a[2],b[2])-R],mx:[Math.max(a[0],b[0],Math.abs(a[0]),Math.abs(b[0]))+R,Math.max(a[1],b[1])+R,Math.max(a[2],b[2])+R]};}
  r=t===1?q[0]:t===2?Math.max(q[0],q[1],q[2]):t===3?Math.hypot(q[0],q[1],q[2]):t===5?Math.hypot(q[0],q[1]/2):t===6?Math.hypot(Math.max(q[0],q[1]),q[2]/2):q[0]+q[1];
  r+=(+p.mistura||0)+((p.ruido&&+p.ruido.amp)||0)+0.5;const ax=Math.max(Math.abs(c[0]),Math.abs(c[0]));
  return {mn:[-ax-r,c[1]-r,c[2]-r],mx:[ax+r,c[1]+r,c[2]+r]};}
/* avaliação em JS (reserva quando o WebAssembly não carrega) — mesmas fórmulas do sdf27.c */
function sdfHash(x,y,z){let h=(Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2147483647))>>>0;h=Math.imul(h^(h>>>13),1274126177)>>>0;h=(h^(h>>>16))>>>0;return (h&0xffffff)/16777215*2-1;}
function sdfNoise(x,y,z){const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);let fx=x-ix,fy=y-iy,fz=z-iz;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  const a=sdfHash(ix,iy,iz),b=sdfHash(ix+1,iy,iz),c=sdfHash(ix,iy+1,iz),d=sdfHash(ix+1,iy+1,iz),e=sdfHash(ix,iy,iz+1),f=sdfHash(ix+1,iy,iz+1),g=sdfHash(ix,iy+1,iz+1),h=sdfHash(ix+1,iy+1,iz+1);
  const x1=a+(b-a)*fx,x2=c+(d-c)*fx,x3=e+(f-e)*fx,x4=g+(h-g)*fx,y1=x1+(x2-x1)*fy,y2=x3+(x4-x3)*fy;return y1+(y2-y1)*fz;}
function sdfPrimJS(A,o,x,y,z){const t=A[o],M=o+3;let lx=A[M]*x+A[M+1]*y+A[M+2]*z+A[M+3],ly=A[M+4]*x+A[M+5]*y+A[M+6]*z+A[M+7],lz=A[M+8]*x+A[M+9]*y+A[M+10]*z+A[M+11];
  if(A[o+24]){const a=A[o+24]*lz,c=Math.cos(a),s=Math.sin(a);const nx=c*lx-s*ly,ny=s*lx+c*ly;lx=nx;ly=ny;}
  const q=o+16;let d;
  if(t===1)d=Math.hypot(lx,ly,lz)-A[q];
  else if(t===2){const k0=Math.hypot(lx/A[q],ly/A[q+1],lz/A[q+2]),k1=Math.hypot(lx/(A[q]*A[q]),ly/(A[q+1]*A[q+1]),lz/(A[q+2]*A[q+2]));d=k1>1e-9?k0*(k0-1)/k1:-Math.min(A[q],A[q+1],A[q+2]);}
  else if(t===3){const r=A[q+3],qx=Math.abs(lx)-A[q]+r,qy=Math.abs(ly)-A[q+1]+r,qz=Math.abs(lz)-A[q+2]+r;d=Math.hypot(Math.max(qx,0),Math.max(qy,0),Math.max(qz,0))+Math.min(Math.max(qx,qy,qz),0)-r;}
  else if(t===4){const r1=A[q],r2=A[q+1],h=A[q+2],qx=Math.hypot(lx,ly),qy=lz;if(h<1e-4)d=Math.hypot(qx,qy)-Math.max(r1,r2);else{let b=(r1-r2)/h;b=Math.max(-0.999,Math.min(0.999,b));const a=Math.sqrt(1-b*b),k=-b*qx+a*qy;d=k<0?Math.hypot(qx,qy)-r1:k>a*h?Math.hypot(qx,qy-h)-r2:a*qx+b*qy-r1;}}
  else if(t===5){const r=A[q],hh=A[q+1]/2,rr=A[q+2],dx=Math.hypot(lx,ly)-r+rr,dy=Math.abs(lz)-hh+rr;d=Math.min(Math.max(dx,dy),0)+Math.hypot(Math.max(dx,0),Math.max(dy,0))-rr;}
  else if(t===6){const r1=A[q],r2=A[q+1],hh=A[q+2]/2,qx=Math.hypot(lx,ly),qy=lz,k1x=r2,k1y=hh,k2x=r2-r1,k2y=2*hh;const cax=qx-Math.min(qx,qy<0?r1:r2),cay=Math.abs(qy)-hh;
    let tt=((k1x-qx)*k2x+(k1y-qy)*k2y)/(k2x*k2x+k2y*k2y);tt=Math.max(0,Math.min(1,tt));const cbx=qx-k1x+k2x*tt,cby=qy-k1y+k2y*tt;const s=(cbx<0&&cay<0)?-1:1;d=s*Math.sqrt(Math.min(cax*cax+cay*cay,cbx*cbx+cby*cby));}
  else if(t===7){const a=Math.hypot(lx,ly)-A[q];d=Math.hypot(a,lz)-A[q+1];}else d=1e9;
  d*=A[o+15];if(A[o+27]>0)d=Math.abs(d)-A[o+27];if(A[o+25])d+=A[o+25]*sdfNoise(x*A[o+26],y*A[o+26],z*A[o+26]);return d;}
function sdfEvalJS(A,n,x,y,z){let d=1e9;for(let i=0;i<n;i++){const o=i*SDF_ST,b=sdfPrimJS(A,o,x,y,z),op=A[o+1],k=A[o+2];if(i===0){d=b;continue;}
    if(op===0){if(k>0){const h=Math.max(k-Math.abs(d-b),0)/k;d=Math.min(d,b)-h*h*k*0.25;}else d=Math.min(d,b);}
    else if(op===1){if(k>0){const h=Math.max(k-Math.abs(-d-b),0)/k;d=-(Math.min(-d,b)-h*h*k*0.25);}else d=Math.max(d,-b);}
    else{if(k>0){const h=Math.max(k-Math.abs(-d+b),0)/k;d=-(Math.min(-d,-b)-h*h*k*0.25);}else d=Math.max(d,b);}}return d;}
const KUHN=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
function sdfMeshJS(C,G,maxV,maxT){const {prog:A,n,lip}=C;const [ox,oy,oz]=G.o,h=G.h,nx=G.n[0],ny=G.n[1],nz=G.n[2];const W=nx+1,WH=W*(ny+1);
  const V=new Float32Array(maxV*3),T=new Uint32Array(maxT*3);const H=new Map();let nv=0,nt=0,over=false;const B=8,hd=0.8660254*B*h;const BV=new Float32Array(729);
  const vert=(key,a,b,va,vb)=>{let i=H.get(key);if(i!==undefined)return i;if(nv>=maxV){over=true;return 0;}let t=va/(va-vb);t=t<0?0:t>1?1:t;V[3*nv]=a[0]+(b[0]-a[0])*t;V[3*nv+1]=a[1]+(b[1]-a[1])*t;V[3*nv+2]=a[2]+(b[2]-a[2])*t;H.set(key,nv);return nv++;};
  const tri=(a,b,c,ci,co)=>{if(nt>=maxT){over=true;return;}if(a===b||b===c||a===c)return;const u=[V[3*b]-V[3*a],V[3*b+1]-V[3*a+1],V[3*b+2]-V[3*a+2]],w=[V[3*c]-V[3*a],V[3*c+1]-V[3*a+1],V[3*c+2]-V[3*a+2]];
    const nn=c27(u,w);if(d27(nn,s27(co,ci))<0){const x=b;b=c;c=x;}T[3*nt]=a;T[3*nt+1]=b;T[3*nt+2]=c;nt++;};
  for(let kz=0;kz*B<nz;kz++)for(let ky=0;ky*B<ny;ky++)for(let kx=0;kx*B<nx;kx++){const x0=kx*B,y0=ky*B,z0=kz*B,x1=Math.min(nx,x0+B),y1=Math.min(ny,y0+B),z1=Math.min(nz,z0+B);
    const dc=sdfEvalJS(A,n,ox+(x0+x1)*0.5*h,oy+(y0+y1)*0.5*h,oz+(z0+z1)*0.5*h);if(Math.abs(dc)>hd*lip+h)continue;const sx=x1-x0+1,sy=y1-y0+1,sz=z1-z0+1;
    for(let k=0;k<sz;k++)for(let j=0;j<sy;j++)for(let i=0;i<sx;i++)BV[(k*9+j)*9+i]=sdfEvalJS(A,n,ox+(x0+i)*h,oy+(y0+j)*h,oz+(z0+k)*h);
    for(let k=0;k<sz-1;k++)for(let j=0;j<sy-1;j++)for(let i=0;i<sx-1;i++){const cv=new Array(8);let pos=0,neg=0;
      for(let c=0;c<8;c++){let q=BV[((k+(c>>2&1))*9+j+(c>>1&1))*9+i+(c&1)];if(q===0)q=1e-7;cv[c]=q;if(q<0)neg++;else pos++;}if(!neg||!pos)continue;const gx=x0+i,gy=y0+j,gz=z0+k;
      for(const pr of KUHN){const c=[0,1<<pr[0],0,7];c[2]=c[1]|(1<<pr[1]);const P=[],v=[],g=[],dir=[];
        for(let q=0;q<4;q++){const b=c[q],dx=b&1,dy=b>>1&1,dz=b>>2&1;P.push([ox+(gx+dx)*h,oy+(gy+dy)*h,oz+(gz+dz)*h]);v.push(cv[b]);g.push((gz+dz)*WH+(gy+dy)*W+(gx+dx));dir.push(b);}
        const I=[],O=[];for(let q=0;q<4;q++)(v[q]<0?I:O).push(q);if(!I.length||!O.length)continue;const avg=L=>{const s=[0,0,0];for(const q of L){s[0]+=P[q][0];s[1]+=P[q][1];s[2]+=P[q][2];}return s.map(x=>x/L.length);};
        const ci=avg(I),co=avg(O);const E=(a,b)=>{if(a>b){const x=a;a=b;b=x;}return vert(g[a]*8+(dir[b]^dir[a]),P[a],P[b],v[a],v[b]);};
        if(I.length===1)tri(E(I[0],O[0]),E(I[0],O[1]),E(I[0],O[2]),ci,co);else if(O.length===1)tri(E(O[0],I[0]),E(O[0],I[1]),E(O[0],I[2]),ci,co);
        else{const a=E(I[0],O[0]),b=E(I[0],O[1]),cc=E(I[1],O[1]),d=E(I[1],O[0]);tri(a,b,cc,ci,co);tri(a,cc,d,ci,co);}if(over)return null;}}}
  return {v:V.slice(0,nv*3),f:T.slice(0,nt*3)};}
/* WebAssembly: mesma coisa, ~5× mais rápido */
let SDFW=null,SDFW_ERR='';
async function sdfWasm(url){if(SDFW!==null)return SDFW;try{const r=await fetch(url||'sdf27.wasm');if(!r.ok)throw new Error('http '+r.status);const b=await r.arrayBuffer();const {instance}=await WebAssembly.instantiate(b,{});SDFW=instance.exports;}
  catch(e){SDFW=false;SDFW_ERR=String(e&&e.message||e).slice(0,160);}return SDFW;}
function sdfMeshWasm(X,C,G,maxV,maxT){X.mem_reset();const nb=C.prog.byteLength;const pP=X.mem_alloc(nb);let cap=1;while(cap<maxV*2)cap<<=1;
  const pV=X.mem_alloc(maxV*12),pT=X.mem_alloc(maxT*12),pK=X.mem_alloc(cap*4),pH=X.mem_alloc(cap*4);if(!pP||!pV||!pT||!pK||!pH)return null;
  new Float32Array(X.memory.buffer,pP,C.prog.length).set(C.prog);X.set_prog(pP,C.n,C.lip);X.set_out(pV,pT,pK,pH,maxV,maxT,cap);
  const nt=X.mesh(G.o[0],G.o[1],G.o[2],G.h,G.n[0],G.n[1],G.n[2]);if(nt<0)return null;const nv=X.nverts();
  return {v:new Float32Array(X.memory.buffer,pV,nv*3).slice(),f:new Uint32Array(X.memory.buffer,pT,nt*3).slice()};}
/* grade: resolução pela maior medida; limita para não estourar a memória */
function sdfGrid(C,res){const pad=1.5;const mn=C.mn.slice(),mx=C.mx.slice();const dims=[0,1,2].map(k=>mx[k]-mn[k]);const big=Math.max(...dims)||10;const h=big/Math.max(16,Math.min(320,res||96));
  const o=[mn[0]-pad*h,mn[1]-pad*h,mn[2]-pad*h];const n=dims.map(d=>Math.ceil((d+2*pad*h)/h)+1);return {o,h,n};}
async function sdfMesh(S,o={}){const C=sdfCompile(S);if(!C.n)throw new Error('sem partes');let res=o.res||96;let used='';let M=null;
  const X=o.noWasm?false:await sdfWasm(o.wasmUrl);
  for(let k=0;k<3&&!M;k++){const G=sdfGrid(C,res);const maxT=o.maxT||900000,maxV=Math.ceil(maxT*0.6);
    M=X?sdfMeshWasm(X,C,G,maxV,maxT):null;used=M?'wasm':'js';if(!M&&!X)M=sdfMeshJS(C,G,maxV,maxT);if(!M)res=Math.round(res*0.7);else M.h=G.h;}
  if(!M)throw new Error('pesado demais');
  const nt=M.f.length/3;const P={v:M.v,f:M.f,c:new Uint16Array(nt),b:new Uint16Array(nt),colors:['#9AA5C0'],bodies:[''],name:S.nome||'escultura'};
  /* cores: cada triângulo pega a cor da parte mais perto */
  const cols=[];const pc=C.parts.map(x=>{const c=String(x.p.cor||'#B7A58C');let i=cols.indexOf(c);if(i<0){i=cols.length;cols.push(c);}return i;});
  if(cols.length>1){for(let t=0;t<nt;t++){const a=3*P.f[3*t],b=3*P.f[3*t+1],c=3*P.f[3*t+2];const x=(P.v[a]+P.v[b]+P.v[c])/3,y=(P.v[a+1]+P.v[b+1]+P.v[c+1])/3,z=(P.v[a+2]+P.v[b+2]+P.v[c+2])/3;
      let best=1e9,bi=0;for(let i=0;i<C.n;i++){if(C.prog[i*SDF_ST+1]===1)continue;const d=sdfPrimJS(C.prog,i*SDF_ST,x,y,z);if(d<best){best=d;bi=i;}}P.c[t]=pc[bi];}}
  P.colors=cols.length?cols:['#B7A58C'];return {P,engine:used,res,h:M.h,wasmErr:SDFW_ERR};}
/* ---------- pós: suavizar (Taubin), remalhar (tira triângulos finos), subdividir (Loop) ---------- */
function m27nbrs(P){const nv=P.v.length/3,f=P.f;const S=Array.from({length:nv},()=>new Set());for(let i=0;i<f.length;i+=3){const a=f[i],b=f[i+1],c=f[i+2];S[a].add(b).add(c);S[b].add(a).add(c);S[c].add(a).add(b);}return S.map(s=>Uint32Array.from(s));}
function taubin27(P,it=4,lam=0.5,mu=-0.53){const N=m27nbrs(P);let v=P.v.slice();const tmp=new Float32Array(v.length);
  const pass=k=>{for(let i=0;i<N.length;i++){const L=N[i];if(!L.length){tmp[3*i]=v[3*i];tmp[3*i+1]=v[3*i+1];tmp[3*i+2]=v[3*i+2];continue;}let x=0,y=0,z=0;for(const j of L){x+=v[3*j];y+=v[3*j+1];z+=v[3*j+2];}const n=L.length;
      tmp[3*i]=v[3*i]+k*(x/n-v[3*i]);tmp[3*i+1]=v[3*i+1]+k*(y/n-v[3*i+1]);tmp[3*i+2]=v[3*i+2]+k*(z/n-v[3*i+2]);}v.set(tmp);};
  for(let i=0;i<it;i++){pass(lam);pass(mu);}return {...P,v};}
/* junta arestas curtas (triângulos finos do marching) sem abrir buracos: confere a condição de vínculo e se nenhuma face vira */
function remesh27(P,frac=0.35){const nv=P.v.length/3;let F=Array.from(P.f);const C=Array.from(P.c||[]);const v=P.v.slice();const VF=Array.from({length:nv},()=>[]);
  for(let t=0;t<F.length/3;t++)for(let k=0;k<3;k++)VF[F[3*t+k]].push(t);const alive=new Uint8Array(F.length/3).fill(1);const vAlive=new Uint8Array(nv).fill(1);
  let tot=0,cnt=0;for(let t=0;t<F.length/3;t++)for(let k=0;k<3;k++){const a=F[3*t+k],b=F[3*t+(k+1)%3];tot+=Math.hypot(v[3*a]-v[3*b],v[3*a+1]-v[3*b+1],v[3*a+2]-v[3*b+2]);cnt++;}
  const lim=(tot/cnt)*frac;let col=0;const nbr=a=>{const s=new Set();for(const t of VF[a])if(alive[t])for(let k=0;k<3;k++)s.add(F[3*t+k]);s.delete(a);return s;};
  const nrm=(t,sub,to)=>{const p=k=>{const i=F[3*t+k];return i===sub?to:[v[3*i],v[3*i+1],v[3*i+2]];};const A=p(0),B=p(1),Cc=p(2);return c27(s27(B,A),s27(Cc,A));};
  for(let t=0;t<F.length/3;t++){if(!alive[t])continue;for(let k=0;k<3;k++){const a=F[3*t+k],b=F[3*t+(k+1)%3];if(a===b||!vAlive[a]||!vAlive[b])continue;
      const L=Math.hypot(v[3*a]-v[3*b],v[3*a+1]-v[3*b+1],v[3*a+2]-v[3*b+2]);if(L>lim)continue;
      const Na=nbr(a),Nb=nbr(b);let common=0;for(const x of Na)if(Nb.has(x))common++;if(common!==2)continue;
      const mid=[(v[3*a]+v[3*b])/2,(v[3*a+1]+v[3*b+1])/2,(v[3*a+2]+v[3*b+2])/2];let okk=true;
      for(const u of [a,b]){for(const tt of VF[u]){if(!alive[tt])continue;const has=[0,1,2].some(q=>F[3*tt+q]===a)&&[0,1,2].some(q=>F[3*tt+q]===b);if(has)continue;
          const n0=nrm(tt,-1,null),n1=nrm(tt,u,mid);const l0=Math.hypot(...n0),l1=Math.hypot(...n1);if(!(l1>1e-12)||d27(n0,n1)<0.3*l0*l1){okk=false;break;}}if(!okk)break;}
      if(!okk)continue;
      v[3*a]=mid[0];v[3*a+1]=mid[1];v[3*a+2]=mid[2];vAlive[b]=0;
      for(const tt of VF[b]){if(!alive[tt])continue;const has=[0,1,2].some(q=>F[3*tt+q]===a);if(has){alive[tt]=0;continue;}for(let q=0;q<3;q++)if(F[3*tt+q]===b)F[3*tt+q]=a;VF[a].push(tt);}
      col++;break;}}
  const map=new Int32Array(nv).fill(-1);const V=[],FF=[],CC=[];for(let t=0;t<F.length/3;t++){if(!alive[t])continue;for(let k=0;k<3;k++){const o=F[3*t+k];if(map[o]<0){map[o]=V.length/3;V.push(v[3*o],v[3*o+1],v[3*o+2]);}FF.push(map[o]);}CC.push(C[t]||0);}
  return {P:{...P,v:new Float32Array(V),f:new Uint32Array(FF),c:new Uint16Array(CC),b:new Uint16Array(CC.length)},collapsed:col};}
function loop27(P,maxT){const nv=P.v.length/3,nt=P.f.length/3;if(maxT&&nt*4>maxT)return null;const f=P.f,v=P.v;const E=new Map();const opp=new Map();
  const key=(a,b)=>Math.min(a,b)*nv+Math.max(a,b);for(let t=0;t<nt;t++)for(let k=0;k<3;k++){const a=f[3*t+k],b=f[3*t+(k+1)%3],c=f[3*t+(k+2)%3],K=key(a,b);if(!opp.has(K))opp.set(K,[]);opp.get(K).push(c);}
  const N=m27nbrs(P);const V=[];for(let i=0;i<nv;i++){const L=N[i],n=L.length;const beta=n>3?3/(8*n):3/16;let x=0,y=0,z=0;for(const j of L){x+=v[3*j];y+=v[3*j+1];z+=v[3*j+2];}
    V.push(v[3*i]*(1-n*beta)+x*beta,v[3*i+1]*(1-n*beta)+y*beta,v[3*i+2]*(1-n*beta)+z*beta);}
  const ev=K=>{let i=E.get(K);if(i!==undefined)return i;const a=Math.floor(K/nv),b=K%nv,O=opp.get(K)||[];let p;
    if(O.length===2)p=[0,1,2].map(k=>0.375*(v[3*a+k]+v[3*b+k])+0.125*(v[3*O[0]+k]+v[3*O[1]+k]));else p=[0,1,2].map(k=>0.5*(v[3*a+k]+v[3*b+k]));i=V.length/3;V.push(...p);E.set(K,i);return i;};
  const F=[],C=[];for(let t=0;t<nt;t++){const a=f[3*t],b=f[3*t+1],c=f[3*t+2],ab=ev(key(a,b)),bc=ev(key(b,c)),ca=ev(key(c,a));F.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);const cc=P.c?P.c[t]:0;C.push(cc,cc,cc,cc);}
  return {...P,v:new Float32Array(V),f:new Uint32Array(F),c:new Uint16Array(C),b:new Uint16Array(C.length)};}
/* coloca no chão (z mínimo = 0) e centraliza em X e Y */
function m27ground(P){const bb=m27bbox(P);const cx=(bb.mn[0]+bb.mx[0])/2,cy=(bb.mn[1]+bb.mx[1])/2,z0=bb.mn[2];const v=P.v.slice();for(let i=0;i<v.length;i+=3){v[i]-=cx;v[i+1]-=cy;v[i+2]-=z0;}return {...P,v};}
if(typeof self!=='undefined'&&typeof module==='undefined')self.CORE27=true;
if(typeof module!=='undefined')module.exports={m27fromModel,m27toModel,m27bbox,m27xf,m27mat,m27concat,m27bodies,m27volArea,plyParse,objWrite,glbWrite,analyze27,repair27,m27split,sig27,sigDist27,interf27,sdfCompile,sdfMesh,sdfMeshJS,sdfMeshWasm,sdfWasm,sdfGrid,sdfEvalJS,taubin27,remesh27,loop27,m27ground,m27grid,m27inside};
