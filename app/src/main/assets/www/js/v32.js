/* ======================================================= Gênesis v32
   Ligações por voz (chip e WhatsApp) · voz do dono nos comandos sensíveis · agente em QUALQUER app ·
   rotinas aprendidas · resumo do dia · conversa contínua (modo conversa e interrupção que adapta) ·
   memória espacial com a visão · tradução ao vivo · tutorial holográfico · casa por gestos (preparada) ·
   escanear o cômodo · objeto animado · esboço no ar · peça de reposição · física na mesa.
   Tudo por voz; o que é sensível pede “sim” — e, com a voz do dono cadastrada, só vale a SUA voz. */
const V32={cut:null,conv:false,agent:null,mem:null,memT:0,memSig:null,tr:null,tut:null,draw:null,room:null,routT:0};

/* ---------- utilidades ---------- */
const v32Wait=ms=>new Promise(r=>setTimeout(r,ms));
function v32Native(){return typeof AurenNative!=='undefined'&&typeof AurenNative.agentScreen==='function';}
function v32Gn(){return typeof GenesisNative!=='undefined';}
function v32SayNow(t){try{return speak(t);}catch(e){}}
async function v32Groq(sys,user,max=700){return extractJson(await groqCall([{role:'system',content:sys},{role:'user',content:user}],{max,temp:.2,ms:45000,json:true}));}
function v32Num(n){const W={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,meio:.5,meia:.5};const m=String(n).match(/(\d+(?:[.,]\d+)?)/);if(m)return parseFloat(m[1].replace(',','.'));for(const k in W)if(new RegExp('\\b'+k+'\\b').test(n))return W[k];return null;}

/* ---------- segurança: novas categorias e ligações sempre com “sim” ---------- */
if(typeof SEC_CATS!=='undefined'){
  const L=SEC_CATS.find(c=>c.id==='ligacoes');if(L){L.info='ligar pelo chip ou pelo WhatsApp';L.def='confirmar';}
  for(const c of [{id:'mensagens',nome:'Mensagens e publicações',info:'o agente enviar, publicar ou comentar em outro app',def:'confirmar'},
                  {id:'compras',nome:'Compras e pagamentos',info:'o agente pagar, comprar, pedir ou transferir',def:'confirmar'}])
    if(!SEC_CATS.some(x=>x.id===c.id))SEC_CATS.push(c);
  if(!cfg.v32sec){cfg.v32sec=1;if(cfg.sec&&cfg.sec.ligacoes==='livre')delete cfg.sec.ligacoes;try{saveCfg();}catch(e){}}
}

/* ---------- voz do dono ---------- */
const V32_VID_CATS=new Set(['ligacoes','mensagens','compras','celular','casa-seguranca','apagar','pc-energia']);
const V32VID={pend:new Map(),seq:0};
window.__voiceId=(id,o)=>{const f=V32VID.pend.get(id);if(o&&o.t==='baixando'){try{holoText&&holoText(`BAIXANDO O MODELO DE VOZ ${o.pct}%`);}catch(e){}return;}if(f){V32VID.pend.delete(id);f(o||{});}};
function v32VoiceCall(kind,ms,extra){return new Promise(res=>{const id='v'+(++V32VID.seq);V32VID.pend.set(id,res);
  try{if(kind==='enroll')AurenNative.voiceEnroll(id,ms);else AurenNative.voiceVerify(id,ms,extra.url||'',extra.h||'',extra.f||'');}catch(e){V32VID.pend.delete(id);res({ok:false,err:'nativo'});}
  setTimeout(()=>{if(V32VID.pend.has(id)){V32VID.pend.delete(id);res({ok:false,err:'tempo'});}},120000);});}
function v32VoiceInfo(){try{return JSON.parse(AurenNative.voiceInfo()||'{}');}catch(e){return {};}}
function v32VidActive(){return cfg.voiceId!==false&&v32Native()&&typeof AurenNative.voiceVerify==='function'&&(v32VoiceInfo().amostras||0)>=2;}
async function v32Enroll(){
  if(!v32Native())return `Cadastrar a sua voz só funciona no app Android, ${U()}.`;
  const frases=['Gênesis, esta é a minha voz e só eu confirmo as ligações.','Hoje o dia está bom para aprender coisas novas e imprimir peças.','Confirmo, pode ligar, pode enviar, pode pagar.'];
  let n=0;
  for(let i=0;i<frases.length;i++){
    await v32SayNow(`Frase ${i+1} de ${frases.length}. Depois do bip, diga: ${frases[i]}`);try{beep&&beep(1);}catch(e){}
    const r=await v32VoiceCall('enroll',5000);
    if(!r.ok){const why=r.err==='mic'?'preciso do microfone':r.err==='pouca-voz'?'quase não ouvi voz':String(r.err||'erro');await v32SayNow(`Não deu nessa frase: ${why}.`);continue;}
    n=r.amostras;
  }
  cfg.voiceId=true;saveCfg();
  return n>=2?`Pronto, ${U()}: aprendi a sua voz com ${n} amostras. Nos comandos sensíveis (ligar, mandar mensagem, pagar, modo avião) só vale o “sim” dito por você.`:`Não consegui amostras suficientes, ${U()}. Tente de novo num lugar mais silencioso: diga “aprenda minha voz”.`;
}
/* confirmação com a voz do dono: grava a resposta, confere quem falou e o que foi dito (Whisper do Groq) */
async function v32VerifiedConfirm(a){
  const ok=typeof hasGroq==='function'&&hasGroq()&&navigator.onLine;
  if(!ok)return null; /* sem o Groq não dá para saber o que foi dito: volta ao “sim” comum */
  let tries=0;
  while(tries++<2&&confirmAct===a&&Date.now()<a.until){
    let q=0;while((listening||busy||state==='speaking'||(typeof Speaker!=='undefined'&&(Speaker.playing||Speaker.q.length)))&&q++<200)await v32Wait(100);
    try{beep&&beep(1);}catch(e){}
    const fields={model:typeof WHISPER_MODEL!=='undefined'?WHISPER_MODEL:'whisper-large-v3-turbo',language:'pt',response_format:'json',temperature:'0'};
    const r=await v32VoiceCall('verify',3500,{url:GROQ+'/audio/transcriptions',h:JSON.stringify({Authorization:'Bearer '+cfg.groqKey}),f:JSON.stringify(fields)});
    if(confirmAct!==a)return true;
    const t=norm(String(r.texto||''));
    if(!r.ok){await v32SayNow(`Não consegui ouvir a confirmação (${r.err==='mic'?'microfone':'erro'}).`);continue;}
    if(/\b(nao|negativo|cancel\w*|esquece|deixa)\b/.test(t)){confirmAct=null;secLog(a.cat,a.desc,'cancelado');await v32SayNow(`Cancelado, ${U()}.`);return true;}
    if(/\b(sim|confirmo|confirma|pode|isso|claro|manda)\b/.test(t)){
      if(r.dono===false){confirmAct=null;secLog(a.cat,a.desc,'cancelado (voz não reconhecida)');await v32SayNow(`Essa confirmação precisa ser com a voz do dono. Cancelei.`);return true;}
      confirmAct=null;let out;try{out=await a.f();}catch(e){out=`Não consegui: ${e.message||e}.`;}await v32SayNow(String(out||`Feito, ${U()}.`));return true;}
    await v32SayNow(`Não entendi. Diga “sim” ou “não”.`);
  }
  if(confirmAct===a){confirmAct=null;secLog(a.cat,a.desc,'expirou');}
  return true;
}
if(typeof secListenWhenQuiet==='function'){const _slq32=secListenWhenQuiet;secListenWhenQuiet=function(a){
  if(a&&a.sec&&V32_VID_CATS.has(a.cat)&&v32VidActive()){v32VerifiedConfirm(a).then(r=>{if(r===null)_slq32(a);});return;}
  return _slq32.apply(this,arguments);};}

