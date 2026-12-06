/* ======================================================= v22: SECURITY ENGINE (permissões e segurança) */
/* Só dois níveis, como combinado:
   • livre: o Gênesis faz na hora;
   • confirmar: o Gênesis diz o que vai fazer e só faz depois de você dizer “sim” (por voz; o joinha não vale).
   O que seria “bloqueado” também vira confirmação por voz. Tudo fica num histórico de ações. */
const SEC_CATS=[
 {id:'apagar',nome:'Apagar coisas',info:'histórico, memórias, notas, listas e lembretes',def:'confirmar'},
 {id:'impressora',nome:'Impressora 3D',info:'cancelar ou parar a impressão',def:'confirmar'},
 {id:'casa-seguranca',nome:'Casa: segurança',info:'fechaduras, portão, garagem, alarme e “desligar tudo”',def:'confirmar'},
 {id:'casa',nome:'Casa: aparelhos',info:'luzes, tomadas, TV, ar-condicionado',def:'livre'},
 {id:'pc-energia',nome:'PC: energia',info:'desligar, reiniciar ou suspender o computador',def:'confirmar'},
 {id:'pc-digitar',nome:'PC: digitar e copiar',info:'digitar texto e mexer na área de transferência',def:'confirmar'},
 {id:'pc-arquivos',nome:'PC: arquivos',info:'enviar e receber arquivos',def:'livre'},
 {id:'pc-controle',nome:'PC: controle',info:'abrir programas e sites, música, volume, bloquear, ver a tela',def:'livre'},
 {id:'ligacoes',nome:'Ligações',info:'abrir o discador para alguém',def:'livre'},
 {id:'celular',nome:'Celular',info:'Wi-Fi, Bluetooth, modo avião, brilho, volume',def:'livre'},
 {id:'tarefas',nome:'Tarefas de vários passos',info:'ouvir o plano e confirmar antes de começar',def:'livre'}
];
const SEC={pass:false,ask:null,listen:false,log:[]};
try{SEC.log=JSON.parse(localStorage.getItem('auren_seclog')||'[]');if(!Array.isArray(SEC.log))SEC.log=[];}catch(e){SEC.log=[];}
if(!cfg.sec||typeof cfg.sec!=='object')cfg.sec={};
/* qualquer valor antigo ou estranho (ex.: "bloqueado") vira confirmação por voz */
function secLevel(cat){const v=cfg.sec[cat];if(v==='livre')return 'livre';if(v)return 'confirmar';const c=SEC_CATS.find(x=>x.id===cat);return c?c.def:'confirmar';}
function secLog(cat,desc,res){
  SEC.log.push({t:Date.now(),cat,desc:String(desc||'').slice(0,160),res});if(SEC.log.length>300)SEC.log=SEC.log.slice(-300);
  try{localStorage.setItem('auren_seclog',JSON.stringify(SEC.log));}catch(e){}
  try{secPanelRefresh();}catch(e){}
}
function secListenAfter(){SEC.listen=true;}
/* porteiro: faz na hora (livre) ou pede o “sim” por voz (confirmar) */
async function secGate(cat,desc,fn,o={}){
  if(SEC.pass||secLevel(cat)==='livre'){const r=await fn();secLog(cat,desc,SEC.pass?'confirmado':'livre');return r;}
  const act={until:Date.now()+(o.ms||40000),sec:true,cat,desc:String(desc||''),t0:Date.now(),onNo:o.onNo||null,
    f:async()=>{SEC.pass=true;let r;try{r=await fn();}finally{SEC.pass=false;}secLog(cat,desc,'confirmado');return r==null?`Feito, ${U()}.`:r;}};
  confirmAct=act;SEC.ask=act;secListenAfter();
  return o.q||`${cap(String(desc).replace(/[.!?]+$/,''))}. Confirma? Diga “sim” ou “não”.`;
}

