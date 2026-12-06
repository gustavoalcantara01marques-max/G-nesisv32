/* ======================================================= v28: PRÉDIOS DO OVERTURE MAPS (fonte extra da cidade 3D)
   O Overture Maps (dados abertos, licença ODbL) junta o OpenStreetMap com contornos de prédios feitos a partir de
   imagens de satélite (Microsoft e Google Open Buildings). Ele preenche casas que o OpenStreetMap ainda não tem.
   Lê só o pedacinho do seu bairro de um arquivo PMTiles gigante, por faixas de bytes. No app Android o pedido passa
   pelo lado nativo (/nx/range), então não depende das regras de CORS do servidor. Se algo falhar, a cidade continua
   só com o OpenStreetMap. Atenção: o próprio Overture diz que esses arquivos de blocos são "para inspeção", não
   para produção; por isso esta fonte é tratada como extra e experimental. */
const OV28={url:null,hdr:null,dirs:new Map(),err:'',last:null};
const OV28_HOSTS=/^https:\/\/(overturemaps-extras-us-west-2\.s3(\.us-west-2)?\.amazonaws\.com|stac\.overturemaps\.org)\//;
/* bytes [s, s+n) de um arquivo remoto */
async function ov28Range(url,s,n){
  if(!OV28_HOSTS.test(url))throw new Error('endereço não permitido');
  let r;
  if(typeof NATIVE!=='undefined'&&NATIVE)r=await fetch('/nx/range?u='+encodeURIComponent(url)+'&s='+s+'&n='+n,{cache:'no-store'});
  else r=await fetch(url,{headers:{Range:`bytes=${s}-${s+n-1}`},cache:'no-store'});
  if(!(r.status===200||r.status===206))throw new Error('HTTP '+r.status);
  return new Uint8Array(await r.arrayBuffer());
}
async function ov28Text(url){
  if(!OV28_HOSTS.test(url))throw new Error('endereço não permitido');
  const r=typeof NATIVE!=='undefined'&&NATIVE?await fetch('/nx/get?u='+encodeURIComponent(url),{cache:'no-store'}):await fetch(url,{cache:'no-store'});
  if(!r.ok)throw new Error('HTTP '+r.status);return r.text();
}
async function ov28Gunzip(u8){
  if(typeof DecompressionStream!=='function')throw new Error('sem descompressão');
  const ds=new DecompressionStream('gzip');const out=new Response(new Blob([u8]).stream().pipeThrough(ds));return new Uint8Array(await out.arrayBuffer());
}
async function ov28Decomp(u8,c){if(c===1||c===0)return u8;if(c===2)return ov28Gunzip(u8);throw new Error(c===3?'blocos em brotli (não suportado)':c===4?'blocos em zstd (não suportado)':'compressão desconhecida');}
/* ---------- PMTiles v3 ---------- */
function ov28Header(b){
  const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);const mg=String.fromCharCode(...b.slice(0,7));
  if(mg!=='PMTiles'||b[7]!==3)throw new Error('arquivo PMTiles inválido');
  const u64=o=>dv.getUint32(o,true)+dv.getUint32(o+4,true)*4294967296;
  return {rootO:u64(8),rootL:u64(16),leafO:u64(40),leafL:u64(48),dataO:u64(56),dataL:u64(64),ic:b[97],tc:b[98],tt:b[99],minZ:b[100],maxZ:b[101]};
}
function ov28Varint(b,p){let v=0,s=1,x;do{x=b[p.i++];v+=(x&127)*s;s*=128;}while(x&128);return v;}
function ov28Dir(b){const p={i:0};const n=ov28Varint(b,p);const E=new Array(n);let last=0;
  for(let i=0;i<n;i++){last+=ov28Varint(b,p);E[i]={id:last,rl:1,len:0,off:0};}
  for(let i=0;i<n;i++)E[i].rl=ov28Varint(b,p);
  for(let i=0;i<n;i++)E[i].len=ov28Varint(b,p);
  for(let i=0;i<n;i++){const v=ov28Varint(b,p);E[i].off=(v===0&&i>0)?E[i-1].off+E[i-1].len:v-1;}
  return E;}
/* número do bloco (curva de Hilbert), como no formato PMTiles */
function ov28TileId(z,x,y){let acc=0;for(let t=0;t<z;t++)acc+=Math.pow(4,t);const n=Math.pow(2,z);let d=0,X=x,Y=y;
  for(let s=n/2;s>=1;s/=2){const rx=(X&s)>0?1:0,ry=(Y&s)>0?1:0;d+=s*s*((3*rx)^ry);if(ry===0){if(rx===1){X=s-1-X;Y=s-1-Y;}const t=X;X=Y;Y=t;}}
  return acc+d;}
