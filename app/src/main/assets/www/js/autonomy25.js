/* ======================================================= v25: Gênesis AUTONOMY + INTELIGÊNCIA PREDITIVA + AGENTES
   AUTONOMY: “Gênesis, organize meus projetos.” Ele analisa os arquivos (nome, tipo, data, projetos 3D do
   Blueprint e, com o Groq, o assunto), monta um plano de pastas, mostra o plano e só move depois do seu “sim”.
   Não apaga nada: cópias repetidas viram uma tarefa para você revisar. Com “Acesso a todos os arquivos”,
   organiza também a pasta Download do celular. Tarefas ficam no SQLite (“quais são minhas tarefas?”).
   PREDITIVA: o Gênesis guarda, só no celular, quais comandos você usa e quando (60 dias). Se você costuma
   pedir algo por volta de certa hora, ele sugere (“Quer que eu faça?”), sempre dizendo o motivo.
   Nunca faz sozinho: precisa do seu “sim”. “Não sugira mais isso”, “desligue as sugestões”.
   AGENTES: o agente de tarefas virou um coordenador que divide o pedido entre especialistas (3D, arquivos,
   celular, visão, PC, casa, impressora, memória), cada um com suas checagens antes de agir. */
if(Array.isArray(SEC_CATS)&&!SEC_CATS.find(c=>c.id==='arquivos-organizar'))SEC_CATS.push({id:'arquivos-organizar',nome:'Organizar arquivos',info:'criar pastas e mover arquivos (Autonomy)',def:'confirmar'});
/* ---------- tarefas ---------- */
function taskList(){const L=kvGet('tarefas',[]);return Array.isArray(L)?L:[];}
function taskSave(L){kvPut('tarefas',L.slice(-200));}
function taskAdd(t,src){const L=taskList();const k=norm(t);if(L.some(x=>!x.ok&&norm(x.t)===k))return false;L.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,5),t:String(t).slice(0,120),ok:false,src:src||'voz',c:Date.now()});taskSave(L);return true;}
function taskDone(id){const L=taskList();const x=L.find(y=>y.id===id);if(x){x.ok=true;x.d=Date.now();taskSave(L);}return x;}
/* ---------- organizar arquivos ---------- */
const ORG_CAT=[['Modelos 3D',/\.(3mf|stl|obj|glb|gltf|step|stp)$/i],['Mapas',/\.ply$/i],['Imagens',/\.(png|jpe?g|webp|gif|heic)$/i],['Documentos',/\.(pdf|docx?|txt|md|csv|xlsx?|pptx?)$/i],['Código',/\.(py|js|html?|css|java|kt|c|cpp|json|zip)$/i],['Áudio e vídeo',/\.(mp3|wav|ogg|m4a|mp4|webm|mov)$/i]];
const orgCat=n=>{for(const [c,re] of ORG_CAT)if(re.test(n))return c;return 'Outros';};
function orgStem(n){return norm(String(n).replace(/\.[a-z0-9]{1,5}$/i,'')).replace(/\b(imprimir|parte \d+|copia|copy|final|v\d+|\d{6,})\b/g,' ').replace(/\(\d+\)/g,' ').replace(/[_\-]+/g,' ').replace(/\s+/g,' ').trim();}
const orgName=s=>s.replace(/(^|\s)\S/g,c=>c.toUpperCase()).slice(0,40);
async function orgGroq(files){/* com o Groq: agrupa por assunto (só os nomes vão para a IA) */
  if(!hasGroq()||!navigator.onLine||files.length<4)return null;
  try{const t=await groqCall([{role:'system',content:'Você organiza arquivos em projetos. Responda SOMENTE JSON {"projetos":[{"nome":"nome curto da pasta","arquivos":["nome exato do arquivo"]}]}. Agrupe só arquivos claramente do mesmo projeto ou assunto (2 ou mais). Não invente nomes de arquivo.'},
      {role:'user',content:files.slice(0,180).map(f=>f.name).join('\n')}],{json:true,max:1500,temp:.2,ms:45000,cancelable:true});
    const J=extractJson(t);return Array.isArray(J&&J.projetos)?J.projetos:null;}catch(e){return null;}
}
async function orgPlan(){
  const files=(await listFiles()).filter(f=>f.native);
  let raw=[];try{raw=JSON.parse(AurenNative.filesList()||'[]');}catch(e){}
  const byU=new Map(raw.map(r=>[r.u,r]));files.forEach(f=>{const r=byU.get(f.uri);f.rel=r&&r.p||'';});
  const loose=files.filter(f=>/Download\/Genesis\/?$/i.test(f.rel)||!f.rel);
  if(!loose.length)return {files,loose,moves:[],groups:[],dups:[]};
  /* 1. projetos: pelo Groq ou por nomes parecidos */
  const G=await orgGroq(loose);const proj=new Map();
  if(G)for(const g of G){const nome=orgName(String(g.nome||'').replace(/[\\/:*?"<>|]/g,'').trim());if(!nome)continue;for(const a of (g.arquivos||[])){const f=loose.find(x=>x.name===a);if(f&&!proj.has(f))proj.set(f,nome);}}
  const st=new Map();loose.forEach(f=>{if(proj.has(f))return;const s=orgStem(f.name);if(s.length<3)return;if(!st.has(s))st.set(s,[]);st.get(s).push(f);});
  for(const [s,L] of st)if(L.length>=2)L.forEach(f=>proj.set(f,orgName(s)));
  /* 2. o resto: por tipo */
  const moves=loose.map(f=>({f,sub:proj.has(f)?'Projetos/'+proj.get(f):orgCat(f.name)}));
  /* 3. repetidos (mesmo tamanho e nome parecido): não apago, viram tarefa */
  const seen=new Map(),dups=[];for(const f of files){const k=orgStem(f.name)+'|'+f.size;if(seen.has(k))dups.push(f);else seen.set(k,f);}
  const groups=[...moves.reduce((m,x)=>m.set(x.sub,(m.get(x.sub)||0)+1),new Map())].sort((a,b)=>b[1]-a[1]);
  return {files,loose,moves,groups,dups};
}
async function orgRun(){
  if(!NATIVE||typeof AurenNative.filesMove!=='function')return `Organizar arquivos só funciona no app Android, ${U()}.`;
  holoText&&holoText('ANALISANDO OS ARQUIVOS');showSub('Olhando os arquivos e projetos…');
  const P=await orgPlan();
  if(!P.files.length)return `Ainda não há arquivos em Downloads/Genesis, ${U()}.`;
  if(!P.moves.length)return `Os ${P.files.length} arquivos já estão organizados em pastas, ${U()}.${P.dups.length?` Achei ${P.dups.length} ${P.dups.length===1?'cópia repetida':'cópias repetidas'}.`:''}`;
  const b=m25Modal('org25','ORGANIZAR ARQUIVOS','Plano do Gênesis. Nada é movido antes do seu “sim”, e nada é apagado.');
  b.innerHTML=`<div class="v22list">${P.groups.map(([g,n])=>`<div class="v22it"><span class="tx">Downloads/Genesis/${escAttr(g)}<small>${n} ${n===1?'arquivo':'arquivos'}: ${escAttr(P.moves.filter(x=>x.sub===g).slice(0,3).map(x=>x.f.name).join(', '))}${n>3?'…':''}</small></span></div>`).join('')}</div>${P.dups.length?`<div class="hint">Repetidos (não apago): ${escAttr(P.dups.slice(0,5).map(f=>f.name).join(', '))}</div>`:''}`;
  const desc=`Organizar ${P.moves.length} ${P.moves.length===1?'arquivo':'arquivos'} em ${P.groups.length} ${P.groups.length===1?'pasta':'pastas'}`;
  const top=P.groups.slice(0,3).map(([g,n])=>`${g} (${n})`).join(', ');
  return secGate('arquivos-organizar',desc,async()=>{
    let ok=0,bad=0;for(const x of P.moves){const r=AurenNative.filesMove(x.f.uri,x.sub);if(r==='ok')ok++;else bad++;}
    if(P.dups.length)taskAdd(`Revisar ${P.dups.length} ${P.dups.length===1?'arquivo repetido':'arquivos repetidos'} em Downloads/Genesis`,'organizar');
    (typeof bpList==='function'?bpList():[]).filter(p=>p.status!=='pronto').slice(0,3).forEach(p=>taskAdd(`Continuar o projeto ${p.nome}`,'organizar'));
    $('#org25')&&$('#org25').classList.remove('open');
    return `Pronto, ${U()}: ${ok} ${ok===1?'arquivo movido':'arquivos movidos'}${bad?`, ${bad} não ${bad===1?'pôde':'puderam'} ser ${bad===1?'movido':'movidos'} (arquivos que outro app criou)`:''}. ${P.dups.length||taskList().some(t=>!t.ok&&t.src==='organizar')?'Criei tarefas para revisar: diga “quais são minhas tarefas?”.':''}`;
  },{q:`Plano pronto na tela: ${desc} (${top}${P.groups.length>3?'…':''}). Não apago nada. Posso organizar? Diga “sim” ou “não”.`,ms:90000});
}
async function orgPhoneDownloads(){
  let ok=false;try{ok=AurenNative.filesAllStatus()==='ok';}catch(e){}
  if(!ok){try{AurenNative.filesAllAsk();}catch(e){}return `Para organizar a pasta Download do celular eu preciso do “Acesso a todos os arquivos”, ${U()}. Abri a tela: ligue para o Gênesis e peça de novo.`;}
  let L=[];try{L=JSON.parse(AurenNative.filesListDir('Download'));}catch(e){}
  const F=L.filter(x=>!x.d&&!/^Gênesis$/i.test(x.n));if(!F.length)return `A pasta Download já está sem arquivos soltos, ${U()}.`;
  const groups=new Map();F.forEach(f=>{const c=orgCat(f.n);groups.set(c,(groups.get(c)||0)+1);});
  const desc=`Organizar ${F.length} arquivos da pasta Download em ${groups.size} pastas dentro de Download/Organizado`;
  return secGate('arquivos-organizar',desc,async()=>{let ok=0,bad=0;for(const f of F){const r=AurenNative.filesMoveAny('Download/'+f.n,'Download/Organizado/'+orgCat(f.n));if(r==='ok')ok++;else bad++;}
    return `Pronto, ${U()}: ${ok} arquivos organizados em Download/Organizado${bad?`; ${bad} ficaram onde estavam`:''}.`;},
    {q:`${desc}: ${[...groups].map(([g,n])=>`${g} ${n}`).join(', ')}. Não apago nada. Posso? Diga “sim” ou “não”.`,ms:90000});
}
/* ---------- inteligência preditiva ---------- */
if(!cfg.pred||typeof cfg.pred!=='object')cfg.pred={on:true,voz:false};
const PRED={last:null,mute:new Set(kvGet('pred:mute',[])),today:kvGet('pred:hoje',{d:'',k:[]}),busyT:0};
const PRED_SKIP=new Set(['confirmar','negar','sys25','montagem25','vision25','spatial25']);
function predLog(k,raw){if(!cfg.pred.on)return;const d=new Date();const o={c:norm(raw).slice(0,80),h:d.getHours()+d.getMinutes()/60,w:d.getDay()};
  if(NATIVE&&typeof AurenNative.evAdd==='function'){try{AurenNative.evAdd(k,JSON.stringify(o));return;}catch(e){}}
  try{const L=JSON.parse(localStorage.getItem('auren_ev')||'[]');L.push({t:Date.now(),k,d:JSON.stringify(o)});localStorage.setItem('auren_ev',JSON.stringify(L.slice(-3000)));}catch(e){}}
function predEvents(days){const since=Date.now()-days*86400000;let L=[];
  if(NATIVE&&typeof AurenNative.evList==='function'){try{L=JSON.parse(AurenNative.evList(String(since)));}catch(e){}}
  else{try{L=JSON.parse(localStorage.getItem('auren_ev')||'[]').filter(x=>x.t>=since);}catch(e){}}
  return L.map(x=>{let d={};try{d=JSON.parse(x.d);}catch(e){}return {t:x.t,k:x.k,c:d.c||'',h:d.h,w:d.w};}).filter(x=>x.c);}
/* registra os comandos atendidos (depois que todos os módulos carregaram) */
setTimeout(()=>{for(const s of SKILLS){if(s.__pred||PRED_SKIP.has(s.n))continue;s.__pred=true;const o=s.run;s.run=async function(m,raw,n){const r=await o.apply(this,arguments);if(r!=null&&!PRED.silent)try{predLog(s.n,raw);}catch(e){}return r;};}},0);
function predCandidates(now=new Date()){
  const E=predEvents(21),h=now.getHours()+now.getMinutes()/60,wk=d=>d===0||d===6,day=t=>new Date(t).toDateString(),today=now.toDateString();
  const by=new Map();
  for(const e of E){if(Math.abs(e.h-h)>1||wk(e.w)!==wk(now.getDay()))continue;if(!by.has(e.c))by.set(e.c,{c:e.c,k:e.k,days:new Set(),todayDone:false});const b=by.get(e.c);
    if(day(e.t)===today)b.todayDone=true;else b.days.add(day(e.t));}
  return [...by.values()].filter(b=>b.days.size>=3&&!b.todayDone&&!PRED.mute.has(b.c)).sort((a,b)=>b.days.size-a.days.size);
}
function predOffer(cmd,why){
  const d=new Date().toDateString();if(PRED.today.d!==d)PRED.today={d,k:[]};if(PRED.today.k.includes(cmd))return false;PRED.today.k.push(cmd);kvPut('pred:hoje',PRED.today);
  PRED.last={cmd,why,t:Date.now()};
  confirmAct={until:Date.now()+30000,f:async()=>{PRED.silent=true;let r;try{r=await think(cmd);}finally{PRED.silent=false;}return r&&r.text?r.text:`Feito, ${U()}.`;}};
  const t=`Sugestão: “${cmd}”. ${why} Quer que eu faça? Diga “sim”.`;showSub(t);toast('💡 '+t,9000);if(cfg.pred.voz)speak(t);return true;
}
async function predTick(){
  if(!cfg.pred.on||document.hidden||busy||(typeof state!=='undefined'&&state!=='idle')||(typeof CB!=='undefined'&&CB.on)||(confirmAct&&Date.now()<confirmAct.until))return;
  if(Date.now()-PRED.busyT<2*3600000)return;
  const C=predCandidates();
  if(C.length){const b=C[0];if(predOffer(b.c,`Você pediu isso em ${b.days.size} dias das últimas 3 semanas, por volta das ${new Date().getHours()}h.`)){PRED.busyT=Date.now();return;}}
  /* contexto: bateria fraca e projeto parado */
  try{if(navigator.getBattery){const B=await navigator.getBattery();if(B.level<0.18&&!B.charging&&predOffer('brilho 30',`A bateria está em ${Math.round(B.level*100)}% e não está carregando.`)){PRED.busyT=Date.now();return;}}}catch(e){}
  const P=(typeof bpList==='function'?bpList():[]).find(p=>p.status==='pausado');if(P&&predOffer('continue o projeto',`O projeto “${P.nome}” ficou pela metade.`))PRED.busyT=Date.now();
}
setTimeout(predTick,45000);setInterval(predTick,300000);
SKILLS.unshift({n:'autonomy25',t:/\b(organiz\w*|arrum\w* (meus |os )?(arquivos|projetos|downloads)|tarefas?|sugest\w*|sugir\w*|suger\w*|historico de uso|agentes?)\b/,run:async(m,raw,n)=>{
  if(/\borganiz\w*\b|\barrum\w* (meus |os )?(arquivos|projetos|downloads)\b/.test(n)){if(/\b(download|downloads) do (celular|telefone)\b|\bpasta download\b/.test(n))return orgPhoneDownloads();return orgRun();}
  let mm=n.match(/\b(adicion\w*|cri\w*|anot\w*|coloc\w*) (a |uma )?tarefa:? (.+)$/);if(mm){taskAdd(raw.replace(/^.*?tarefa:?\s*/i,''),'voz');return `Tarefa adicionada, ${U()}.`;}
  if(/\b(quais|liste|lista|mostr\w*|minhas) (sao )?(as )?(minhas )?tarefas\b|\btarefas pendentes\b/.test(n)){const L=taskList().filter(x=>!x.ok);if(!L.length)return `Nenhuma tarefa pendente, ${U()}.`;
    return `${L.length===1?'Uma tarefa':L.length+' tarefas'}, ${U()}: ${L.slice(0,8).map((x,i)=>`${i+1}, ${x.t}`).join('; ')}.`;}
  mm=n.match(/\b(conclu\w*|termin\w*|feit\w*|marc\w* como feita|risc\w*) (a )?tarefa (\d+)\b/);if(mm){const L=taskList().filter(x=>!x.ok),x=L[+mm[3]-1];if(!x)return `Não existe a tarefa ${mm[3]}, ${U()}.`;taskDone(x.id);return `Tarefa concluída: ${x.t}.`;}
  if(/\bpor que (voce )?(sugeriu|sugere|me sugeriu)\b/.test(n))return PRED.last?`${PRED.last.why}`:`Ainda não sugeri nada hoje, ${U()}.`;
  if(/\bnao (me )?sugir\w* mais isso\b|\bpar\w* de sugerir isso\b/.test(n)){if(!PRED.last)return `Não há sugestão recente, ${U()}.`;PRED.mute.add(PRED.last.cmd);kvPut('pred:mute',[...PRED.mute]);if(confirmAct)confirmAct=null;return `Certo, não sugiro mais “${PRED.last.cmd}”.`;}
  if(/\b(deslig\w*|desativ\w*|par\w* de dar|chega de) (as )?sugest\w*|\bpar\w* de sugerir\b/.test(n)){cfg.pred.on=false;saveCfg();return `Sugestões desligadas, ${U()}. Para voltar: “ligue as sugestões”.`;}
  if(/\b(lig\w*|ativ\w*|volt\w*) (as )?sugest\w*\b/.test(n)){cfg.pred.on=true;saveCfg();return `Sugestões ligadas, ${U()}. Eu sugiro com base no seu uso e sempre digo o motivo.`;}
  if(/\bapag\w* (o |meu )?historico de uso\b/.test(n))return secGate('apagar','Apagar o histórico de uso das sugestões',()=>{try{AurenNative.evWipe();}catch(e){}try{localStorage.removeItem('auren_ev');}catch(e){}return `Histórico de uso apagado, ${U()}.`;});
  if(/\b(quais|como funcionam|liste) (os )?agentes\b/.test(n))return `Na tarefa de vários passos, o coordenador divide o pedido entre especialistas: 3D, arquivos, celular, visão, PC, casa, impressora e memória. Cada um confere o que precisa antes de agir (câmera, conexão com o PC, a confirmação por voz). Exemplo: “procure um suporte no Thingiverse, aumente 20% e mande para o PC”.`;
  return null;}});
coreSettingsGroup('setPred','Sugestões e autonomia (v25)',`<div class="hint">O Gênesis aprende, só neste celular, os comandos que você usa e em que horário, e sugere (nunca faz sem o seu “sim”).</div>
  <label class="set-row"><span class="t">Sugestões inteligentes<small>Baseadas no seu uso; sempre com o motivo</small></span><input type="checkbox" class="sw" id="predOn"></label>
  <label class="set-row"><span class="t">Falar as sugestões<small>Desligado: aparecem só na tela</small></span><input type="checkbox" class="sw" id="predVoz"></label>`);
CORE.onSettings.push(()=>{$('#predOn').checked=cfg.pred.on!==false;$('#predVoz').checked=!!cfg.pred.voz;});
CORE.onSave.push(()=>{cfg.pred.on=$('#predOn').checked;cfg.pred.voz=$('#predVoz').checked;});
AUREN.reg('autonomy25','Autonomy e preditiva','Organizar arquivos, tarefas e sugestões',()=>({s:'ok',d:`${taskList().filter(x=>!x.ok).length} tarefas · sugestões ${cfg.pred.on?'ligadas':'desligadas'}`}));
/* ---------- agentes especialistas (coordenador sobre o agente da v22) ---------- */
const AG_ESP={'3d':'🧊 3D',arquivos:'📁 Arquivos',celular:'📱 Celular',visao:'👁 Visão',pc:'🖥 PC',casa:'🏠 Casa',impressora:'🖨 Impressora',memoria:'🧠 Memória',geral:'⚙ Geral'};
function agPre(st){/* checagens do especialista antes de agir */
  const a=st&&st.ag||'geral';
  if(a==='visao'&&typeof hudShot==='function'&&!hudShot(64))return `O especialista de visão precisa da câmera do HUD ligada, ${U()}.`;
  if(a==='pc'&&typeof PC!=='undefined'&&!PC.link)return `O especialista do PC não está conectado ao computador, ${U()}. Diga “conectar ao PC”.`;
  if(a==='3d'&&!hasGroq()&&!(typeof CAD25!=='undefined'&&CAD25.parse(st.cmd)))return `O especialista 3D precisa do Groq para esse modelo, ${U()} (sem internet só peças com medidas).`;
  return null;
}
if(typeof AG!=='undefined'){const wrapInner=()=>{if(!AG.inner||AG.inner.__esp)return;const o=AG.inner;AG.inner=async function(cmd){const st=AG.steps[AG.i];const pre=agPre(st);if(pre)return {text:pre};return o.apply(this,arguments);};AG.inner.__esp=true;};wrapInner();setTimeout(wrapInner,0);}
