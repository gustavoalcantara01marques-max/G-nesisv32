/* ======================================================= v22: AGENT ENGINE (planejamento e execução) */
/* Pedidos com várias etapas (“procure um suporte de celular, aumente 20% e mande para o Creality”):
   o Groq monta o plano usando só comandos que o Gênesis já sabe fazer; o Gênesis executa um passo de cada vez,
   mostra o andamento num painel e para se algo falhar. Cada passo passa pela Segurança: o que pede “sim”
   pausa a tarefa até você responder. Diga “parar a tarefa” para interromper. */
const AG={on:false,steps:[],i:0,stop:false,task:'',res:[],round:0,more:false,retried:false,hideT:0};
const AG_VERBS='procure|pesquise|busque|abra|mande|envie|crie|gere|imprima|ligue|desligue|toque|coloque|aumente|diminua|salve|guarde|anote|adicione|mostre|baixe|edite|pinte|remova|avise|digite|copie|compartilhe|tire|faca|faça|transforme|leia|resuma|traduza|marque|agende|pause|feche|deixe|bloqueie|gire|apague|acenda|converta|calcule';
const AG_VERB_RE=new RegExp('(^|,\\s*|\\s+e\\s+|\\s+depois\\s+|\\s+entao\\s+|\\s+em seguida\\s+)('+AG_VERBS+')\\b','g');
const AG_SPLIT_RE=new RegExp('\\s*(?:,\\s*(?:e\\s+)?|\\s+e\\s+depois\\s+|\\s+depois\\s+|\\s+e\\s+(?:entao\\s+)?|\\s+em seguida\\s+)(?=(?:'+AG_VERBS+')\\b)','i');
const AG_FAIL=/\b(nao consegui|nao encontrei|nao achei|nao foi possivel|deu erro|falhou|falha interna|preciso da chave|sem conexao|sem internet|nao respondeu|nao entendi|nao estou conectad\w*|ainda nao estou|primeiro (abra|gere|conecte)|nao reconhece|recusou|nao aceitou|expirou)\b/;
/* resumo falado: a primeira frase de cada passo */
const agShort=t=>{t=String(t||'').trim();const m=t.match(/^.{12,160}?[.!?](?=\s|$)/);return (m?m[0]:t.slice(0,160)).trim();};
const AG_CAPS=[
 'procure <modelo> no Thingiverse | no MakerWorld | no Creality Cloud  (mostra resultados e abre o melhor no modo edição)',
 'abra o 2  (escolhe um resultado da lista que está na tela)',
 'crie um modelo 3D de <descrição com medidas>',
 'aumente o modelo em 20% | deixe o modelo com 80 mm de altura | gire o modelo 90 graus | pinte o modelo de azul',
 'envie para o Creality Cloud  (manda o modelo da tela para fatiar)',
 'mande o modelo para o PC | abra <programa> no PC | abra <site> no PC | o que tem na tela do PC? | avise no PC <texto>',
 'como está a impressão? | pause a impressão | mostre a câmera da impressora',
 'abra a peça que fizemos ontem | lembre que <fato>',
 'gere uma imagem de <descrição>',
 'modo de combate | começar o round | replay | traduza isso (texto da câmera) | o que tem na minha frente? | conectar relógio | qual meu batimento?',
 'crie um PDF sobre <tema> | crie um programa que <faz algo>',
 'qual a previsão do tempo em <cidade>? | <qualquer pergunta>',
 'me lembre de <coisa> às <hora> | adicione <item> na lista de compras | anote <texto>',
 'ligue a luz da sala | desligue a TV | ative a cena <nome>',
 'toque <música> | abra o app <nome> | ligue para <contato>',
 'o que chegou no WhatsApp?',
 'crie um projeto de <máquina/mecanismo>  (Blueprint: planeja conjuntos e monta em lotes) | continue o projeto | vista explodida | mostrar o movimento | verifique interferências',
 'engrenagem de 20 dentes módulo 2 | parafuso M8 de 30 mm | porca M8 | eixo de 8 por 100 | dobradiça  (peças mecânicas com medidas, também sem internet)',
 'prepare para imprimir  (deita a peça, divide se não couber na K1 Max e salva o 3MF) | exportar em STL | arredonde as quinas com 2 mm (CAD exato) | exportar STEP',
 'ligue o Bluetooth | desligue o Wi-Fi | ative os dados móveis | ligue o modo avião  (pergunta “Posso ativar?” e confere)',
 'o que é isso e como funciona?  (câmera) | como conserto?  (reparo guiado) | próximo passo',
 'mapear o ambiente | salvar o mapa | o que está se movendo? | modo espacial',
 'organize meus arquivos | adicione a tarefa <texto> | quais são minhas tarefas?',
 'no <qualquer app instalado> <objetivo>  (v32: abre o app e usa a tela; ex.: no iFood peça uma pizza | no Instagram mande “oi” para a Ana) | ligue para <contato> pelo WhatsApp'
].map(x=>'- '+x).join('\n');