function ov28Find(E,id){let lo=0,hi=E.length-1;while(lo<=hi){const m=(lo+hi)>>1;if(E[m].id===id)return E[m];if(E[m].id<id)lo=m+1;else hi=m-1;}
  if(hi>=0){const e=E[hi];if(e.rl===0)return e;if(id-e.id<e.rl)return e;}return null;}
async function ov28Tile(z,x,y){
  const H=OV28.hdr,id=ov28TileId(z,x,y);let dO=H.rootO,dL=H.rootL;
  for(let depth=0;depth<4;depth++){const key=dO+':'+dL;let E=OV28.dirs.get(key);
    if(!E){E=ov28Dir(await ov28Decomp(await ov28Range(OV28.url,dO,dL),H.ic));OV28.dirs.set(key,E);}
    const e=ov28Find(E,id);if(!e)return null;
    if(e.rl>0)return ov28Decomp(await ov28Range(OV28.url,H.dataO+e.off,e.len),H.tc);
    dO=H.leafO+e.off;dL=e.len;}
  return null;
}
/* ---------- Mapbox Vector Tile (protobuf) ---------- */
function ov28Pbf(b){let i=0;const vr=()=>{let v=0,s=1,x;do{x=b[i++];v+=(x&127)*s;s*=128;}while(x&128);return v;};
  return {get end(){return i>=b.length;},get i(){return i;},set i(v){i=v;},vr,
    key(){const k=vr();return [k>>>3,k&7];},bytes(){const n=vr();const o=b.subarray(i,i+n);i+=n;return o;},
    skip(w){if(w===0)vr();else if(w===1)i+=8;else if(w===2){const n=vr();i+=n;}else if(w===5)i+=4;else throw new Error('pbf');},
    f32(){const dv=new DataView(b.buffer,b.byteOffset+i,4);i+=4;return dv.getFloat32(0,true);},f64(){const dv=new DataView(b.buffer,b.byteOffset+i,8);i+=8;return dv.getFloat64(0,true);}};}
const ov28Td=new TextDecoder();
function ov28Value(b){const p=ov28Pbf(b);let v=null;while(!p.end){const [f,w]=p.key();
  if(f===1)v=ov28Td.decode(p.bytes());else if(f===2)v=p.f32();else if(f===3)v=p.f64();else if(f===4||f===5)v=p.vr();else if(f===6){const z=p.vr();v=(z%2)?-(z+1)/2:z/2;}else if(f===7)v=!!p.vr();else p.skip(w);}return v;}
function ov28Packed(b){const p=ov28Pbf(b),o=[];while(!p.end)o.push(p.vr());return o;}
function ov28Layers(u8){const p=ov28Pbf(u8),L=[];
  while(!p.end){const [f,w]=p.key();if(f!==3){p.skip(w);continue;}const lb=p.bytes(),q=ov28Pbf(lb);
    const ly={name:'',ext:4096,keys:[],vals:[],feats:[]};
    while(!q.end){const [g,ww]=q.key();if(g===1)ly.name=ov28Td.decode(q.bytes());else if(g===5)ly.ext=q.vr();else if(g===3)ly.keys.push(ov28Td.decode(q.bytes()));else if(g===4)ly.vals.push(ov28Value(q.bytes()));
      else if(g===2){const fb=q.bytes(),r=ov28Pbf(fb);const ft={type:0,tags:[],geom:[]};while(!r.end){const [h,wh]=r.key();if(h===2)ft.tags=ov28Packed(r.bytes());else if(h===3)ft.type=r.vr();else if(h===4)ft.geom=ov28Packed(r.bytes());else r.skip(wh);}ly.feats.push(ft);}
      else q.skip(ww);}
    L.push(ly);}
  return L;}
/* anéis de um polígono, em coordenadas do bloco */
function ov28Rings(G){const R=[];let x=0,y=0,cur=null,i=0;
  while(i<G.length){const c=G[i++],id=c&7,n=c>>>3;
    if(id===1||id===2){for(let k=0;k<n;k++){const dx=G[i++],dy=G[i++];x+=(dx>>>1)^-(dx&1);y+=(dy>>>1)^-(dy&1);if(id===1){if(cur&&cur.length>2)R.push(cur);cur=[[x,y]];}else if(cur)cur.push([x,y]);}}
    else if(id===7){if(cur&&cur.length>2){cur.push(cur[0].slice());R.push(cur);}cur=null;}}
  if(cur&&cur.length>2)R.push(cur);return R;}
