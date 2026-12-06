/* novos métodos nativos simulados (v24) */
(function(){if(window!==top)return;const A=window.AurenNative,L=(...a)=>window.__calls.push(a);
 const DB={mem:new Map(),fight:new Map()};window.__DB=DB;
 const f32=b64=>{const s=atob(b64);const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Float32Array(u.buffer);};
 Object.assign(A,{
  arCheck(){return 'supported';},
  arcStart(o){L('arcStart',o);setTimeout(()=>__arcState(JSON.stringify({state:'running',depth:true,w:640,h:480})),150);},arcStop(){L('arcStop');},
  watchScan(ms){L('watchScan',ms);setTimeout(()=>__watchFound(JSON.stringify([{addr:'AA:BB:CC:DD:EE:01',name:'Xiaomi Smart Band 9',rssi:-58}])),300);},
  watchConnect(a){L('watchConnect',a);setTimeout(()=>{__watchState(JSON.stringify({state:'conectado',name:'Xiaomi Smart Band 9'}));__watchState(JSON.stringify({state:'on'}));__watchBat(64);},200);},
  watchDisconnect(){L('watchDisconnect');},
  qrScan(){L('qrScan');setTimeout(()=>__qrResult(window.__qrText||null),200);},
  trCam(id,b64){L('trCam',b64.length);setTimeout(()=>__trResult(id,JSON.stringify(window.__trCam||{text:'',w:0,h:0})),150);},
  trText(id,t,f,to){L('trText',t,f,to);const D={'hello world':'olá mundo','bom dia':'good morning','gracias':'obrigado'};setTimeout(()=>__trResult(id,JSON.stringify({lang:f==='auto'?'en':f,tr:D[t.toLowerCase()]||('['+to+'] '+t)})),100);},
  trDownload(c){L('trDownload',c);setTimeout(()=>__trDl(JSON.stringify({done:true,ok:c.split(','),fail:[]})),300);},
  dbMemPut(j){const o=JSON.parse(j);DB.mem.set(o.id,o);return 'ok';},dbMemDel(id){DB.mem.delete(id);},dbMemWipe(){DB.mem.clear();},
  dbMemAll(){return JSON.stringify([...DB.mem.values()].map(({vec,...r})=>r));},
  dbMemSearch(b,k){const q=f32(b);const r=[...DB.mem.values()].map(o=>{const v=f32(o.vec);let s=0;for(let i=0;i<q.length;i++)s+=q[i]*v[i];return {id:o.id,s};}).sort((a,b)=>b.s-a.s).slice(0,k);return JSON.stringify(r);},
  dbFightPut(id,j){DB.fight.set(id,j);},dbFightList(n){return JSON.stringify([...DB.fight.values()].map(x=>JSON.parse(x)).sort((a,b)=>b.t-a.t).slice(0,n));},dbFightDel(id){DB.fight.delete(id);}
 });})();
