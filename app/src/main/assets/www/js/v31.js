/* ======================================================= Gênesis v31
   • HUD limpo: o G do Gênesis no lugar do átomo; sem as dicas no círculo ciano; sem “GESTOS ATIVOS”;
     os gestos continuam funcionando, só sem o contorno da mão na tela.
   • Só voz: a resposta não aparece mais escrita. Imagens, código e arquivos só abrem quando você pede (“mostre”).
   • O modelo 3D fica na mesa dentro do HUD de sempre (a câmera do ARCore vira o fundo); sem modo separado e sem botões.
   • Geração por várias vistas com prévia da frente por voz (“ficou assim, continuo?”) e progresso falado.
   • Controle por voz das configurações do celular (Wi-Fi, Bluetooth, Não perturbe, rotação, economia, tema escuro,
     ponto de acesso, sincronização, qualquer bloco das Configurações rápidas). Só pede confirmação no que pode
     derrubar a conexão (modo avião, desligar Wi-Fi/dados, desligar a localização).
   • Configurações mais limpas: o essencial à vista, o resto em “Mais opções”. */
const V31={pend:null,cur:null,showUntil:0,touch:0,ar:false,arWant:false,cam:null,im:null,lastLabel:undefined,job:'',half:'',prev:false,said:{},pinchT:0};

/* ---------- aparência ---------- */
(function(){const st=document.createElement('style');st.textContent=`
#hchips,#hGest,#hgc,.hdiga,.v3f{display:none!important}
.sub,.hlbl{display:none!important}
body.hudar #toast{display:none!important}
html.ar31,body.ar31,body.ar31 #app{background:transparent!important}
body.ar31 #bg,body.ar31 #hudcam,body.ar31 #vrbg,body.ar31 #h3c,body.ar31 #hret{display:none!important}
body.ar31 #hudfx .dim{background:linear-gradient(rgba(0,6,16,.42),rgba(0,6,16,0) 22%,rgba(0,6,16,0) 72%,rgba(0,6,16,.42))}
#v31prev{position:fixed;left:50%;top:44%;transform:translate(-50%,-50%);width:min(64vw,38vh);aspect-ratio:1;z-index:5;border-radius:18px;
  border:1px solid rgba(127,243,255,.7);box-shadow:0 0 34px rgba(63,216,255,.4);background:#fff center/contain no-repeat;display:none;pointer-events:none}
#v31prev.on{display:block}
details.v31more,details.v31adv{margin-top:10px}
details.v31more>summary,details.v31adv>summary{cursor:pointer;padding:12px 4px;color:#7ff3ff;font-weight:600;letter-spacing:.03em}
`;document.head.appendChild(st);
  const p=document.createElement('div');p.id='v31prev';p.setAttribute('aria-hidden','true');document.body.appendChild(p);})();

