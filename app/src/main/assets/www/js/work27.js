/* ======================================================= v27: WORKER DE CÁLCULO
   Tudo o que é pesado roda aqui, numa linha separada: a tela do Gênesis não congela.
   • cidade 3D (ler o OpenStreetMap e triangular prédios, ruas e parques) e o .ply do mapa do ambiente;
   • motor orgânico (SDF + marching em WebAssembly), suavizar, remalhar, subdividir;
   • analisar e reparar malhas; importar PLY; exportar OBJ e GLB; interferência e folga entre peças. */
importScripts('core27.js','mapgeo27.js');
const WASM_URL=new URL('sdf27.wasm',self.location.href).href;
const T=P=>{const L=[];for(const k of ['v','f','c','b'])if(P&&P[k]&&P[k].buffer)L.push(P[k].buffer);return L;};
self.onmessage=async e=>{const {id,op,a}=e.data||{};let r,tr=[];
  try{
    if(op==='ping'){const X=await sdfWasm(WASM_URL);r={wasm:!!X,err:SDFW_ERR};}
    else if(op==='osmParse'){r=mpParse(a.J,a.lat,a.lon,a.R);}
    else if(op==='cityGeom'){const Q=mpCityGeom(a.C);const G={sP:new Float32Array(Q.G.sP),sC:new Float32Array(Q.G.sC),sU:new Float32Array(Q.G.sU),L:Q.G.L||[]};
      r={G,EL:Q.EL,RL:Q.RL,FL:Q.FL,TP:new Float32Array(Q.TP),TC:new Float32Array(Q.TC),TZ:new Float32Array(Q.TZ),km:Q.km,nb:Q.nb};tr=[G.sP.buffer,G.sC.buffer,G.sU.buffer,r.TP.buffer,r.TC.buffer,r.TZ.buffer];}
    else if(op==='plyMesh'){r=plyMeshBlob(a.P,a.I,a.m);}
    else if(op==='sdf'){const o=a.o||{};const t0=Date.now();const R=await sdfMesh(a.S,{res:o.res,maxT:o.maxT,wasmUrl:WASM_URL,noWasm:o.noWasm});let P=R.P,notes=[];
      if(o.smooth){P=taubin27(P,o.smooth);}
      if(o.remesh){const q=remesh27(P,o.remesh===true?0.35:o.remesh);P=q.P;notes.push('remesh '+q.collapsed);}
      if(o.subdiv){const L=loop27(P,o.maxT||900000);if(L)P=L;else notes.push('subdivisão pulada (pesado)');}
      P=m27ground(P);const A=analyze27(P,{fast:!o.full,samples:300});r={P,A,engine:R.engine,res:R.res,h:R.h,ms:Date.now()-t0,notes,wasmErr:R.wasmErr};tr=T(P);}
    else if(op==='analyze'){r=analyze27(a.P,a.o||{});}
    else if(op==='repair'){const q=repair27(a.P,a.o||{});r={P:q.P,log:q.log,A:analyze27(q.P,{fast:true})};tr=T(q.P);}
    else if(op==='ply'){const P=plyParse(a.buf);r=P;tr=T(P);}
    else if(op==='obj'){r=objWrite(a.P,a.title);}
    else if(op==='glb'){r=glbWrite(a.P,a.title);tr=[r];}
    else if(op==='smooth'){const P=taubin27(a.P,a.it||4);r=P;tr=T(P);}
    else if(op==='subdiv'){const P=loop27(a.P,a.maxT||900000);if(!P)throw new Error('pesado');r=P;tr=T(P);}
    else if(op==='remesh'){const q=remesh27(a.P,a.frac||0.35);r=q.P;tr=T(q.P);}
    else if(op==='interf'){r=interf27(a.A,a.B,a.o||{});}
    else if(op==='split'){r=m27split(a.P);for(const p of r)tr.push(...T(p));}
    else if(op==='sig'){r=sig27(a.P);}
    else throw new Error('operação desconhecida: '+op);
    self.postMessage({id,r},tr);
  }catch(err){self.postMessage({id,err:String(err&&err.message||err),points:err&&err.points});}
};