/* ---------- habilidades que mexem em coisas sensíveis ---------- */
const SEC_RULES=[
 {skills:['historico-apagar'],cat:'apagar',self:()=>true},
 {skills:['notas-del','lista-limpar','lembretes-cancelar','esquecer','esquecer-kb'],cat:'apagar'},
 {skills:['memoria'],cat:'apagar',test:n=>/\besquec\w*\b/.test(n)},
 {skills:['impressora'],cat:'impressora',test:n=>/\b(pare|parar|cancel\w*|interromp\w*|abort\w*)\b/.test(n)&&!/\b(pausa\w*|pause)\b/.test(n),self:()=>true},
 {skills:['casa'],cat:n=>/\b(fechadura|tranc\w*|destranc\w*|portao|garagem|alarme|tudo|todas as luzes e|todos os aparelhos)\b/.test(n)?'casa-seguranca':'casa',
   test:n=>!isQuestion(n),self:n=>/\b(deslig\w*|apag\w*) (tudo|todas as luzes|todas as lampadas|as luzes da casa)\b/.test(n)},
 {skills:['cel-ligar'],cat:'ligacoes'},
 {skills:['celular'],cat:'celular',test:n=>!isQuestion(n)}
];
function secWrap(s){
  if(s.__sec)return;const rule=SEC_RULES.find(r=>r.skills.includes(s.n));if(!rule)return;s.__sec=true;const orig=s.run;
  s.run=async function(m,raw,n){
    if(SEC.pass||(rule.test&&!rule.test(n)))return orig(m,raw,n);
    const cat=typeof rule.cat==='function'?rule.cat(n):rule.cat,lvl=secLevel(cat);
    if(rule.self&&rule.self(n)){
      /* a habilidade já pergunta “Confirma? Diga sim”: o pedido dela passa a valer só por voz e vai para o histórico */
      const before=confirmAct;const r=await orig(m,raw,n);
      if(confirmAct&&confirmAct!==before&&!confirmAct.sec){
        const a=confirmAct,f0=a.f;a.sec=true;a.cat=cat;a.desc=String(typeof r==='string'?r:raw).replace(/\s*Confirma\?.*$/,'').slice(0,140);
        a.f=async()=>{SEC.pass=true;let x;try{x=await f0();}finally{SEC.pass=false;}secLog(cat,a.desc,'confirmado');return x;};
        if(lvl==='livre'){confirmAct=null;return a.f();}
        SEC.ask=a;secListenAfter();
        return String(r||'').replace(/Diga sim\.?$/,'Diga “sim” ou “não”.');
      }
      if(r!=null)secLog(cat,raw,'livre');return r;
    }
    if(lvl==='livre'){const r=await orig(m,raw,n);if(r!=null)secLog(cat,raw,'livre');return r;}
    return secGate(cat,raw.trim(),async()=>{const r=await orig(m,raw,n);return r==null?`Não havia nada para fazer, ${U()}.`:r;});
  };
}
function secWrapAll(){for(const s of SKILLS)secWrap(s);}
secWrapAll();

/* ---------- respostas “sim” / “não” (antes de qualquer outro comando) ---------- */
const SEC_YES=/^(sim|isso|isso mesmo|confirmo|confirma|confirmado|confirmar|pode|pode sim|pode fazer|pode mandar|pode ir|pode seguir|pode continuar|pode apagar|pode desligar|pode cancelar|claro|claro que sim|com certeza|tenho certeza|manda|manda ver|faca|faz|ok|okay|beleza|positivo|afirmativo|autorizo|autorizado)( (sim|genesis|por favor|pode|confirmo))*[\s!.,]*$/;
const SEC_NO=/^(nao|nao quero|nao pode|nao faca|negativo|cancela|cancele|cancelar|deixa|deixa pra la|esquece|para|pare|melhor nao|nao precisa|nada)( (obrigado|genesis|por favor|nao))*[\s!.,]*$/;
const _thinkSec=think;
think=async function(text,onPartial){
  secWrapAll();
  const a=confirmAct;
  if(a&&a.sec){const n=norm(text);const no=SEC_NO.test(n),yes=!no&&secYes(n);
    if(Date.now()>a.until){if(yes||no){confirmAct=null;secLog(a.cat,a.desc,'expirou');return {text:`Esse pedido expirou, ${U()}. Peça de novo se ainda quiser.`,src:'segurança'};}}
    else if(yes){confirmAct=null;SEC.ask=null;const r=await a.f();return r&&typeof r==='object'?r:{text:String(r||`Feito, ${U()}.`),src:'segurança: confirmado'};}
    else if(no){confirmAct=null;SEC.ask=null;secLog(a.cat,a.desc,'cancelado');let t='';if(a.onNo){try{t=a.onNo()||'';}catch(e){}}return {text:t||`Certo, ${U()}, não fiz nada.`,src:'segurança: cancelado'};}
  }
  return _thinkSec(text,onPartial);
};
/* v26: “sim” mais solto enquanto há uma pergunta de confirmação no ar: “eu confirmo”, “sim, pode ativar”,
   “pode ligar”, “ativa” e o que o reconhecimento de voz costuma ouvir errado (“com firmo”, “conformo”). */