/* ---------- o G do Gênesis no lugar do átomo (mesmas animações: respira, pulsa ao falar, ondas) ---------- */
function g31Draw(){
  const glow=state==='speaking'?1:state==='listening'?.85:state==='thinking'?.65:.4;const sh=LITE?0:1;
  ax.save();ax.scale(coreS,coreS);
  const h=ax.createRadialGradient(0,0,40,0,0,295);h.addColorStop(0,`rgba(63,216,255,${(.1+.22*glow).toFixed(3)})`);h.addColorStop(1,'rgba(63,216,255,0)');
  ax.globalAlpha=Math.min(1,.55+haloO);ax.fillStyle=h;ax.beginPath();ax.arc(0,0,295,0,TAU);ax.fill();ax.globalAlpha=1;
  /* anel roxo */
  ax.shadowColor='#8a4dff';ax.shadowBlur=22*glow*sh;ax.lineWidth=18;ax.strokeStyle='#8f52ff';ax.beginPath();ax.arc(0,0,262,0,TAU);ax.stroke();
  /* anel ciano fino e um arco que gira mais rápido quando ouve/pensa */
  ax.shadowColor='#3fd8ff';ax.shadowBlur=14*glow*sh;ax.lineWidth=5;ax.strokeStyle='rgba(91,230,255,.85)';ax.beginPath();ax.arc(0,0,228,0,TAU);ax.stroke();
  ax.lineWidth=10;ax.strokeStyle='#8ff6ff';ax.beginPath();ax.arc(0,0,228,swA*2,swA*2+.75);ax.stroke();
  /* o G */
  ax.shadowBlur=26*glow*sh;ax.lineCap='butt';ax.lineWidth=46;ax.strokeStyle='#5be6ff';
  ax.beginPath();ax.arc(0,0,150,-Math.PI/4,0,true);ax.stroke();
  ax.fillStyle='#5be6ff';ax.fillRect(34,-20,150,40);ax.fillRect(132,-62,40,62);
  /* ponto branco no centro */
  ax.shadowColor='#e9fdff';ax.shadowBlur=30*glow*sh;ax.fillStyle='#f4feff';ax.beginPath();ax.arc(0,0,28,0,TAU);ax.fill();
  ax.restore();ax.shadowBlur=0;
}
if(typeof drawAtom==='function'){
  drawAtom=function(){
    if(typeof SPR==='undefined'||!SPR)return;const W=atomC.width;
    ax.setTransform(1,0,0,1,0,0);ax.globalAlpha=1;ax.clearRect(0,0,W,W);ax.setTransform(AS,0,0,AS,W/2,W/2);
    ax.lineWidth=3;for(const r of ripples){ax.globalAlpha=r.o;ax.strokeStyle=r.c;ax.beginPath();ax.arc(0,0,Math.min(296,r.r*1.6),0,TAU);ax.stroke();}
    ax.globalAlpha=1;g31Draw();};
  try{sizeAtom();}catch(e){}
}

/* ---------- gestos: continuam funcionando, só sem o contorno da mão ---------- */
if(typeof gestDraw==='function'){
  gestDraw=function(P,g,prog){const c=$('#hgc');if(c&&c.width)c.getContext('2d').clearRect(0,0,c.width,c.height);if(!P)return;
    if(prog>0&&typeof G_LABEL!=='undefined'&&G_LABEL[g]&&GST.lastG!==g){GST.lastG=g;gestLab(G_LABEL[g]);}
    else if(!(prog>0)&&g!==GST.lastG&&g!=='Pinch')GST.lastG='';};
}
if(typeof g24Draw==='function')g24Draw=function(H,g,prog){gestDraw(H?H[0].P:null,g==='Pinch'||g==='Grab'||g==='Two'?'Pinch':g,prog);};

/* ---------- só voz ---------- */
function v31Say(t){if(!t)return;try{if(state==='idle'&&!busy)speak(t);else V31.queued=t;}catch(e){}}
setInterval(()=>{if(V31.queued&&state==='idle'&&!busy){const t=V31.queued;V31.queued=null;try{speak(t);}catch(e){}}},1200);
/* avisos curtos (antes apareciam escritos): falados quando o Gênesis está livre, sem repetir em 1 minuto */
if(typeof toast==='function'){const _t31=toast;toast=function(t,ms){_t31(t,ms);try{if(!HUDAR()||!t)return;const k=String(t).slice(0,80),now=Date.now();if(V31.said[k]&&now-V31.said[k]<60000)return;V31.said[k]=now;
  if(state==='idle'&&!busy)speak(String(t));}catch(e){}};}

/* conteúdo visual só abre quando você pede (“mostre”, “abra”, “veja”…) ou toca */
const V31_SHOW=/\b(mostr\w*|abr\w*|exib\w*|ver|veja|olh\w*|projet\w*|na tela|tela)\b/;
addEventListener('pointerdown',()=>{V31.touch=Date.now();},true);
function v31CanShow(){return (V31.cur&&V31.cur.show)||Date.now()<V31.showUntil||Date.now()-V31.touch<1500;}
function v31Gate(name,ret){const f=window[name];if(typeof f!=='function')return;
  window[name]=function(...a){if(v31CanShow())return f.apply(this,a);
    V31.pend={run:()=>f.apply(this,a),name};if(V31.cur)V31.cur.gated=true;else v31Say(`Está pronto, ${U()}. Diga “mostre” para ver na tela.`);return ret;};}