function agWants(text,n){
  if(/\b(modo agente|execute (a|essa|esta) tarefa|faca (tudo isso|essa tarefa|esta tarefa)|planeje e (faca|execute))\b/.test(n)||/^tarefa\s*:/.test(n))return true;
  if(n.split(' ').length<5)return false;
  if(/^(me )?lembr|^anot|^escrev|^traduz|^(o que|oque|qual|quais|como|por que|porque|quando|onde|quem)\b/.test(n))return false;
  if(/^(crie|gere|faca|escreva|desenhe) (um|uma) (pdf|documento|texto|codigo|programa|app|aplicativo|site|jogo|script|planilha|imagem|foto|desenho)\b/.test(n)&&!/\b(e depois|depois disso|em seguida|e mande|e envie|e abra|e imprima)\b/.test(n))return false;
  if(splitSeq(text).length>1)return true;
  return (n.match(AG_VERB_RE)||[]).length>=2;
}
function agSplit(text){return String(text).split(AG_SPLIT_RE).map(s=>s.trim().replace(/^(e|depois|entao)\s+/i,'')).filter(s=>s.length>2);}

/* ---------- painel do andamento ---------- */
function agUI(done){
  let p=$('#agp');if(!p){p=document.createElement('div');p.id='agp';p.className='v22p';p.hidden=true;document.body.appendChild(p);
    p.addEventListener('click',e=>{if(e.target.closest('button[data-a="x"]'))p.hidden=true;});}
  clearTimeout(AG.hideT);
  if(!AG.steps.length){p.hidden=true;return;}
  const ic={wait:['·',''],run:['▶','run'],ok:['✓','ok'],bad:['✕','bad'],ask:['?','ask'],no:['✕','bad'],skip:['–','']};
  p.innerHTML=`<h4>TAREFA · ${AG.steps.filter(s=>s.st==='ok').length}/${AG.steps.length}<button data-a="x" title="Fechar">×</button></h4>`+
    AG.steps.map((s,i)=>{const [c,k]=ic[s.st]||ic.wait;return `<div class="row"><span class="ic ${k}">${c}</span><span class="tx">${i+1}. ${typeof AG_ESP!=='undefined'&&s.ag&&AG_ESP[s.ag]?`<b style="color:#7ff3ff">${AG_ESP[s.ag]}</b> · `:''}${escAttr(s.cmd)}${s.res&&s.st!=='run'?`<small>${escAttr(String(s.res).slice(0,140))}</small>`:''}</span></div>`;}).join('')+
    `<div class="foot">${done?'Concluída.':AG.steps.some(s=>s.st==='ask')?'Esperando o seu “sim” ou “não”.':'Diga “parar a tarefa” para interromper.'}</div>`;
  p.hidden=false;if(done)AG.hideT=setTimeout(()=>{if(!AG.on)p.hidden=true;},14000);
}

/* ---------- plano (Groq) ---------- */
async function agPlan(task,done){
  const sys=`Você é o planejador do Gênesis, assistente de voz num celular Android (com câmera, modelo 3D na tela, impressora K1 Max, casa inteligente e um PC na rede).
Transforme o pedido do usuário numa lista de passos curtos. Cada passo é UM comando que o Gênesis já entende, escrito em português do Brasil como o usuário falaria.
Comandos que o Gênesis entende (exemplos):
${AG_CAPS}
Regras:
- No máximo 8 passos. Não invente funções fora dessa lista; perguntas e conversa viram um passo com a própria pergunta.
- Mantenha nomes, números, medidas e sites exatamente como o usuário disse.
- Se um passo depende do resultado de outro (ex.: decidir pelo clima), devolva só os passos até ele e "continuar": true.
- Se o pedido for um comando único, devolva um passo só.
Cada passo tem um especialista: "3d", "arquivos", "celular", "visao", "pc", "casa", "impressora", "memoria" ou "geral".
Responda apenas com JSON: {"passos":[{"cmd":"...","agente":"3d"}],"continuar":false}`;
  const u=done.length?`Pedido: ${task}\nJá foi feito:\n${done.map((d,i)=>`${i+1}. ${d.cmd} → ${String(d.res).slice(0,220)}`).join('\n')}\nQuais são os próximos passos? Se terminou, devolva "passos": [].`:`Pedido: ${task}`;
  const t=await groqCall([{role:'system',content:sys},{role:'user',content:u}],{json:true,max:450,temp:.2,ms:30000,cancelable:true});
  let j={};try{j=JSON.parse(t);}catch(e){const mm=String(t).match(/\{[\s\S]*\}/);if(mm){try{j=JSON.parse(mm[0]);}catch(_){}}}
  const PP=(Array.isArray(j.passos)?j.passos:Array.isArray(j.steps)?j.steps:[]).map(x=>({c:String(typeof x==='string'?x:(x&&(x.cmd||x.comando||x.passo))||'').trim(),a:x&&typeof x==='object'?String(x.agente||x.agent||'geral').toLowerCase():'geral'})).filter(p=>p.c).slice(0,8);
  return {passos:PP.map(p=>p.c),agentes:PP.map(p=>p.a),continuar:!!j.continuar};
}