const SEC_YES2=/^(eu )?(sim|confirmo|confirma|confirmado|confirmou|com firmo|conformo|pode|ok|okay|claro|isso|beleza|ativa|ative|ativar|liga|ligue|ligar|desliga|desligue|desligar|desativa|desative|desativar|autorizo|positivo)\b/;
function secYes(n){n=String(n||'').replace(/^(genesis|jenesis|genesys)\s+/,'').trim();if(SEC_YES.test(n))return true;
  return SEC_YES2.test(n)&&!/\bnao\b/.test(n)&&n.split(/\s+/).length<=6;}
/* depois de perguntar, abre o microfone sozinho para ouvir a resposta.
   v26: antes desistia se a voz do Gênesis ainda estivesse falando a pergunta (o caso de “Posso ativar?”);
   agora espera a fala terminar, dá um bipe curto e ouve. Se você não responder, tenta mais uma vez. */
function secListenWhenQuiet(a){
  clearInterval(SEC.lt);if(!a)return;a.tries=a.tries||0;let quietSince=0;
  SEC.lt=setInterval(()=>{
    if(confirmAct!==a||Date.now()>a.until||a.tries>=2){clearInterval(SEC.lt);return;}
    if(typeof BG!=='undefined'&&BG.on&&typeof appHidden!=='undefined'&&appHidden){clearInterval(SEC.lt);return;}
    if(document.hidden||(typeof lastErr!=='undefined'&&/not-allowed|service-not-allowed/.test(lastErr))){clearInterval(SEC.lt);return;}
    const talking=listening||busy||state==='speaking'||state==='thinking'||state==='listening'||(typeof Speaker!=='undefined'&&(Speaker.playing||Speaker.q.length));
    if(talking){quietSince=0;return;}
    if(!quietSince){quietSince=Date.now();return;}
    if(Date.now()-quietSince<(a.tries?600:250))return;
    if(Date.now()-(SEC.autoT||0)<2500)return;
    a.tries++;quietSince=0;SEC.autoT=Date.now();
    try{if(typeof beep==='function')beep(1);}catch(e){}
    setTimeout(()=>{if(confirmAct===a&&!listening&&!busy)startListening();},220);
  },120);
}
const _handleUserSec=handleUser;
handleUser=async function(text){
  const before=confirmAct;
  const r=await _handleUserSec(text);
  const a=confirmAct;
  if((SEC.listen||(a&&a!==before))&&a&&Date.now()<a.until){SEC.listen=false;secListenWhenQuiet(a);}
  else SEC.listen=false;
  return r;
};