v31Gate('showCode',undefined);v31Gate('ivOpenItems',undefined);v31Gate('ivOpenFromList',undefined);v31Gate('ivGrid',true);
if(typeof think==='function'){const _th31=think;think=async function(text,part){
  const prev=V31.cur;V31.cur={show:V31_SHOW.test(norm(String(text||''))),gated:false};if(V31.cur.show)V31.showUntil=Date.now()+15000;
  try{const r=await _th31.apply(this,arguments);
    if(V31.cur&&V31.cur.gated&&r&&r.text&&!r.streamed){const add=` Diga “mostre” para ver na tela.`;r.text+=add;if(r.say)r.say+=add;if(r.parts)r.parts=null;}
    return r;}finally{V31.cur=prev;}};}

/* ---------- RA dentro do HUD (o motor pede __ar31want antes de ligar a câmera do ARCore) ---------- */
function v31ArClass(on){document.body.classList.toggle('ar31',on);document.documentElement.classList.toggle('ar31',on);}
window.__ar31want=()=>{
  if(V31.ar||V31.arWant)return;V31.arWant=true;v31ArClass(true);try{camPause('ar31');}catch(e){}
  setTimeout(()=>{let r='?';try{r=GenesisNative.arStart();}catch(e){r='erro: '+(e&&e.message||e);}if(r!=='ok')v31ArFail(r);},450);
};
const V31_ARERR={camera:'preciso da permissão da câmera: libere em Configurações do Android › Apps › Gênesis › Permissões',
  instalando:'o Android abriu a loja para instalar ou atualizar o “Google Play Services para RA”; instale e peça de novo',
  incompativel:'este celular não é compatível com o ARCore, então não consigo prender o modelo na mesa',
  recusado:'a instalação do “Google Play Services para RA” foi recusada','sem-arcore':'falta o “Google Play Services para RA” (ARCore) neste celular',
  'android-antigo':'o Android deste celular é antigo demais para o ARCore','sem-tela':'a tela do Gênesis ainda não estava pronta'};
function v31ArFail(r){V31.arWant=false;V31.ar=false;v31ArClass(false);try{camResume('ar31');}catch(e){}
  const why=V31_ARERR[r]||String(r||'erro').replace(/^erro:\s*/,'');v31Say(`Não consegui pôr o modelo na mesa, ${U()}: ${why}.`);}
const V31_ARST={'na-mesa':'Pronto: o modelo está na mesa.','procurando-mesa':'Aponte a câmera para a mesa e mova o celular devagar.',
  'pouca-luz':'Está escuro: acenda uma luz para eu achar a mesa.','devagar':'Mova o celular mais devagar.',
  'sem-detalhes':'Aponte para uma superfície com mais detalhes, como madeira ou tecido.','camera-ocupada':'Outro app está usando a câmera.'};
window.__ar31=ev=>{
  if(!ev)return;
  if(ev.t==='open'){if(ev.ok===false){v31ArFail(ev.err);return;}V31.ar=true;V31.arWant=false;v31ArClass(true);try{if(GST.on)gestStop();}catch(e){}return;}
  if(ev.t==='closed'){V31.ar=false;V31.arWant=false;V31.cam=null;v31ArClass(false);try{camResume('ar31');}catch(e){}return;}
  if(ev.t==='status'){const s=V31_ARST[ev.k];if(s&&!(ev.k==='procurando-mesa'&&V31.saidSearch)){if(ev.k==='procurando-mesa')V31.saidSearch=1;v31Say(s);}if(ev.k==='na-mesa')V31.saidSearch=0;}
};
/* a câmera é uma só: enquanto o ARCore usa, os gestos recebem as imagens dele */
window.__ar31cam=(b64,rot)=>{
  const im=V31.im||(V31.im=new Image());
  im.onload=()=>{try{
    const c=V31.cam||(V31.cam=document.createElement('canvas'));const sw=im.naturalWidth,sh=im.naturalHeight;const r=((rot%360)+360)%360;const side=r===90||r===270;
    const W=side?sh:sw,H=side?sw:sh;if(c.width!==W||c.height!==H){c.width=W;c.height=H;}
    const x=c.getContext('2d');x.setTransform(1,0,0,1,0,0);x.translate(W/2,H/2);x.rotate(r*Math.PI/180);x.drawImage(im,-sw/2,-sh/2);
    c.videoWidth=W;c.videoHeight=H;c.readyState=4;
    if(V31.ar&&cfg.gestures&&!GST.on&&!GST.failed)gestKick();
  }catch(e){}finally{try{GenesisNative.arFrameDone();}catch(e){}}};
  im.onerror=()=>{try{GenesisNative.arFrameDone();}catch(e){}};
  im.src='data:image/jpeg;base64,'+b64;
};
if(typeof gestSource==='function'){const _gs31=gestSource;gestSource=function(){if(V31.ar&&V31.cam&&V31.cam.videoWidth)return {v:V31.cam,mirror:false};return _gs31();};}
if(typeof hudShot==='function'){const _hs31=hudShot;hudShot=function(max=1024){if(V31.ar&&V31.cam&&V31.cam.width){const c=V31.cam,sc=Math.min(1,max/Math.max(c.width,c.height));
  const o=document.createElement('canvas');o.width=Math.round(c.width*sc);o.height=Math.round(c.height*sc);o.getContext('2d').drawImage(c,0,0,o.width,o.height);return o.toDataURL('image/jpeg',.82);}return _hs31(max);};}
