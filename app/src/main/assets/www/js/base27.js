/* ======================================================= v27: BASE (carrega sempre; o resto vem sob demanda)
   • Worker de cálculo (js/work27.js): cidade 3D, .ply, motor orgânico, análise e reparo de malhas.
   • Módulos pesados da v27 (Knowledge Network, motor orgânico, Fusion Engine) só carregam quando você pede.
   • Groq com resposta em JSON de formato fixo: confere o formato e, se vier errado, pede de novo uma vez.
   • Orquestrador: escolhe o motor de cada pedido 3D (CAD exato, Blueprint, gerador do Groq, orgânico ou
     montagem com várias fontes) e diz qual usou.
   • Economia de sensores: o sensor de movimento e a câmera só dos gestos desligam quando ninguém usa e
     religam sozinhos quando uma função precisa (chave em ⚙).
   • Backup em arquivo (Downloads/Genesis): semanal ao abrir o app e quando você pede; sem chaves de API. */
const V27={eng:'',engT:0,asmT:0};
/* ---------- worker de cálculo ---------- */
const W27={w:null,seq:0,pend:new Map(),fails:0};
function w27W(){if(W27.w===false)return null;if(!W27.w){try{W27.w=new Worker('js/work27.js');
      W27.w.onmessage=e=>{const d=e.data||{},p=W27.pend.get(d.id);if(!p)return;W27.pend.delete(d.id);clearTimeout(p.t);if(d.err){const er=new Error(d.err);if(d.points)er.points=d.points;p.no(er);}else p.ok(d.r);};
      W27.w.onerror=e=>{console.warn('work27',e&&e.message);W27.fails++;w27Reset(new Error('o worker de cálculo falhou'));if(W27.fails>=3)W27.w=false;};}
    catch(e){W27.w=false;return null;}}return W27.w;}
function w27Reset(err){const w=W27.w;if(w&&w!==false)try{w.terminate();}catch(e){}if(W27.w!==false)W27.w=null;for(const [,p] of W27.pend){clearTimeout(p.t);p.no(err||new Error('cancelado'));}W27.pend.clear();}
function w27(op,a,ms=120000){const w=w27W();if(!w)return Promise.reject(new Error('sem worker'));const id=++W27.seq;
  const tr=[];const scan=o=>{if(!o||typeof o!=='object')return;if(ArrayBuffer.isView(o)){if(o.byteOffset===0&&o.byteLength===o.buffer.byteLength&&!tr.includes(o.buffer))tr.push(o.buffer);return;}if(o instanceof ArrayBuffer){if(!tr.includes(o))tr.push(o);return;}};
  if(a&&a.copy!==true){for(const k of Object.keys(a||{})){const v=a[k];if(v&&typeof v==='object'&&!ArrayBuffer.isView(v)&&!(v instanceof ArrayBuffer)&&a.transfer)for(const kk of ['v','f','c','b'])scan(v[kk]);}}
  return new Promise((ok,no)=>{const t=setTimeout(()=>{W27.pend.delete(id);w27Reset(new Error('o cálculo demorou demais'));no(new Error('tempo esgotado'));},ms);
    W27.pend.set(id,{ok,no,t});try{w.postMessage({id,op,a},a&&a.transfer?tr:[]);}catch(e){W27.pend.delete(id);clearTimeout(t);no(e);}});}
/* ---------- módulos sob demanda ---------- */
const N27={};
function load27(src){if(N27[src])return N27[src];N27[src]=new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=()=>ok(true);s.onerror=()=>{delete N27[src];no(new Error('não carregou '+src));};document.head.appendChild(s);});return N27[src];}
async function need27(name){const F={core:['js/core27.js'],kn:['js/core27.js','js/kn27.js']}[name]||[];
  for(const f of F)await load27(f);return true;}
