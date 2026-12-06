/* ======================================================= v26: LIMPEZA (uma entrada para cada coisa)
   • Tarefas: um lugar só (SQLite). As da lista antiga são trazidas uma vez; “nova tarefa…”, “o que tenho para
     fazer?”, “adicione … na lista de tarefas” e o organizador de arquivos usam a mesma lista.
   • Memória: uma habilidade “memória” só (“o que você sabe de mim?” agora também conta as lembranças).
   • Wi-Fi, Bluetooth, dados, modo avião, localização e NFC: sempre pelo System Core (pergunta “Posso ativar?”,
     faz e confere); sem a Acessibilidade ele mesmo abre o painel do Android e avisa. Lanterna, brilho e volume
     continuam como antes.
   • Mostrar o modelo: uma entrada (tela, HUD, AR completo ou holograma).
   • Imprimir: uma entrada (app da impressora ou Creality Cloud). */

/* ---------- tarefas ---------- */
(function(){try{if(cfg.tasksMig26)return;const old=(cfg.lists&&Array.isArray(cfg.lists.tarefas))?cfg.lists.tarefas:[];
  for(const t of old)if(String(t||'').trim())taskAdd(String(t),'lista antiga');if(cfg.lists)cfg.lists.tarefas=[];cfg.tasksMig26=true;saveCfg();}catch(e){console.warn('tarefas v26',e);}})();
function taskPend(){return taskList().filter(x=>!x.ok);}
function taskRead(){const L=taskPend();if(!L.length)return `Nenhuma tarefa pendente, ${U()}.`;return `${L.length===1?'Uma tarefa':L.length+' tarefas'}, ${U()}: ${L.slice(0,8).map((x,i)=>`${i+1}, ${x.t}`).join('; ')}.`;}
const _hudCounts26=typeof hudCounts==='function'?hudCounts:null;
hudCounts=function(){const parts=[];const r=(cfg.reminders||[]).length,c=((cfg.lists&&cfg.lists.compras)||[]).length;let t=0;try{t=taskPend().length;}catch(e){}
  if(r)parts.push('⏰ '+r);if(c)parts.push('🛒 '+c);if(t)parts.push('✔ '+t);const el=$('#hCount');if(el)el.textContent=parts.join('  ');};
function skillByName(nm){return SKILLS.find(s=>s.n===nm);}
function skillWrap(nm,fn){const s=skillByName(nm);if(!s)return false;const prev=s.run;s.run=async function(m,raw,n){const r=await fn(m,raw,n,prev);return r===undefined?prev.call(this,m,raw,n):r;};return true;}
skillWrap('tarefa-add',(m,raw)=>{const g=grab(raw,/\b(?:nova tarefa|(?:adicione|adicionar|crie|anote) (?:uma |a )?tarefa)\s*[:,]?\s*(.+)/d);if(!g||!g[1])return `Qual é a tarefa, ${U()}?`;
  const t=g[1].replace(/[.!?]+$/,'');const ok=taskAdd(t,'voz');hudCounts();return ok?`Tarefa registrada: ${t}.`:`Essa tarefa já está na lista, ${U()}.`;});
skillWrap('tarefas-ler',()=>taskRead());
const isTaskList=s=>LNAME(s)==='tarefas';
skillWrap('lista-add',(m,raw)=>{const g=grab(raw,/\b(?:adicion\w*|coloqu\w*|inclu\w*|pon\w*|acrescent\w*|anot\w*)\s+(.+?)\s+(?:na|a|em)\s+(?:minha\s+)?lista(?:\s+de\s+([a-z]+))?/d);if(!g||!isTaskList(g[2]))return undefined;
  const it=splitItems(g[1]);if(!it.length)return undefined;let k=0;for(const x of it)if(taskAdd(x,'voz'))k++;hudCounts();return k?`${k===1?'Tarefa adicionada':k+' tarefas adicionadas'}, ${U()}.`:`Já estava na lista, ${U()}.`;});
skillWrap('lista-ler',(m,raw,n)=>{const g=n.match(/lista(?: de ([a-z]+))?/);return g&&isTaskList(g[1])?taskRead():undefined;});
skillWrap('lista-remover',(m,raw)=>{const g=grab(raw,/\b(?:remov\w*|tire|tira|retir\w*|apag\w*|risc\w*|marque)\s+(.+?)\s+(?:da|de|na)\s+(?:minha\s+)?lista(?:\s+de\s+([a-z]+))?/d);if(!g||!isTaskList(g[2]))return undefined;
  const t=norm(g[1]).replace(/^(o|a|os|as)\s+/,'');const x=taskPend().find(y=>norm(y.t).includes(t));if(!x)return `Não encontrei ${g[1]} nas tarefas, ${U()}.`;taskDone(x.id);hudCounts();return `Tarefa concluída: ${x.t}.`;});