/* ---------- ligações por voz ---------- */
window.__callPerm=ok=>v32SayNow(ok?'Permissão de ligar liberada. Peça a ligação de novo.':'Sem a permissão de ligar eu só consigo abrir o discador.');
function v32Spell(num){const d=String(num).replace(/\D/g,'');return d.length>4?`final ${d.slice(-4).split('').join(' ')}`:d.split('').join(' ');}
async function v32Call(who,wa,video){
  if(!PHONE&&!v32Native())return `Ligar só funciona no app Android, ${U()}.`;
  const f=phoneDo('find',who);
  if(!f.ok){if(f.msg==='perm')return `Preciso da permissão para ler seus contatos, ${U()}. Libere na tela que abriu (só uma vez) e peça de novo.`;return `Não encontrei ${who} nos seus contatos, ${U()}.`;}
  const via=wa?(video?'por vídeo no WhatsApp':'pelo WhatsApp'):'pelo chip';
  const desc=`Ligar para ${f.name} ${via}`;
  return secGate('ligacoes',desc,async()=>{
    const r=phoneDo(wa?(video?'wavideo':'wacall'):'callnow',f.number);
    if(!r.ok){
      if(r.msg==='perm-ligar')return `Falta a permissão de ligar, ${U()}: libere na tela que abriu (só uma vez) e peça de novo.`;
      if(r.msg==='acess')return `Para ligar pelo WhatsApp eu preciso da Acessibilidade do Gênesis, ${U()}. Diga “configurar controle do celular”.`;
      if(r.msg==='sem-whatsapp')return `O WhatsApp não está instalado, ${U()}.`;
      return `Não consegui ligar, ${U()}.`;}
    if(wa){(async()=>{for(let i=0;i<34;i++){await v32Wait(500);let s='';try{s=AurenNative.waState();}catch(e){}
      if(s==='ligou')return;if(s==='nao-achei'){v32SayNow(`Abri a conversa, mas não achei o botão de ligar do WhatsApp.`);return;}}})();
      return `Ligando para ${f.name} ${via}.`;}
    return `Ligando para ${f.name}.`;
  },{q:`Ligar para ${f.name} ${via}, ${v32Spell(f.number)}? Diga “sim” para confirmar.`});
}
const V32_CALL_RE=/\b(ligue|ligar|liga|telefone|telefonar|disque|discar|chame|chamar|faca uma (chamada|ligacao|videochamada)|faz uma (chamada|ligacao))\b/;
function v32CallRoute(raw,n){
  if(/\b(bluetooth|wi[ -]?fi|lanterna|modo aviao|dados moveis|nfc|luz|lampada|ar condicionado|tv|televisao|tomada|economia|tema|rotacao|ponto de acesso|nao perturbe|o ar)\b/.test(n))return null;
  const g=n.match(/\b(?:ligue|ligar|liga|telefone|telefonar|disque|discar|chame|chamar|faca uma (?:chamada|ligacao|videochamada)(?: de video| de voz)?|faz uma (?:chamada|ligacao)(?: de video| de voz)?)\s+(?:para|pra|pro|ao)\s+(?:o |a )?(.+?)(?:\s+(?:no|pelo|por|via) (?:whatsapp|whats|zap|wpp)(?: de video)?|\s+(?:por|de) video)?$/);
  if(!g||!g[1])return null;
  let who=g[1].replace(/\b(por favor|agora|pra mim|para mim)\b/g,'').trim();if(!who||who.length<2)return null;
  const wa=/\b(whatsapp|whats|zap|wpp)\b/.test(n);const video=/\bvideo\b|\bvideochamada\b/.test(n);
  /* nome com acento: pega da frase original */
  {const k=who.split(/\s+/).length,rw=String(raw).split(/\s+/);for(let i=0;i+k<=rw.length;i++){const c=rw.slice(i,i+k).join(' ').replace(/[?.!,;:]+$/,'');if(norm(c)===who){who=c;break;}}}
  return v32Call(who,wa||video,video);}