/* ---------- Groq com JSON de formato fixo ---------- */
async function groqJSON(sys,user,o={}){
  if(!hasGroq())throw Object.assign(new Error('sem chave do Groq'),{code:'nokey'});if(!navigator.onLine)throw Object.assign(new Error('sem internet'),{code:'offline'});
  let msgs=[{role:'system',content:sys+'\nResponda SOMENTE com um objeto JSON válido, sem texto antes ou depois.'},{role:'user',content:user}];
  for(let k=0;k<2;k++){const t=await groqCall(msgs,{json:true,max:o.max||2500,temp:o.temp==null?.3:o.temp,ms:o.ms||90000,models:o.models,reason:o.reason||'low',cancelable:o.cancelable!==false});
    let j=null,err='';try{j=extractJson(t);}catch(e){err='o JSON veio quebrado';}
    if(j&&o.validate){let v;try{v=o.validate(j);}catch(e){v=String(e&&e.message||e);}if(v!==true){err=typeof v==='string'?v:'formato errado';j=null;}}
    if(j)return j;groqJSON.retries=(groqJSON.retries||0)+1;
    msgs=msgs.concat([{role:'assistant',content:String(t||'').slice(0,4000)},{role:'user',content:`Sua resposta não serviu: ${err}. Devolva o JSON completo e corrigido, exatamente no formato pedido.`}]);}
  throw Object.assign(new Error('o Groq não devolveu o formato certo'),{code:'format'});}
/* ---------- conversões rápidas (sem carregar o núcleo) ---------- */
function p27(m){const n=m.f.length,v=new Float32Array(m.v.length*3),f=new Uint32Array(n*3),c=new Uint16Array(n),b=new Uint16Array(n);
  for(let i=0;i<m.v.length;i++){const q=m.v[i];v[3*i]=q[0];v[3*i+1]=q[1];v[3*i+2]=q[2];}for(let i=0;i<n;i++){const t=m.f[i];f[3*i]=t[0];f[3*i+1]=t[1];f[3*i+2]=t[2];c[i]=t[3]|0;b[i]=m.fb?m.fb[i]|0:0;}
  return {v,f,c,b,colors:(m.colors||['#9AA5C0']).slice(),bodies:(m.bodies||['']).slice(),name:m.name||''};}