/* toque na tela com o modelo na mesa: escolhe a peça (o Gênesis fala o nome) */
addEventListener('pointerup',e=>{if(!V31.ar)return;if(e.target.closest&&e.target.closest('button,input,select,textarea,a,label,.modal.open,.card,.drawer,.top'))return;
  try{GenesisNative.arTap(e.clientX*(devicePixelRatio||1),e.clientY*(devicePixelRatio||1));}catch(_){}},true);
/* pinça com a mão no ar: girar (para os lados) e tamanho (para cima/baixo) do modelo na mesa */
if(typeof gestPinch==='function'){const _gp31=gestPinch;gestPinch=function(dx,dy){if(!V31.ar)return _gp31.apply(this,arguments);const now=Date.now();if(now-V31.pinchT<120)return;V31.pinchT=now;
  try{if(Math.abs(dx)>=Math.abs(dy)){if(Math.abs(dx)>2)GenesisNative.arCmd('virar',dx*0.5);}else if(Math.abs(dy)>3)GenesisNative.arCmd(dy<0?'maior':'menor',1.04);}catch(e){}};}

/* ---------- motor: modelo novo vai para a mesa; prévia da frente; progresso falado ---------- */
function v31Progress(s){
  if(s.busy){if(V31.job!==s.title){V31.job=s.title;V31.half='';}
    if((s.progress||0)>=.5&&!V31.half&&!s.preview){V31.half=s.title;v31Say(`${s.title||'O modelo'}: metade pronta, ${U()}.`);}}
  else V31.job='';
  if(V31.lastLabel===undefined){V31.lastLabel=s.label||'';return;}
  if(s.hasMesh&&!s.busy&&s.label&&s.label!==V31.lastLabel){V31.lastLabel=s.label;if(!s.ar&&!V31.arWant&&!V31.ar){try{GenesisNative.arOpen();}catch(e){}}}
  else if(!s.hasMesh)V31.lastLabel='';
}
function v31Preview(ev){const p=$('#v31prev');p.style.backgroundImage=`url("${ev.img}")`;p.classList.add('on');V31.prev=true;
  const t=`${ev.round?'A nova frente':'A frente'} ${ev.title?`de ${ev.title} `:''}ficou assim, ${U()}. Continuo com as outras vistas? Diga “sim”, “outra” ou “cancele”.`;
  Promise.resolve(speak(t)).then(()=>{if(V31.prev&&state==='idle'){try{startListening();}catch(e){}}});}
function v31PreviewEnd(){V31.prev=false;const p=$('#v31prev');p.classList.remove('on');p.style.backgroundImage='';}
if(typeof window.__g29ev==='function'){const _ev31=window.__g29ev;window.__g29ev=ev=>{
  if(!ev)return;
  if(ev.t==='log')return; /* as linhas do motor ficam no Registro (sem texto nem fala no HUD) */
  if(ev.t==='preview'){v31Preview(ev);return;}
  if(ev.t==='preview-end'){v31PreviewEnd();return;}
  _ev31(ev);
  if(ev.s)try{v31Progress(ev.s);}catch(e){}
};}

