/* ======================================================= v22: Gênesis CORE (centro de comando e gerenciamento) */
/* O Gênesis agora é organizado em módulos, como no diagrama:
   Core (decide o que fazer) · IA (Groq) · Agente (tarefas de vários passos) · Memória · Segurança ·
   Voz · Visão · Interface holográfica · Automação · Dispositivos (Android, PC e óculos).
   Cada módulo diz como está; o diagnóstico fala por módulo. Os módulos novos da v22 são arquivos
   separados (pasta js/); o código das versões anteriores continua no index.html. */
const AUREN={v:29,mods:[],
  reg(id,nome,papel,st){const i=this.mods.findIndex(m=>m.id===id);const o={id,nome,papel,st};if(i>=0)this.mods[i]=o;else this.mods.push(o);},
  status(){return this.mods.map(m=>{let r;try{r=m.st()||{s:'ok',d:''};}catch(e){r={s:'warn',d:'sem informação'};}return {id:m.id,nome:m.nome,papel:m.papel,s:r.s,d:r.d||''};});}
};
const CORE={running:false,onSettings:[],onSave:[],css:''};

/* ---------- estilo dos painéis novos ---------- */
function coreCSS(css){const s=document.createElement('style');s.textContent=css;document.head.appendChild(s);}
coreCSS(`
.v22p{position:fixed;z-index:60;right:10px;top:calc(env(safe-area-inset-top,0px) + 58px);width:min(330px,calc(100vw - 20px));max-height:62vh;overflow:auto;
  background:rgba(4,16,30,.92);border:1px solid rgba(110,240,255,.45);border-radius:14px;padding:10px 12px;color:#dff8ff;font:13px/1.4 Inter,system-ui,sans-serif;
  box-shadow:0 0 24px rgba(60,200,255,.18);backdrop-filter:blur(6px)}
.v22p[hidden]{display:none!important}
.v22p h4{margin:0 0 6px;font:600 11px/1.3 Orbitron,Inter,sans-serif;letter-spacing:.12em;color:#7ff3ff;display:flex;justify-content:space-between;align-items:center;gap:8px}
.v22p h4 button{background:none;border:0;color:#9fe;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}
.v22p .row{display:flex;gap:8px;align-items:flex-start;padding:5px 0;border-top:1px solid rgba(110,240,255,.12)}
.v22p .row:first-of-type{border-top:0}
.v22p .ic{width:18px;flex:0 0 18px;text-align:center;font-weight:700}
.v22p .tx{flex:1;min-width:0;word-wrap:break-word}
.v22p small{display:block;opacity:.7;font-size:11px}
.v22p .ok{color:#8dffb8}.v22p .bad{color:#ff8a8a}.v22p .run{color:#ffe08a}.v22p .ask{color:#ffb86b}
.v22p .foot{margin-top:6px;font-size:11px;opacity:.75}
.v22m .card{max-width:560px}
.v22list{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.v22it{display:flex;gap:8px;align-items:flex-start;background:rgba(255,255,255,.05);border-radius:10px;padding:8px 10px}
.v22it .tx{flex:1;min-width:0;word-wrap:break-word}
.v22it small{display:block;opacity:.65;font-size:11px;margin-top:2px}
.v22it button{flex:0 0 auto}
.v22tabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
.v22tabs button{background:rgba(255,255,255,.05);color:#dff8ff;border:1px solid rgba(110,240,255,.3);border-radius:10px;padding:6px 12px;font:500 13px/1.2 Inter,system-ui,sans-serif;cursor:pointer}
.v22tabs button.on{background:#0e86c9;border-color:#0e86c9;color:#fff}
.calm{font:600 9.5px/1.2 Orbitron,Inter,sans-serif;letter-spacing:.14em;color:#7ff3ff;opacity:.8;margin:8px 0 2px;padding-top:4px;border-top:1px solid rgba(110,240,255,.15)}
.modrow{display:flex;gap:8px;align-items:flex-start;padding:4px 0}
.modrow b{width:14px;flex:0 0 14px}
.modrow.ok b{color:#5fe39a}.modrow.warn b{color:#ffd166}.modrow.bad b{color:#ff6b6b}
`);

/* ---------- falar baixo: o Agente e o PC usam o cérebro do Gênesis sem ele falar cada passo ---------- */
let SPK_MUTE=0;
(function(){const b=Speaker.begin,p=Speaker.push,c=Speaker.close;
  Speaker.begin=function(){if(SPK_MUTE)return Promise.resolve();return b.apply(this,arguments);};
  Speaker.push=function(){if(SPK_MUTE)return;return p.apply(this,arguments);};
  Speaker.close=function(){if(SPK_MUTE)return;return c.apply(this,arguments);};})();
async function coreSilent(fn){SPK_MUTE++;try{return await fn();}finally{SPK_MUTE=Math.max(0,SPK_MUTE-1);}}

/* ---------- pedido vindo de fora da voz (ex.: digitado no PC): espera a vez e responde em texto ---------- */
async function coreRun(text,o={}){
  for(let i=0;i<480&&(busy||CORE.running);i++)await pause(250);
  CORE.running=true;busy=true;let r=null;
  try{addMsg('user',text,o.from?'via '+o.from:undefined);if(!o.silent){showSub(text,'you');setState('thinking');}
    r=await (o.silent?coreSilent(()=>think(text)):think(text));}
  catch(e){console.warn('core',e);r={text:`Perdão, ${U()}, tive uma falha interna.`,src:'erro'};}
  finally{busy=false;CORE.running=false;if(state==='thinking')setState('idle');}
  const t=String(r&&r.text||'').trim();
  if(t){lastReply=t;addMsg('assistant',t,(r.src||'')+(o.from?' · '+o.from:''));if(!o.silent)showSub(t);}
  if(pendingMsg){const q=pendingMsg;pendingMsg=null;setTimeout(()=>handleUserQueued(q),50);}
  return t;
}