/* ---------- histórico de ações ---------- */
const SEC_RES={livre:'feito',confirmado:'confirmado por voz',cancelado:'cancelado',expirou:'expirou sem resposta'};
function secCatName(id){const c=SEC_CATS.find(x=>x.id===id);return c?c.nome:id;}
function secPanel(open=true){
  let p=$('#secp');if(!p){p=document.createElement('div');p.id='secp';p.className='v22p';p.hidden=true;document.body.appendChild(p);
    p.addEventListener('click',e=>{const b=e.target.closest('button[data-a]');if(!b)return;if(b.dataset.a==='x')p.hidden=true;
      else if(b.dataset.a==='clr'){if(p.dataset.clr==='1'){SEC.log=[];secLog('seguranca','histórico de ações limpo','livre');SEC.log=SEC.log.slice(-1);p.dataset.clr='';secPanelRefresh();}else{p.dataset.clr='1';b.textContent='Toque de novo para limpar';}}});}
  if(open){p.hidden=false;secPanelRefresh();}
  return p;
}
function secPanelRefresh(){const p=$('#secp');if(!p||p.hidden)return;
  const L=SEC.log.slice(-40).reverse();
  p.innerHTML=`<h4>HISTÓRICO DE AÇÕES<button data-a="x" title="Fechar">×</button></h4>`+(L.length?L.map(x=>`<div class="row"><span class="ic ${x.res==='cancelado'||x.res==='expirou'?'bad':x.res==='confirmado'?'ask':'ok'}">${x.res==='cancelado'||x.res==='expirou'?'✕':x.res==='confirmado'?'🔒':'✓'}</span><span class="tx">${escAttr(x.desc)}<small>${escAttr(secCatName(x.cat))} · ${SEC_RES[x.res]||x.res} · ${new Date(x.t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</small></span></div>`).join(''):'<div class="row"><span class="tx">Nenhuma ação registrada ainda.</span></div>')+
  `<div class="foot"><button class="btn sm ghost" data-a="clr">Limpar histórico</button> · Diga “fechar”</div>`;}

/* ---------- comandos de voz ---------- */
const SEC_KEYS=[['apagar',/\b(apag\w*|exclu\w*|delet\w*|limp\w*)\b/],['impressora',/\b(impressora|impressao|k1)\b/],['casa-seguranca',/\b(fechadura|portao|garagem|alarme|seguranca da casa)\b/],['casa',/\b(casa|luz|luzes|tomada|aparelhos)\b/],
  ['pc-energia',/\b(deslig\w*|reinici\w*|suspend\w*) (o )?(pc|computador)\b/],['pc-digitar',/\b(digit\w*|area de transferencia|copiar)\b/],['pc-arquivos',/\b(arquivos?) (do|no|para o) (pc|computador)\b/],['pc-controle',/\b(pc|computador)\b/],
  ['ligacoes',/\b(ligac\w*|ligar|discador)\b/],['celular',/\b(celular|wi ?fi|bluetooth|modo aviao)\b/],['tarefas',/\b(tarefas?|plano|agente)\b/]];