/* ---------- configurações do celular por voz ---------- */
const V31_NOME={wifi:['Wi-Fi',0],bluetooth:['Bluetooth',0],dados:['Dados móveis',0,1],aviao:['Modo avião',0],localizacao:['Localização',1],nfc:['NFC',0],
  naoperturbe:['Não perturbe',0],rotacao:['Rotação automática',1],brilhoauto:['Brilho automático',0],economia:['Economia de bateria',1],escuro:['Tema escuro',0],
  hotspot:['Ponto de acesso',0],sincronizacao:['Sincronização automática',1]};
if(typeof SYS_NOME!=='undefined'){Object.assign(SYS_NOME,{naoperturbe:'o Não perturbe',rotacao:'a rotação automática',brilhoauto:'o brilho automático',economia:'a economia de bateria',escuro:'o tema escuro',hotspot:'o ponto de acesso',sincronizacao:'a sincronização automática'});
  for(const k in V31_NOME)SYS_NOME_C[k]=V31_NOME[k][0];}
if(typeof sysKind==='function'){const _sk31=sysKind;sysKind=function(n){
  if(/\bnao (perturbe|incomode)\b|\bmodo (foco|nao perturbe)\b/.test(n))return 'naoperturbe';
  if(/\b(rotacao( automatica)?|auto ?rotacao|girar a tela|gire a tela|tela girar|girar automaticamente)\b/.test(n))return 'rotacao';
  if(/\bbrilho (automatico|adaptavel|adaptativo)\b/.test(n))return 'brilhoauto';
  if(/\b(economia de (bateria|energia)|modo (de )?economia|economizar (a )?bateria|poupanca de bateria)\b/.test(n))return 'economia';
  if(/\b(modo|tema) (escuro|noturno|dark)\b|\bdark mode\b/.test(n))return 'escuro';
  if(/\b(ponto de acesso|hotspot|roteador( wi[ -]?fi)?|compartilh\w* (a )?(minha )?internet|ancoragem)\b/.test(n))return 'hotspot';
  if(/\bsincroniza\w*( automatica)?\b/.test(n))return 'sincronizacao';
  return _sk31(n);};}
function v31Sensitive(k,on){return (k==='aviao'&&on)||(k==='wifi'&&!on)||(k==='dados'&&!on)||(k==='localizacao'&&!on);}
function v31Est(k,on){const [nm,f,pl]=V31_NOME[k]||[k,0];const w=on?'ligad':'desligad';return pl?`${w}os`:f?`${w}a`:`${w}o`;}
function v31SysRes(k,on,r){const [nm]=V31_NOME[k]||[k];
  if(r.ok)return r.how==='ja'?`${nm} já ${V31_NOME[k]&&V31_NOME[k][2]?'estão':'está'} ${v31Est(k,on)}, ${U()}.`:`${nm} ${v31Est(k,on)}, ${U()}.`;
  if(r.need==='toque'){
    if(k==='rotacao'||k==='brilhoauto')return `Abri a tela “Alterar configurações do sistema”, ${U()}: libere o Gênesis uma vez e daqui pra frente eu faço sozinho.`;
    if(k==='naoperturbe')return `Abri o acesso ao Não perturbe, ${U()}: libere o Gênesis uma vez e daqui pra frente eu faço sozinho.`;
    return `Abri a tela de ${nm.toLowerCase()}, ${U()}: falta um toque seu. Para eu fazer sozinho, diga “configurar controle do celular”.`;}
  if(r.need==='acess')return `Para tocar nos blocos das configurações rápidas eu preciso da Acessibilidade do Gênesis, ${U()}. Diga “configurar controle do celular”.`;
  return `Não consegui ${on?'ligar':'desligar'} ${SYS_NOME[k]||nm}, ${U()}${r.err?` (${r.err==='tempo'?'o Android não respondeu':r.err})`:''}. Conferi e continua como estava.`;}
