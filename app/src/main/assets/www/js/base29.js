/* ======================================================= v29: BASE COMPARTILHADA
   Banco local (SQLite do celular, com reserva no navegador) e temperatura do celular. Moravam no motor 3D antigo
   (engine25.js, que saiu na v29); várias funções usam: memória do ambiente, cidade 3D, backup, biblioteca 3D… */
const kvNative=()=>NATIVE&&typeof AurenNative.dbKvPut==='function';
function kvPut(k,v){const s=JSON.stringify(v);if(kvNative()){try{AurenNative.dbKvPut(k,s);return;}catch(e){}}try{localStorage.setItem('kv:'+k,s);}catch(e){}}
function kvGet(k,d=null){let s=null;if(kvNative()){try{s=AurenNative.dbKvGet(k);}catch(e){}}if(s==null||s==='')try{s=localStorage.getItem('kv:'+k);}catch(e){}if(!s)return d;try{return JSON.parse(s);}catch(e){return d;}}
function kvList(prefix){let L=[];if(kvNative()){try{L=JSON.parse(AurenNative.dbKvList(prefix)||'[]');}catch(e){}}
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('kv:'+prefix)&&!L.includes(k.slice(3)))L.push(k.slice(3));}}catch(e){}return L;}
/* temperatura do celular (modo de combate, motor 3D) */
function sysThermal(){if(NATIVE&&typeof AurenNative.thermal==='function'){try{return JSON.parse(AurenNative.thermal());}catch(e){}}return null;}
/* normais suaves por vértice (desenho de malhas: mapa holográfico, RA simples) — antes no geo3d.js */
function g3normals(m,creaseDeg){
  const cosT=Math.cos((creaseDeg||38)*Math.PI/180),FN=new Float32Array(m.f.length*3),adj=m.v.map(()=>[]);
  m.f.forEach((t,i)=>{const a=m.v[t[0]],b=m.v[t[1]],c=m.v[t[2]];const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],wx=c[0]-a[0],wy=c[1]-a[1],wz=c[2]-a[2];
    FN[i*3]=uy*wz-uz*wy;FN[i*3+1]=uz*wx-ux*wz;FN[i*3+2]=ux*wy-uy*wx;adj[t[0]].push(i);adj[t[1]].push(i);adj[t[2]].push(i);});
  const unit=i=>{const x=FN[i*3],y=FN[i*3+1],z=FN[i*3+2],l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l];};
  const U=m.f.map((_,i)=>unit(i)),out=new Float32Array(m.f.length*9);
  m.f.forEach((t,i)=>{const n0=U[i];for(let k=0;k<3;k++){let sx=0,sy=0,sz=0;const ad=adj[t[k]];
    if(ad.length>60){sx=n0[0];sy=n0[1];sz=n0[2];}else for(const j of ad){const u=U[j];if(u[0]*n0[0]+u[1]*n0[1]+u[2]*n0[2]>=cosT){sx+=FN[j*3];sy+=FN[j*3+1];sz+=FN[j*3+2];}}
    const l=Math.hypot(sx,sy,sz)||1;out[i*9+k*3]=sx/l;out[i*9+k*3+1]=sy/l;out[i*9+k*3+2]=sz/l;}});
  return out;
}
