/* ======================================================= v24: RELÓGIO INTELIGENTE (Bluetooth, frequência cardíaca) */
/* Conecta a relógios, pulseiras e cintas que transmitem a frequência cardíaca pelo padrão Bluetooth
   (serviço “Heart Rate”): Xiaomi/Redmi/Amazfit (ligue “Transmitir frequência cardíaca” / “Compartilhar FC”
   no relógio), Garmin (“Transmitir FC”), Polar, Coros, cintas peitorais. Relógios que não transmitem nesse
   padrão (Apple Watch, muitos Galaxy Watch sem app) não aparecem.
   • Interface normal: só o essencial (❤ batimentos e a bateria do relógio).
   • Modo de combate: batimentos grandes, zona (1 a 5), gráfico do último minuto, variabilidade (VFC),
     média e máximo do round, recuperação no descanso e calorias estimadas. */
if(!cfg.watch||typeof cfg.watch!=='object')cfg.watch={addr:'',name:'',auto:true,hud:true};
const WATCH={st:'off',hr:0,bat:-1,rr:[],hist:[],hrv:0,last:0,found:[],finding:null,err:'',kcal:0,kT:0,roundStart:0,roundEnd:null,recSaid:false,
  zone(){const mx=cbHrMax();const p=this.hr/mx;return !this.hr?0:p<.6?1:p<.7?2:p<.8?3:p<.9?4:5;}};
const wNative=()=>NATIVE&&typeof AurenNative.watchScan==='function';
function cbHrMax(){const a=cfg.cb&&cfg.cb.idade;return a>0?Math.round(208-.7*a):190;}
window.__watchFound=j=>{let L=[];try{L=JSON.parse(j);}catch(e){}WATCH.found=Array.isArray(L)?L:[];if(WATCH.finding){const f=WATCH.finding;WATCH.finding=null;f(WATCH.found);}};
window.__watchState=j=>{let o={};try{o=JSON.parse(j);}catch(e){}const was=WATCH.st;WATCH.st=o.state||WATCH.st;WATCH.err=o.err||'';if(o.name)cfg.watch.name=o.name;
  if(WATCH.st==='on'&&was!=='on'){toast(`Relógio conectado: ${cfg.watch.name||'relógio'}`,4000);}
  if(WATCH.st==='off'&&was==='on')toast('Relógio desconectado. Tento de novo quando ele voltar.',5000);wHud();};
window.__watchHr=j=>{let o={};try{o=JSON.parse(j);}catch(e){return;}const now=Date.now();if(!(o.hr>20&&o.hr<250))return;
  WATCH.hr=o.hr;WATCH.last=now;WATCH.st='on';WATCH.hist.push({t:now,hr:o.hr});while(WATCH.hist.length&&now-WATCH.hist[0].t>3600e3)WATCH.hist.shift();
  if(Array.isArray(o.rr)&&o.rr.length){for(const r of o.rr)if(r>250&&r<2000)WATCH.rr.push(r);if(WATCH.rr.length>60)WATCH.rr=WATCH.rr.slice(-60);
    if(WATCH.rr.length>=8){const L=WATCH.rr.slice(-30);let s=0;for(let i=1;i<L.length;i++)s+=(L[i]-L[i-1])**2;WATCH.hrv=Math.round(Math.sqrt(s/(L.length-1)));}}
  /* calorias estimadas (Keytel), só com idade e peso informados */
  const c=cfg.cb||{};if(c.idade>0&&c.peso>0&&WATCH.kT){const min=(now-WATCH.kT)/60000;if(min<.2){const m=c.sexo==='f';const k=m?(-20.4022+.4472*o.hr-.1263*c.peso+.074*c.idade)/4.184:(-55.0969+.6309*o.hr+.1988*c.peso+.2017*c.idade)/4.184;WATCH.kcal+=Math.max(0,k*min);}}WATCH.kT=now;
  wHud();};