/* ---------- endereço do arquivo de prédios da versão mais nova ---------- */
async function ov28Locate(){
  if(OV28.url&&OV28.hdr)return;
  const k=typeof kvGet==='function'?kvGet('ov28:url'):null;
  const tryUrl=async u=>{const b=await ov28Range(u,0,127);const h=ov28Header(b);if(h.tt!==1)throw new Error('não é um arquivo de vetores');OV28.url=u;OV28.hdr=h;OV28.dirs.clear();return true;};
  if(k&&k.u&&Date.now()-k.t<7*864e5){try{await tryUrl(k.u);return;}catch(e){}}
  const cat=JSON.parse(await ov28Text('https://stac.overturemaps.org/catalog.json'));const rel=String(cat.latest||'');if(!/^\d{4}-\d{2}-\d{2}/.test(rel))throw new Error('não achei a versão mais nova do Overture');
  const base='https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/';let last=null;
  for(const r of [rel,rel.replace(/\.\d+$/,'')]){try{await tryUrl(base+r+'/buildings.pmtiles');try{kvPut('ov28:url',{u:OV28.url,t:Date.now()});}catch(e){}return;}catch(e){last=e;}}
  throw last||new Error('arquivo de prédios do Overture não encontrado');
}
/* prédios do Overture no disco de raio R (metros, x leste, y norte), centrado em lat/lon */
async function ov28Buildings(lat,lon,R,o={}){
  const t0=Date.now(),limit=o.ms||20000;await ov28Locate();const H=OV28.hdr;const z=Math.max(H.minZ,Math.min(H.maxZ,14));
  const n=Math.pow(2,z),kx=Math.cos(lat*Math.PI/180)*111320,ky=110574;
  const lon2x=L=>(L+180)/360*n,lat2y=a=>{const s=Math.sin(a*Math.PI/180);return (0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n;};
  const dLat=R/ky,dLon=R/kx;const x0=Math.floor(lon2x(lon-dLon)),x1=Math.floor(lon2x(lon+dLon)),y0=Math.floor(lat2y(lat+dLat)),y1=Math.floor(lat2y(lat-dLat));
  const out=[];let tiles=0;
  for(let tx=x0;tx<=x1;tx++)for(let ty=y0;ty<=y1;ty++){
    if(Date.now()-t0>limit)throw new Error('demorou demais');
    const u8=await ov28Tile(z,tx,ty);tiles++;if(!u8)continue;
    for(const ly of ov28Layers(u8)){if(!/building/i.test(ly.name)||/part/i.test(ly.name))continue;const E=ly.ext||4096;
      for(const ft of ly.feats){if(ft.type!==3)continue;const tg={};for(let i=0;i+1<ft.tags.length;i+=2)tg[ly.keys[ft.tags[i]]]=ly.vals[ft.tags[i+1]];
        const rings=ov28Rings(ft.geom);if(!rings.length)continue;const s0=Math.sign(ov28Area(rings[0]))||1;
        for(const r of rings){if(Math.sign(ov28Area(r))!==s0)continue;/* buracos: fora */
          const pts=r.map(([gx,gy])=>{const L=(tx+gx/E)/n*360-180;const yy=(ty+gy/E)/n;const A=Math.atan(Math.sinh(Math.PI*(1-2*yy)))*180/Math.PI;return [+((L-lon)*kx).toFixed(1),+((A-lat)*ky).toFixed(1)];});
          let cx=0,cy=0;for(const q of pts){cx+=q[0];cy+=q[1];}cx/=pts.length;cy/=pts.length;if(Math.hypot(cx,cy)>R)continue;
          const hv=+tg.height,fl=+(tg.num_floors||tg.floors);let h=hv>0?hv:fl>0?fl*3.1+1:5+((Math.abs(cx*7.3+cy*3.1)%1)*3);
          out.push({p:pts,h:Math.min(320,+h.toFixed(1)),id:'ov'+out.length,src:'ov',cx,cy});}}}}
  OV28.last={n:out.length,tiles,z,t:Date.now()};return out;
}
function ov28Area(r){let a=0;for(let i=0,j=r.length-1;i<r.length;j=i++)a+=(r[j][0]-r[i][0])*(r[j][1]+r[i][1]);return a/2;}
/* junta com os prédios do OpenStreetMap: só entram os que não repetem um prédio que já existe */
function ov28Merge(C,L){const ix=mpBIndex(C.b);let add=0;for(const b of L){if(mpBHit(ix,b.cx,b.cy,2))continue;delete b.cx;delete b.cy;C.b.push(b);add++;}return add;}
AUREN.reg('ov28','Overture Maps','Prédios extras para a cidade 3D (v28, experimental)',()=>OV28.err?{s:'warn',d:'Última tentativa falhou: '+OV28.err}:OV28.last?{s:'ok',d:`${OV28.last.n} prédios em ${OV28.last.tiles} blocos`}:{s:'ok',d:'Usado ao montar a cidade 3D'});
