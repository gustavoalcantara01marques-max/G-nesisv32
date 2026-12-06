/* ======================================================= v25: Gênesis SYSTEM CORE + VOICE AUTHORIZATION
   Você: “Gênesis, ligue o Bluetooth.” → Gênesis confere: “O Bluetooth está desligado. Posso ativar?”
   → Você: “Confirmo.” → Gênesis executa (Shizuku direto, ou a Acessibilidade toca no botão da tela oficial)
   → Gênesis confere de verdade: “Bluetooth ativado com sucesso.”
   Se o Android exigir um toque que o Gênesis não consegue dar, ele diz isso em vez de fingir que fez.
   Painel “System Core”: Conectividade, Tela, Energia, Permissões e Desempenho num lugar só. */
/* janela padrão das telas novas da v25 */
function m25Modal(id,title,hint){
  let m=$('#'+id);
  if(!m){m=document.createElement('div');m.className='modal v22m';m.id=id;
    m.innerHTML=`<div class="card"><div class="set-h"><h2>${escAttr(title)}</h2><button type="button" class="set-x" data-x="1">×</button></div>${hint?`<div class="hint">${hint}</div>`:''}<div class="m25b"></div><div class="set-foot"><button class="btn pri" data-x="1">Fechar</button></div></div>`;
    document.body.appendChild(m);m.onclick=e=>{if(e.target===m||e.target.dataset.x)m.classList.remove('open');};}
  m.classList.add('open');return m.querySelector('.m25b');
}
if(Array.isArray(SEC_CATS)&&!SEC_CATS.find(c=>c.id==='conexoes'))SEC_CATS.push({id:'conexoes',nome:'Conexões do celular',info:'Wi-Fi, Bluetooth, dados móveis, modo avião, localização e NFC (pergunta “Posso ativar?”)',def:'confirmar'});
const SYS={wait:new Map(),seq:0,last:null};
const sysNative=()=>NATIVE&&typeof AurenNative.sysSet==='function';
const SYS_NOME={wifi:'Wi-Fi',bluetooth:'Bluetooth',dados:'os dados móveis',aviao:'o modo avião',localizacao:'a localização',nfc:'o NFC'};
const SYS_NOME_C={wifi:'Wi-Fi',bluetooth:'Bluetooth',dados:'Dados móveis',aviao:'Modo avião',localizacao:'Localização',nfc:'NFC'};
const sysFem=k=>/^(dados|localizacao)$/.test(k);
window.__sysRes=(id,j)=>{let o={};try{o=JSON.parse(j);}catch(e){}const w=SYS.wait.get(id);if(w){SYS.wait.delete(id);w(o);}};
window.__shizuku=r=>{toast(r==='ok'?'Shizuku autorizado: agora ligo Wi-Fi, Bluetooth e dados direto.':'O Shizuku não foi autorizado.',5000);try{sysPanelFill();}catch(e){}};
function sysState(){if(!sysNative())return null;try{return JSON.parse(AurenNative.sysState());}catch(e){return null;}}
function sysKind(n){
  if(/\bmodo (aviao|voo)\b|\baviao\b/.test(n))return 'aviao';
  if(/\bwi[ -]?fi\b|\bwifi\b|\bwireless\b|\brede sem fio\b/.test(n))return 'wifi';
  if(/\bbluetooth\b|\bblutu\w*\b/.test(n))return 'bluetooth';
  if(/\bdados( moveis| do celular| moveis do celular)?\b|\b4g\b|\b5g\b|\binternet movel\b/.test(n))return 'dados';
  if(/\b(localizacao|gps)\b/.test(n))return 'localizacao';
  if(/\bnfc\b/.test(n))return 'nfc';
  return null;
}
function sysWant(n){if(/\b(deslig\w*|desativ\w*|apag\w*|tir\w*|cort\w*|sai\w* do)\b/.test(n))return false;if(/\b(lig\w*|ativ\w*|acend\w*|coloc\w*|entr\w* no|habilit\w*|abr\w*)\b/.test(n))return true;return null;}
/* executa no Android e espera a conferência */
function sysExec(kind,on){
  return new Promise(res=>{const id='s'+(++SYS.seq);SYS.wait.set(id,res);
    try{AurenNative.sysSet(kind,on,id);}catch(e){SYS.wait.delete(id);res({ok:false,err:'bridge'});}
    setTimeout(()=>{if(SYS.wait.has(id)){SYS.wait.delete(id);res({ok:false,err:'tempo'});}},30000);});
}
function sysResult(kind,on,r){
  const nome=SYS_NOME_C[kind],f=sysFem(kind),feito=on?(f?'ativad':'ativad'):(f?'desativad':'desativad');const end=(kind==='dados')?'os':(f?'a':'o');
  if(r.ok&&r.how==='ja')return `${nome} já ${kind==='dados'?'estão':'está'} ${on?(kind==='dados'?'ligados':(f?'ligada':'ligado')):(kind==='dados'?'desligados':(f?'desligada':'desligado'))}, ${U()}.`;
  if(r.ok){SYS.last={kind,on,t:Date.now(),how:r.how};return `${nome} ${feito}${end} com sucesso.`;}
  if(r.need==='toque'){
    const st=sysState()||{};const tip=st.acess?'':st.shizuku==='ok'?'':` Para eu fazer sozinho na próxima vez, diga “configurar controle do celular”.`;
    return r.how==='acess'?`Abri a tela ${kind==='bluetooth'?'do Bluetooth':kind==='wifi'?'do Wi-Fi':'oficial'}, mas não consegui tocar no botão desta vez, ${U()}. Toque nele, por favor; não vou dizer que fiz sem conferir.${tip}`
      :`O Android exige um toque que eu não consigo dar sozinho, ${U()}: abri a tela ${kind==='bluetooth'?'do Bluetooth':kind==='wifi'?'do Wi-Fi':'oficial'}, toque ${kind==='bluetooth'&&on?'em Permitir':'no botão'}.${tip}`;}
  return `Não consegui ${on?'ativar':'desativar'} ${SYS_NOME[kind]}, ${U()}${r.err?` (${r.err==='tempo'?'o Android não respondeu':r.err})`:''}. Conferi e ${kind==='dados'?'eles continuam':'continua'} como ${kind==='dados'?'estavam':'estava'}.`;
}
async function sysVoice(kind,on){
  if(!sysNative())return `Esse controle só funciona no app Android, ${U()}.`;
  const st=sysState()||{};const cur=st[kind];
  if(cur==null&&kind==='nfc')return `Este celular não tem NFC, ${U()}.`;
  if(on==null)on=!cur;
  if(cur===on)return sysResult(kind,on,{ok:true,how:'ja'});
  const nome=SYS_NOME_C[kind],f=sysFem(kind)||kind==='dados';
  const estado=cur==null?'':`${nome} ${kind==='dados'?'estão':'está'} ${cur?(kind==='dados'?'ligados':(sysFem(kind)?'ligada':'ligado')):(kind==='dados'?'desligados':(sysFem(kind)?'desligada':'desligado'))}. `;
  const aviso=(kind==='aviao'&&on)||(kind==='dados'&&!on)||(kind==='wifi'&&!on)?' Sem internet, o Groq e a busca param até a conexão voltar.':'';
  const q=`${estado}Posso ${on?'ativar':'desativar'}?${aviso} Diga “confirmo” ou “não”.`;void f;
  return secGate('conexoes',`${on?'Ativar':'Desativar'} ${SYS_NOME[kind]}`,async()=>{holoText&&holoText(`${on?'ATIVANDO':'DESATIVANDO'} ${nome.toUpperCase()}`);const r=await sysExec(kind,on);try{sysPanelFill();}catch(e){}return sysResult(kind,on,r);},{q});
}
/* ---------- painel System Core ---------- */
function sysPanel(){
  const b=m25Modal('sys25','Gênesis SYSTEM CORE','Controle do celular. Por voz, o Gênesis pergunta antes (“Posso ativar?”); tocando aqui, faz direto.');
  b.innerHTML='<div id="sysBody"></div>';sysPanelFill();
  b.onclick=async e=>{const x=e.target.closest('[data-k]');if(x){x.disabled=true;const k=x.dataset.k,on=x.dataset.on==='1';const r=await sysExec(k,on);showSub(sysResult(k,on,r));sysPanelFill();return;}
    const a=e.target.closest('[data-a]');if(!a)return;const act=a.dataset.a;
    if(act==='acess')AurenNative.sysAccessOpen();else if(act==='shizuku'){const r=AurenNative.sysShizukuAsk();toast(r==='abrir'?'Abri o Shizuku: toque em “Iniciar” (Depuração sem fio) e volte.':r==='instalar'?'Instale o Shizuku (página aberta) e volte.':r==='pedido'?'Autorize o Gênesis na janela do Shizuku.':'O Shizuku já está pronto.',7000);}
    else if(act==='arquivos'){try{AurenNative.filesAllAsk();}catch(e){}}else if(act==='diag')handleUser('diagnóstico');else if(act==='motor')handleUser('como está o modelo 3d?');
    else if(act.startsWith('cmd:'))handleUser(act.slice(4));};
  return b;
}
function sysPanelFill(){
  const el=$('#sysBody');if(!el)return;const st=sysState()||{},th=sysThermal()||{},g=(typeof G29!=='undefined'&&G29.st)||{};
  const row=(k)=>{const v=st[k];const on=v===true;return `<div class="v22it"><span class="tx">${SYS_NOME_C[k]}<small>${v==null?'indisponível':on?'● ligado':'○ desligado'}</small></span>${v==null?'':`<button class="btn sm${on?' ghost':''}" data-k="${k}" data-on="${on?0:1}">${on?'Desligar':'Ligar'}</button>`}</div>`;};
  const perm=(nome,ok,txt,act)=>`<div class="v22it"><span class="tx">${nome}<small>${ok?'● '+txt[0]:'○ '+txt[1]}</small></span>${ok?'':`<button class="btn sm" data-a="${act}">Configurar</button>`}</div>`;
  const fa=(()=>{try{return AurenNative.filesAllStatus()==='ok';}catch(e){return false;}})();
  el.innerHTML=`<div class="calm">CONECTIVIDADE</div><div class="v22list">${['wifi','bluetooth','dados','aviao','localizacao','nfc'].map(row).join('')}</div>
   <div class="calm">TELA</div><div class="v22list"><div class="v22it"><span class="tx">Brilho e volume<small>“brilho 60”, “volume 40”, “lanterna”</small></span><span class="set-btns"><button class="btn sm ghost" data-a="cmd:brilho 30">30%</button><button class="btn sm ghost" data-a="cmd:brilho 70">70%</button><button class="btn sm ghost" data-a="cmd:lanterna">Lanterna</button></span></div></div>
   <div class="calm">ENERGIA</div><div class="v22list"><div class="v22it"><span class="tx">Temperatura<small>${th.temp>0?Math.round(th.temp)+' °C':'—'}${th.status>=3?' · quente: modo de combate e modelagem longa vão mais devagar':''}</small></span></div></div>
   <div class="calm">PERMISSÕES (para fazer sem você tocar)</div><div class="v22list">
    ${perm('Acessibilidade do Gênesis',st.acess,['ligada: toco nos botões por você','desligada: preciso do seu toque'],'acess')}
    ${perm('Shizuku (opcional)',st.shizuku==='ok',['autorizado: ligo direto, sem abrir telas',st.shizuku==='noperm'?'instalado, falta autorizar':'não está rodando'],'shizuku')}
    ${perm('Acesso a todos os arquivos (opcional)',fa,['ligado: organizo qualquer pasta','desligado: organizo só Downloads/Genesis'],'arquivos')}</div>
   <div class="calm">DESEMPENHO</div><div class="v22list"><div class="v22it"><span class="tx">Motor 3D Gênesis<small>${typeof G29N==='function'&&G29N()?(g.busy?`${g.title||'gerando'} ${Math.round((g.progress||0)*100)}%`:g.hasMesh?`modelo aberto: ${g.label||'sem nome'}`:'pronto · FLUX na Cloudflare + SF3D na nuvem'):'indisponível'}</small></span><button class="btn sm ghost" data-a="motor">Ver</button></div>
    <div class="v22it"><span class="tx">Diagnóstico completo<small>calibra e confere todos os módulos</small></span><button class="btn sm ghost" data-a="diag">Rodar</button></div></div>`;
}
SKILLS.unshift({n:'sys25',t:/\b(wi[ -]?fi|wifi|bluetooth|blutu\w*|dados( moveis)?|4g|5g|internet movel|modo aviao|modo voo|aviao|localizacao|gps|nfc|system core|painel do sistema|controle do celular|central do celular|acessibilidade|shizuku)\b/,run:async(m,raw,n)=>{
  if(/\b(system core|painel do sistema|controle do celular|central do celular)\b/.test(n)&&!/\bconfigur\w*\b/.test(n)){sysPanel();return `Abri o System Core, ${U()}.`;}
  if(/\b(configur\w*|ativ\w*|lig\w*|como (ligo|ativo|configuro)) (o |a )?(controle do celular|acessibilidade|shizuku)\b|\bconfigurar controle do celular\b/.test(n)){
    if(!sysNative())return `Só no app Android, ${U()}.`;
    if(/\bshizuku\b/.test(n)){const r=AurenNative.sysShizukuAsk();return r==='ok'?`O Shizuku já está autorizado, ${U()}.`:r==='pedido'?`Autorize o Gênesis na janela do Shizuku, ${U()}.`:r==='abrir'?`Abri o Shizuku, ${U()}: ligue a “Depuração sem fio” nas opções do desenvolvedor, toque em Iniciar e depois diga “configurar shizuku” de novo.`:`Abri a página do Shizuku para instalar, ${U()}.`;}
    AurenNative.sysAccessOpen();return `Abri a Acessibilidade, ${U()}: toque em “Gênesis — controle por voz” e ligue. No Xiaomi fica em “Apps baixados”. Se estiver apagado, antes vá em Configurações › Apps › Gênesis › ⋮ › “Permitir configurações restritas”.`;}
  const kind=sysKind(n);if(!kind)return null;
  if(isQuestion(n)||/\b(esta|estao) (ligad|desligad|ativ)\w*\b/.test(n)){const st=sysState();if(!st)return null;const v=st[kind];if(v==null)return `Não consigo ver ${SYS_NOME[kind]} agora, ${U()}.`;
    return `${SYS_NOME_C[kind]} ${kind==='dados'?'estão':'está'} ${v?(kind==='dados'?'ligados':(sysFem(kind)?'ligada':'ligado')):(kind==='dados'?'desligados':(sysFem(kind)?'desligada':'desligado'))}, ${U()}.`;}
  const on=sysWant(n);if(on==null)return null;
  if(kind==='dados'&&!/\bdados\b|\b4g\b|\b5g\b|internet movel/.test(n))return null;
  return sysVoice(kind,on);}});
AUREN.reg('sys25','System Core','Wi-Fi, Bluetooth, dados e modo avião por voz',()=>{if(!sysNative())return {s:'ok',d:'Só no app Android'};const st=sysState()||{};
  return {s:st.acess||st.shizuku==='ok'?'ok':'warn',d:st.shizuku==='ok'?'Shizuku autorizado: faço direto':st.acess?'Acessibilidade ligada: toco por você':'Sem Acessibilidade nem Shizuku: preciso do seu toque · diga “configurar controle do celular”'};});