window.__watchBat=v=>{WATCH.bat=+v;wHud();};
function wScan(){
  if(!wNative())return Promise.resolve([]);if(WATCH.finding)return new Promise(r=>{const f=WATCH.finding;WATCH.finding=L=>{f(L);r(L);};});
  return new Promise(res=>{WATCH.finding=res;try{AurenNative.watchScan(10000);}catch(e){WATCH.finding=null;res([]);}setTimeout(()=>{if(WATCH.finding===res){WATCH.finding=null;res(WATCH.found);}},13000);});
}
function wConnect(addr,name){if(!wNative()||!addr)return false;cfg.watch.addr=addr;if(name)cfg.watch.name=name;saveCfg();WATCH.st='conectando';try{AurenNative.watchConnect(addr);}catch(e){return false;}return true;}
function wDisconnect(){try{AurenNative.watchDisconnect();}catch(e){}WATCH.st='off';WATCH.hr=0;wHud();}
async function wConnectVoice(){
  if(!wNative())return `O relógio só conecta no app Android, ${U()}.`;
  holoText&&holoText('PROCURANDO O RELÓGIO');
  const L=await wScan();
  if(!L.length)return `Não encontrei nenhum relógio transmitindo batimentos, ${U()}. No relógio, ligue “Transmitir frequência cardíaca” (Xiaomi e Amazfit: em Exercício ou Configurações; Garmin: Transmitir FC) e diga “conectar relógio” de novo.`;
  const p=L.find(x=>x.addr===cfg.watch.addr)||L.sort((a,b)=>(b.rssi||-99)-(a.rssi||-99))[0];wConnect(p.addr,p.name);
  return `Conectando ao ${p.name||'relógio'}${L.length>1?` (achei ${L.length})`:''}, ${U()}.`;
}
/* chip no HUD normal: só o essencial */
function wHud(){
  let e=$('#hWatch');if(!e){const r=document.querySelector('#hudfx .hinfo.r');if(!r)return;e=document.createElement('div');e.id='hWatch';r.appendChild(e);}
  const on=cfg.watch.hud!==false&&WATCH.st==='on'&&Date.now()-WATCH.last<15000;e.hidden=!on;if(!on)return;
  const z=WATCH.zone();e.textContent=`❤ ${WATCH.hr}${z>=4?' ▲':''}${WATCH.bat>=0?` · ⌚ ${WATCH.bat}%`:''}`;e.style.color=z>=5?'#ff6b6b':z>=4?'#ffd166':'';
}
setInterval(wHud,5000);
/* também no HUD do modo óculos (linha extra) */
if(typeof vrHudDraw==='function'){const _vh=vrHudDraw;vrHudDraw=function(Wc,Hc){const r=_vh(Wc,Hc);
  if((typeof CB==='undefined'||!CB.on)&&!VRL.align&&WATCH.st==='on'&&Date.now()-WATCH.last<15000&&cfg.watch.hud!==false){const c=VRL.hc,y=c.getContext('2d'),W=c.width,H=c.height;
    const key=VRL.hudKey+'|w'+WATCH.hr;if(r||VRL.wk!==key){VRL.wk=key;y.clearRect(W*.3,H*.885,W*.4,H*.05);y.textAlign='center';y.fillStyle=WATCH.zone()>=5?'#ff6b6b':'#ffb3c3';y.font=Math.round(H*.035)+'px Inter,sans-serif';y.fillText(`❤ ${WATCH.hr}`,W/2,H*.92);return true;}}
  return r;};}
/* reconecta sozinho ao relógio salvo */
setTimeout(()=>{if(wNative()&&cfg.watch.addr&&cfg.watch.auto!==false)try{AurenNative.watchConnect(cfg.watch.addr);}catch(e){}},4000);