/* limite de triângulos (o celular aguenta, mas a tela fica lenta): avisa e simplifica */
const TRI27=()=>Math.max(150000,Math.min(600000,(typeof GEO_BUDGET!=='undefined'&&GEO_BUDGET.tris)||350000));
/* v29: o orquestrador 3D antigo (CAD, blueprint, orgânico, multi-fonte) saiu: o 3D agora é do motor Gênesis (genesis29.js) */
/* ---------- ECONOMIA DE SENSORES ---------- */
const S27={motion:true,lastUse:Date.now(),camOff:false,lastHand:Date.now(),told:false,hold:new Set()};
const eco27=()=>cfg.eco27!==false;
function s27Need(){return (typeof H3!=='undefined'&&H3.on)||(typeof VR!=='undefined'&&VR.on)||(typeof SPA!=='undefined'&&SPA.on)||(typeof CB!=='undefined'&&CB.on)||S27.hold.size>0;}
function s27MotionOn(){if(S27.motion||typeof sfMotion!=='function')return;addEventListener('devicemotion',sfMotion,true);S27.motion=true;}
function s27MotionOff(){if(!S27.motion||typeof sfMotion!=='function')return;removeEventListener('devicemotion',sfMotion,true);S27.motion=false;try{SF.ok=false;SF.t=0;}catch(e){}}
function s27CamOnly(){return typeof HUDAR==='function'&&HUDAR()&&cfg.gestures&&!cfg.hudCam&&!(typeof H3!=='undefined'&&H3.on)&&!(typeof SPA!=='undefined'&&SPA.on);}
function s27Wake(){if(!S27.camOff)return;S27.camOff=false;S27.lastHand=Date.now();try{HUD.paused.delete('eco27');camSync();setTimeout(()=>{try{gestKick();}catch(e){}},400);}catch(e){}}
setInterval(()=>{
  if(!eco27()){s27MotionOn();s27Wake();return;}
  if(s27Need()){S27.lastUse=Date.now();s27MotionOn();}else if(Date.now()-S27.lastUse>60000)s27MotionOff();
  if(s27CamOnly()&&!S27.camOff&&Date.now()-S27.lastHand>180000&&typeof HUD!=='undefined'&&HUD.stream){S27.camOff=true;try{HUD.paused.add('eco27');camSync();}catch(e){}
    if(!S27.told){S27.told=true;toast('Câmera dos gestos em pausa para poupar bateria. Toque na tela ou fale comigo para voltar.',7000);}}
  if(S27.camOff&&!s27CamOnly())s27Wake();
},5000);
if(typeof gestProcess==='function'){const _gp27=gestProcess;gestProcess=function(res){if(res&&res.landmarks&&res.landmarks.length)S27.lastHand=Date.now();return _gp27.apply(this,arguments);};}
for(const nm of ['vrOn','cbStart','h3Show']){if(typeof window[nm]!=='function')continue;const f0=window[nm];window[nm]=function(){S27.lastUse=Date.now();s27MotionOn();return f0.apply(this,arguments);};}
if(typeof spaOpen==='function'){const _spa27=spaOpen;spaOpen=function(){const a=arguments;S27.lastUse=Date.now();if(!S27.motion){s27MotionOn();const t0=Date.now();const go=()=>{if((typeof sfFresh==='function'&&sfFresh())||Date.now()-t0>600)_spa27.apply(this,a);else setTimeout(go,60);};setTimeout(go,60);return;}return _spa27.apply(this,a);};}
addEventListener('pointerdown',()=>s27Wake(),true);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)s27Wake();});
function s27Text(){const L=[];L.push(`economia de sensores ${eco27()?'ligada':'desligada'}`);L.push(`sensor de movimento ${S27.motion?'ligado':'em pausa (religa sozinho quando precisa)'}`);
  if(typeof HUD!=='undefined')L.push(S27.camOff?'câmera dos gestos em pausa':HUD.stream?'câmera ligada':'câmera desligada');L.push('microfone da palavra “Gênesis” sempre ligado');return cap(L.join('; '))+'.';}
/* ---------- BACKUP ---------- */
const B27_SECRET=/(key|token|senha|password|pass|secret|segredo|apikey)/i;
function b27Clean(o,depth=0){if(!o||typeof o!=='object'||depth>8)return o;if(Array.isArray(o))return o.map(x=>b27Clean(x,depth+1));const out={};
  for(const k of Object.keys(o)){if(B27_SECRET.test(k))continue;out[k]=b27Clean(o[k],depth+1);}return out;}
async function b27Make(why){const t=Date.now();const data={app:'Gênesis',tipo:'backup',v:27,t,motivo:why||'pedido',cfg:b27Clean(cfg),kv:{},mem:null};
  let n=0;for(const k of kvList('')){if(/^(cidade:|kn27:busca:|kn27:arq:)/.test(k))continue;const v=kvGet(k,null);if(v!=null){data.kv[k]=v;n++;}}
  try{if(NATIVE&&typeof AurenNative.dbMemAll==='function'){const s=AurenNative.dbMemAll();data.mem=s?JSON.parse(s):null;}}catch(e){}
  const txt=JSON.stringify(data);const d=new Date(t);const nm=`Genesis-backup-${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}-${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}.json`;
  const w=await deliver(new Blob([txt],{type:'application/json'}),nm,'json');cfg.b27={t,name:nm,size:txt.length,items:n};saveCfg();
  /* guarda só os 6 mais novos */
  try{if(NATIVE&&typeof AurenNative.fileDelete==='function'){const L=(await listFiles()).filter(f=>/^Genesis-backup-.*\.json$/.test(f.name)).sort((a,b)=>b.t-a.t);for(const f of L.slice(6))if(f.uri)try{AurenNative.fileDelete(f.uri);}catch(e){}}}catch(e){}
  return {name:nm,size:txt.length,items:n,w};}