/* ---------- execução ---------- */
async function agRun(task){
  let plan=null;
  holoText&&holoText('PLANEJANDO A TAREFA');
  try{plan=await agPlan(task,[]);}catch(e){console.warn('agente',e);plan=null;}
  if(!plan||!plan.passos.length||(plan.passos.length===1&&!plan.continuar))return null;  /* comando simples: caminho normal */
  AG.on=true;AG.stop=false;AG.task=task;AG.res=[];AG.i=0;AG.round=0;AG.retried=false;AG.more=plan.continuar;
  AG.steps=plan.passos.map((c,i)=>({cmd:c,ag:(plan.agentes||[])[i]||'geral',st:'wait',res:''}));agUI();
  if(secLevel('tarefas')==='confirmar'){
    const list=AG.steps.map((s,i)=>`${i+1}, ${s.cmd}`).join('; ');
    const q=await secGate('tarefas',`Tarefa: ${task}`,()=>agExec(false),{q:`Vou fazer ${AG.steps.length} passos: ${list}. Posso começar? Diga “sim” ou “não”.`,ms:60000,onNo:()=>{agAbort();return `Certo, ${U()}, não comecei a tarefa.`;}});
    return {text:q,src:'agente'};
  }
  return agExec(true);
}
function agAbort(){AG.on=false;AG.waiting=false;AG.steps.forEach(s=>{if(s.st==='wait'||s.st==='ask'||s.st==='run')s.st='skip';});agUI(true);}
async function agExec(intro){
  if(intro){const t=`Certo, ${U()}. Vou fazer em ${AG.steps.length} passos.`;showSub(t);speak(t);}
  for(;;){
    while(AG.i<AG.steps.length){
      /* algo novo foi dito enquanto a tarefa rodava: “parar a tarefa” para; outro pedido também assume */
      if(pendingMsg&&!AG.stop){const pn=norm(pendingMsg);if(/\b(par\w*|cancel\w*|interromp\w*|chega)\b/.test(pn)&&pn.split(' ').length<=5)pendingMsg=null;AG.stop=true;}
      if(AG.stop){agAbort();return {text:`Tarefa interrompida no passo ${AG.i+1}, ${U()}.`,src:'agente'};}
      const st=AG.steps[AG.i];st.st='run';agUI();showSub(`Passo ${AG.i+1} de ${AG.steps.length}: ${st.cmd}`);
      holoText&&holoText(`PASSO ${AG.i+1} DE ${AG.steps.length}`);
      const before=confirmAct;let r=null;
      try{r=await coreSilent(()=>AG.inner(st.cmd));}catch(e){r={text:'Falha interna: '+(e&&e.message||e)};}
      const txt=String(r&&r.text||'').trim();
      /* passo que pede o seu “sim”: a tarefa espera a resposta */
      if(confirmAct&&confirmAct!==before&&confirmAct.sec){
        st.st='ask';st.res=txt;agUI();const a=confirmAct,f0=a.f,idx=AG.i;
        a.until=Date.now()+60000;AG.waiting=true;
        a.f=async()=>{AG.waiting=false;const x=await f0();const xt=String(x&&x.text||x||'').trim();st.st=xt&&AG_FAIL.test(norm(xt))?'bad':'ok';st.res=xt;AG.res.push({cmd:st.cmd,res:xt});AG.i=idx+1;agUI();
          if(st.st==='bad'){agAbort();return {text:`Parei no passo ${idx+1}: ${xt}`,src:'agente'};}
          const more=await agExec(false);return more&&more.text?more:{text:xt,src:'agente'};};
        a.onNo=()=>{AG.waiting=false;st.st='no';agAbort();return `Certo, ${U()}. Não fiz o passo ${idx+1} e parei a tarefa.`;};
        return {text:`Passo ${AG.i+1}: ${txt}`,src:'agente'};
      }
      const fail=!txt||AG_FAIL.test(norm(txt));
      st.res=txt||'Sem resposta.';st.st=fail?'bad':'ok';AG.res.push({cmd:st.cmd,res:st.res});agUI();
      if(fail){
        /* uma segunda chance: o planejador vê o erro e tenta outro caminho */
        if(!AG.retried&&hasGroq()&&navigator.onLine){AG.retried=true;let p=null;try{p=await agPlan(AG.task,AG.res);}catch(e){}
          if(p&&p.passos.length&&p.passos[0]!==st.cmd){AG.steps.splice(AG.i+1,AG.steps.length,...p.passos.map((c,i)=>({cmd:c,ag:(p.agentes||[])[i]||'geral',st:'wait',res:''})));AG.more=p.continuar;AG.i++;agUI();continue;}}
        agAbort();return {text:`Parei no passo ${AG.i+1}, ${U()}: ${txt||'não consegui fazer.'}`,src:'agente'};
      }
      AG.i++;
    }
    /* o plano depende de resultados: pede os próximos passos */
    if(AG.more&&AG.round<3&&hasGroq()&&navigator.onLine){AG.round++;let p=null;try{p=await agPlan(AG.task,AG.res);}catch(e){}
      AG.more=!!(p&&p.continuar);if(p&&p.passos.length){AG.steps.push(...p.passos.map((c,i)=>({cmd:c,ag:(p.agentes||[])[i]||'geral',st:'wait',res:''})));agUI();continue;}}
    break;
  }
  AG.on=false;agUI(true);
  const parts=AG.res.map(r=>agShort(r.res)).filter(Boolean);
  let t=parts.length?`Tarefa concluída, ${U()}. ${parts.join(' ')}`:`Tarefa concluída, ${U()}.`;
  if(t.length>700)t=t.slice(0,680).replace(/\s+\S*$/,'')+'…';
  return {text:t,src:'agente'};
}

