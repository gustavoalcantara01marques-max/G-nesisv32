// Gênesis (base AUREN v27): testes rápidos sem tela (Node), com o código real do app.
// Uso: node tests/ci_core.mjs [pasta node_modules com manifold-3d] [pasta de saída para os arquivos de teste]
// Testa: motor orgânico (WebAssembly e JavaScript), malha fechada, PLY, GLB, OBJ, análise, reparo, interferência,
// licenças e mapa (OSM).
import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const WWW=path.resolve('app/src/main/assets/www'),JS=path.join(WWW,'js');const NM=process.argv[2]||'/tmp/eng/node_modules';const OUT=process.argv[3]||'/tmp/auren-tests';fs.mkdirSync(OUT,{recursive:true});
const require=createRequire(import.meta.url);const K=require(path.join(JS,'core27.js'));
globalThis.fetch=async u=>({ok:true,arrayBuffer:async()=>{const b=fs.readFileSync(path.join(JS,'sdf27.wasm'));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}});
const R=[];const ok=(n,c,d)=>{R.push({n,ok:!!c,d:d||''});console.log((c?'✔':'✘')+' '+n+(d?' — '+d:''));};
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
/* 1) motor orgânico */
const S={nome:'teste',partes:[{forma:'esfera',centro:[0,0,20],raio:15,cor:'#22AA55'},{forma:'capsula',a:[0,0,20],b:[25,0,35],raio:6,raio2:3,mistura:6},{forma:'caixa',centro:[0,0,5],tamanho:[30,20,10],arredondar:2,mistura:4},{forma:'cilindro',centro:[0,0,20],raio:4,altura:60,op:'subtrair'},{forma:'toro',centro:[0,0,40],raio:10,espessura:2,mistura:3},{forma:'cone',centro:[-20,0,10],raio:6,raio2:1,altura:14,mistura:2,simetria:'x'},{forma:'elipsoide',centro:[0,15,25],raio:[5,8,4],ruido:{amp:0.6,escala:0.4},mistura:3}]};
const w=await K.sdfMesh(S,{res:100}),j=await K.sdfMesh(S,{res:100,noWasm:true});
ok('SDF em WebAssembly',w.engine==='wasm',w.wasmErr||'');
ok('WebAssembly e JavaScript dão a mesma malha',w.P.f.length===j.P.f.length,`${w.P.f.length/3} × ${j.P.f.length/3} triângulos`);
const A=K.analyze27(w.P,{samples:200});ok('escultura fechada (sem bordas abertas nem não-manifold)',A.open===0&&A.nonman===0&&A.flip===0,`open ${A.open}, nonman ${A.nonman}, flip ${A.flip}`);
const rm=K.remesh27(K.taubin27(w.P,3));const A2=K.analyze27(rm.P,{fast:true});ok('suavizar + remalhar continua fechado',A2.open===0&&A2.nonman===0,`${rm.collapsed} arestas juntadas`);
const L=K.loop27(rm.P,3e6);const A3=K.analyze27(L,{fast:true});ok('subdivisão Loop fechada',A3.open===0&&A3.nonman===0&&Math.abs(A3.vol-A2.vol)/A2.vol<0.02,`${A3.tris} triângulos`);
/* 2) arquivos */
const vase=K.m27ground((await K.sdfMesh({partes:[{forma:'cilindro',centro:[0,0,40],raio:22,altura:80,arredondar:4},{forma:'esfera',centro:[0,0,30],raio:28,mistura:12},{forma:'cilindro',centro:[0,0,50],raio:18,altura:80,op:'subtrair',mistura:2}]},{res:64})).P);vase.colors=['#C8A07A'];
const glb=K.glbWrite(vase,'vaso');fs.writeFileSync(path.join(OUT,'vase.glb'),Buffer.from(glb));const dv=new DataView(glb);ok('GLB válido (cabeçalho glTF 2)',dv.getUint32(0,true)===0x46546C67&&dv.getUint32(4,true)===2&&dv.getUint32(8,true)===glb.byteLength);
const J=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,dv.getUint32(12,true))));ok('GLB em metros com Y para cima',Math.abs(J.accessors[0].max[1]-0.0818)<0.002,JSON.stringify(J.accessors[0].max));
const obj=K.objWrite(vase,'vaso');ok('OBJ com vértices e faces',obj.split('\nv ').length-1===vase.v.length/3&&obj.split('\nf ').length-1===vase.f.length/3);
const ply='ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nelement face 4\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n20 0 0\n0 20 0\n0 0 20\n3 0 2 1\n3 0 1 3\n3 0 3 2\n3 1 2 3\n';
const T=K.plyParse(ab(Buffer.from(ply)));const TA=K.analyze27(T);ok('PLY texto: tetraedro fechado',T.f.length===12&&TA.open===0&&Math.abs(TA.vol-1333.33)<0.1);
let cloud=false;try{K.plyParse(ab(Buffer.from('ply\nformat ascii 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n1 1 1\n')));}catch(e){cloud=/nuvem/.test(e.message);}ok('PLY só com pontos é avisado como nuvem',cloud);
/* binário (mesmo formato do mapa do ambiente) */
const nv=4,nf=4,buf=Buffer.alloc(nv*12+nf*13);let o=0;for(const q of [[0,0,0],[20,0,0],[0,20,0],[0,0,20]])for(const x of q){buf.writeFloatLE(x,o);o+=4;}for(const f of [[0,2,1],[0,1,3],[0,3,2],[1,2,3]]){buf.writeUInt8(3,o);o++;for(const x of f){buf.writeInt32LE(x,o);o+=4;}}
const hb=Buffer.from(`ply\nformat binary_little_endian 1.0\nelement vertex ${nv}\nproperty float x\nproperty float y\nproperty float z\nelement face ${nf}\nproperty list uchar int vertex_indices\nend_header\n`);const TB=K.plyParse(ab(Buffer.concat([hb,buf])));ok('PLY binário',TB.f.length===12&&K.analyze27(TB).open===0);
/* 3) análise e reparo */
const hole={...vase,f:vase.f.slice(3)};const H=K.analyze27(hole,{fast:true});ok('analisador acha o buraco',H.open>0&&H.holes===1,`${H.open} bordas`);
const Rp=K.repair27(hole);const HA=K.analyze27(Rp.P,{fast:true});ok('reparo tapa o buraco',HA.open===0&&HA.nonman===0,Rp.log.join('; '));
const flipped={...vase,f:vase.f.slice()};for(let i=0;i<flipped.f.length;i+=3){const x=flipped.f[i+1];flipped.f[i+1]=flipped.f[i+2];flipped.f[i+2]=x;}const FR=K.repair27(flipped);ok('reparo desvira malha do avesso',K.m27volArea(FR.P).V>0);
/* rocket STL para o teste da tela */
const rk=K.m27ground((await K.sdfMesh({partes:[{forma:'capsula',a:[0,0,8],b:[0,0,70],raio:8,raio2:8},{forma:'cone',centro:[0,0,80],raio:8,raio2:0.5,altura:20,mistura:2}]},{res:48})).P);
const nt=rk.f.length/3-1,sb=Buffer.alloc(84+nt*50);sb.writeUInt32LE(nt,80);for(let t=0;t<nt;t++){const oo=84+t*50;for(let k=0;k<3;k++){const i=rk.f[3*t+k];sb.writeFloatLE(rk.v[3*i],oo+12+k*12);sb.writeFloatLE(rk.v[3*i+1],oo+16+k*12);sb.writeFloatLE(rk.v[3*i+2],oo+20+k*12);}}fs.writeFileSync(path.join(OUT,'rocket.stl'),sb);
/* 4) interferência sem o Manifold */
const bx=async cx=>(await K.sdfMesh({partes:[{forma:'caixa',centro:[cx,0,10],tamanho:[20,20,20]}]},{res:24})).P;const b1=await bx(0),b2=await bx(15),b3=await bx(20.2);
const i1=K.interf27(b1,b2),i2=K.interf27(b1,b3);ok('interferência por amostragem',i1.clash&&Math.abs(i1.vol-2000)<300&&!i2.clash&&Math.abs(i2.minDist-0.2)<0.05,`${i1.vol} mm³; folga ${i2.minDist} mm`);
/* 5) licenças (código real do kn27.js) */
{const src=fs.readFileSync(path.join(JS,'kn27.js'),'utf8');const a=src.indexOf('/* ---------- licenças ---------- */'),b=src.indexOf('/* ---------- download seguro ---------- */');
  const ctx={strip:s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'')};ctx.norm=s=>ctx.strip(String(s).toLowerCase()).replace(/[^\w\s%+\-*/().,:]/g,' ').replace(/\s+/g,' ').trim();vm.createContext(ctx);vm.runInContext(src.slice(a,b)+';this.lic27=lic27;this.lic27Merge=lic27Merge;',ctx);
  const C=[['CC0',1],['Public Domain',1],['CC Attribution',2],['Creative Commons - Attribution',2],['CC Attribution-NonCommercial',3],['Creative Commons - Attribution - Non-Commercial - No Derivatives',3],['CC Attribution-ShareAlike',4],['CC Attribution-NoDerivs',4],['Standard',4],['GNU - GPL',4],['All Rights Reserved',4],['',5]];
  const bad=C.filter(([s,c])=>ctx.lic27(s,'sketchfab').cls!==c);ok('licenças nas 5 classes',!bad.length,bad.map(x=>x[0]+'→'+ctx.lic27(x[0],'sketchfab').cls).join(', '));
  ok('“sem derivações” bloqueia modificar',ctx.lic27('CC Attribution-NoDerivs').modify===false&&ctx.lic27('CC Attribution-NonCommercial-NoDerivs').modify===false);
  ok('Smithsonian sem texto = CC0; NASA com restrições',ctx.lic27('','smithsonian').cls===1&&ctx.lic27('','nasa').cls===4);
  ok('licença desconhecida nunca vira comercial',ctx.lic27('').commercial===null&&ctx.lic27Merge([ctx.lic27('CC0'),ctx.lic27('')]).cls===5);}