async function b27Weekly(){try{if(cfg.b27auto===false)return;const last=(cfg.b27&&cfg.b27.t)||0;if(Date.now()-last<7*86400000)return;if(!cfg.b27&&!(cfg.firstRun27)){cfg.firstRun27=Date.now();saveCfg();return;}
    if(cfg.firstRun27&&!cfg.b27&&Date.now()-cfg.firstRun27<7*86400000)return;const r=await b27Make('semanal');toast(`Backup semanal feito: ${r.name} (Downloads/Genesis).`,6000);}catch(e){console.warn('backup',e);}}
setTimeout(b27Weekly,45000);
function b27Apply(data){if(!data||data.app!=='Gênesis'||data.tipo!=='backup')throw new Error('não é um backup do Gênesis');
  const keep={};for(const k of Object.keys(cfg))if(B27_SECRET.test(k))keep[k]=cfg[k];
  const deep=(dst,src)=>{for(const k of Object.keys(src||{})){if(B27_SECRET.test(k))continue;const v=src[k];if(v&&typeof v==='object'&&!Array.isArray(v)&&dst[k]&&typeof dst[k]==='object'&&!Array.isArray(dst[k]))deep(dst[k],v);else dst[k]=v;}};
  deep(cfg,data.cfg||{});Object.assign(cfg,keep);saveCfgNow();let n=0;for(const [k,v] of Object.entries(data.kv||{})){kvPut(k,v);n++;}
  try{if(data.mem&&NATIVE&&typeof AurenNative.dbMemPut==='function'&&Array.isArray(data.mem))for(const m of data.mem)try{AurenNative.dbMemPut(JSON.stringify(m));}catch(e){}}catch(e){}
  return n;}
