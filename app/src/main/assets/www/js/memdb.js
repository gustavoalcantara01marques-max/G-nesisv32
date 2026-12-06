/* ======================================================= v24: MEMÓRIA COM BUSCA POR SENTIDO (SQLite + vetores) */
/* As lembranças passam a morar também num banco SQLite do celular, cada uma com um vetor (embedding) que
   representa o sentido do texto. Assim “minha impressora” acha “a K1 Max fica na garagem”.
   • O vetor é calculado aqui mesmo, sem internet: palavras (sem acento e sem plural), pares de palavras e
     pedaços de 3 letras, num vetor de 256 números (tolera erros de digitação e variações).
   • Com o Groq ligado, cada lembrança nova ganha alguns “conceitos” relacionados (ex.: K1 Max → impressora 3D,
     Creality), que entram no vetor: é isso que liga palavras diferentes com o mesmo sentido.
   • A busca junta o sentido (vetor) com as palavras iguais (como antes) e o quanto a lembrança é usada.
   • No PC, o Gênesis PC guarda uma cópia (SQLite + sqlite-vec) para outras IAs consultarem pelo MCP. */
const EMB_D=256;
const EMB_STOP=new Set('a o e de da do das dos em no na nos nas um uma uns umas para pra pro por com sem que se ao aos as os eu voce ele ela meu minha seu sua isso esse essa este esta aquele aquela mais muito muita tambem ja nao sim como quando onde qual quais tem ter foi ser sao era ou mas ate sobre entre depois antes genesis senhor quero gosto gostaria fica ficar'.split(' '));
function embStem(w){if(w.length<=3)return w;return w.replace(/(coes|cao)$/,'c').replace(/(mente)$/,'').replace(/(oes|aes)$/,'ao').replace(/(ais)$/,'al').replace(/(eis)$/,'el').replace(/(ns)$/,'m').replace(/([^s])s$/,'$1').replace(/(inho|inha)$/,'').replace(/(ado|ada|ido|ida)$/,'');}
function embTok(s){return strip(String(s||'').toLowerCase()).replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>w&&!EMB_STOP.has(w)).map(embStem).filter(w=>w.length>1);}
function embHash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function embed(text,extra){
  const v=new Float32Array(EMB_D);const add=(f,w)=>{const h=embHash(f);v[h%EMB_D]+=(h&0x80000000?-1:1)*w;};
  const go=(s,k)=>{const T=embTok(s);T.forEach((w,i)=>{add('w:'+w,1*k);if(i)add('b:'+T[i-1]+'_'+w,.6*k);const g='#'+w+'#';for(let j=0;j+3<=g.length;j++)add('c:'+g.slice(j,j+3),.3*k);});};
  go(text,1);if(extra)go(extra,.85);
  let n=0;for(const x of v)n+=x*x;n=Math.sqrt(n)||1;for(let i=0;i<EMB_D;i++)v[i]/=n;return v;
}
const embCos=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;};
const emb64=v=>{const u=new Uint8Array(v.buffer.slice(0));let s='';for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s);};
const MDB={native:false,ready:false,vec:new Map(),q:[],busy:false,syncT:0};
function mdbNative(){return NATIVE&&typeof AurenNative.dbMemPut==='function';}
function mdbVec(m){let v=MDB.vec.get(m.id);if(!v||v.k!==(m.text+'|'+(m.c||''))){v=embed(m.text,m.c);v.k=m.text+'|'+(m.c||'');MDB.vec.set(m.id,v);}return v;}
function mdbPut(m){if(!MDB.native)return;try{AurenNative.dbMemPut(JSON.stringify({id:m.id,kind:m.kind||'nota',text:m.text,c:m.c||'',t:m.t||Date.now(),uses:m.uses||0,vec:emb64(mdbVec(m))}));}catch(e){}}
/* começa: o SQLite do celular recebe as lembranças que já existiam (uma vez) */
async function mdbInit(){
  await memOpen();MDB.native=mdbNative();
  if(MDB.native){let have=new Set();try{have=new Set(JSON.parse(AurenNative.dbMemAll()).map(x=>x.id));}catch(e){}
    for(const m of MEM.mems)if(!have.has(m.id))mdbPut(m);
    /* lembranças que só existem no SQLite (ex.: IndexedDB apagado pelo sistema) voltam para a lista */
    try{for(const r of JSON.parse(AurenNative.dbMemAll()))if(!MEM.mems.find(m=>m.id===r.id)){const m={id:r.id,text:r.text,kind:r.kind,t:r.t,uses:r.uses,c:r.c};MEM.mems.push(m);try{memTx('mems','readwrite',s=>s.put(m));}catch(e){}}}catch(e){}}
  for(const m of MEM.mems)mdbVec(m);MDB.ready=true;
  mdbConceptQueue();setTimeout(mdbSyncPc,6000);
}
/* espelha gravações e exclusões da memória no SQLite (sem mexer no código antigo) */
const _memTx24=memTx;
memTx=function(store,mode,fn){
  if(store!=='mems'||mode!=='readwrite')return _memTx24(store,mode,fn);
  return _memTx24(store,mode,s=>{const px={put:m=>{const r=s.put(m);setTimeout(()=>{mdbVec(m);mdbPut(m);mdbConceptQueue();mdbSyncSoon();},0);return r;},
    delete:id=>{const r=s.delete(id);MDB.vec.delete(id);if(MDB.native)try{AurenNative.dbMemDel(id);}catch(e){}mdbSyncSoon({del:[id]});return r;},
    clear:()=>{const r=s.clear();MDB.vec.clear();if(MDB.native)try{AurenNative.dbMemWipe();}catch(e){}mdbSyncSoon({wipe:true});return r;}};
    return fn(new Proxy(s,{get:(o,k)=>px[k]||(typeof o[k]==='function'?o[k].bind(o):o[k])}));});
};
/* busca: palavras iguais (como antes) + sentido (vetor) */
const _memRelevant24=memRelevant;
memRelevant=function(text,k=10){
  const base=_memRelevant24(text,k);if(!MDB.ready||!MEM.mems.length)return base;
  const q=embed(text);const now=Date.now();let sc;
  if(MDB.native){try{sc=new Map(JSON.parse(AurenNative.dbMemSearch(emb64(q),Math.max(k*2,12))).map(r=>[r.id,r.s]));}catch(e){sc=null;}}
  const rank=MEM.mems.map(m=>{const s=sc?(sc.get(m.id)||0):embCos(q,mdbVec(m));const bonus=base.includes(m)?.35:0;return {m,s:s+bonus+(m.kind==='preferencia'?.05:0)+Math.min(.1,(m.uses||0)*.01)+Math.max(0,1-(now-m.t)/(30*864e5))*.04,raw:s};});
  const out=rank.filter(x=>x.raw>.26||base.includes(x.m)).sort((a,b)=>b.s-a.s).slice(0,k).map(x=>x.m);
  for(const m of out)if(!base.includes(m)&&now-(m.used||0)>60000){m.uses=(m.uses||0)+1;m.used=now;}
  return out;
};
/* conceitos relacionados (Groq), um pouco por vez, sem atrapalhar a conversa */
function mdbConceptQueue(){clearTimeout(MDB.cqT);MDB.cqT=setTimeout(mdbConcepts,8000);}
async function mdbConcepts(){
  if(MDB.busy||!hasGroq()||!navigator.onLine||busy)return;const L=MEM.mems.filter(m=>m.c==null).slice(-12);if(!L.length)return;MDB.busy=true;
  try{const t=await groqCall([{role:'system',content:'Para cada lembrança numerada, escreva de 3 a 6 conceitos relacionados em português (sinônimos, categoria, marca, uso), separados por vírgula, para ajudar uma busca por sentido. Responda só JSON: {"1":"conceito, conceito", ...}'},
      {role:'user',content:L.map((m,i)=>`${i+1}. ${m.text}`).join('\n')}],{max:500,temp:.2,ms:30000});
    const j=JSON.parse(String(t).replace(/^[^{]*/,'').replace(/[^}]*$/,''));
    L.forEach((m,i)=>{const c=String(j[i+1]||j[String(i+1)]||'').slice(0,200);m.c=c;try{memTx('mems','readwrite',s=>s.put(m));}catch(e){}});}
  catch(e){L.forEach(m=>{if(m.c==null)m.cTry=(m.cTry||0)+1;if(m.cTry>2)m.c='';});}
  finally{MDB.busy=false;}
  if(MEM.mems.some(m=>m.c==null&&(m.cTry||0)<3))mdbConceptQueue();
}
/* cópia no Gênesis PC (para a busca do MCP), se pareado e ligado nas configurações */
function mdbSyncSoon(o){if(o){MDB.pend=Object.assign(MDB.pend||{},o,{del:[...((MDB.pend&&MDB.pend.del)||[]),...(o.del||[])]});}clearTimeout(MDB.syncT);MDB.syncT=setTimeout(mdbSyncPc,4000);}
async function mdbSyncPc(){
  if(typeof cfg.pc!=='object'||!cfg.pc.token||cfg.pc.memSync===false||typeof pcCmd!=='function')return;
  const p=MDB.pend||{};MDB.pend=null;const since=p.wipe?0:(cfg.pc.memT||0);
  const items=MEM.mems.filter(m=>(m.t||0)>=since||m.c&&!m.pcC).slice(-300).map(m=>({id:m.id,text:m.text,kind:m.kind||'nota',c:m.c||'',t:m.t||0}));
  if(!items.length&&!p.wipe&&!(p.del&&p.del.length))return;
  try{await pcCmd({a:'mem_sync',items,del:p.del||[],wipe:!!p.wipe},15000);cfg.pc.memT=Date.now();for(const m of MEM.mems)if(m.c)m.pcC=1;saveCfg();}
  catch(e){MDB.pend=p;}
}
setTimeout(()=>{mdbInit().catch(e=>console.warn('memória SQLite',e));},1500);
(function(){const g=$('#setPc');if(!g)return;g.insertAdjacentHTML('beforeend',`<label class="set-row"><span class="t">Copiar a memória para o PC<small>O Gênesis PC guarda as lembranças (SQLite com busca vetorial) para outras IAs consultarem pelo MCP, só na sua rede</small></span><input type="checkbox" class="sw" id="pcMem"></label>`);
  CORE.onSettings.push(()=>{$('#pcMem').checked=cfg.pc.memSync!==false;});CORE.onSave.push(()=>{const v=$('#pcMem').checked;if(v&&cfg.pc.memSync===false){cfg.pc.memT=0;setTimeout(mdbSyncPc,1500);}cfg.pc.memSync=v;});})();
AUREN.reg('memoria-db','Memória (SQLite)','Busca por sentido',()=>({s:'ok',d:`${MEM.mems.length} lembranças · ${MDB.native?'SQLite do celular':'banco do navegador'} · ${MEM.mems.filter(m=>m.c).length} com conceitos`}));