SKILLS.unshift({n:'relogio',t:/\b(relogio|smartwatch|pulseira|cinta|batimentos?|frequencia cardiaca|coracao|bpm)\b/,run:async(m,raw,n)=>{
  if(/\b(conect\w*|pare\w*|lig\w*|procur\w*|achar|encontr\w*)\b/.test(n)&&/\b(relogio|smartwatch|pulseira|cinta)\b/.test(n))return wConnectVoice();
  if(/\b(desconect\w*|deslig\w*|esquec\w*)\b/.test(n)&&/\b(relogio|smartwatch|pulseira|cinta)\b/.test(n)){wDisconnect();if(/esquec/.test(n)){cfg.watch.addr='';saveCfg();}return `Relógio desconectado, ${U()}.`;}
  if(/\b(batimento|batimentos|frequencia cardiaca|bpm|como (esta|vai) (o )?meu coracao|meu coracao (esta|ta) (a|em))\b/.test(n)){
    if(WATCH.st!=='on'||Date.now()-WATCH.last>15000)return cfg.watch.addr?`O relógio não está mandando os batimentos agora, ${U()}. Confira se a transmissão de frequência cardíaca está ligada nele.`:`Ainda não conectei a um relógio, ${U()}. Diga “conectar relógio”.`;
    const H=WATCH.hist.filter(h=>Date.now()-h.t<600000).map(h=>h.hr);const z=WATCH.zone();
    return `Seu coração está a ${WATCH.hr} batimentos por minuto, zona ${z} de 5${H.length>5?`. Nos últimos 10 minutos: mínimo ${Math.min(...H)}, máximo ${Math.max(...H)}`:''}${WATCH.hrv?`. Variabilidade ${WATCH.hrv} milissegundos`:''}${WATCH.bat>=0?`. Bateria do relógio: ${WATCH.bat}%`:''}.`;}
  if(/\bbateria\b/.test(n)&&/\b(relogio|pulseira)\b/.test(n))return WATCH.bat>=0?`A bateria do relógio está em ${WATCH.bat}%.`:`O relógio não informou a bateria, ${U()}.`;
  return null;}});
coreSettingsGroup('setWatch','Relógio inteligente (v24)',`<div class="hint">Relógios e cintas que transmitem a frequência cardíaca pelo Bluetooth. No relógio, ligue “Transmitir frequência cardíaca”. Diga “conectar relógio”.</div>
  <div class="set-row"><span class="t">Relógio<small id="wStat"></small></span><span class="set-btns"><button type="button" class="btn sm" id="wFind">Procurar</button><button type="button" class="btn sm ghost" id="wOff">Desconectar</button></span></div>
  <div class="v22list" id="wList"></div>
  <label class="set-row"><span class="t">Mostrar ❤ no HUD<small>Na interface normal aparece só o essencial; no modo de combate, tudo</small></span><input type="checkbox" class="sw" id="wHudOn"></label>`);
function wStat(){const s=$('#wStat');if(s)s.textContent=WATCH.st==='on'?`● ${cfg.watch.name||'conectado'} · ❤ ${WATCH.hr||'--'}${WATCH.bat>=0?` · bateria ${WATCH.bat}%`:''}`:cfg.watch.addr?`○ ${cfg.watch.name||cfg.watch.addr} (${WATCH.st==='conectando'?'conectando…':'desconectado'})`:'Nenhum relógio';}
CORE.onSettings.push(()=>{wStat();$('#wHudOn').checked=cfg.watch.hud!==false;$('#wList').innerHTML='';});
CORE.onSave.push(()=>{cfg.watch.hud=$('#wHudOn').checked;});
$('#wFind').onclick=async()=>{$('#wStat').textContent='Procurando (10 s)…';const L=await wScan();wStat();
  $('#wList').innerHTML=L.length?L.map(d=>`<div class="v22it"><span class="tx">${escAttr(d.name||'Sem nome')}<small>${escAttr(d.addr)} · sinal ${d.rssi}</small></span><button class="btn sm" data-w="${escAttr(d.addr)}" data-n="${escAttr(d.name||'')}">Conectar</button></div>`).join(''):'<div class="hint">Nenhum relógio transmitindo batimentos.</div>';};
$('#wList').onclick=e=>{const b=e.target.closest('button[data-w]');if(!b)return;wConnect(b.dataset.w,b.dataset.n);$('#wStat').textContent='Conectando…';setTimeout(wStat,4000);};
$('#wOff').onclick=()=>{wDisconnect();wStat();};
AUREN.reg('relogio','Relógio','Batimentos pelo Bluetooth',()=>!wNative()?{s:'ok',d:'Só no app Android'}:WATCH.st==='on'?{s:'ok',d:`${cfg.watch.name||'Conectado'} · ❤ ${WATCH.hr}`}:cfg.watch.addr?{s:'warn',d:`${cfg.watch.name||'Relógio'} sem sinal`}:{s:'ok',d:'Nenhum relógio · diga “conectar relógio”'});