/* ---------- configurações: cada módulo acrescenta o seu grupo ---------- */
function coreSettingsGroup(id,title,html){
  if(document.getElementById(id))return document.getElementById(id);
  const grp=document.createElement('div');grp.className='grp';grp.id=id;grp.innerHTML=`<div class="grp-t">${title}</div>`+html;
  const perfil=[...document.querySelectorAll('#modal .grp')].find(g=>/Perfil/.test((g.querySelector('.grp-t')||{}).textContent||''));
  if(perfil)perfil.parentNode.insertBefore(grp,perfil);else{const f=document.querySelector('#modal .set-foot');f&&f.parentNode.insertBefore(grp,f);}
  return grp;
}
const _openSettingsCore=openSettings;
openSettings=function(){_openSettingsCore();for(const f of CORE.onSettings){try{f();}catch(e){console.warn('config',e);}}};
$('#btnSet').onclick=openSettings;
$('#saveSet').addEventListener('click',()=>{for(const f of CORE.onSave){try{f();}catch(e){console.warn('salvar',e);}}saveCfg();});

/* ---------- módulos e estado de cada um ---------- */
AUREN.reg('core','Core','Comando e decisões',()=>({s:'ok',d:`${SKILLS.length} habilidades · ${typeof AG!=='undefined'?'agente ligado':'sem agente'}`}));
AUREN.reg('ia','AI Engine (Groq)','Pensar e conversar',()=>!cfg.groqKey?{s:'warn',d:'Sem a chave do Groq'}:!navigator.onLine?{s:'warn',d:'Sem internet'}:{s:'ok',d:'Groq · '+String(cfg.groqModel||'').replace(/^.*\//,'')});
AUREN.reg('voz','Voice Engine','Ouvir e falar',()=>{let tts=false;try{tts=NATIVE&&AurenNative.ttsAvailable();}catch(e){}let wi={};try{wi=JSON.parse(AurenNative.wakeInfo());}catch(e){}
  if(NATIVE&&wi.mic===false)return {s:'bad',d:'Microfone bloqueado'};return {s:'ok',d:(tts?'Voz neural':'Voz do sistema')+(cfg.wake?' · palavra Gênesis '+(wi.running===false?'parada':'ativa'):'')};});
AUREN.reg('visao','Vision Engine','Câmera e gestos',()=>{if(!HUDAR())return {s:'ok',d:'Interface clássica (sem câmera)'};
  return HUD.stream?{s:'ok',d:'Câmera ligada'+(cfg.gestures?(GST.rec?' · gestos prontos':GST.err?' · gestos: '+GST.err:' · gestos carregando'):' · gestos desligados')}:{s:'warn',d:HUD.err?'Câmera: '+HUD.err:'Câmera parada'};});
AUREN.reg('automacao','Automação','Casa, impressora e Creality',()=>{const p=[];const nd=(cfg.home&&cfg.home.devs||[]).length;if(nd||cfg.home&&cfg.home.ha&&cfg.home.ha.url)p.push('casa: '+(nd||'Home Assistant'));
  if(typeof K1S!=='undefined'&&k1Cfg().host)p.push('K1 '+(K1S.link?'conectada':'sem resposta'));return {s:'ok',d:p.join(' · ')||'Nada configurado ainda'};});

/* ---------- comando de voz: "como estão os módulos?" ---------- */
function coreModText(){const L=AUREN.status();const bad=L.filter(m=>m.s!=='ok');
  let t=`${L.length} módulos: ${L.filter(m=>m.s==='ok').length} prontos.`;
  if(bad.length)t+=' Atenção: '+bad.map(m=>`${m.nome.replace(/ Engine| \(Groq\)/,'')}, ${m.d.toLowerCase()}`).join('; ')+'.';else t+=' Todos funcionando.';
  return t;}
function coreModShow(){const w=$('#calw');if(!w)return;w.hidden=false;
  w.innerHTML=`<div class="calh">MÓDULOS DO Gênesis v${AUREN.v}</div>`+AUREN.status().map(m=>`<div class="cali ${m.s}"><b>${m.s==='ok'?'✓':m.s==='warn'?'!':'✕'}</b><span>${escAttr(m.nome)}</span><small>${escAttr(m.papel+(m.d?' · '+m.d:''))}</small></div>`).join('')+`<div class="calf">Diga “fechar”</div>`;
  clearTimeout(coreModShow.t);coreModShow.t=setTimeout(()=>{if(!CAL.on)calClose();},40000);}
SKILLS.unshift({n:'modulos',t:/\b(modulos|modulo)\b/,run:(m,raw,n)=>{
  if(!/\b(como (estao|esta|vai|vao)|status|estado|quais|mostr\w*|list\w*|ver|veja|diagnostic\w*|tudo bem|funcionando)\b/.test(n))return null;
  coreModShow();return coreModText();}});

/* ---------- configurações: lista dos módulos ---------- */
coreSettingsGroup('setMods','Módulos do Gênesis (v27)',`<div class="hint">Core, IA, Agente, Memória, Segurança, Voz, Visão, Holograma, Automação e Dispositivos. Diga “como estão os módulos?”.</div><div id="modList"></div>`);
CORE.onSettings.push(()=>{$('#modList').innerHTML=AUREN.status().map(m=>`<div class="modrow ${m.s}"><b>${m.s==='ok'?'●':m.s==='warn'?'●':'●'}</b><span><b style="width:auto;color:inherit">${escAttr(m.nome)}</b> · ${escAttr(m.papel)}<small style="display:block;opacity:.7">${escAttr(m.d)}</small></span></div>`).join('');});