/* ---------- agente em qualquer app ---------- */
const V32_AGENT_SYS=`Você controla o celular Android de uma pessoa, pela Acessibilidade, para cumprir um OBJETIVO dentro de um app.
A cada passo você recebe a tela atual (lista de elementos com índice "i", texto "t", id, classe "c", e se dá para "toque", "digitar", "rolar")
e o histórico do que já foi feito. Escolha UMA ação. Responda SOMENTE com JSON:
{"acao":"tocar|digitar|rolar|rolar-volta|voltar|esperar|perguntar|pronto|desistir","i":0,"texto":"(para digitar)",
 "sensivel":false,"fala":"o que você vai fazer, curto, em português","motivo":"por quê"}
Regras:
- "sensivel": true em QUALQUER ação que envia, publica, comenta, curte, liga, paga, compra, pede, confirma pedido, transfere,
  apaga ou aceita termos. O Gênesis vai pedir o “sim” da pessoa antes.
- Para escrever: primeiro "digitar" no campo editável (i), depois tocar no botão de enviar (sensível).
- "perguntar": quando falta informação (qual endereço? qual sabor?); ponha a pergunta em "fala".
- "pronto": objetivo cumprido; "fala" diz o resultado. "desistir": impossível (ex.: app pede login, tela bloqueada); "fala" diz o motivo.
- Nunca digite senhas, códigos de verificação ou dados de cartão. Nunca aceite cobranças sem a ação ser "sensivel".
- Não invente índices: use só os da tela atual.`;
function v32AppMatch(n){
  const L=typeof appList==='function'?appList():[];if(!L.length)return null;
  let best=null,bl=0;for(const a of L){const nm=a.n;if(nm.length<2)continue;const re=new RegExp('\\b'+nm.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b');if(re.test(n)&&nm.length>bl){best=a;bl=nm.length;}}
  if(!best&&typeof APP_SAY!=='undefined')for(const k in APP_SAY){if(new RegExp('\\b'+k+'\\b').test(n)){const t=norm(APP_SAY[k]);best=L.find(a=>a.n===t||a.n.startsWith(t))||best;if(best)break;}}
  return best;}
async function v32Agent(goal,app){
  if(!v32Native())return `O agente nos apps só funciona no app Android, ${U()}.`;
  if(!hasGroq()||!navigator.onLine)return `Para mexer em outros apps eu preciso do Groq e da internet, ${U()}.`;
  let scr;try{scr=JSON.parse(AurenNative.agentScreen());}catch(e){scr={ok:false,err:'acess'};}
  if(!scr.ok&&scr.err==='acess')return `Para usar outros apps eu preciso da Acessibilidade do Gênesis, ${U()}. Diga “configurar controle do celular”.`;
  if(V32.agent)return `Já estou fazendo uma tarefa em outro app, ${U()}. Diga “pare a tarefa” para cancelar.`;
  const A=V32.agent={goal,app,hist:[],stop:false,step:0};
  (async()=>{
    let msg='';
    try{
      if(app&&!AurenNative.appLaunch(app.p)){msg=`Não consegui abrir o ${app.l}.`;return;}
      await v32Wait(2600);
      for(A.step=1;A.step<=18&&!A.stop;A.step++){
        let s;try{s=JSON.parse(AurenNative.agentScreen());}catch(e){s={ok:false};}
        if(!s.ok){await v32Wait(900);continue;}
        const user=`OBJETIVO: ${goal}\nApp: ${app?app.l:'o que estiver aberto'} (${s.app})\nHistórico: ${A.hist.slice(-8).join(' | ')||'nada ainda'}\nTela: ${JSON.stringify(s.itens).slice(0,9000)}`;
        let J=null;try{J=await v32Groq(V32_AGENT_SYS,user,500);}catch(e){}
        if(!J||!J.acao){A.hist.push('(resposta inválida da IA)');continue;}
        const fala=String(J.fala||'').slice(0,160);
        if(J.acao==='pronto'){msg=fala||'Pronto.';break;}
        if(J.acao==='desistir'){msg=`Não consegui terminar: ${fala||'o app não deixou'}.`;break;}
        if(J.acao==='esperar'){await v32Wait(1500);A.hist.push('esperou');continue;}
        if(J.acao==='perguntar'){
          const ans=await v32Ask(fala||'Preciso de mais uma informação.');
          if(!ans){msg='Fiquei sem resposta; parei a tarefa.';break;}A.hist.push(`perguntou "${fala}" → pessoa respondeu "${ans}"`);continue;}
        if(J.sensivel||/\b(envi|public|post|pag|compr|ped|transfer|ligar|chamar|confirm|curt|coment|apag|exclu)\w*/i.test(fala+' '+(J.motivo||''))&&J.acao==='tocar'){
          const cat=/\b(pag|compr|ped|transfer)\w*/i.test(fala)?'compras':'mensagens';
          const okGo=await v32Confirm(cat,`${fala||'Fazer a ação final no app'}`);
          if(!okGo){msg='Cancelado: não fiz a ação final.';A.hist.push('pessoa NÃO confirmou');break;}
        }
        const r=AurenNative.agentAct(J.i==null?-1:+J.i,J.acao,String(J.texto||''));
        A.hist.push(`${J.acao}${J.i!=null?' #'+J.i:''}${J.texto?` "${String(J.texto).slice(0,40)}"`:''} → ${r}`);
        await v32Wait(J.acao==='digitar'?700:1400);
      }
      if(!msg)msg=A.stop?'Tarefa cancelada.':'Parei: a tarefa passou de 18 passos.';
    }finally{V32.agent=null;try{AurenNative.backToGenesis();}catch(e){}await v32Wait(700);v32SayNow(msg);}
  })();
  return `Certo, ${U()}: ${app?`abrindo o ${app.l} e `:''}fazendo. Eu aviso quando terminar.`;
}
/* pergunta e espera a resposta por voz (até 20 s) */
function v32Ask(q){return new Promise(res=>{V32.askRes=res;V32.askUntil=Date.now()+20000;Promise.resolve(v32SayNow(q)).then(()=>{try{startListening();}catch(e){}});
  setTimeout(()=>{if(V32.askRes===res){V32.askRes=null;res(null);}},24000);});}
/* confirmação por voz fora do secGate (agente): usa o mesmo porteiro (e a voz do dono) */
function v32Confirm(cat,desc){return new Promise(res=>{
  if(typeof secLevel==='function'&&secLevel(cat)==='livre'){res(true);return;}
  const q=secGate(cat,desc,async()=>{res(true);return `Feito.`;},{q:`${desc}. Confirma? Diga “sim”.`,onNo:()=>res(false)});
  Promise.resolve(q).then(t=>{v32SayNow(t);const a=confirmAct;try{secListenWhenQuiet(a);}catch(e){}
    const iv=setInterval(()=>{if(confirmAct!==a){clearInterval(iv);setTimeout(()=>res(false),50);}},400);});});}

/* ---------- rotinas aprendidas ---------- */
function v32RoutDb(){let d=null;try{d=kvGet('rot32');}catch(e){}return d&&d.log?d:{log:[],rot:[],asked:{}};}
function v32RoutSave(d){try{kvPut('rot32',d);}catch(e){}}
const V32_ROUT_OK=/\b(lig\w*|deslig\w*|ativ\w*|desativ\w*|toque|abra|abrir|coloque|aumente|diminua|silenci\w*)\b/;
function v32RoutLog(text){
  const n=norm(String(text||''));if(n.length<6||n.length>80||isQuestion(n)||!V32_ROUT_OK.test(n))return;
  if(/\b(ligue para|ligar para|mande|envie|apag\w*|pag\w*|compr\w*|rotina)\b/.test(n))return;
  const d=v32RoutDb();const now=new Date();d.log.push({n,t:+now});d.log=d.log.filter(x=>+now-x.t<21*864e5).slice(-400);v32RoutSave(d);}
function v32RoutSuggest(){
  const d=v32RoutDb();const by={};for(const x of d.log)(by[x.n]=by[x.n]||[]).push(x.t);
  for(const [n,ts] of Object.entries(by)){
    if(d.asked[n]||d.rot.some(r=>r.cmd===n))continue;
    const days=new Set(ts.map(t=>new Date(t).toDateString()));if(days.size<3)continue;
    const mins=ts.map(t=>{const q=new Date(t);return q.getHours()*60+q.getMinutes();});const avg=Math.round(mins.reduce((a,b)=>a+b,0)/mins.length);
    if(mins.some(m=>Math.abs(m-avg)>45))continue;
    const hh=String(Math.floor(avg/60)).padStart(2,'0'),mm=String(Math.round(avg%60/5)*5%60).padStart(2,'0');
    return {cmd:n,hm:`${hh}:${mm}`,days:days.size};}
  return null;}
function v32RoutTick(){
  const d=v32RoutDb();const now=new Date();const hm=`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  for(const r of d.rot){if(r.hm!==hm||r.last===now.toDateString())continue;if(r.uteis&&(now.getDay()===0||now.getDay()===6))continue;
    r.last=now.toDateString();v32RoutSave(d);
    (async()=>{try{await v32SayNow(`Rotina das ${r.hm.replace(':00','')}: ${r.cmd}.`);const res=await handleUser(r.cmd);}catch(e){}})();}}
setInterval(v32RoutTick,20000);
async function v32RoutRoute(raw,n){
  if(/\b(minhas|quais (sao )?(as )?minhas|liste as) rotinas\b/.test(n)){const d=v32RoutDb();if(!d.rot.length)return `Você ainda não tem rotinas, ${U()}.`;
    return `Suas rotinas: ${d.rot.map(r=>`${r.cmd} às ${r.hm}${r.uteis?' nos dias úteis':''}`).join('; ')}.`;}
  let m=n.match(/\b(?:apag\w*|remov\w*|cancel\w*|tir\w*) (?:a )?rotina (?:de |do |da )?(.+)$/);
  if(m){const d=v32RoutDb();const w=m[1].trim();const i=d.rot.findIndex(r=>r.cmd.includes(w)||w.includes(r.cmd)||r.hm.replace(':','h')===w.replace(/\s/g,''));
    if(i<0)return `Não achei essa rotina, ${U()}.`;const r=d.rot.splice(i,1)[0];v32RoutSave(d);return `Rotina “${r.cmd}” das ${r.hm} apagada, ${U()}.`;}
  m=n.match(/^(?:crie uma rotina|nova rotina|todo dia|todos os dias|toda noite|toda manha|nos dias uteis)[,:]?\s*(?:todo dia |todos os dias |nos dias uteis )?(?:as |a )?(\d{1,2})(?:h|:| horas?)?\s*(\d{2})?(?: e (\d{2}))?(?: horas?)?,?\s+(.{4,80})$/);
  if(m){const hm=`${String(+m[1]).padStart(2,'0')}:${String(+(m[2]||m[3]||0)).padStart(2,'0')}`;const d=v32RoutDb();d.rot.push({cmd:m[4].trim(),hm,uteis:/dias uteis/.test(n)});v32RoutSave(d);
    return `Rotina criada, ${U()}: ${m[4].trim()} às ${hm}${/dias uteis/.test(n)?' nos dias úteis':' todos os dias'}. Funciona enquanto o Gênesis estiver rodando no celular.`;}
  if(V32.routAsk&&Date.now()<V32.routAsk.until){
    const s=V32.routAsk;
    if(/^(sim|pode|quero|claro|isso|ok|faca)\b/.test(n)){V32.routAsk=null;const d=v32RoutDb();d.rot.push({cmd:s.cmd,hm:s.hm});d.asked[s.cmd]=1;v32RoutSave(d);return `Combinado, ${U()}: todo dia às ${s.hm} eu faço “${s.cmd}”. Para tirar, diga “apague a rotina ${s.cmd}”.`;}
    if(/^(nao|deixa|nao precisa|melhor nao)\b/.test(n)){V32.routAsk=null;const d=v32RoutDb();d.asked[s.cmd]=1;v32RoutSave(d);return `Tudo bem, ${U()}. Não pergunto mais sobre isso.`;}}
  return null;}

/* ---------- resumo do dia ---------- */
async function v32Morning(auto){
  const parts=[];const now=new Date();
  const h=now.getHours();parts.push(`${h<12?'Bom dia':h<18?'Boa tarde':'Boa noite'}, ${U()}. Hoje é ${now.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})}.`);
  try{if(typeof weather==='function'&&navigator.onLine){const w=await Promise.race([weather('clima hoje','clima hoje'),v32Wait(8000).then(()=>'')]);if(w)parts.push(String(w).replace(new RegExp(',?\\s*'+U()+'[.!]?','g'),'.').slice(0,220));}}catch(e){}
  try{if(typeof AurenNative!=='undefined'&&typeof AurenNative.notifList==='function'&&typeof MSG_APPS!=='undefined'){
    const since=Date.now()-10*3600e3;const L=JSON.parse(AurenNative.notifList(Object.values(MSG_APPS).join(','),since)||'[]');
    if(L.length){const who=[...new Set(L.map(m=>m.from||m.chat).filter(Boolean))].slice(0,4);parts.push(`Chegaram ${L.length} mensage${L.length>1?'ns':'m'}${who.length?`, de ${who.join(', ')}`:''}.`);}
    else parts.push('Nenhuma mensagem nova.');}}catch(e){}
  try{if(typeof remindersToday==='function'){const r=remindersToday();if(r)parts.push(r);}}catch(e){}
  try{const d=v32RoutDb();const today=d.rot.filter(r=>!(r.uteis&&(now.getDay()===0||now.getDay()===6)));if(today.length)parts.push(`Rotinas de hoje: ${today.map(r=>`${r.cmd} às ${r.hm}`).join(', ')}.`);}catch(e){}
  try{if(typeof k1Status==='function'){const k=k1Status();if(k)parts.push(k);}}catch(e){}
  try{if(typeof G29!=='undefined'&&G29.st&&G29.st.busy)parts.push(`O motor 3D está gerando ${G29.st.title||'um modelo'}: ${Math.round((G29.st.progress||0)*100)}%.`);}catch(e){}
  cfg.morningDay=now.toDateString();saveCfg();
  return parts.join(' ');}

/* ---------- conversa contínua: modo conversa e interrupção que adapta ---------- */
/* guarda o que foi falado na resposta atual, para saber de onde você me interrompeu */
if(typeof Speaker!=='undefined'){const _b32=Speaker.begin.bind(Speaker),_p32=Speaker.push.bind(Speaker);
  Speaker.begin=function(){if(this.fresh)V32.said='';return _b32();};
  Speaker.push=function(t,l){if(!this.muted)V32.said=((V32.said||'')+' '+String(t||'')).slice(-600);return _p32(t,l);};}
if(typeof window.__bargeIn==='function'){const _bi32=window.__bargeIn;window.__bargeIn=function(){
  try{if(state==='speaking'&&V32.said)V32.cut={t:Date.now(),text:V32.said.trim()};}catch(e){}
  return _bi32.apply(this,arguments);};}
if(typeof think==='function'){const _th32=think;think=async function(text,part){
  /* se você interrompeu, a próxima pergunta vai junto com o que eu estava dizendo (para a IA continuar do ponto certo) */
  if(V32.cut&&Date.now()-V32.cut.t<25000&&typeof llmHistory!=='undefined'&&Array.isArray(llmHistory)){
    llmHistory.push({role:'assistant',content:`(Eu estava dizendo isto quando a pessoa me interrompeu: “${V32.cut.text}”)`});V32.cut=null;}
  return _th32.apply(this,arguments);};}
if(typeof followUp==='function'){const _fu32=followUp;followUp=function(){
  if(V32.conv&&HUDAR()){clearTimeout(fuT);fuT=setTimeout(()=>{if(busy||listening||state==='speaking'||state==='thinking'||document.hidden)return;fuOn=true;startListening();},500);return;}
  return _fu32.apply(this,arguments);};}

/* ---------- memória espacial com a visão (junta com a memória do ambiente da v28) ---------- */
const V32_MEM_SYS=`Você ajuda uma pessoa a lembrar onde deixou as coisas em casa. Olhe a foto e liste os OBJETOS PEQUENOS ou do dia a dia
que dá para ver (chaves, carteira, óculos, celular, controle, fone, garrafa, livro, ferramentas, remédio, mochila, caneca…).
Para cada um diga ONDE está, em relação aos móveis (ex.: "sobre a mesa de madeira, ao lado do notebook").
Não descreva pessoas nem animais. Se der, diga o cômodo. Responda SOMENTE com JSON:
{"comodo":"sala|cozinha|quarto|banheiro|escritório|… ou vazio","objetos":[{"nome":"chave","onde":"sobre a mesa…"}]}`;
function v32MemDb(){if(V32.mem)return V32.mem;let d=null;try{d=kvGet('mem32');}catch(e){}V32.mem=d&&d.objs?d:{objs:[]};return V32.mem;}
function v32MemSig(){try{const v=$('#hudcam');const src=V31&&V31.ar&&V31.cam?V31.cam:v;if(!src||!(src.videoWidth||src.width))return null;
  const c=document.createElement('canvas');c.width=16;c.height=12;const x=c.getContext('2d');x.drawImage(src,0,0,16,12);const d=x.getImageData(0,0,16,12).data;const g=[];for(let i=0;i<d.length;i+=4)g.push((d[i]+d[i+1]+d[i+2])/3);return g;}catch(e){return null;}}
async function v32MemTick(){
  try{
    if(cfg.mem32===false||document.hidden||!hasGroq()||!navigator.onLine||busy||V32.memBusy)return;
    if(Date.now()-V32.memT<30000)return;
    const sig=v32MemSig();if(!sig)return;
    if(V32.memSig){let d=0;for(let i=0;i<sig.length;i++)d+=Math.abs(sig[i]-V32.memSig[i]);if(d/sig.length<10)return;}
    const shot=typeof hudShot==='function'?hudShot(640):null;if(!shot)return;
    V32.memBusy=true;V32.memT=Date.now();V32.memSig=sig;
    if(!cfg.mem32Said){cfg.mem32Said=1;saveCfg();v32SayNow(`Memória espacial ligada, ${U()}: com a câmera do HUD eu lembro onde vejo as coisas. Para parar, diga “desligue a memória espacial”.`);}
    const t=await visionAsk('Liste os objetos e onde estão.',shot,V32_MEM_SYS,500);const J=extractJson(t);
    if(!J||!Array.isArray(J.objetos))return;
    const db=v32MemDb();const room=(cfg.ambPlace&&Date.now()-cfg.ambPlace.t<6*3600e3?cfg.ambPlace.n:'')||String(J.comodo||'').toLowerCase();
    for(const o of J.objetos.slice(0,12)){const nome=String(o.nome||'').trim();if(!nome)continue;const nn=norm(nome);
      const e=db.objs.find(x=>x.n===nn&&x.room===room)||db.objs.find(x=>x.n===nn&&!room);
      const rec={nome,n:nn,onde:String(o.onde||'').slice(0,140),room,t:Date.now()};
      if(e)Object.assign(e,rec);else db.objs.push(rec);}
    db.objs=db.objs.sort((a,b)=>b.t-a.t).slice(0,300);try{kvPut('mem32',db);}catch(e){}
  }catch(e){}finally{V32.memBusy=false;}}
setInterval(v32MemTick,8000);
function v32MemFind(w){
  const db=v32MemDb();const q=norm(w).replace(/\b(meu|minha|meus|minhas|o|a|os|as)\b/g,' ').trim();if(!q)return null;
  const st=q.replace(/(oes|aes|s)$/,'');
  return db.objs.filter(o=>o.n===q||o.n===st||o.n.startsWith(st)||st.startsWith(o.n)||o.n.split(' ').includes(st)).sort((a,b)=>b.t-a.t)[0]||null;}

/* ---------- tradução ao vivo (rótulos traduzidos em cima do que a câmera vê) ---------- */
const V32_TR_SYS=lang=>`Leia TODO texto legível na foto (placas, rótulos, telas, embalagens) e traduza para ${lang}.
Responda SOMENTE com JSON: {"itens":[{"texto":"original","traducao":"tradução","x0":0.0,"y0":0.0,"x1":0.0,"y1":0.0}]}
x0,y0,x1,y1 = caixa do texto na foto (0 a 1, da esquerda e de cima). Já no idioma de destino: repita o texto. No máximo 12 itens.`;
function v32TrLayer(){let d=$('#v32tr');if(!d){d=document.createElement('div');d.id='v32tr';d.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:4';document.body.appendChild(d);}return d;}
function v32TrMap(x,y){const src=V31&&V31.ar&&V31.cam?V31.cam:$('#hudcam');const vw=src&&(src.videoWidth||src.width)||1,vh=src&&(src.videoHeight||src.height)||1;
  const W=innerWidth,H=innerHeight,s=Math.max(W/vw,H/vh);return [(W-vw*s)/2+x*vw*s,(H-vh*s)/2+y*vh*s];}
async function v32TrLoop(){
  const T=V32.tr;if(!T)return;
  try{const shot=typeof hudShot==='function'?hudShot(1024):null;
    if(shot&&hasGroq()&&navigator.onLine){const J=extractJson(await visionAsk(`Traduza para ${T.lang}.`,shot,V32_TR_SYS(T.lang),900));
      if(V32.tr!==T)return;const L=v32TrLayer();L.innerHTML='';
      for(const it of (J&&J.itens||[]).slice(0,12)){if(!(it.x1>it.x0&&it.y1>it.y0))continue;const [a,b]=v32TrMap(it.x0,it.y0),[c,d]=v32TrMap(it.x1,it.y1);
        const e=document.createElement('div');e.textContent=String(it.traducao||'').slice(0,80);
        e.style.cssText=`position:absolute;left:${a}px;top:${b}px;min-width:${Math.max(40,c-a)}px;min-height:${Math.max(18,d-b)}px;padding:2px 6px;border-radius:6px;background:rgba(6,20,32,.82);border:1px solid #5be6ff;color:#dffbff;font:600 ${Math.max(11,Math.min(22,(d-b)*.6))}px Inter,sans-serif;box-shadow:0 0 12px rgba(63,216,255,.45)`;
        L.appendChild(e);}
      T.n++;if(T.n===1&&!(J&&J.itens&&J.itens.length))v32SayNow('Ainda não vejo texto. Aponte para a placa ou o rótulo.');}
  }catch(e){}
  if(V32.tr===T)T.timer=setTimeout(v32TrLoop,2500);}