skillWrap('lista-limpar',(m,raw,n)=>{const g=n.match(/lista(?: de ([a-z]+))?/);if(!g||!isTaskList(g[1]))return undefined;
  return secGate('apagar','Marcar todas as tarefas como concluídas',async()=>{const L=taskList();L.forEach(x=>{if(!x.ok){x.ok=true;x.d=Date.now();}});taskSave(L);hudCounts();return `Todas as tarefas foram marcadas como concluídas, ${U()}.`;});});
try{hudCounts();}catch(e){}

/* ---------- memória: uma habilidade só ---------- */
(function(){
  const i=SKILLS.findIndex(s=>s.n==='memoria'&&String(s.t).includes('o que voce sabe de mim')&&!String(s.t).includes('memoriz'));if(i>=0)SKILLS.splice(i,1);
  const s=SKILLS.find(x=>x.n==='memoria');if(!s)return;
  const OLD=/\b(o que (voce )?(sabe|lembra) (sobre|de) mim|o que voce sabe de mim|minha memoria)\b/;
  s.t=new RegExp(s.t.source+'|'+OLD.source);const prev=s.run;
  s.run=async function(m,raw,n){if(OLD.test(n)){const r=await prev.call(this,m,raw,'o que voce lembra sobre mim');
      const nt=(cfg.notes||[]).length;return r&&nt?`${r} E tenho ${nt} ${nt===1?'nota guardada':'notas guardadas'}.`:r;}
    return prev.call(this,m,raw,n);};
})();

/* ---------- celular: conexões sempre pelo System Core ---------- */
skillWrap('celular',(m,raw,n)=>{
  if(typeof sysNative!=='function'||!sysNative()||isQuestion(n))return undefined;
  const kind=sysKind(n);if(!kind)return undefined;if(kind==='bluetooth'&&/\b(conect\w*|parear|pareie|emparelh\w*)\b/.test(n))return undefined;
  const on=sysWant(n);if(on==null)return undefined;if(kind==='dados'&&!/\bdados\b|\b4g\b|\b5g\b|internet movel/.test(n))return undefined;
  return sysVoice(kind,on);});

/* ---------- roteador: troca várias habilidades por uma, na posição da primeira (mantém a prioridade) ---------- */
function skillMerge(names,router){
  const at=SKILLS.findIndex(s=>names.includes(s.n));if(at<0)return null;
  const old={};for(const nm of names){const s=skillByName(nm);if(s)old[nm]=s;}
  let p=0;for(let i=0;i<at;i++)if(!names.includes(SKILLS[i].n))p++;
  const keep=SKILLS.filter(s=>!names.includes(s.n));SKILLS.length=0;keep.forEach(s=>SKILLS.push(s));
  const R=router(old);SKILLS.splice(p,0,R);return R;}
/* mostrar o modelo: tela comum, HUD, AR completo ou holograma */
skillMerge(['ver3d','h3mostrar','ar3d-tela','arcompleto'],O=>{
  const T={ver3d:O.ver3d&&O.ver3d.t,h3:O.h3mostrar&&O.h3mostrar.t,tela:O['ar3d-tela']&&O['ar3d-tela'].t,arc:O.arcompleto&&O.arcompleto.t};
  const src=Object.values(T).filter(Boolean).map(r=>'(?:'+r.source+')').join('|');
  return {n:'mostrar3d',t:new RegExp(src),run:async(m,raw,n)=>{
    if(T.arc&&T.arc.test(n)&&O.arcompleto)return O.arcompleto.run(m,raw,n);
    if(/\b(como|em|num) holograma\b/.test(n)&&typeof hgLast==='function'){const L=hgLast();if(L){const e=hgOpen(L.m,L.t);return e||`Aqui está ${L.t||'o modelo'} como holograma, ${U()}.`;}}
    if(T.tela&&T.tela.test(n)&&O['ar3d-tela']){const r=await O['ar3d-tela'].run(m,raw,n);if(r!=null)return r;}
    if(T.h3&&T.h3.test(n)&&O.h3mostrar){const r=await O.h3mostrar.run(m,raw,n);if(r!=null)return r;}
    if(T.ver3d&&T.ver3d.test(n)&&O.ver3d)return O.ver3d.run(m,raw,n);
    return null;}};});
/* imprimir: app da impressora ou Creality Cloud */
skillMerge(['imprimir3d','ar3d-imprimir','creality'],O=>{
  const T={p:O.imprimir3d&&O.imprimir3d.t,ar:O['ar3d-imprimir']&&O['ar3d-imprimir'].t,c:O.creality&&O.creality.t};
  const src=Object.values(T).filter(Boolean).map(r=>'(?:'+r.source+')').join('|');
  return {n:'imprimir',t:new RegExp(src),run:async(m,raw,n)=>{
    if(T.c&&T.c.test(n)&&O.creality){const r=await O.creality.run(m,raw,n);if(r!=null)return r;}
    if(T.ar&&T.ar.test(n)&&O['ar3d-imprimir']){const r=await O['ar3d-imprimir'].run(m,raw,n);if(r!=null)return r;}
    if(T.p&&T.p.test(n)&&O.imprimir3d)return O.imprimir3d.run(m,raw,n);
    return null;}};});