function b27Pick(){return new Promise(ok=>{const i=document.createElement('input');i.type='file';i.accept='.json,application/json';i.onchange=async()=>{const f=i.files&&i.files[0];if(!f)return ok(null);try{ok(JSON.parse(await f.text()));}catch(e){ok({err:'arquivo inválido'});}};i.click();setTimeout(()=>ok(null),120000);});}
async function b27Restore(){let data=null;
  if(NATIVE&&typeof AurenNative.fileText==='function'){const L=(await listFiles()).filter(f=>/^Genesis-backup-.*\.json$/.test(f.name)).sort((a,b)=>b.t-a.t);if(L[0]&&L[0].uri){try{data=JSON.parse(AurenNative.fileText(L[0].uri)||'null');}catch(e){data=null;}}}
  if(!data){toast('Escolha o arquivo Genesis-backup-….json (fica em Downloads/Genesis).',8000);data=await b27Pick();}
  if(!data)return `Não achei um backup para restaurar, ${U()}.`;if(data.err)return `Esse arquivo não é um backup válido, ${U()}.`;
  const when=new Date(data.t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
  return secGate('apagar',`Restaurar o backup de ${when}: substitui as configurações, tarefas, mapas e projetos de agora (as chaves de API ficam como estão)`,async()=>{
    const n=b27Apply(data);setTimeout(()=>{if(!window.__noReload)location.reload();},2500);return `Backup de ${when} restaurado (${n} itens). Vou reiniciar a interface, ${U()}.`;});}
/* ---------- ⚙ configurações ---------- */
function set27Inject(){if(document.getElementById('sfToken'))return;const tv=document.getElementById('tvToken');const row=tv&&tv.closest('.set-row');if(!row)return;
  const html=`<div class="set-row col"><span class="t">Chave do Sketchfab (opcional)<small>Para baixar modelos do Sketchfab: em sketchfab.com › Configurações › Senha e API, copie o “API token”. Fica só no celular. Sem ela eu só mostro os resultados.</small></span><input id="sfToken" type="password" autocomplete="off" placeholder="API token"></div>
<div class="set-row col"><span class="t">Chave do MyMiniFactory (opcional)<small>Para pesquisar no MyMiniFactory (a chave de API do site). Baixar lá exige o seu login no site: eu abro a página do modelo.</small></span><input id="mmfKey" type="password" autocomplete="off" placeholder="API key"></div>
<div class="set-row"><span class="t">Economia de sensores<small>Movimento e câmera dos gestos pausam quando ninguém usa e religam sozinhos</small></span><input id="eco27" type="checkbox"></div>
<div class="set-row"><span class="t">Backup semanal<small>Ao abrir o app, se passou uma semana: arquivo em Downloads/Genesis, sem as chaves</small></span><input id="b27auto" type="checkbox"></div>`;
  row.insertAdjacentHTML('afterend',html);}
if(typeof openSettings==='function'){const _os27=openSettings;openSettings=function(){_os27.apply(this,arguments);try{set27Inject();$('#sfToken').value=cfg.sfToken||'';$('#mmfKey').value=cfg.mmfKey||'';$('#eco27').checked=eco27();$('#b27auto').checked=cfg.b27auto!==false;}catch(e){console.warn('v27 ⚙',e);}};
  const bs=document.getElementById('btnSet');if(bs)bs.onclick=openSettings;}
try{set27Inject();}catch(e){}
document.getElementById('saveSet')&&document.getElementById('saveSet').addEventListener('click',()=>{try{const g=id=>document.getElementById(id);if(g('sfToken'))cfg.sfToken=g('sfToken').value.trim();if(g('mmfKey'))cfg.mmfKey=g('mmfKey').value.trim();
  if(g('eco27'))cfg.eco27=g('eco27').checked;if(g('b27auto'))cfg.b27auto=g('b27auto').checked;saveCfg();}catch(e){}});

/* ---------- importar PLY (e avisar sobre STEP) ---------- */
if(typeof parseModelFile==='function'){const _pmf27=parseModelFile;parseModelFile=async function(name,buf){
  const ext=(String(name).toLowerCase().match(/\.([a-z0-9]+)$/)||[])[1]||'';const u8=new Uint8Array(buf,0,Math.min(16,buf.byteLength));const isPly=u8[0]===112&&u8[1]===108&&u8[2]===121;
  if(ext==='ply'||isPly){await need27('core');let P;try{P=await w27('ply',{buf:buf.slice(0)},90000);}catch(e){if(/nuvem/.test(e.message))throw Object.assign(new Error('nuvem de pontos'),{points:e.points});P=plyParse(buf);}
    return {m:m27toModel(P),fmt:'PLY',units:'mm'};}
  if(/^(step|stp)$/.test(ext))throw new Error('STEP: o motor CAD do Gênesis só exporta STEP; abra em STL, OBJ, 3MF, GLB ou PLY');
  return _pmf27.apply(this,arguments);};}
if(typeof importModel==='function'){const _im27=importModel;importModel=async function(file){const nm=String(file&&file.name||'');
  try{if(/\.ply$/i.test(nm)&&file.size<80e6){const b=await file.arrayBuffer();await need27('core');try{plyParse(b);}catch(e){if(/nuvem/.test(e.message))return `${nm} é uma nuvem de pontos (${(e.points||0).toLocaleString('pt-BR')} pontos, sem faces), ${U()}: não dá para imprimir. Use um arquivo com malha (o mapa do ambiente já sai com malha).`;}
      file={name:nm,size:b.byteLength,arrayBuffer:async()=>b};}}catch(e){}
  const r=await _im27.call(this,file);return typeof r==='string'?r.replace('Eu abro STL, OBJ, GLB, glTF e 3MF.','Eu abro STL, OBJ, GLB, glTF, 3MF e PLY.'):r;};}
try{const fi=document.getElementById('m3File');if(fi&&!fi.accept)fi.accept='.stl,.obj,.glb,.gltf,.3mf,.ply,.zip,model/*';}catch(e){}
/* ---------- roteador das habilidades da v27 ---------- */
const KN27_RE=/\b(pesquis\w*|procur\w*|busqu\w*|busc\w*|encontr\w*|ache)\b.*\b(modelos? (3d|para imprimir|pra imprimir|imprimivel|imprimiveis)|stl|3mf|\bobj\b|\bglb\b|arquivos? 3d|bibliotecas?( de modelos| 3d)|printables|sketchfab|smithsonian|nasa 3d|3d da nasa|modelos? da nasa|nih 3d|myminifactory|mini factory|todas as fontes|varias bibliotecas)\b/;
const KNCTL27_RE=/\b(fech\w*|sai\w*|importe|importar|baixe|baixar|abr\w*|analis\w*|licenca|licencas|adapt\w*|favorit\w*|parecid\w*|semelhant\w*|historico de modelos|modelos usados|cache de modelos|biblioteca 3d|knowledge network|rede de modelos|resultado|resultados)\b/;
async function v27Route(raw,n,pre){
  /* backup e sensores (leves, aqui mesmo) */
  if(/\b(faca|faz|fazer|crie|cria|gere|rode)\b.*\bbackup\b|\bbackup agora\b|^backup$/.test(n)){const r=await b27Make('pedido');return `Backup feito, ${U()}: ${r.name}, ${fmtSize(r.size)}, ${r.items} itens, na pasta Downloads/Genesis. As chaves de API ficam de fora.`;}
  if(/\b(restaur\w*|recuper\w*)\b.*\bbackup\b/.test(n))return b27Restore();
  if(/\b(ultimo|quando foi o|tem) backup\b/.test(n)){const b=cfg.b27;return b?`Último backup: ${new Date(b.t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}, ${b.name}.`:`Ainda não fiz nenhum backup, ${U()}. Diga “faça um backup”.`;}
  if(/\b(economia de sensores|estado dos sensores|como estao os sensores|sensores estao)\b/.test(n)){if(/\b(deslig\w*|desativ\w*)\b/.test(n)){cfg.eco27=false;saveCfg();s27MotionOn();s27Wake();return `Economia de sensores desligada, ${U()}: tudo fica ligado como antes.`;}
    if(/\b(lig\w*|ativ\w*)\b/.test(n)){cfg.eco27=true;saveCfg();return `Economia de sensores ligada, ${U()}.`;}return s27Text();}
  /* Knowledge Network */
  if(KN27_RE.test(n)&&!/\b(thing\s?i?verse|thingverse|maker\s?wor\w*|creality)\b/.test(n)){await need27('kn');return kn27Search(raw,n);}
  if(typeof KN27!=='undefined'&&KN27.open&&KNCTL27_RE.test(n)){const r=await kn27Ctl(raw,n);if(r)return r;}
  if(/\b(biblioteca 3d|knowledge network|rede de modelos|modelos usados|historico de modelos|cache de modelos)\b/.test(n)){await need27('kn');return kn27Ctl(raw,n);}
  return null;}
SKILLS.unshift({n:'v27',t:/./,run:(m,raw,n)=>v27Route(raw,n,false)});
/* a tela aberta (modelo, imagem…) tem comandos próprios que rodam antes das habilidades; os da v27 vêm antes deles */
const V27_SKIPVUI=n=>KN27_RE.test(n)||/\b(crie|cria|criar|gere|gera|monte|construa|projete|modele|desenhe)\b.*\b(com|modelo|escultura|3d|montagem)\b/.test(n)&&!/\b(base|argola|furo|imagem|foto)\b/.test(n);
if(typeof vuiRoute==='function'){const _vui27=vuiRoute;vuiRoute=async function(text,n){let r=null;try{r=await v27Route(text,n,true);}catch(e){console.warn('v27',e);}if(r!=null)return r;if(V27_SKIPVUI(n))return null;return _vui27.apply(this,arguments);};}
AUREN.reg('base27','Gênesis v27','Worker de cálculo, módulos sob demanda, economia de sensores, backup',()=>({s:W27.w===false?'erro':'ok',d:`worker ${W27.w===false?'indisponível':W27.w?'ativo':'pronto'} · sensores ${eco27()?'em economia':'sempre ligados'} · backup ${cfg.b27?new Date(cfg.b27.t).toLocaleDateString('pt-BR'):'nunca'}`}));