async function v31Sys(k,on){
  if(!sysNative())return `Esse controle só funciona no app Android, ${U()}.`;
  const st=sysState()||{};const cur=st[k];
  if(cur==null&&k==='nfc')return `Este celular não tem NFC, ${U()}.`;
  if(on==null)on=cur==null?true:!cur;
  if(cur===on)return v31SysRes(k,on,{ok:true,how:'ja'});
  /* o que pode derrubar a conexão continua perguntando “Posso?” (Voice Authorization) */
  if(v31Sensitive(k,on)&&typeof sysVoice==='function')return sysVoice(k,on);
  try{holoText&&holoText(`${on?'LIGANDO':'DESLIGANDO'} ${(V31_NOME[k]||[k])[0].toUpperCase()}`);}catch(e){}
  const r=await sysExec(k,on);try{sysPanelFill();}catch(e){}
  return v31SysRes(k,on,r);
}
async function v31Quick(name,on){
  if(!sysNative())return `Esse controle só funciona no app Android, ${U()}.`;
  const r=await sysExec('qs:'+name,on);
  if(r.need==='acess')return v31SysRes('qs',on,r);
  if(r.need==='achar')return `Não achei o bloco “${name}” nas configurações rápidas deste celular, ${U()}.`;
  if(!r.ok)return `Não consegui tocar em “${name}” nas configurações rápidas, ${U()}.`;
  return `Toquei em “${name}” nas configurações rápidas${r.estado===true?': agora está ligado':r.estado===false?': agora está desligado':''}, ${U()}.`;
}

/* ---------- configurações mais limpas ---------- */
const V31_KEEP=/^(Voz|Inteligência|Ativação por voz|Modelos 3D|Controle do celular|Perfil|Assistente)/;
function v31Clean(){
  const first=document.querySelector('#modal .grp');if(!first)return;const box=first.parentNode;
  let more=box.querySelector(':scope > details.v31more');
  if(!more){more=document.createElement('details');more.className='v31more';more.innerHTML='<summary>Mais opções</summary>';}
  const perfil=[...box.querySelectorAll(':scope > .grp')].find(g=>/^Perfil/.test((g.querySelector('.grp-t')||{}).textContent||''));
  for(const g of [...box.querySelectorAll(':scope > .grp')]){const t=g.querySelector('.grp-t');if(!t)continue;
    t.textContent=t.textContent.replace(/\s*\(v\d+\)\s*$/,'').replace(/^Gênesis v28$/,'Mais do Gênesis').replace(/^Modelos 3D e hologramas \(Gênesis\)$/,'Modelos 3D e hologramas');
    if(!V31_KEEP.test(t.textContent))more.appendChild(g);}
  if(perfil&&perfil.nextSibling!==more)box.insertBefore(more,perfil.nextSibling);else if(!more.parentNode)box.appendChild(more);
}
(function(){
  if(typeof coreSettingsGroup!=='function')return;
  const grp=coreSettingsGroup('setSys31','Controle do celular',`<div class="hint">Diga “ligue o Bluetooth”, “ative o Não perturbe”, “desligue a rotação automática”, “ligue a economia de bateria”, “ative o tema escuro”, “ligue o ponto de acesso” ou “ative o bloco Lanterna nas configurações rápidas”. Só pergunto antes no que pode derrubar a internet (modo avião, desligar Wi-Fi ou dados) e para desligar a localização.</div>
   <div class="set-row"><span class="t">Acessibilidade do Gênesis<small id="s31Acc">—</small></span><button type="button" class="btn sm" id="s31AccB">Configurar</button></div>
   <div class="set-row"><span class="t">Shizuku (opcional, faz direto)<small id="s31Shz">—</small></span><button type="button" class="btn sm ghost" id="s31ShzB">Configurar</button></div>`);
  const $g=s=>grp.querySelector(s);
  $g('#s31AccB').onclick=()=>{try{AurenNative.sysAccessOpen();}catch(e){toast('Só no app Android.');}};
  $g('#s31ShzB').onclick=()=>{try{AurenNative.sysShizukuAsk();}catch(e){toast('Só no app Android.');}};
  CORE.onSettings.push(()=>{const st=(typeof sysState==='function'&&sysNative()&&sysState())||{};
    $g('#s31Acc').textContent=st.acess?'● ligada: eu toco nos botões por você':'○ desligada: algumas configurações vão precisar de um toque seu';
    $g('#s31Shz').textContent=st.shizuku==='ok'?'● autorizado':st.shizuku==='noperm'?'○ instalado, falta autorizar':'○ não instalado';
    setTimeout(v31Clean,0);});
  const m=$('#modal');if(m)new MutationObserver(()=>{if(m.classList.contains('open'))v31Clean();}).observe(m,{attributes:true,attributeFilter:['class']});
})();