function v32TrStop(){if(V32.tr){clearTimeout(V32.tr.timer);V32.tr=null;}const d=$('#v32tr');if(d)d.remove();}

/* ---------- tutorial holográfico: seta e anel no ponto certo da câmera, passo a passo ---------- */
function v32TutDraw(x,y,label){let d=$('#v32tut');if(!d){d=document.createElement('div');d.id='v32tut';d.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:4';document.body.appendChild(d);}
  if(x==null){d.innerHTML='';return;}const [px,py]=v32TrMap(x,y);
  d.innerHTML=`<svg width="100%" height="100%" style="position:absolute;inset:0"><defs><filter id="g32"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
   <g filter="url(#g32)" stroke="#5be6ff" fill="none" stroke-width="3"><circle cx="${px}" cy="${py}" r="26"><animate attributeName="r" values="22;34;22" dur="1.4s" repeatCount="indefinite"/></circle>
   <path d="M${px} ${py-120} L${px} ${py-40} M${px-16} ${py-58} L${px} ${py-40} L${px+16} ${py-58}" stroke-width="5"><animate attributeName="opacity" values="1;.4;1" dur="1s" repeatCount="indefinite"/></path></g></svg>`;}
async function v32TutLocate(){
  const G=typeof VIS!=='undefined'&&VIS.guide;if(!G){v32TutDraw(null);return;}const s=G.passos[G.i];if(!s){v32TutDraw(null);return;}
  const alvo=s.alvo&&s.alvo.nome||s.alvo_nome||'';
  let x=s.alvo&&s.alvo.x,y=s.alvo&&s.alvo.y;
  if(alvo&&hasGroq()&&navigator.onLine){try{const shot=hudShot(768);const J=extractJson(await visionAsk(`Onde está "${alvo}" nesta foto?`,shot,'Responda SOMENTE com JSON {"x":0.0,"y":0.0,"visivel":true}: o centro do que foi pedido (0 a 1, da esquerda e de cima).',120));
    if(J&&J.visivel!==false&&J.x>=0&&J.x<=1&&J.y>=0&&J.y<=1){x=J.x;y=J.y;}}catch(e){}}
  if(x>=0&&x<=1&&y>=0&&y<=1)v32TutDraw(x,y,alvo);else v32TutDraw(null);}

/* cada passo novo (reparo ou montagem) relocaliza a seta na imagem atual da câmera */
if(typeof visStepText==='function'){const _vst32=visStepText;visStepText=function(){const t=_vst32.apply(this,arguments);
  setTimeout(()=>{try{if(typeof VIS!=='undefined'&&VIS.guide)v32TutLocate();else v32TutDraw(null);}catch(e){}},60);return t;};}

/* ---------- casa por gestos (preparada: aparelhos registrados; controle via Home Assistant quando configurado) ---------- */
function v32HomeDb(){let d=null;try{d=kvGet('casa32');}catch(e){}return d&&d.devs?d:{devs:[]};}
async function v32HomeToggle(dev,on){
  const H=cfg.ha32||{};
  if(!H.url||!H.token||!dev.entity)return `Ainda não há casa inteligente conectada, ${U()}. Quando conectar (Home Assistant nas configurações), eu ${on===false?'desligo':on?'ligo':'alterno'} ${dev.nome} com esse gesto.`;
  try{const svc=on===true?'turn_on':on===false?'turn_off':'toggle';const dom=dev.entity.split('.')[0];
    const r=await fetch(`${H.url.replace(/\/$/,'')}/api/services/${dom}/${svc}`,{method:'POST',headers:{Authorization:'Bearer '+H.token,'Content-Type':'application/json'},body:JSON.stringify({entity_id:dev.entity})});
    if(!r.ok)return `O Home Assistant recusou (${r.status}), ${U()}.`;return `${cap(dev.nome)}: ${on===true?'ligado':on===false?'desligado':'alternado'}.`;}
  catch(e){return `Não consegui falar com o Home Assistant, ${U()}.`;}}
async function v32HomeGesture(){
  const db=v32HomeDb();if(!db.devs.length)return;
  if(!hasGroq()||!navigator.onLine){v32SayNow('Para saber para qual aparelho você aponta eu preciso da internet.');return;}
  const shot=hudShot(640);if(!shot)return;
  const list=db.devs.map((d,i)=>`${i}: ${d.nome} — ${d.visual||''}`).join('\n');
  let J=null;try{J=extractJson(await visionAsk(`Aparelhos cadastrados:\n${list}\nQual deles está no centro da foto?`,shot,'Responda SOMENTE com JSON {"indice":0 ou -1,"certeza":"alta|media|baixa"}.',80));}catch(e){}
  if(!J||!(J.indice>=0)||!db.devs[J.indice]){v32SayNow('Não reconheci o aparelho para onde você apontou.');return;}
  v32SayNow(await v32HomeToggle(db.devs[J.indice],null));}
if(typeof gestFire==='function'){const _gf32=gestFire;gestFire=function(g){
  if(g==='Closed_Fist'&&HUDAR()&&!V31.ar&&v32HomeDb().devs.length&&cfg.homeGest32!==false&&!(typeof confirmAct!=='undefined'&&confirmAct)){v32HomeGesture();return;}
  return _gf32.apply(this,arguments);};}

/* ---------- esboço no ar (dedo indicador desenha; “pronto” transforma em 3D) ---------- */
function v32DrawStart(){V32.draw={pts:[],t0:Date.now()};let c=$('#v32draw');if(!c){c=document.createElement('canvas');c.id='v32draw';c.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4';document.body.appendChild(c);}
  c.width=innerWidth;c.height=innerHeight;c.getContext('2d').clearRect(0,0,c.width,c.height);}
function v32DrawPoint(x,y,down){const D=V32.draw;if(!D)return;const c=$('#v32draw');const g=c.getContext('2d');
  if(!down){D.pts.push(null);return;}const last=D.pts[D.pts.length-1];D.pts.push([x,y]);
  if(last){g.strokeStyle='#5be6ff';g.lineWidth=6;g.lineCap='round';g.shadowColor='#3fd8ff';g.shadowBlur=12;g.beginPath();g.moveTo(last[0],last[1]);g.lineTo(x,y);g.stroke();}}
function v32DrawPng(){const D=V32.draw;const P=D.pts.filter(Boolean);if(P.length<8)return null;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const [x,y] of P){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
  const s=440/Math.max(1,x1-x0,y1-y0);const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,512,512);
  g.strokeStyle='#111';g.lineWidth=7;g.lineCap='round';g.lineJoin='round';let prev=null;
  for(const p of D.pts){if(!p){prev=null;continue;}const q=[36+(p[0]-x0)*s,36+(p[1]-y0)*s];if(prev){g.beginPath();g.moveTo(prev[0],prev[1]);g.lineTo(q[0],q[1]);g.stroke();}prev=q;}
  return c.toDataURL('image/png');}
function v32DrawEnd(){V32.draw=null;const c=$('#v32draw');if(c)c.remove();}
/* o dedo indicador (gesto ☝) desenha enquanto o modo de esboço está ligado */
if(typeof gestFire==='function'){/* nada: o desenho usa a posição contínua da ponta do dedo */}
if(typeof gestDraw==='function'){const _gd32=gestDraw;gestDraw=function(P,g,prog){
  if(V32.draw&&P&&P[8]){const c=$('#hgc');const W=innerWidth,H=innerHeight;const pt=P[8];const x=pt.x<=1.5?pt.x*W:pt.x,y=pt.y<=1.5?pt.y*H:pt.y;v32DrawPoint(x,y,g==='Pointing_Up'||g==='One');}
  else if(V32.draw)v32DrawPoint(0,0,false);
  return _gd32.apply(this,arguments);};}

/* ---------- objeto animado ---------- */
async function v32Animate(raw){
  if(!v32Gn())return `O objeto animado precisa do app Android, ${U()}.`;
  let st={};try{st=JSON.parse(GenesisNative.status());}catch(e){}
  if(!st.hasMesh)return `Primeiro crie ou abra um modelo, ${U()}.`;
  if(!(st.parts>=2)){try{GenesisNative.parts(false);}catch(e){}
    for(let i=0;i<80;i++){await v32Wait(500);try{st=JSON.parse(GenesisNative.status());}catch(e){}if(st.parts>=2)break;if(st.parts===1)return `O modelo ficou com uma peça só; não tenho articulação para mexer, ${U()}.`;}}
  if(!hasGroq())return `Para escolher as articulações eu preciso do Groq, ${U()}.`;
  let names=[];try{names=JSON.parse(GenesisNative.animParts());}catch(e){}
  const sys=`Você anima objetos 3D simples por articulações. Responda SOMENTE com JSON {"articulacoes":[{"peca":0,"movimento":"balancar|girar|abrir|deslizar","pivo":"base|topo|esquerda|direita|frente|tras|centro","eixo":"x|y|z","amplitude":40,"velocidade":1}],"motivo":"frase curta"}. No máximo 4. Peças que não combinam com o pedido: lista vazia.`;
  let t='';try{t=await groqCall([{role:'system',content:sys},{role:'user',content:`Pedido: ${raw}\nPeças:\n${names.map((n,i)=>`${i}: ${n}`).join('\n')}`}],{max:400,temp:.2,ms:30000,json:true});}catch(e){return `Não consegui planejar a animação agora, ${U()}.`;}
  let r={};try{r=JSON.parse(GenesisNative.animate(t));}catch(e){}
  if(!r.ok)return `Não achei uma peça para animar, ${U()}${r.motivo?`: ${r.motivo}`:''}.`;
  try{if(!st.ar)GenesisNative.arOpen();}catch(e){}
  return `Animando ${(r.pecas||[]).join(' e ')}, ${U()}.${r.motivo?' '+r.motivo:''} Para parar, diga “pare a animação”.`;}

/* ---------- peça de reposição ---------- */
async function v32Spare(raw){
  if(!v32Gn())return `A peça de reposição precisa do app Android, ${U()}.`;
  if(!hasGroq()||!navigator.onLine)return `Para medir a peça pela foto eu preciso do Groq e da internet, ${U()}.`;
  const shot=typeof hudShot==='function'?hudShot(1280):null;
  if(!shot)return `Ligue a câmera do HUD e aponte para a peça, com uma moeda, um cartão ou uma régua do lado, ${U()}.`;
  holoText&&holoText('MEDINDO A PEÇA');
  const SYS=typeof SPARE_SYS!=='undefined'?SPARE_SYS:V32_SPARE_SYS;
  let t='';try{t=await visionAsk(`Pedido: ${raw}`,shot,SYS,1400);}catch(e){return `Não consegui analisar a foto agora, ${U()}.`;}
  let r={};try{r=JSON.parse(GenesisNative.genPart(t,''));}catch(e){}
  if(!r.ok)return `Não consegui descrever a peça com medidas, ${U()}. Aponte de frente, mais perto, com uma moeda do lado.`;
  const conf=r.conf==='baixa'?' Atenção: não vi uma referência boa, as medidas são estimadas; confira com uma régua antes de imprimir.':'';
  return `Medi: ${r.resumo}${r.ref?`, usando ${r.ref}`:''}.${conf}${r.obs?' '+r.obs:''} Estou montando o modelo; quando ficar pronto, diga “exporte em STL” ou “mande para a K1”.`;}
const V32_SPARE_SYS=`Você é um projetista de peças de reposição para impressão 3D. Meça a peça da foto usando a referência visível (moeda de 1 real = 27 mm, 50 centavos = 23 mm, 25 centavos = 25 mm, cartão = 85,6 × 54 mm, régua). Sem referência, estime e diga "confianca":"baixa".
Descreva a peça INTEIRA com formas simples em milímetros (centro [0,0,0], y para cima): "add" soma, "subtract" tira (furos); "shape": box ([largura, altura, profundidade]), cylinder ([diâmetro, altura, 0], eixo vertical antes da rotação), sphere ([diâmetro]), cone ([diâmetro base, altura, diâmetro topo]), torus ([diâmetro do anel, diâmetro do tubo]), capsule ([diâmetro, altura]); "centro_mm"; "rotacao" em graus. No máximo 14 formas; furos com 0,3 mm de folga.
Responda SOMENTE com JSON: {"nome":"...","referencia":"...","confianca":"alta|media|baixa","largura_mm":0,"altura_mm":0,"profundidade_mm":0,"formas":[{"op":"add","shape":"box","centro_mm":[0,0,0],"tamanho_mm":[40,20,10],"rotacao":[0,0,0]}],"observacoes":"..."}`;

/* ---------- escanear o cômodo ---------- */
window.__ar31scan=ev=>{};
if(typeof window.__ar31==='function'){const _a31=window.__ar31;window.__ar31=ev=>{
  if(ev&&ev.t==='scan'){if(V32.room&&V32.room.on)v32SayNow(ev.paredes?`Já vi ${ev.paredes} parede${ev.paredes>1?'s':''}. Continue andando devagar; diga “terminei” quando acabar.`:'Aponte para o chão e para as paredes, andando devagar.');return;}
  return _a31(ev);};}
function v32RoomSay(R){
  if(!R||!R.ok)return null;const f=v=>String(v).replace('.',',');
  let s=`${cap(R.nome||'o cômodo')} tem cerca de ${f(R.comprimento)} por ${f(R.largura)} metros, uns ${f(Math.round(R.area*10)/10)} metros quadrados`;
  if(R.peDireito)s+=`, pé-direito de ${f(R.peDireito)} m`;
  s+='.';if((R.paredes||[]).length)s+=` Medi ${R.paredes.length} parede${R.paredes.length>1?'s':''}; a maior com ${f(Math.max(...R.paredes.map(w=>w.comprimento)))} m.`;
  if((R.moveis||[]).length)s+=` Vi ${R.moveis.length} superfície${R.moveis.length>1?'s':''} de móvel, como ${R.moveis[0].tipo} a ${f(R.moveis[0].altura)} m do chão.`;
  return s+' As medidas do ARCore são aproximadas (1 a 3 cm por metro).';}

/* ---------- RA única (v32): a tela antiga de RA saiu; um modelo do visualizador vai para o motor e abre na mesa (ArLayer) ---------- */
if(typeof arStart==='function'){const _ar32=arStart;arStart=async function(opts={}){
  const m=opts&&opts.model;
  if(m&&m.f&&m.f.length&&typeof G29N==='function'&&G29N()&&typeof g29Stl==='function'){
    let r='';try{r=GenesisNative.importModel(String(opts.title||'modelo').replace(/[^\w\- ]+/g,'')+'.stl',bytesB64(g29Stl(m)));}catch(e){r='erro';}
    if(r==='ocupado')return `O motor 3D está ocupado agora, ${U()}. Quando terminar, peça de novo.`;
    if(r==='vazio'||r==='erro'||/^erro/.test(r))return `Não consegui levar o modelo para a mesa, ${U()}.`;
    for(let i=0;i<40;i++){await v32Wait(150);try{if(JSON.parse(GenesisNative.status()).hasMesh)break;}catch(e){}}
    return g29Ar('abrir');}
  return _ar32.apply(this,arguments);};}

/* ---------- rotas de voz da v32 ---------- */
async function v32Route(raw,n){
  n=n||norm(raw);
  /* resposta a uma pergunta do agente */
  if(V32.askRes&&Date.now()<V32.askUntil){const f=V32.askRes;V32.askRes=null;f(String(raw));return `Certo.`;}
  /* ligações */
  if(V32_CALL_RE.test(n)){const c=v32CallRoute(raw,n);if(c)return c;}
  /* rotinas (pergunta pendente, criar, listar, apagar) */
  {const r=await v32RoutRoute(raw,n);if(r)return r;}
  /* parar a tarefa no outro app */
  if(V32.agent&&/\b(par\w*|cancel\w*) (a )?tarefa\b/.test(n)){V32.agent.stop=true;return `Parando a tarefa, ${U()}.`;}
  /* voz do dono */
  if(/\b(aprend\w*|cadastr\w*|grav\w*) (a )?minha voz\b|\b(reconhec\w*) (a )?minha voz\b/.test(n))return v32Enroll();
  if(/\b(esquec\w*|apag\w*) (a )?minha voz\b/.test(n)){try{AurenNative.voiceReset();}catch(e){}cfg.voiceId=false;saveCfg();return `Apaguei o cadastro da sua voz, ${U()}. As confirmações voltam a aceitar qualquer voz.`;}
  if(/\b(deslig\w*|desativ\w*) (o )?(reconhecimento|conferencia) (da|de) (minha )?voz\b/.test(n)){cfg.voiceId=false;saveCfg();return `Desliguei a conferência da voz, ${U()}.`;}
  if(/\b(lig\w*|ativ\w*) (o )?(reconhecimento|conferencia) (da|de) (minha )?voz\b/.test(n)){cfg.voiceId=true;saveCfg();return v32VoiceInfo().amostras>=2?`Conferência da voz ligada, ${U()}.`:`Ligada, ${U()}, mas falta cadastrar: diga “aprenda minha voz”.`;}
  /* resumo do dia */
  if(/\b(resumo do dia|meu dia|como (esta|ta) (o )?meu dia|bom dia genesis|o que tenho (pra|para) hoje)\b/.test(n))return v32Morning(false);
  /* modo conversa */
  if(/\b(vamos conversar|modo conversa|conversa continua|fique ouvindo)\b/.test(n)&&!/\b(deslig|desativ|sair|parar)\w*/.test(n)){V32.conv=true;return `Modo conversa ligado, ${U()}: pode falar sem dizer “Gênesis”. Para sair, diga “pode parar de ouvir”.`;}
  if(V32.conv&&/\b(pode parar( de ouvir)?|sair do modo conversa|chega por hoje|fim da conversa|tchau)\b/.test(n)){V32.conv=false;return `Modo conversa desligado, ${U()}.`;}
  /* memória espacial */
  if(/\b(deslig\w*|desativ\w*) (a )?memoria espacial\b/.test(n)){cfg.mem32=false;saveCfg();return `Memória espacial desligada, ${U()}. Não mando mais imagens para lembrar das coisas.`;}
  if(/\b(lig\w*|ativ\w*) (a )?memoria espacial\b/.test(n)){cfg.mem32=true;saveCfg();return `Memória espacial ligada, ${U()}.`;}
  if(/\b(esquec\w*|apag\w*) (a )?memoria espacial\b/.test(n)){V32.mem={objs:[]};try{kvPut('mem32',V32.mem);}catch(e){}return `Apaguei a memória espacial, ${U()}.`;}
  let m=n.match(/\bonde (?:(?:eu )?(?:deixei|botei|coloquei|guardei|larguei|vi)|(?:esta|estao|fica|ficam|ta|tao|foi parar)) (?:o |a |os |as |meu |minha |meus |minhas )*(.+?)\??$/);
  if(m){const o=v32MemFind(m[1].replace(/\b(agora|hoje|aqui)\b/g,'').trim());
    if(o)return `Vi ${/^(as|os)\b/.test(o.nome)?'':''}${o.nome} ${o.onde}${o.room?`, ${typeof plIn28==='function'?plIn28(o.room):'na '+o.room}`:''}, ${typeof ago28==='function'?ago28(o.t):''}.`.replace(/\s+,/g,',');}
  /* tradução ao vivo */
  if(/\b(traduc\w*|traduz\w*|traduza) ao vivo\b|\btraduz\w* (o que (eu )?(estou|to) vendo|as placas|os rotulos|em tempo real)\b/.test(n)){
    if(!hasGroq()||!navigator.onLine)return `A tradução ao vivo precisa do Groq e da internet, ${U()}.`;
    const lm=n.match(/\bpara (o |a )?(portugues|ingles|espanhol|frances|italiano|alemao|japones|chines|coreano|russo|arabe)\b/);
    const lang=lm?{portugues:'português do Brasil',ingles:'inglês',espanhol:'espanhol',frances:'francês',italiano:'italiano',alemao:'alemão',japones:'japonês',chines:'chinês',coreano:'coreano',russo:'russo',arabe:'árabe'}[lm[2]]:'português do Brasil';
    v32TrStop();V32.tr={lang,n:0,timer:0};v32TrLoop();return `Tradução ao vivo ligada para ${lang}, ${U()}. Aponte para as placas. Para parar, diga “pare a tradução”.`;}
  if(V32.tr&&/\b(par\w*|deslig\w*|cancel\w*|fech\w*) (a )?traduc\w*\b/.test(n)){v32TrStop();return `Tradução parada, ${U()}.`;}
  /* casa por gestos: registrar aparelhos (preparado) */
  m=n.match(/^(?:est[ea]|ess[ea]|aquel[ea]) (?:aqui )?(?:e|eh) (?:a |o )?((?:lampada|luz|abajur|tomada|ventilador|tv|televisao|ar condicionado|som|caixa de som|cortina|luminaria|aquecedor)[a-z ]{0,30})$/);
  if(m){if(!hasGroq()||!navigator.onLine)return `Para guardar o aparelho eu preciso ver a câmera com a internet ligada, ${U()}.`;
    const shot=hudShot(640);if(!shot)return `Ligue a câmera do HUD e aponte para o aparelho, ${U()}.`;
    let J=null;try{J=extractJson(await visionAsk(`Descreva o aparelho no centro da foto para reconhecê-lo depois.`,shot,'Responda SOMENTE com JSON {"visual":"cor, formato e onde está, em até 20 palavras"}.',100));}catch(e){}
    const db=v32HomeDb();const nome=m[1].trim();db.devs=db.devs.filter(d=>d.nome!==nome);db.devs.push({nome,visual:J&&J.visual||'',t:Date.now(),entity:''});try{kvPut('casa32',db);}catch(e){}
    return `Guardei ${nome}, ${U()}. Quando houver casa inteligente conectada, apontar para ela e fechar a mão vai ${'ligar ou desligar'}. Ainda não há controle conectado.`;}
  if(/\b(meus aparelhos|aparelhos (da casa|cadastrados))\b/.test(n)){const db=v32HomeDb();return db.devs.length?`Aparelhos guardados: ${db.devs.map(d=>d.nome).join(', ')}. ${cfg.ha32&&cfg.ha32.url?'':'Ainda sem casa inteligente conectada.'}`:`Nenhum aparelho guardado, ${U()}. Aponte a câmera e diga “esta é a lâmpada da sala”.`;}
  /* escanear o cômodo */
  if(/\b(escane\w*|mape\w*|med\w*) (a |o |este |esse |esta |essa )?(sala|comodo|quarto|cozinha|escritorio|ambiente|garagem|varanda)\b/.test(n)&&!/\bmapa do ambiente\b/.test(n)){
    if(!v32Gn())return `Escanear o cômodo precisa do app Android com ARCore, ${U()}.`;
    const nome=(n.match(/\b(sala|quarto|cozinha|escritorio|garagem|varanda)\b/)||[])[1]||'cômodo';
    V32.room={on:true,nome,t:Date.now()};try{GenesisNative.roomScan(true);}catch(e){}
    return `Vamos medir ${nome==='cômodo'?'o cômodo':'a '+nome}, ${U()}: ande devagar apontando a câmera para o chão e para cada parede. Diga “terminei” quando acabar.`;}
  if(V32.room&&V32.room.on&&/^(terminei|pronto|acabei|pode calcular|ja (deu|vi tudo))\b/.test(n)){
    let R={};try{R=JSON.parse(GenesisNative.roomResult());}catch(e){}try{GenesisNative.roomScan(false);GenesisNative.arClose();}catch(e){}
    V32.room.on=false;if(!R.ok)return `Não deu para medir, ${U()}: ${R.err||'vi pouca coisa'}. Tente de novo com mais luz, mostrando o chão e as paredes.`;
    R.nome=V32.room.nome;const rooms=kvGet('salas32')||{};rooms[R.nome]=Object.assign({t:Date.now()},R);try{kvPut('salas32',rooms);}catch(e){}V32.room.last=R;
    return v32RoomSay(R);}
  m=n.match(/\bcabe (?:um|uma|o|a)? ?([a-z ]{2,30}?) (?:de|com) (\d+(?:[.,]\d+)?|um|uma|dois|duas|tres) ?(?:metros?|m)(?: e (\d+))?/);
  if(m&&/\b(aqui|na sala|no quarto|no comodo|nessa|nesse|na cozinha)\b/.test(n)){
    const L=(v32Num(m[2])||0)+(m[3]?+m[3]/100:0);const dep=/\bsofa\b/.test(m[1])?0.9:/\bcama\b/.test(m[1])?(L>=1.8?1.4:0.9):/\bmesa\b/.test(m[1])?0.8:/\barmario|guarda roupa\b/.test(m[1])?0.6:0.5;
    let r={};try{r=JSON.parse(GenesisNative.roomFits(L,dep));}catch(e){}
    if(!r.ok)return `Primeiro preciso medir o cômodo, ${U()}: diga “escaneie a sala”.`;
    return `${r.cabe?'Cabe':'Acho que não cabe'}, ${U()}: ${r.porque}. Considerei ${String(L).replace('.',',')} metros de comprimento e ${String(dep).replace('.',',')} de profundidade.`;}
  /* objeto animado */
  if(/\b(anim\w*|faca (ele|ela|o modelo) (acenar|girar|abrir|mexer|dancar|balancar)|(faz|faca) (o modelo )?(acenar|girar|mexer))\b/.test(n)&&!/\b(gif|video|imagem|pare|parar)\b/.test(n))return v32Animate(raw);
  if(/\b(par\w*|deslig\w*) (a )?animac\w*\b/.test(n)){try{GenesisNative.stopAnim();}catch(e){}return `Animação parada, ${U()}.`;}
  /* esboço no ar */
  if(/\b(desenh\w* no ar|esboco no ar|modo (de )?esboco|vou desenhar)\b/.test(n)){if(!cfg.gestures)return `Ligue os gestos da mão para desenhar no ar, ${U()}.`;v32DrawStart();
    return `Pode desenhar, ${U()}: aponte o dedo indicador para cima e mova a mão; abra a mão para levantar a “caneta”. Diga “pronto, é uma cadeira” (ou o que for) quando terminar, ou “apague o desenho”.`;}
  if(V32.draw&&/\b(apag\w*|limp\w*) (o )?desenho\b/.test(n)){v32DrawStart();return `Desenho apagado. Pode começar de novo, ${U()}.`;}
  if(V32.draw&&/\b(cancel\w*|sair) (o )?(desenho|esboco)\b/.test(n)){v32DrawEnd();return `Esboço cancelado, ${U()}.`;}
  if(V32.draw&&/^(pronto|terminei|acabei|transform\w*)/.test(n)){const png=v32DrawPng();
    if(!png)return `Ainda não vi traço suficiente, ${U()}. Desenhe com o dedo indicador para cima.`;
    const desc=(n.match(/\b(?:e|eh|isso e|isto e) (?:um|uma) (.+)$/)||[])[1]||'';v32DrawEnd();
    if(!v32Gn())return `Transformar em 3D precisa do app Android, ${U()}.`;
    const r=GenesisNative.genSketch(png.split(',')[1],desc);
    return r==='ok'||r==='fila'?`Transformando o esboço${desc?` de ${desc}`:''} em 3D, ${U()}: primeiro uma foto realista, depois as vistas e o modelo.`:`Não consegui começar: ${r}.`;}
  /* peça de reposição */
  if(/\b(peca de reposicao|peca reposicao|faca (uma )?peca (igual|nova|para substituir)|recri\w* (essa|esta) peca|imprim\w* (outra|uma nova) (dessa|desta) peca|essa peca quebrou)\b/.test(n))return v32Spare(raw);
  /* física na mesa */
  if(/\b(solt\w*|jog\w*|deix\w* cair) (o |a )?(modelo|objeto|peca)\b|\bfaca (o modelo )?cair\b/.test(n)){if(!v32Gn())return null;const r=GenesisNative.physics('soltar');return r==='fechado'?`Primeiro ponha o modelo na mesa, ${U()}.`:`Soltando de 30 centímetros, ${U()}.`;}
  if(/\b(derrub\w*|tomb\w*|empurr\w*) (o |a )?(modelo|objeto|peca)\b/.test(n)){if(!v32Gn())return null;const r=GenesisNative.physics(/empurr/.test(n)?'empurrar':'derrubar');
    if(r==='fechado')return `Primeiro ponha o modelo na mesa, ${U()}.`;const ang=+(String(r).split(':')[1]||0);
    return ang?`${/empurr/.test(n)?'Empurrando':'Derrubando'}, ${U()}. Ele tomba sozinho se inclinar mais de ${ang} graus.`:`Pronto, ${U()}.`;}
  m=n.match(/\baguenta (\d+(?:[.,]\d+)?|um|uma|dois|duas|tres|cinco|dez) ?(quilos?|kg|gramas?|g)\b/);
  if(m&&v32Gn()){let kg=v32Num(m[1])||0;if(/^g/.test(m[2]))kg/=1000;let r={};try{r=JSON.parse(GenesisNative.physics('peso:'+kg));}catch(e){}
    if(!r||r.ok==null)return `Primeiro crie ou abra um modelo, ${U()}.`;const f=v=>String(Math.round(v*10)/10).replace('.',',');
    return `${r.ok?'Aguenta':'Pode não aguentar'}, ${U()}: na parte mais fina a peça tem uns ${f(r.areaMm2)} milímetros quadrados; ${f(kg)} quilos dão ${f(r.tensao)} megapascal, e o limite seguro do PLA é ${f(r.limite)}. É uma estimativa só de compressão, com a peça de ${Math.round(r.alturaMm)} mm; dobra e impacto não entram.`;}
  if(/\b(par\w*|reset\w*) (a )?fisica\b/.test(n)){try{GenesisNative.physics('parar');}catch(e){}return `Física parada, ${U()}.`;}
  /* agente em qualquer app: “no iFood peça…”, “pelo Instagram mande…”, “abra o Uber e peça…” */
  if(!/^(o que|como|qual|quando|por que)\b/.test(n)){
    const app=v32AppMatch(n);
    if(app){
      const onlyOpen=/^(abr\w*|inici\w*|entr\w*)\s+(o |a )?(app |aplicativo )?\S+(\s+\S+)?$/.test(n);
      const act=/\b(pec\w*|ped\w*|mand\w*|envi\w*|escrev\w*|publi\w*|post\w*|procur\w*|pesquis\w*|busq\w*|marq\w*|agend\w*|compr\w*|cur\w*|coment\w*|segu\w*|abr\w* (a|o) (conversa|chat|perfil)|toc\w*|reserv\w*|cham\w* um)\b/.test(n);
      if(!onlyOpen&&act&&!/\b(o que chegou|leia|ler)\b/.test(n))return v32Agent(String(raw).replace(/^\s*g[eê]nesis[,\s]*/i,''),app);
    }
  }
  return null;
}
if(typeof vuiRoute==='function'){const _vui32=vuiRoute;vuiRoute=async function(text,n){let r=null;try{r=await v32Route(text,n);}catch(e){console.warn('v32',e);}if(r!=null)return r;return _vui32.apply(this,arguments);};}
SKILLS.unshift({n:'v32',t:/./,run:(m,raw,n)=>v32Route(raw,n)});

/* registra os comandos para as rotinas; oferece a rotina quando percebe o padrão; resumo do dia na primeira conversa da manhã */
if(typeof handleUser==='function'){const _hu32=handleUser;handleUser=async function(text){
  /* com a voz do dono ligada, o “sim” comum não vale nos comandos sensíveis: confiro a voz depois do bip */
  try{const a=confirmAct;if(a&&a.sec&&V32_VID_CATS.has(a.cat)&&v32VidActive()&&hasGroq()&&navigator.onLine&&/^(sim|confirmo|confirma|pode|isso|claro|manda)\b/.test(norm(String(text||'')))){
    setTimeout(()=>v32VerifiedConfirm(a),300);return {text:`Preciso conferir a sua voz: depois do bip, diga “sim” de novo.`,src:'segurança: voz do dono'};}}catch(e){}
  const now=new Date();
  if(cfg.morning32!==false&&now.getHours()>=5&&now.getHours()<12&&cfg.morningDay!==now.toDateString()&&!/\bresumo do dia\b/.test(norm(String(text||'')))){
    cfg.morningDay=now.toDateString();saveCfg();setTimeout(async()=>{try{const t=await v32Morning(true);let q=0;while((busy||state!=='idle')&&q++<120)await v32Wait(250);v32SayNow(t);}catch(e){}},400);}
  const r=await _hu32.apply(this,arguments);
  try{v32RoutLog(text);if(Date.now()-V32.routT>60000){V32.routT=Date.now();const s=v32RoutSuggest();if(s){V32.routAsk=Object.assign(s,{until:Date.now()+60000});
    setTimeout(async()=>{let q=0;while((busy||state!=='idle')&&q++<80)await v32Wait(250);v32SayNow(`Percebi que você costuma dizer “${s.cmd}” por volta das ${s.hm}. Quer que eu faça isso sempre nesse horário?`);},1500);}}}catch(e){}
  return r;};}

/* ---------- configurações (grupo “Assistente” na parte essencial) ---------- */
(function(){
  if(typeof coreSettingsGroup!=='function')return;
  const grp=coreSettingsGroup('setV32','Assistente',`
   <label class="set-row"><span class="t">Conferir a voz do dono<small id="s32vid">Nas ligações, mensagens, pagamentos e modo avião só vale o “sim” dito por você. Diga “aprenda minha voz”.</small></span><input type="checkbox" class="sw" id="s32vidOn"></label>
   <label class="set-row"><span class="t">Memória espacial<small>Com a câmera do HUD, a cada 30 s (se a imagem mudou) a visão do Groq anota onde estão as coisas. As imagens vão para o Groq.</small></span><input type="checkbox" class="sw" id="s32mem"></label>
   <label class="set-row"><span class="t">Resumo do dia de manhã<small>Na primeira conversa entre 5h e 12h: data, tempo, mensagens, rotinas e a impressora</small></span><input type="checkbox" class="sw" id="s32morn"></label>
   <label class="set-row"><span class="t">Casa por gestos<small>Apontar para um aparelho guardado e fechar a mão</small></span><input type="checkbox" class="sw" id="s32hg"></label>
   <div class="set-row col"><span class="t">Home Assistant (opcional, para quando tiver casa inteligente)<small>Endereço e token de longa duração. Ficam só neste celular.</small></span>
    <input id="s32haU" placeholder="http://192.168.0.10:8123" autocomplete="off"><input id="s32haT" type="password" placeholder="token" autocomplete="off"></div>`);
  const $g=s=>grp.querySelector(s);
  CORE.onSettings.push(()=>{const vi=v32Native()?v32VoiceInfo():{};$g('#s32vidOn').checked=cfg.voiceId!==false;$g('#s32vid').textContent=vi.amostras>=2?`Voz cadastrada (${vi.amostras} amostras). Diga “esqueça minha voz” para apagar.`:'Ainda sem cadastro: diga “aprenda minha voz”.';
    $g('#s32mem').checked=cfg.mem32!==false;$g('#s32morn').checked=cfg.morning32!==false;$g('#s32hg').checked=cfg.homeGest32!==false;$g('#s32haU').value=(cfg.ha32&&cfg.ha32.url)||'';$g('#s32haT').value='';});
  CORE.onSave.push(()=>{cfg.voiceId=$g('#s32vidOn').checked;cfg.mem32=$g('#s32mem').checked;cfg.morning32=$g('#s32morn').checked;cfg.homeGest32=$g('#s32hg').checked;
    const u=$g('#s32haU').value.trim(),t=$g('#s32haT').value.trim();cfg.ha32=Object.assign({},cfg.ha32||{},{url:u});if(t)cfg.ha32.token=t;});
  if(typeof V31_KEEP!=='undefined'&&!V31_KEEP.test('Assistente')){/* v31: o grupo fica na parte essencial */}
})();
AUREN.reg('v32','Gênesis v32','Ligações por voz, voz do dono, agente nos apps, rotinas, memória espacial, tradução ao vivo, sala, animação, esboço, peça e física',()=>({s:'ok',d:V32.agent?'tarefa em andamento':V32.tr?'traduzindo':'pronto'}));
