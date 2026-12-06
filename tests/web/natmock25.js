/* métodos nativos simulados da v25 (Voice Authorization, SQLite kv/eventos, SLAM, arquivos) */
(function(){if(window!==top)return;const A=window.AurenNative,L=(...a)=>window.__calls.push(a);
 const KV=new Map(),EV=[];window.__KV=KV;window.__EV=EV;
 window.__SYS={wifi:true,bluetooth:false,aviao:false,dados:true,localizacao:true,nfc:false,naoperturbe:false,rotacao:true,brilhoauto:false,economia:false,escuro:false,hotspot:false,sincronizacao:true,acess:true,shizuku:'off',temp:33,mode:'ok'};
 window.__FILES=[
  {n:'suporte celular.3mf',s:12000,t:Date.now()-5e6,m:'model/3mf',u:'content://d/1',p:'Download/AUREN/'},
  {n:'suporte celular_imprimir.3mf',s:13000,t:Date.now()-4e6,m:'model/3mf',u:'content://d/2',p:'Download/AUREN/'},
  {n:'suporte celular.stl',s:30000,t:Date.now()-4e6,m:'model/stl',u:'content://d/3',p:'Download/AUREN/'},
  {n:'gato laranja.png',s:90000,t:Date.now()-3e6,m:'image/png',u:'content://d/4',p:'Download/AUREN/'},
  {n:'sistema solar.pdf',s:200000,t:Date.now()-2e6,m:'application/pdf',u:'content://d/5',p:'Download/AUREN/'},
  {n:'soma.py',s:300,t:Date.now()-1e6,m:'text/x-python',u:'content://d/6',p:'Download/AUREN/'},
  {n:'gato laranja (2).png',s:90000,t:Date.now()-9e5,m:'image/png',u:'content://d/7',p:'Download/AUREN/'}];
 Object.assign(A,{
  sysState(){L('sysState');const S=__SYS;const o={};for(const k of ['wifi','bluetooth','aviao','dados','localizacao','nfc','naoperturbe','rotacao','brilhoauto','economia','escuro','hotspot','sincronizacao','acess','shizuku','temp'])o[k]=S[k];return JSON.stringify(o);},
  sysSet(k,on,id){L('sysSet',k,on);setTimeout(()=>{const S=__SYS;let o;if(k.startsWith('qs:')){o=S.acess?{kind:k,on,ok:true,how:'rapidas',estado:on}:{kind:k,on,ok:false,how:'acess',need:'acess'};}else if(S.mode==='ok'){S[k]=on;o={kind:k,on,ok:true,how:S.shizuku==='ok'?'shizuku':S.acess?'acess':'painel'};}else o={kind:k,on,ok:false,how:S.acess?'acess':'painel',need:'toque'};__sysRes(id,JSON.stringify(o));},250);},
  sysAccessOpen(){L('sysAccessOpen');},sysShizuku(){return __SYS.shizuku;},sysShizukuAsk(){L('sysShizukuAsk');return 'abrir';},
  thermal(){return JSON.stringify({temp:__SYS.temp,status:__SYS.temp>44?3:0});},
  dbKvPut(k,v){KV.set(k,v);},dbKvGet(k){return KV.has(k)?KV.get(k):'';},dbKvDel(k){KV.delete(k);},dbKvList(p){return JSON.stringify([...KV.keys()].filter(k=>k.startsWith(p)).sort());},
  evAdd(k,d){EV.push({t:window.__evNow||Date.now(),k,d});},evList(since){return JSON.stringify(EV.filter(e=>e.t>=+since));},evWipe(){EV.length=0;},
  slamInfo(){return JSON.stringify(window.__slam||{voxels:1234,marker:true,mpose:[1,0,2,0,0,0,1],cam:[0.2,1.3,0.1,0,0,0,1],path:[[0,1.3,0],[0.1,1.3,0.05],[0.2,1.3,0.1]],planes:[{t:'chao',c:[0,0,0],ex:2,ez:3,q:[0,0,0,1]},{t:'parede',c:[1.5,1,0],ex:2,ez:0.1,q:[0,0,0,1]}],dist:0.22});},
  slamMarkerPng(){L('slamMarkerPng');return btoa('\x89PNG simulado');},
  filesList(){return JSON.stringify(__FILES);},
  filesMove(u,sub){L('filesMove',u,sub);const f=__FILES.find(x=>x.u===u);if(!f)return 'erro: não achei';f.p='Download/AUREN/'+sub+'/';return 'ok';},
  filesAllStatus(){return 'no';},filesAllAsk(){L('filesAllAsk');},filesListDir(){return '[]';},filesMoveAny(){return 'erro';}
 });
})();