/* ---------- entra antes do cérebro normal ---------- */
AG.inner=think;
think=async function(text,onPartial){
  const n=norm(text);
  /* tarefa parada esperando um “sim” que não veio: libera para a próxima */
  if(AG.on&&AG.waiting&&!(confirmAct&&confirmAct.sec&&Date.now()<confirmAct.until)){AG.waiting=false;agAbort();}
  if(!AG.on&&agWants(text,n)){
    if(hasGroq()&&navigator.onLine){let r=null;try{r=await agRun(text);}catch(e){console.warn('agente',e);AG.on=false;}if(r)return r;}
    else{/* sem a IA: um comando de cada vez, na ordem em que foram ditos */
      const parts=agSplit(text);
      if(parts.length>1&&parts.length<=5){AG.on=true;AG.steps=parts.map(c=>({cmd:c,st:'wait',res:''}));AG.res=[];AG.i=0;AG.stop=false;AG.more=false;AG.retried=true;AG.task=text;agUI();
        try{return await agExec(false);}finally{if(!(confirmAct&&confirmAct.sec))AG.on=false;}}
    }
  }
  return AG.inner(text,onPartial);
};
SKILLS.unshift({n:'tarefa-parar',t:/^(par\w*|cancel\w*|interromp\w*) (a |essa |esta )?tarefa\b/,run:()=>{
  if(confirmAct&&confirmAct.sec&&AG.steps.some(s=>s.st==='ask')){confirmAct=null;agAbort();return `Tarefa interrompida, ${U()}.`;}
  return AG.on?(AG.stop=true,`Parando a tarefa, ${U()}.`):`Não há tarefa em andamento, ${U()}.`;}});
const _vuiRouteAg=vuiRoute;
vuiRoute=async function(raw,n){const p=$('#agp');if(p&&!p.hidden&&!AG.on&&CLOSE_RE.test(n)){p.hidden=true;return '';}return _vuiRouteAg(raw,n);};
AUREN.reg('agente','Agent Engine','Planejamento e execução',()=>hasGroq()?{s:'ok',d:AG.on?`executando: passo ${AG.i+1} de ${AG.steps.length}`:'Pronto para tarefas de vários passos'}:{s:'warn',d:'Sem a IA: executa os passos na ordem dita, sem planejar'});