/* ---------- rotas de voz da v31 (vêm antes das outras) ---------- */
async function v31Route(raw,n){
  n=n||norm(raw);
  /* prévia da frente */
  if(V31.prev||(typeof G29!=='undefined'&&G29.st&&G29.st.preview)){
    if(/\b(cancel\w*|desist\w*|par[ea] tudo|esquec\w*)\b/.test(n)){try{GenesisNative.previewAnswer('cancelar');}catch(e){}v31PreviewEnd();return `Cancelado, ${U()}.`;}
    if(/\b(outra|refa\w*|de novo|nao gostei|muda\w*|troc\w*|gera outra|nao)\b/.test(n)){try{GenesisNative.previewAnswer('outra');}catch(e){}v31PreviewEnd();return `Vou gerar outra frente, ${U()}.`;}
    if(/^(sim|pode|continu\w*|segu\w*|ok|okay|isso|ficou (bom|otimo|lindo|perfeito)|gostei|manda|vai|claro|perfeito|beleza)\b/.test(n)){try{GenesisNative.previewAnswer('sim');}catch(e){}v31PreviewEnd();return `Certo, ${U()}: gerando as outras vistas.`;}
  }
  /* “mostre”: abre o que ficou guardado */
  if(V31.pend&&/^(me |pode )?(mostr\w*|exib\w*|abr\w*|ver|veja|deixa eu ver)( (isso|ela|ele|aqui|agora|pra mim|para mim|na tela|o resultado|a imagem|o arquivo|o codigo))*$/.test(n)){
    const p=V31.pend;V31.pend=null;V31.showUntil=Date.now()+8000;try{await p.run();}catch(e){}return `Pronto, ${U()}.`;}
  /* tirar o modelo da mesa */
  if((V31.ar||V31.arWant)&&/\b(fech\w*|tir\w*|guard\w*|esconda|sai\w*)\b.*\b(modelo( 3d)?|holograma|da mesa|realidade aumentada)\b/.test(n)&&!/\b(peca|caneca|vaso)\b/.test(n)&&!/\bao lado\b/.test(n)){
    try{GenesisNative.arClose();}catch(e){}return `Tirei o modelo da mesa, ${U()}.`;}
  /* qualquer bloco das configurações rápidas */
  let m=n.match(/\b(ativ\w*|lig\w*|desativ\w*|deslig\w*|toqu\w*)\b (n?[oa] |em )?bloco (d[oa] |de )?(.+?)( nas configuracoes rapidas| no painel)?$/)||n.match(/\b(ativ\w*|lig\w*|desativ\w*|deslig\w*|toqu\w* em)\b (o |a )?(.+?) nas configuracoes rapidas$/);
  if(m){const name=(m[4]||m[3]||'').trim();if(name){const off=/^(desativ|deslig)/.test(m[1]);return v31Quick(name,!off);}}
  /* configurações do celular (as novas e as de antes, com a confirmação só no que é sensível) */
  if(typeof sysKind==='function'){const k=sysKind(n);
    if(k&&V31_NOME[k]&&!/\b(o que e|como funciona|para que serve)\b/.test(n)){
      if(/\b(esta|estao) (ligad|desligad|ativ)\w*\b|\?$/.test(n)||isQuestion(n)){const st=sysState&&sysState();if(st&&st[k]!=null)return `${V31_NOME[k][0]} ${V31_NOME[k][2]?'estão':'está'} ${v31Est(k,!!st[k])}, ${U()}.`;}
      else{const on=sysWant(n);if(on!=null&&!(k==='dados'&&!/\bdados\b|\b4g\b|\b5g\b|internet movel/.test(n)))return v31Sys(k,on);}}}
  return null;
}
if(typeof vuiRoute==='function'){const _vui31=vuiRoute;vuiRoute=async function(text,n){let r=null;try{r=await v31Route(text,n);}catch(e){console.warn('v31',e);}if(r!=null)return r;return _vui31.apply(this,arguments);};}
SKILLS.unshift({n:'v31',t:/./,run:(m,raw,n)=>v31Route(raw,n)});
AUREN.reg('v31','Gênesis v31','HUD limpo, só voz, modelo na mesa no HUD, várias vistas, controle do celular',()=>({s:'ok',d:V31.ar?'modelo na mesa':'pronto'}));