/* 6) mapa (OSM) — funções puras do mapgeo27.js */
{const src=fs.readFileSync(path.join(JS,'mapgeo27.js'),'utf8');const ctx={Math,Blob:class{constructor(p){this.p=p;}},TextEncoder,Float32Array,ArrayBuffer,DataView};vm.createContext(ctx);vm.runInContext(src+';this.mpParse=mpParse;this.mpCityGeom=mpCityGeom;this.plyMeshBlob=plyMeshBlob;',ctx);
  const lat=-23.55,lon=-46.63,d=0.001;const J={elements:[{type:'way',id:1,tags:{building:'yes','building:levels':'4'},geometry:[{lat,lon},{lat:lat+d,lon},{lat:lat+d,lon:lon+d},{lat,lon:lon+d},{lat,lon}]},{type:'way',id:2,tags:{highway:'primary',name:'Av'},geometry:[{lat:lat-0.003,lon},{lat:lat+0.003,lon}]},{type:'node',id:3,lat:lat+0.0005,lon:lon+0.0005,tags:{amenity:'hospital',name:'H'}}]};
  const C=ctx.mpParse(J,lat,lon,500);const G=ctx.mpCityGeom(C);ok('cidade: OSM → prédios, ruas e lugares',C.b.length===1&&C.r.length===1&&C.poi.length===1&&G.nb===1&&G.km>600&&G.G.sP.length>0,`${G.nb} prédio, ${Math.round(G.km)} m de rua`);
  const P=new Float32Array([0,0,0,1,0.1,0.2,0.3,1]);const bl=ctx.plyMeshBlob(P,{planes:[]},false);ok('.ply do mapa vira malha',bl&&bl.p&&/element face 24/.test(String(bl.p[0])));
  /* v28: prédios em relação (multipolígono) e casas só com ponto de endereço */
  {const k=Math.cos(lat*Math.PI/180)*111320,ky=110574,g=(x,y)=>({lat:lat+y/ky,lon:lon+x/k}),sq=(x,y,s)=>[g(x,y),g(x+s,y),g(x+s,y+s),g(x,y+s),g(x,y)];
   const J2={elements:[{type:'way',id:10,tags:{building:'house'},geometry:sq(10,10,10)},{type:'relation',id:11,tags:{building:'yes',type:'multipolygon'},members:[{type:'way',role:'outer',geometry:[g(50,50),g(70,50),g(70,70)]},{type:'way',role:'outer',geometry:[g(70,70),g(50,70),g(50,50)]}]},
     {type:'node',id:12,lat:g(15,15).lat,lon:g(15,15).lon,tags:{'addr:housenumber':'1'}},{type:'node',id:13,lat:g(-40,-40).lat,lon:g(-40,-40).lon,tags:{'addr:housenumber':'2'}}]};
   const C2=ctx.mpParse(J2,lat,lon,500);ok('v28: cidade com relação e ponto de endereço',C2.b.length===3&&C2.raw.rel===1&&C2.raw.pt===1,JSON.stringify(C2.raw));}}
/* 6b) v28: Overture (PMTiles) — número do bloco na curva de Hilbert */
{const src=fs.readFileSync(path.join(JS,'ov28.js'),'utf8');const ctx={Math,AUREN:{reg(){}},TextDecoder,Uint8Array,DataView,String,Error};vm.createContext(ctx);vm.runInContext(src+';this.ov28TileId=ov28TileId;this.ov28Varint=ov28Varint;',ctx);
  ok('v28: PMTiles — número dos blocos',[[0,0,0],[1,0,0],[1,0,1],[1,1,1],[1,1,0],[2,0,0],[12,3423,1763]].map(a=>ctx.ov28TileId(...a)).join(',')==='0,1,2,3,4,5,19078479');}
/* v29: o Fusion Engine e o Manifold saíram junto com o gerador 3D antigo (o 3D agora é do motor Gênesis, testado em C++ por tests/genesis) */
const bad=R.filter(x=>!x.ok);fs.writeFileSync(path.join(OUT,'core.json'),JSON.stringify(R,null,1));
console.log(`\n${R.length-bad.length} de ${R.length} testes passaram.`);if(bad.length){for(const x of bad)console.log(`::error::Teste falhou: ${x.n} ${x.d}`);process.exit(1);}