function secCatFrom(n){for(const [id,re] of SEC_KEYS)if(re.test(n))return id;return null;}
SKILLS.unshift(
 {n:'seguranca',t:/\b(historico|registro) (de|das) (acoes|seguranca)\b|\bo que voce (fez|executou)( hoje| agora| ate agora)?\??$|\b(seguranca|confirmac\w*)\b|^(deix\w*|libe\w*) .+ (livre|livres|liberad\w*|sem confirmac\w*)$/,run:(m,raw,n)=>{
    /* mudar o nível de um tipo de ação */
    let g=n.match(/\b(?:pec\w*|exij\w*|pergunt\w*|quero) (?:confirmac\w*|confirmar|que (?:voce )?confirme)\b(?: (?:para|pra|ao|antes de|nas?|nos?|em))? (.+)$/);
    if(g){const c=secCatFrom(g[1]);if(!c)return `Não entendi para qual tipo de ação, ${U()}. Por exemplo: “peça confirmação para a casa”.`;cfg.sec[c]='confirmar';saveCfg();secLog('seguranca',`${secCatName(c)}: pedir confirmação`,'livre');return `Combinado, ${U()}: ${secCatName(c).toLowerCase()} agora pede o seu “sim”.`;}
    g=n.match(/\b(?:deix\w*|libe\w*|tir\w* a confirmac\w* d\w*|nao pec\w* confirmac\w* (?:para|pra|n\w*)) (.+?)(?: (?:livre|livres|liberad\w*|sem confirmac\w*))?$/);
    if(g&&/\b(livre|livres|liberad\w*|sem confirmac\w*|libe\w*|tir\w* a confirmac\w*|nao pec\w*)\b/.test(n)){const c=secCatFrom(g[1]);if(!c)return null;
      return secGate('seguranca-config',`Deixar ${secCatName(c).toLowerCase()} sem confirmação`,()=>{cfg.sec[c]='livre';saveCfg();return `Pronto, ${U()}: ${secCatName(c).toLowerCase()} agora é livre.`;},{q:`Deixar ${secCatName(c).toLowerCase()} sem confirmação muda a sua segurança. Confirma? Diga “sim” ou “não”.`});}
    if(/\b(historico|registro|o que voce (fez|executou))\b/.test(n)){secPanel(true);const L=SEC.log.filter(x=>Date.now()-x.t<24*3600e3);
      if(!L.length)return `Nenhuma ação registrada nas últimas 24 horas, ${U()}.`;
      const conf=L.filter(x=>x.res==='confirmado').length,canc=L.filter(x=>x.res==='cancelado').length;
      return `Nas últimas 24 horas: ${L.length} ${L.length===1?'ação':'ações'}${conf?`, ${conf} confirmadas por voz`:''}${canc?`, ${canc} canceladas`:''}. As últimas: ${L.slice(-3).reverse().map(x=>x.desc.replace(/[.!?]+$/,'')).join('; ')}.`;}
    if(/\b(como (esta|funciona)|quais|o que pede|o que precisa)\b/.test(n)&&/\b(seguranca|confirmac\w*)\b/.test(n)){const c=SEC_CATS.filter(x=>secLevel(x.id)==='confirmar').map(x=>x.nome.toLowerCase());
      return c.length?`Peço o seu “sim” antes de: ${c.join('; ')}. O resto eu faço direto.`:`Nada pede confirmação agora, ${U()}.`;}
    return null;}}
);
/* janela do histórico: "fechar" */
const _vuiRouteSec=vuiRoute;
vuiRoute=async function(raw,n){const p=$('#secp');if(p&&!p.hidden&&CLOSE_RE.test(n)){p.hidden=true;return '';}return _vuiRouteSec(raw,n);};
const _backSec=window.__back;
window.__back=()=>{const p=$('#secp');if(p&&!p.hidden){p.hidden=true;return true;}return _backSec();};

/* ---------- configurações ---------- */
coreSettingsGroup('setSec','Segurança (v22)',`<div class="hint">Dois níveis: <b>Livre</b> (faz na hora) ou <b>Pedir “sim” por voz</b>. O Gênesis diz o que vai fazer e espera você falar “sim” ou “não”.</div>`+
  SEC_CATS.map(c=>`<div class="set-row"><span class="t">${escAttr(c.nome)}<small>${escAttr(c.info)}</small></span><select data-sec="${c.id}"><option value="livre">Livre</option><option value="confirmar">Pedir “sim” por voz</option></select></div>`).join('')+
  `<div class="set-row"><span class="t">Histórico de ações<small id="secInfo"></small></span><button type="button" class="btn sm" id="secSee">Ver</button></div>`);
CORE.onSettings.push(()=>{document.querySelectorAll('select[data-sec]').forEach(s=>{s.value=secLevel(s.dataset.sec);});
  const L=SEC.log.filter(x=>Date.now()-x.t<7*864e5);$('#secInfo').textContent=L.length?`${L.length} ações nos últimos 7 dias`:'Nenhuma ação registrada ainda';});
CORE.onSave.push(()=>{document.querySelectorAll('select[data-sec]').forEach(s=>{cfg.sec[s.dataset.sec]=s.value==='livre'?'livre':'confirmar';});});
$('#secSee').onclick=()=>{$('#modal').classList.remove('open');secPanel(true);};
AUREN.reg('seguranca','Security Engine','Permissões e segurança',()=>{const c=SEC_CATS.filter(x=>secLevel(x.id)==='confirmar').length;return {s:'ok',d:`${c} tipos de ação pedem “sim” · ${SEC.log.length} no histórico`};});
