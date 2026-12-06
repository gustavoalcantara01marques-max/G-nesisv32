/* ======================================================= v28: BASE (roteador, câmera sob demanda, foto e vídeo, sensores,
   pessoas, catálogo de funções, configurações por voz, interrupção por voz e interface)
   • Catálogo de funções: montado na 1ª abertura (e depois de cada atualização) e guardado NO CELULAR. A cada pedido o
     Gênesis compara ali mesmo, sem gastar o Groq. Só diz "não tenho essa função" quando o pedido não está no catálogo.
   • Câmera sob demanda: liga só com o app aberto, faz o que foi pedido e desliga. Fotos e vídeos são descartados
     depois da resposta (só ficam salvos se você pedir "salve a foto" / "salve o vídeo").
   • Sensores pela ponte Java (só lê na hora do pedido): bússola, nível, luz, proximidade, pressão, passos, movimento.
   • Sua fala interrompe a fala do Gênesis (o Android compara o nível do microfone com o nível da voz que está tocando).
   • Configurações só por voz ("abrir configurações do Gênesis"); quando a frase é ambígua, ele pergunta. */
const V28={ask:null,lt:0,watch:null,cap:null,bargeT:0,ld:{}};
/* ---------- módulos sob demanda ---------- */
async function need28(name){const F={ov:['js/ov28.js']}[name]||[];
  for(const s of F){if(V28.ld[s])continue;V28.ld[s]=new Promise((res,rej)=>{const e=document.createElement('script');e.src=s;e.onload=res;e.onerror=()=>{delete V28.ld[s];rej(new Error('não carregou '+s));};document.head.appendChild(e);});}
  await Promise.all(F.map(s=>V28.ld[s]));}
/* ---------- padrões da v28 (uma vez, ao atualizar) ---------- */
(function v28Defaults(){
  cfg.cb=cfg.cb||{};
  if(!cfg.v28m){Object.assign(cfg.cb,{voz:false,vib:false,analise:true,pontos:false,maos:false,pessoas:true,alertaObj:true,nativo:true});
    if(cfg.barge==null)cfg.barge='normal';if(cfg.amb==null)cfg.amb=true;if(cfg.setGesture==null)cfg.setGesture=true;cfg.v28m=1;try{saveCfg();}catch(e){}}
  for(const [k,v] of Object.entries({analise:true,pontos:false,maos:false,pessoas:true,alertaObj:true,nativo:true}))if(cfg.cb[k]==null)cfg.cb[k]=v;
})();
/* ---------- interface: sem o botão ⚙, sem o átomo de baixo no VR e no combate ---------- */
coreCSS(`#btnSet{display:none!important}
body.vr .atomwrap,body.combat .atomwrap,body.cb-in .atomwrap,body.vr-in .atomwrap,body.spa .atomwrap,body.vr #holo,body.combat #holo{display:none!important;visibility:hidden!important;pointer-events:none!important}
body.vr #wave,body.combat #wave,body.vr #status,body.combat #status{display:none!important}
.grp.v28hl{outline:2px solid rgba(127,243,255,.8);box-shadow:0 0 18px rgba(63,216,255,.45);transition:outline .3s}
#rec28{position:fixed;top:calc(env(safe-area-inset-top) + 14px);left:50%;transform:translateX(-50%);z-index:80;background:rgba(40,0,0,.78);border:1px solid #ff5470;color:#ffd7de;font:600 14px Inter,sans-serif;padding:6px 14px;border-radius:20px;display:flex;gap:8px;align-items:center;pointer-events:none}
#rec28 i{width:10px;height:10px;border-radius:50%;background:#ff3355;box-shadow:0 0 10px #ff3355;animation:rec28 1s infinite}
@keyframes rec28{50%{opacity:.25}}
#flash28{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:90;transition:opacity .35s}`);
try{const b=document.getElementById('btnSet');if(b)b.hidden=true;}catch(e){}
/* entrar no combate ou no VR esconde o átomo desde o primeiro instante (antes de carregar os modelos) */
if(typeof cbStart==='function'){const _cbs28=cbStart;cbStart=async function(){document.body.classList.add('cb-in');try{return await _cbs28.apply(this,arguments);}finally{document.body.classList.remove('cb-in');}};}
if(typeof vrOn==='function'){const _vro28=vrOn;vrOn=function(){document.body.classList.add('vr-in');try{return _vro28.apply(this,arguments);}finally{setTimeout(()=>document.body.classList.remove('vr-in'),300);}};}
/* reserva para abrir as configurações sem voz: segurar o relógio (ou o nome Gênesis) por 2 segundos */
(function setGesture28(){let t=0,x0=0,y0=0;const sel='#hTime,#hClock,#hud .clock,.stage .title,#hudfx .hname';
  document.addEventListener('pointerdown',e=>{if(cfg.setGesture===false)return;const el=e.target&&e.target.closest&&e.target.closest(sel);if(!el)return;x0=e.clientX;y0=e.clientY;clearTimeout(t);t=setTimeout(()=>{try{navigator.vibrate&&navigator.vibrate(30);}catch(_){}openSettings28();},2000);},true);
  const cancel=e=>{if(e&&e.type==='pointermove'&&Math.hypot(e.clientX-x0,e.clientY-y0)<12)return;clearTimeout(t);};
  document.addEventListener('pointerup',cancel,true);document.addEventListener('pointercancel',cancel,true);document.addEventListener('pointermove',cancel,true);})();

/* ======================================================= configurações por voz */
const SET28_GRP=[['Voz avançada',/\bvoz avancada\b/,1],['Voz',/\b(voz|fala)\b/,0],['Inteligência',/\b(inteligencia|groq|chave( do groq| de api)?|modelo de ia)\b/,1],['Ativação por voz',/\b(ativacao|palavra( genesis)?|escuta|wake)\b/,1],
  ['Música e celular',/\b(musica|spotify)\b/,0],['Fotos e imagens',/\b(fotos?|imagens?)\b/,0],['Tela',/\btela\b/,0],['Interface e gestos',/\b(interface|gestos?|hud)\b/,1],['Casa inteligente',/\bcasa inteligente\b/,1],
  ['Impressão 3D',/\b(impressao|impressora|3d|thingiverse|sketchfab|biblioteca)\b/,1],['Perfil',/\bperfil\b/,1],['Gênesis v28',/\b(v28|combate|camera|sensores|interromp\w*|ambiente|memoria do ambiente|pessoas)\b/,1],['Impressão 3D',/\b(v27|backup|economia)\b/,1]];
const SET28_PHONE_ONLY=/\b(wi-?fi|rede|bluetooth|bateria|localizacao|gps|armazenamento|espaco|aplicativos?|apps?|data|hora|roteador|hotspot|ancoragem|nfc|dados moveis|modo aviao|acessibilidade|notificac\w*|seguranca do celular|som)\b/;
const SET28_PHONE=/\b(celular|android|telefone|sistema|aparelho|smartphone|xiaomi|hyperos|poco)\b/;
const SET28_MINE=/\b(genesis|jenesis|genesys|seu|sua|suas|seus|do assistente|deste app|do app|desse app)\b/;
function set28Is(n){return /\b(configurac\w*|ajustes|opcoes|preferencias)\b/.test(n)&&(/\b(abr\w*|mostr\w*|ir para|va para|vai para|entr\w*|acess\w*|quero|me (leve|mostre)|exib\w*)\b/.test(n)||/^(as |minhas |suas )?(configurac\w*|ajustes|opcoes|preferencias)\b/.test(n))&&!/\b(fech\w*|sai\w*)\b/.test(n);}
function set28Sec(n){for(const [g,re,own] of SET28_GRP)if(re.test(n))return {g,own:!!own};return null;}
function openSettings28(sec){
  try{openSettings();}catch(e){return `Não consegui abrir as configurações, ${U()}.`;}
  if(sec){setTimeout(()=>{const t=[...document.querySelectorAll('#modal .grp-t')].find(x=>norm(x.textContent).startsWith(norm(sec)));const g=t&&t.closest('.grp');if(g){g.scrollIntoView({block:'start',behavior:'smooth'});g.classList.add('v28hl');setTimeout(()=>g.classList.remove('v28hl'),2600);}},120);}
  return `Configurações do Gênesis abertas${sec?`, na parte ${sec}`:''}, ${U()}.`;}
function set28Phone(raw,n,sec){
  if(typeof DEV==='undefined'||!DEV||typeof deviceSkill!=='function')return `Daqui eu não consigo abrir as configurações do celular, ${U()}.`;
  const w=sec&&sec.g?norm(sec.g).split(' ')[0]:(n.match(SET28_PHONE_ONLY)||[''])[0];
  const r=deviceSkill(`abrir configurações ${w?'de '+w:'do celular'}`,`abrir configuracoes ${w?'de '+w:'do celular'}`);if(r)return String(r).replace(/^Abrindo/,'Abrindo as configurações do celular');
  try{devDo('settings','main');}catch(e){}return `Abri as configurações do celular, ${U()}.`;}
async function set28Route(raw,n){
  if(!set28Is(n))return null;
  const sec=set28Sec(n),mine=SET28_MINE.test(n),phone=SET28_PHONE.test(n)&&!mine;
  if(mine)return openSettings28(sec&&sec.g);
  if(phone)return set28Phone(raw,n,sec&&!sec.own?sec:null);
  if(!sec&&SET28_PHONE_ONLY.test(n))return null;/* telas do Android (Wi-Fi, bateria…) continuam com a habilidade do celular */
  if(sec&&sec.own)return openSettings28(sec.g);
  V28.ask={k:'set',sec,raw,until:Date.now()+30000};v28ListenSoon();
  return `Do Gênesis ou do celular, ${U()}?`;}
/* resposta a uma pergunta do Gênesis (configurações; apagar a memória do ambiente) */
async function ask28Answer(raw,n){
  const a=V28.ask;if(!a||Date.now()>a.until){V28.ask=null;return null;}
  if(a.k==='set'){const me=/\b(genesis|jenesis|seu|sua|do assistente|app|voce)\b|^(do |da )?(genesis|jenesis)$/.test(n),ph=SET28_PHONE.test(n);
    if(!me&&!ph){if(/\b(nenhum|deixa|cancel\w*|esquece|nada)\b/.test(n)){V28.ask=null;return `Tudo bem, ${U()}.`;}return null;}
    V28.ask=null;return me?openSettings28(a.sec&&a.sec.g):set28Phone(a.raw,norm(a.raw),a.sec);}
  if(a.k==='fn'){if(typeof secYes==='function'?secYes(n):/^(sim|pode|confirmo|ok|claro)\b/.test(n)){V28.ask=null;return a.fn();}
    if(/^(nao|não|cancel\w*|deixa|esquece)\b/.test(n)){V28.ask=null;return `Cancelado, ${U()}.`;}return null;}
  return null;}
/* depois de perguntar, ouve sozinho quando a voz terminar (como no “Posso ativar?”) */
function v28ListenSoon(){clearInterval(V28.lt);const a=V28.ask;if(!a)return;let quiet=0,tries=0;
  V28.lt=setInterval(()=>{if(V28.ask!==a||Date.now()>a.until||tries>=2||document.hidden){clearInterval(V28.lt);return;}
    const talking=listening||busy||state==='speaking'||state==='thinking'||state==='listening'||(typeof Speaker!=='undefined'&&(Speaker.playing||Speaker.q.length));
    if(talking){quiet=0;return;}if(!quiet){quiet=Date.now();return;}if(Date.now()-quiet<(tries?600:250))return;
    tries++;quiet=0;try{beep(1);}catch(e){}setTimeout(()=>{if(V28.ask===a&&!listening&&!busy)startListening();},220);},120);}

/* ======================================================= câmera sob demanda (só com o app aberto) */
function cam28Why(e){const m=String(e&&(e.name||e.message)||e);
  if(/NotAllowed|Permission|denied/i.test(m))return 'o Android não deu permissão de câmera ao Gênesis (aceite o pedido de permissão ou libere em Apps › Gênesis › Permissões)';
  if(/NotReadable|TrackStart|busy|ocupad/i.test(m))return 'a câmera está ocupada por outro app';
  if(/NotFound|Overconstrained/i.test(m))return 'não encontrei a câmera traseira';
  if(/arcore/i.test(m))return 'o ARCore está abrindo a câmera agora';
  if(/oculto|hidden/i.test(m))return 'o Gênesis não está aberto na tela';
  return 'a câmera não abriu ('+m.slice(0,60)+')';}
async function cam28Open(o={}){
  if(document.hidden)throw new Error('oculto');
  const hv=$('#hudcam');if(HUD.stream&&hv&&hv.videoWidth&&hv.readyState>=2)return {v:hv,temp:false,close(){}};
  if(typeof ARC!=='undefined'&&(ARC.starting||ARC.on))throw new Error('arcore');
  if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia))throw new Error('NotFound');
  HUD.paused.add('cam28');try{camSync();}catch(e){}
  let st;try{st=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});}
  catch(e){HUD.paused.delete('cam28');throw e;}
  const v=document.createElement('video');v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');v.srcObject=st;try{await v.play();}catch(e){}
  const t0=Date.now();await new Promise(r=>{const f=()=>{if((v.videoWidth&&v.readyState>=2&&Date.now()-t0>(o.settle||700))||Date.now()-t0>4000)r();else setTimeout(f,60);};f();});
  if(!v.videoWidth){try{st.getTracks().forEach(t=>t.stop());}catch(e){}HUD.paused.delete('cam28');throw new Error('NotReadable');}
  return {v,stream:st,temp:true,close(){try{st.getTracks().forEach(t=>t.stop());}catch(e){}v.srcObject=null;HUD.paused.delete('cam28');setTimeout(()=>{try{camSync();}catch(e){}},300);}};
}
/* um quadro da câmera em JPEG (só na memória) */
function frame28(v,max=1024,q=.82){const W=v.videoWidth,H=v.videoHeight;if(!W||!H)return null;const s=Math.min(1,max/Math.max(W,H));
  const c=document.createElement('canvas');c.width=Math.round(W*s);c.height=Math.round(H*s);const x=c.getContext('2d');
  if(v===$('#hudcam')&&HUD.facing==='user'){x.translate(c.width,0);x.scale(-1,1);}x.drawImage(v,0,0,c.width,c.height);
  let url;try{url=c.toDataURL('image/jpeg',q);}catch(e){return null;}return {url,b64:url.split(',')[1],mime:'image/jpeg',w:c.width,h:c.height,cv:c};}
function flash28(){let f=document.getElementById('flash28');if(!f){f=document.createElement('div');f.id='flash28';document.body.appendChild(f);}f.style.opacity='.85';setTimeout(()=>f.style.opacity='0',90);}
/* fala e espera terminar (sem atrapalhar a resposta final) */
async function say28(t){try{await speak(t);}catch(e){}}
/* ---------- “o que você está vendo?” mesmo com a câmera do HUD desligada ---------- */
async function look28(raw,n){
  if(!hasGroq())return `Para eu ver pela câmera preciso da chave do Groq nas configurações do Gênesis, ${U()}. Diga “abrir configurações do Gênesis”.`;
  let C;try{C=await cam28Open();}catch(e){return `Não consegui ver pela câmera, ${U()}: ${cam28Why(e)}.`;}
  let f;try{f=frame28(C.v,1024);}finally{C.close();}if(!f)return `A câmera não mandou imagem, ${U()}.`;
  try{holo('search','OLHANDO');const t=await visionAsk(raw,f.url,`Você é Gênesis, assistente no estilo J.A.R.V.I.S. Você está vendo a imagem da câmera do celular do usuário, que aponta para o ambiente. Responda em português do Brasil, em até 3 frases curtas, chamando o usuário de "${U()}".`,300);return t||`Não consegui descrever a imagem agora, ${U()}.`;}
  catch(e){return `Não consegui analisar a câmera: ${visionWhy(e)}.`;}finally{holoHide();}}
/* ======================================================= foto automática (sem tocar em nada) */
async function photo28(raw,n){
  const mode=/\b(le|ler|leia|lendo|texto|escrito|escrita)\b/.test(n)?'ocr':'describe';
  const g=raw.match(/\b(?:e|depois)\s+(?:me\s+)?(?:diga|fale|conte|responda|explique|diz|descreva)\s+(.+)$/i);const q=g?g[1]:mode==='ocr'?'':'Descreva o que você vê nesta imagem.';
  const save=/\b(salv\w*|guard\w*)\b.*\bfoto\b|\bfoto\b.*\b(salv\w*|guard\w*)\b/.test(n);
  let C;try{C=await cam28Open();}catch(e){return `Não consegui tirar a foto, ${U()}: ${cam28Why(e)}.`;}
  let f=null;try{await say28('Foto em 3, 2, 1.');try{beep(2);}catch(e){}await pause(160);flash28();f=frame28(C.v,1280,.86);}finally{C.close();}
  if(!f)return `A câmera não mandou imagem, ${U()}.`;
  let extra='';if(save){try{const r=JSON.parse(AurenNative.saveFile2(`Genesis-foto-${stamp28()}.jpg`,'image/jpeg',f.b64));extra=r&&r.ok!==false?' Foto salva em Downloads/Genesis.':'';}catch(e){extra=' Não consegui salvar a foto.';}}
  const ph={b64:f.b64,mime:f.mime};f=null;/* descartada: só existe até aqui */
  holo('search','OLHANDO');let r;try{r=await analyzePhoto(ph,mode,q);}finally{holoHide();}
  return (typeof r==='string'?r:(r&&r.text)||'')+extra;}
const stamp28=()=>{const d=new Date(),p=x=>String(x).padStart(2,'0');return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;};
/* ======================================================= vídeo curto de 10 s com áudio, análise e descarte */
const WH28_FAKE=/^(legendas? (pela|por|da)|obrigad[oa] por assistir|inscreva-se|amara\.org|transcri[cç][aã]o (por|feita))/i;
function whisper28(blob){return new Promise(async(res,rej)=>{
  const fields={model:typeof WHISPER_MODEL!=='undefined'?WHISPER_MODEL:'whisper-large-v3-turbo',language:'pt',response_format:'json',temperature:'0'};
  if(typeof NATIVE!=='undefined'&&NATIVE&&typeof AurenNative.whisperFile==='function'){
    const b64=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(',')[1]||'');fr.onerror=()=>r('');fr.readAsDataURL(blob);});
    const id='wf'+Date.now();const to=setTimeout(()=>{delete V28.wf[id];rej(new Error('demorou'));},60000);V28.wf[id]=(ok,t)=>{clearTimeout(to);ok?res(t):rej(new Error(t||'erro'));};
    try{AurenNative.whisperFile(id,GROQ+'/audio/transcriptions',JSON.stringify({Authorization:'Bearer '+cfg.groqKey}),JSON.stringify(fields),b64,'audio.webm',blob.type||'audio/webm');}catch(e){clearTimeout(to);delete V28.wf[id];rej(e);}
    return;}
  try{const fd=new FormData();for(const [k,v] of Object.entries(fields))fd.append(k,v);fd.append('file',blob,'audio.webm');
    const r=await fetch(GROQ+'/audio/transcriptions',{method:'POST',headers:{authorization:'Bearer '+cfg.groqKey},body:fd});if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();res(String(j.text||'').trim());}catch(e){rej(e);}});}
V28.wf={};window.__wfDone=(id,ok,t)=>{const f=V28.wf[id];delete V28.wf[id];f&&f(!!ok,String(t||''));};
async function visionMulti28(frames,q,secs){
  const content=[{type:'text',text:q}].concat(frames.slice(0,5).map(f=>({type:'image_url',image_url:{url:f.url}})));
  const sys=`Você é Gênesis, assistente masculino em português do Brasil. As imagens são ${Math.min(5,frames.length)} quadros em ordem de um vídeo de ${secs} segundos gravado agora pela câmera do celular. Diga o que aconteceu, incluindo o que mudou entre os quadros (quem ou o que se moveu). Seja objetivo: no máximo 4 frases curtas, sem listas, sem markdown e sem emojis. Não invente o que não aparece; se não der para saber, diga.`;
  const t=await groqCall([{role:'system',content:sys},{role:'user',content}],{models:visionModels(),max:420,temp:.3,ms:70000,anyErr:true});
  if(groqCall.used&&groqCall.used!==cfg.groqVision){cfg.groqVision=groqCall.used;saveCfg();}return t;}
function rec28Show(on,txt){let e=document.getElementById('rec28');if(!on){if(e)e.remove();return;}if(!e){e=document.createElement('div');e.id='rec28';document.body.appendChild(e);}e.innerHTML='<i></i>'+escAttr(txt||'GRAVANDO');}
async function video28(raw,n){
  if(!hasGroq())return `Para analisar o vídeo eu preciso da chave do Groq nas configurações do Gênesis, ${U()}. Diga “abrir configurações do Gênesis”.`;
  const m=n.match(/\b(\d{1,2})\s*(s|seg\w*)\b/);const secs=Math.max(5,Math.min(15,m?+m[1]:10));
  const withAudio=!/\bsem (som|audio|microfone)\b|\bmudo\b/.test(n),save=/\b(salv\w*|guard\w*)\b/.test(n);
  const ask=(raw.match(/\b(?:e|depois)\s+(?:me\s+)?(?:diga|fale|conte|explique|descreva|analise)\s+(.+)$/i)||[])[1];
  let C;try{C=await cam28Open();}catch(e){return `Não consegui gravar, ${U()}: ${cam28Why(e)}.`;}
  let A=null,aErr='';V28.noBarge=true;/* o microfone fica com a gravação */
  if(withAudio){try{if(typeof wakeStop==='function')wakeStop();if(typeof NWAKE!=='undefined'&&NWAKE){try{AurenNative.wakePause(true);}catch(e){}}await pause(250);
      A=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}catch(e){aErr=cam28Why(e).replace('câmera','microfone');A=null;}}
  const frames=[],mot=[];let rec=null,chunks=[],vrec=null,vchunks=[],speechMs=0,floor=-1,an=null,ac=null,lv=0;
  try{
    await say28(`Gravando ${secs} segundos. 3, 2, 1.`);try{beep(2);}catch(e){}
    rec28Show(true,`GRAVANDO ${secs} s`);
    if(A){try{rec=new MediaRecorder(A,{mimeType:MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':''});rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};rec.start(500);}catch(e){rec=null;}
      try{ac=new (window.AudioContext||window.webkitAudioContext)();const s=ac.createMediaStreamSource(A);an=ac.createAnalyser();an.fftSize=1024;s.connect(an);}catch(e){an=null;}}
    if(save){try{const vs=C.temp?C.stream:(HUD.stream);const tr=[...vs.getVideoTracks()].concat(A?A.getAudioTracks():[]);vrec=new MediaRecorder(new MediaStream(tr));vrec.ondataavailable=e=>{if(e.data&&e.data.size)vchunks.push(e.data);};vrec.start(1000);}catch(e){vrec=null;}}
    const t0=performance.now(),every=secs*1000/5;let nextF=400,lastSmall=null;const buf=an?new Float32Array(an.fftSize):null;
    while(performance.now()-t0<secs*1000){
      const el=performance.now()-t0;rec28Show(true,`GRAVANDO ${Math.max(0,Math.ceil(secs-el/1000))} s`);
      if(el>=nextF&&frames.length<5){const f=frame28(C.v,768,.8);if(f){frames.push(f);const sm=document.createElement('canvas');sm.width=48;sm.height=27;const sx=sm.getContext('2d');sx.drawImage(f.cv,0,0,48,27);const d=sx.getImageData(0,0,48,27).data;
          if(lastSmall){let s=0;for(let i=0;i<d.length;i+=4)s+=Math.abs(d[i]-lastSmall[i]);mot.push(s/(48*27*255));}lastSmall=d;}nextF+=every;}
      if(an){an.getFloatTimeDomainData(buf);let s=0;for(const x of buf)s+=x*x;const rms=Math.sqrt(s/buf.length);if(floor<0)floor=rms;else if(rms<floor*1.5)floor=floor*.95+rms*.05;lv=rms;if(rms>Math.max(.012,floor*3))speechMs+=50;}
      await pause(50);}
  }finally{
    rec28Show(false);try{if(rec&&rec.state!=='inactive')rec.stop();}catch(e){}try{if(vrec&&vrec.state!=='inactive')vrec.stop();}catch(e){}
    await pause(350);C.close();if(A){try{A.getTracks().forEach(t=>t.stop());}catch(e){}}try{ac&&ac.close();}catch(e){}
    V28.noBarge=false;try{if(typeof resumeWake==='function')resumeWake();if(typeof NWAKE!=='undefined'&&NWAKE)AurenNative.wakePause(false);}catch(e){}}
  if(!frames.length)return `A câmera não mandou imagem, ${U()}.`;
  const blob=chunks.length?new Blob(chunks,{type:chunks[0].type||'audio/webm'}):null;chunks=null;
  const moved=mot.length?Math.max(...mot):0;
  let cbInfo='';if(typeof CB!=='undefined'&&CB.on&&CB.rs){const S=CB.rs.op||{};cbInfo=` Dados medidos no modo de combate neste período: ${S.n||0} golpes do parceiro.`;}
  holo('search','ANALISANDO O VÍDEO');
  const q=(ask?ask+'. ':'')+`Movimento medido entre quadros: ${moved>.08?'bastante':moved>.025?'algum':'quase nenhum'}.${cbInfo}`;
  const [vis,tx]=await Promise.all([visionMulti28(frames,q,secs).catch(e=>({err:e})),blob&&speechMs>=400?whisper28(blob).catch(e=>({err:e})):Promise.resolve(null)]);
  holoHide();
  let out='';if(typeof vis==='string'&&vis)out=vis;else out=`Não consegui analisar as imagens: ${visionWhy(vis&&vis.err)}.`;
  if(typeof tx==='string'){const t=tx.replace(/\s+/g,' ').trim();if(t&&!WH28_FAKE.test(t)&&t.length>1)out+=` Disseram: “${t.length>300?t.slice(0,300)+'…':t}”.`;}
  else if(tx&&tx.err)out+=` Houve fala, mas não consegui transcrever agora (${String(tx.err.message||tx.err).slice(0,60)}).`;
  if(withAudio&&!A&&aErr)out+=` Gravei sem som: ${aErr}.`;
  if(save&&vchunks.length){try{const vb=new Blob(vchunks,{type:'video/webm'});const b64=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(',')[1]||'');fr.readAsDataURL(vb);});
      AurenNative.saveFile2(`Gênesis-video-${stamp28()}.webm`,'video/webm',b64);out+=' Vídeo salvo em Downloads/Genesis.';}catch(e){out+=' Não consegui salvar o vídeo.';}}
  frames.length=0;vchunks=null;/* tudo descartado */
  return out;}

/* ======================================================= sensores (ponte Java; só lê na hora do pedido) */
V28.sn={};window.__sensorsDone=(id,j)=>{const f=V28.sn[id];delete V28.sn[id];let o={};try{o=JSON.parse(j);}catch(e){}f&&f(o);};
function sens28(kinds,ms=500){return new Promise(res=>{
  if(!(typeof NATIVE!=='undefined'&&NATIVE&&typeof AurenNative.sensorsRead==='function'))return res(sens28Web(kinds,ms));
  const id='s'+Date.now()+Math.random().toString(36).slice(2,6);const to=setTimeout(()=>{delete V28.sn[id];res({err:'demorou'});},ms+4000);V28.sn[id]=o=>{clearTimeout(to);res(o);};
  try{AurenNative.sensorsRead(id,kinds.join(','),ms);}catch(e){clearTimeout(to);delete V28.sn[id];res({err:'ponte'});}});}
/* reserva (navegador): só movimento e orientação */
function sens28Web(kinds,ms){return new Promise(res=>{const A=[];let ori=null;
  const fm=e=>{const a=e.accelerationIncludingGravity;if(a&&a.x!=null)A.push([a.x,a.y,a.z]);},fo=e=>{if(e.beta!=null)ori=e;};
  addEventListener('devicemotion',fm);addEventListener('deviceorientation',fo);
  setTimeout(()=>{removeEventListener('devicemotion',fm);removeEventListener('deviceorientation',fo);const o={list:['acelerometro','orientacao'],web:true};
    if(A.length){const g=A.reduce((s,a)=>[s[0]+a[0],s[1]+a[1],s[2]+a[2]],[0,0,0]).map(v=>v/A.length);o.gx=g[0];o.gy=g[1];o.gz=g[2];const m=A.map(a=>Math.hypot(...a));const mu=m.reduce((s,v)=>s+v,0)/m.length;o.mstd=Math.sqrt(m.reduce((s,v)=>s+(v-mu)*(v-mu),0)/m.length);}
    if(ori&&ori.alpha!=null&&ori.absolute)o.az=360-ori.alpha;res(o);},Math.max(ms,600));});}
const SN28_NOME={acelerometro:'acelerômetro',giroscopio:'giroscópio',magnetometro:'bússola (magnetômetro)',luz:'sensor de luz',proximidade:'proximidade',pressao:'barômetro',passos:'contador de passos',detector_passos:'detector de passos',gravidade:'gravidade',rotacao:'rotação',temperatura:'temperatura ambiente',umidade:'umidade',orientacao:'orientação'};
const dir28=a=>['norte','nordeste','leste','sudeste','sul','sudoeste','oeste','noroeste'][Math.round(((a%360)+360)%360/45)%8];
async function sens28Route(raw,n){
  const nat=typeof NATIVE!=='undefined'&&NATIVE&&typeof AurenNative.sensorsRead==='function';
  if(/\b(quais|que|lista( de)?|liste) (sao )?(os )?sensores\b|\bcomo (estao|tao) os sensores\b|\bsensores (do celular|que voce tem|disponiveis)\b|\bestado dos sensores\b|^sensores$/.test(n)&&!/\beconomia\b/.test(n)){
    const o=await sens28(['lista','luz','proximidade','pressao'],400);const L=(o.list||[]).map(k=>SN28_NOME[k]||k);
    let t=L.length?`Seu celular tem: ${L.join(', ').replace(/, ([^,]*)$/,' e $1')}.`:`Não consegui listar os sensores${nat?'':': fora do app Android eu só leio movimento e orientação'}.`;
    if(o.lux!=null)t+=` Luz agora: ${Math.round(o.lux)} lux.`;if(o.prox!=null)t+=` Proximidade: ${o.near?'algo perto do sensor':'livre'}.`;if(o.hpa!=null)t+=` Pressão: ${Math.round(o.hpa)} hPa.`;
    if(typeof s27Text==='function')t+=' '+s27Text();return t;}
  if(/\b(para onde (eu )?(estou|to|tou) (apontando|virado|olhando)|que direcao (eu )?(estou|to)|qual direcao|bussola|norte fica|onde fica o norte|pra que lado (eu )?(estou|to) virado)\b/.test(n)){
    const o=await sens28(['bussola'],500);if(o.az==null)return `Não consegui ler a bússola, ${U()}${o.list&&!o.list.includes('magnetometro')?': este celular não tem magnetômetro':''}.`;
    const az=Math.round(o.az);return `${o.cam?'A câmera aponta':'O celular aponta'} para o ${dir28(az)}, ${az} graus, ${U()}.${o.acc!=null&&o.acc<2?' A bússola está pouco calibrada: faça um oito no ar com o celular.':''}`;}
  if(/\b(esta|ta|tá) (nivelad\w*|ret[oa]|torto|tort[oa]|inclinad\w*)\b|\bnivel(ado)?\b|\binclinacao\b|\bnivelamento\b/.test(n)&&/\b(celular|telefone|nivel\w*|inclinac\w*|reto|torto|mesa)\b/.test(n)&&!/\b(bateria|volume|brilho|agua|som|luz|dificuldade|ingles|sinal|carga|tinta|filamento|oleo|combustivel|cafeina|acucar)\b/.test(n)){
    const o=await sens28(['nivel'],400);if(o.pitch==null&&o.gx==null)return `Não consegui ler a inclinação, ${U()}.`;
    let p=o.pitch,r=o.roll;if(p==null){const g=Math.hypot(o.gx,o.gy,o.gz)||9.8;p=Math.asin(Math.max(-1,Math.min(1,o.gy/g)))*180/Math.PI;r=Math.asin(Math.max(-1,Math.min(1,o.gx/g)))*180/Math.PI;}
    if(Math.abs(p)<2&&Math.abs(r)<2)return `Nivelado, ${U()}: menos de 2 graus de inclinação.`;
    const pp=Math.round(Math.abs(p)),rr=Math.round(Math.abs(r));const L=[];if(rr>=2)L.push(`${rr} graus para a ${r>0?'esquerda':'direita'}`);if(pp>=2)L.push(`${pp} graus com a parte ${p>0?'de cima':'de baixo'} mais alta`);
    return `Inclinado ${L.join(' e ')}, ${U()}.`;}
  if(/\b(quanta luz|esta (claro|escuro)|ta (claro|escuro)|luminosidade|nivel de luz|luz (aqui|do ambiente|ambiente))\b/.test(n)){
    const o=await sens28(['luz'],400);if(o.lux==null)return `Não consegui ler o sensor de luz, ${U()}${o.list&&!o.list.includes('luz')?': este celular não tem':''}.`;
    const l=o.lux,t=l<10?'muito escuro':l<50?'pouca luz':l<300?'luz de ambiente interno':l<1000?'bem iluminado':l<10000?'muito claro':'luz do sol';return `${cap(t)}: ${Math.round(l)} lux, ${U()}.`;}
  if(/\b(quantos passos|meus passos|contador de passos|passos (de )?hoje|quanto (eu )?andei)\b/.test(n)){
    if(!nat)return `O contador de passos só funciona no app Android, ${U()}.`;
    let p='ok';try{p=AurenNative.stepsPerm();}catch(e){}
    if(p==='ask')return `Pedi a permissão de “atividade física” do Android, ${U()}. Aceite e pergunte de novo.`;if(p==='denied')return `Sem a permissão de “atividade física” eu não leio os passos, ${U()}. Libere em Apps › Gênesis › Permissões.`;
    const o=await sens28(['passos'],800);if(o.steps==null)return `Não consegui ler o contador de passos, ${U()}${o.list&&!o.list.includes('passos')?': este celular não tem':''}.`;
    return o.since?`${o.steps.toLocaleString('pt-BR')} passos desde ${o.since}, ${U()}.${o.first?' Comecei a contar agora: amanhã já conto o dia inteiro.':''}`:`${o.steps.toLocaleString('pt-BR')} passos, ${U()}.`;}
  if(/\b(estou|to|tou|eu estou) (parad[oa]|me mexendo|em movimento|andando|correndo|me movendo)\b|\bestou parado\b/.test(n)){
    const o=await sens28(['movimento'],1500);const s=o.mstd;if(s==null)return `Não consegui ler o movimento, ${U()}.`;
    return s<.08?`Parado, ${U()}: o celular está quase sem movimento.`:s<.6?`Em movimento leve, ${U()}.`:s<2.5?`Em movimento, ${U()}: parece que você está andando.`:`Bastante movimento, ${U()}: parece corrida ou chacoalhão.`;}
  if(/\b(sensor de proximidade|proximidade|tem algo (perto|encostado) (do|no) (sensor|celular))\b/.test(n)){const o=await sens28(['proximidade'],400);if(o.prox==null)return `Não consegui ler a proximidade, ${U()}.`;return o.near?`Tem algo perto do sensor, a uns ${Math.round(o.prox)} centímetros.`:`Nada perto do sensor de proximidade, ${U()}.`;}
  if(/\b(pressao (do ar|atmosferica)|barometro|altitude)\b/.test(n)){const o=await sens28(['pressao'],500);if(o.hpa==null)return `Este celular não tem barômetro, ${U()}${o.list?'':' (ou não consegui ler)'}.`;return `Pressão de ${Math.round(o.hpa)} hPa, altitude estimada de ${Math.round(o.alt)} metros, ${U()}.`;}
  if(/\b(temperatura do celular|celular (esta|ta) quente|celular esquentando|temperatura da bateria)\b/.test(n)){const o=await sens28(['temp'],300);if(o.bat==null)return `Não consegui ler a temperatura, ${U()}.`;
    const TH=['normal','leve','moderado','alto','severo','crítico','desligamento'];return `Bateria a ${o.bat.toFixed(1)} °C${o.th!=null?`, aquecimento ${TH[o.th]||o.th}`:''}, ${U()}.`;}
  return null;}

/* ======================================================= pessoas: contar e avisar quando entrar alguém */
async function people28Detect(){
  /* 1) detector nativo (sem a câmera do HUD ligada) */
  const hv=$('#hudcam');const hudOn=!!(HUD.stream&&hv&&hv.videoWidth);
  if(!hudOn&&typeof NATIVE!=='undefined'&&NATIVE&&typeof AurenNative.nvShot==='function'&&!(typeof NV!=='undefined'&&NV.on)){
    const r=await new Promise(res=>{const id='nv'+Date.now();V28.nv=V28.nv||{};const to=setTimeout(()=>{delete V28.nv[id];res(null);},9000);V28.nv[id]=o=>{clearTimeout(to);res(o);};try{AurenNative.nvShot(id,JSON.stringify({obj:typeof MP_URL!=='undefined'?MP_URL.obj:''}));}catch(e){clearTimeout(to);delete V28.nv[id];res(null);}});
    if(r&&r.ok)return {L:r.objs.map(o=>({n:o[0],s:o[1]})),src:'nativo'};}
  /* 2) combate nativo ligado: usa o que ele já detectou */
  if(typeof NV!=='undefined'&&NV.on&&NV.objs&&performance.now()-NV.objsT<2500)return {L:NV.objs.map(o=>({n:o.n,s:o.s})),src:'nativo'};
  /* 3) detector da tela, com a câmera sob demanda */
  const C=await cam28Open();try{const t=await mpTask('obj');const r=t.detectForVideo(C.v,mpTs());return {L:(r&&r.detections||[]).map(d=>({n:d.categories[0].categoryName,s:d.categories[0].score})),src:'tela'};}finally{C.close();}}
window.__nvShotDone=(id,j)=>{const f=V28.nv&&V28.nv[id];if(!f)return;delete V28.nv[id];let o=null;try{o=JSON.parse(j);}catch(e){}f(o);};
const people28Text=k=>k===0?`Não vejo ninguém, ${U()}.`:k===1?`Uma pessoa, ${U()}.`:`${['','','Duas','Três','Quatro','Cinco','Seis','Sete','Oito','Nove','Dez'][k]||k} pessoas, ${U()}.`;
async function people28Count(){let r;try{r=await people28Detect();}catch(e){return `Não consegui olhar, ${U()}: ${/obj|model|tarefa/i.test(String(e&&e.message))?'o detector não carregou'+(navigator.onLine?'':' (na primeira vez precisa de internet)'):cam28Why(e)}.`;}
  const k=r.L.filter(d=>d.n==='person'&&d.s>=.5).length;return people28Text(k);}
async function watch28Start(){
  if(V28.watch)return `Já estou de olho, ${U()}. Diga “pare de avisar” para eu parar.`;
  let C;try{C=await cam28Open();}catch(e){return `Não consegui ligar a câmera, ${U()}: ${cam28Why(e)}.`;}
  try{await mpTask('obj');}catch(e){C.close();return `O detector não carregou, ${U()}${navigator.onLine?'':': na primeira vez ele precisa de internet'}.`;}
  const W=V28.watch={C,last:-1,said:0,t0:Date.now(),seen:[],tm:0};
  const tick=async()=>{if(V28.watch!==W)return;
    if(document.hidden){W.tm=setTimeout(tick,1500);return;}
    if(Date.now()-W.t0>30*60000){watch28Stop();say28(`Parei de avisar depois de 30 minutos, ${U()}.`);return;}
    try{const v=(HUD.stream&&$('#hudcam').videoWidth)?$('#hudcam'):W.C.v;const r=(await mpTask('obj')).detectForVideo(v,mpTs());const k=(r&&r.detections||[]).filter(d=>d.categories[0].categoryName==='person'&&d.categories[0].score>=.5).length;
      W.seen.push(k);if(W.seen.length>3)W.seen.shift();const stable=W.seen.length===3&&W.seen.every(x=>x===k);
      if(stable&&k!==W.last){const prev=W.last;W.last=k;if(prev>=0&&Date.now()-W.said>8000){W.said=Date.now();if(!busy&&!listening)say28(k>prev?(k-prev===1?'Entrou alguém. ':'Entraram pessoas. ')+people28Text(k):people28Text(k));}}}catch(e){}
    W.tm=setTimeout(tick,1200);};
  W.tm=setTimeout(tick,300);
  return `Certo, ${U()}: aviso quando entrar alguém, enquanto o Gênesis estiver aberto. Diga “pare de avisar” para eu parar.`;}
function watch28Stop(){const W=V28.watch;if(!W)return false;V28.watch=null;clearTimeout(W.tm);try{W.C.close();}catch(e){}return true;}
document.addEventListener('visibilitychange',()=>{const W=V28.watch;if(!W)return;if(document.hidden&&W.C.temp){/* câmera só com o app aberto */try{W.C.close();}catch(e){}W.C={v:document.createElement('video'),temp:true,close(){}};W.reopen=true;}
  else if(!document.hidden&&W.reopen){W.reopen=false;cam28Open().then(c=>{if(V28.watch===W)W.C=c;else c.close();}).catch(()=>{});}});

/* ======================================================= catálogo de funções (guardado no celular) */
const CAP28=[
 {id:'camera',nome:'ver pela câmera',kw:/\b(camera|cameras|enxerg\w*|ver (o que|aqui|isso|pela)|vendo|ve (o que|isso)|olh\w* (pra|para) (isso|aqui))\b/,cmd:'o que você está vendo?',more:'“tire uma foto e me diga o que é” ou “grave um vídeo de 10 segundos”',req:()=>!hasGroq()?'falta a chave do Groq':null},
 {id:'foto',nome:'tirar foto sozinho',kw:/\b(foto|fotos|fotografa\w*|tirar foto)\b/,cmd:'tire uma foto e me diga o que é',more:'“leia o texto dessa foto”'},
 {id:'video',nome:'gravar vídeo curto',kw:/\b(video|filma\w*|gravar? (um )?video)\b/,cmd:'grave um vídeo de 10 segundos e me diga o que aconteceu',req:()=>!hasGroq()?'falta a chave do Groq':null},
 {id:'microfone',nome:'ouvir você',kw:/\b(microfone|me ouvir|me escuta\w*|ouvir (minha|a minha) voz|audio)\b/,cmd:'diga “Gênesis” e faça o pedido'},
 {id:'sensores',nome:'ler os sensores',kw:/\b(sensor\w*|giroscopio|acelerometro|bussola|magnet\w*|luminosidade|sensor de luz|proximidade|barometro|pedometro|passos|inclinacao|nivelad\w*)\b/,cmd:'como estão os sensores',more:'“para onde estou apontando?”, “o celular está nivelado?”, “quanta luz tem aqui?”, “quantos passos hoje?”'},
 {id:'local',nome:'saber onde você está',kw:/\b(localizacao|gps|onde (eu )?estou|minha posicao)\b/,cmd:'onde estou?'},
 {id:'mapa',nome:'mapa e cidade 3D',kw:/\b(mapa|cidade 3d|cidade em 3d|rota|navega\w*)\b/,cmd:'mostre a cidade em 3D',more:'“mapear o ambiente”, “rota até o hospital”'},
 {id:'ambiente',nome:'memória do ambiente',kw:/\b(onde (eu )?deixei|memoria do ambiente|o que mudou|lembra onde)\b/,cmd:'onde deixei a garrafa?',more:'“o que tem na sala?”, “o que mudou desde ontem?”'},
 {id:'pessoas',nome:'contar pessoas',kw:/\b(pessoas|gente|quantos (estao|tem) aqui)\b/,cmd:'quantas pessoas tem aqui?',more:'“avise quando entrar alguém”'},
 {id:'objetos',nome:'reconhecer objetos',kw:/\b(objetos?|coisas na (minha )?frente)\b/,cmd:'quais objetos você vê?'},
 {id:'3d',nome:'criar modelos 3D com o motor Gênesis (por texto, por foto ou escaneando; FLUX.1 schnell na Cloudflare e SF3D na nuvem), editar por voz com a IA e exportar GLB, OBJ ou STL',kw:/\b(modelo 3d|modelos 3d|3d|escultura|stl|glb|escane\w*)\b/,cmd:'crie um modelo 3D de uma caneca',more:'“transforme essa foto em 3D”, “separe as peças”, “refine o modelo”, “exporte em STL”',req:()=>typeof G29N==='function'&&!G29N()?(NATIVE?'o motor 3D não carregou':'o motor 3D só roda no app Android'):null},
 {id:'impressora',nome:'acompanhar a K1 Max (andamento, câmera, aviso ao terminar; não prepara nem fatia arquivos)',kw:/\b(impressora|k1|creality|imprimir)\b/,cmd:'como está a impressora?'},
 {id:'lembretes',nome:'lembretes e alarmes',kw:/\b(lembrete|lembrar|alarme|timer|temporizador|despertador)\b/,cmd:'me lembre de beber água às 15h'},
 {id:'mensagens',nome:'ler mensagens',kw:/\b(mensage\w*|whatsapp|telegram|sms|notificac\w*)\b/,cmd:'o que chegou no WhatsApp?',req:()=>cfg.msgs===false?'a leitura de mensagens está desligada':null},
 {id:'ligacao',nome:'ligar para alguém',kw:/\b(ligar para|ligue para|ligacao|telefonar|contatos?)\b/,cmd:'ligue para Maria'},
 {id:'apps',nome:'abrir apps',kw:/\b(abrir (o )?app|aplicativos?)\b/,cmd:'abra o WhatsApp'},
 {id:'musica',nome:'tocar música',kw:/\b(musica|spotify|tocar)\b/,cmd:'toque Legião Urbana no Spotify'},
 {id:'celular',nome:'controlar o celular',kw:/\b(wi-?fi|bluetooth|dados moveis|modo aviao|lanterna|volume|brilho)\b/,cmd:'ligue o Bluetooth'},
 {id:'casa',nome:'casa inteligente',kw:/\b(casa inteligente|lampada|tomada|ar condicionado|home assistant)\b/,cmd:'acenda a luz da sala',req:()=>!(cfg.ha&&cfg.ha.url)&&!cfg.haUrl?'falta configurar a casa inteligente':null},
 {id:'controle',nome:'controle remoto infravermelho',kw:/\b(controle remoto|infravermelho)\b/,cmd:'abrir controle remoto'},
 {id:'arquivos',nome:'arquivos gerados',kw:/\b(arquivos?|pdf|documentos?|downloads)\b/,cmd:'mostre os arquivos de hoje'},
 {id:'internet',nome:'pesquisar na internet',kw:/\b(internet|pesquis\w*|google|site|link|noticias)\b/,cmd:'pesquise as notícias de hoje'},
 {id:'traducao',nome:'traduzir',kw:/\b(traduz\w*|traducao)\b/,cmd:'traduza “bom dia” para inglês'},
 {id:'imagens',nome:'gerar imagens',kw:/\b(gerar? (uma )?imagem|desenh\w*)\b/,cmd:'gere uma imagem de um robô'},
 {id:'codigo',nome:'programar',kw:/\b(codigo|programa\w*)\b/,cmd:'crie um código em Python que…'},
 {id:'combate',nome:'modo de combate',kw:/\b(combate|luta|golpes?|boxe|treino)\b/,cmd:'modo de combate'},
 {id:'holograma',nome:'hologramas do Gênesis na realidade aumentada (pedestal na mesa, visão explodida, modo normal, pirâmide holográfica e vídeo)',kw:/\b(holograma\w*|holografic\w*|piramide)\b/,cmd:'gere um holograma de um dragão',more:'“mostre o holograma”, “explodir”, “pirâmide holográfica”, “grave um vídeo do holograma”',req:()=>typeof G29N==='function'&&!G29N()?(NATIVE?'o motor 3D não carregou':'o motor 3D só roda no app Android'):null},
 {id:'ra',nome:'realidade aumentada',kw:/\b(realidade aumentada|ar ?core)\b/,cmd:'realidade aumentada'},
 {id:'relogio',nome:'ler o relógio',kw:/\b(relogio|batimentos|frequencia cardiaca|coracao)\b/,cmd:'conectar relógio'},
 {id:'pc',nome:'controlar o PC',kw:/\b(pc|computador)\b/,cmd:'conectar ao PC por QR'},
 {id:'memoria',nome:'memória sobre você',kw:/\b(memoria|o que (voce )?sabe sobre mim|lembra de mim)\b/,cmd:'o que você sabe sobre mim?'},
 {id:'backup',nome:'backup',kw:/\bbackup\b/,cmd:'faça um backup'}];
const CAP28_Q=/^(e |mas )?(voce|vc|tu|genesis|jenesis)?\s*(consegue|pode|sabe|tem acesso|tem como|e capaz de|da (pra|para)|esta conseguindo)\b|\b(voce|vc) (consegue|pode|sabe|tem acesso|tem como|e capaz|enxerga|ve)\b|\btem acesso (a|ao|a minha|as|aos|à)\b|^(da|e) (pra|para|possivel)\b/;
const CAP28_DEV=/\b(camera|microfone|sensor\w*|arquivos?|fotos?|galeria|contatos?|mensage\w*|ligac\w*|apps?|aplicativos?|celular|internet|localizacao|gps|bluetooth|wi-?fi|tela|notificac\w*|calendario|agenda|e-?mail|banco|conta bancaria|senha|pc|computador|carro|tv|televisao|geladeira|porta|fechadura|alarme da casa|camera de seguranca|drone|robo)\b/;
const CAP28_ACC=/\b(acess\w*|us[ae]r? (a|o|minha|meu)|abr\w* (a|o|minha|meu)|lig\w* (a|o|minha|meu)|ativ\w* (a|o|minha|meu))\b/;
function cap28Build(){const snap={v:AUREN.v,t:Date.now(),n:CAP28.length,items:CAP28.map(c=>({id:c.id,nome:c.nome,cmd:c.cmd}))};try{kvPut('cap28',snap);}catch(e){}V28.cap=snap;return snap;}
(function cap28Init(){let s=null;try{s=kvGet('cap28');}catch(e){}if(!s||s.v!==AUREN.v||s.n!==CAP28.length)cap28Build();else V28.cap=s;})();
function cap28Find(n){let best=null;for(const c of CAP28)if(c.kw.test(n)){best=c;break;}return best;}
function cap28Answer(c){let why=null;try{why=c.req?c.req():null;}catch(e){}
  return why?`Tenho essa função (${c.nome}), mas agora ${why}. Depois é só dizer: “${c.cmd}”.`:`Tenho, ${U()}: ${c.nome}. Diga: “${c.cmd}”.${c.more?` Também: ${c.more}.`:''}`;}
/* última etapa antes do Groq: pergunta de capacidade ou pedido de acesso que bate com o catálogo */
function cap28Route(raw,n){
  const isQ=CAP28_Q.test(n),isAcc=CAP28_ACC.test(n);if(!isQ&&!isAcc)return null;
  const c=cap28Find(n);if(c)return cap28Answer(c);
  if(isQ&&CAP28_DEV.test(n))return `Não tenho essa função, ${U()}.`;
  return null;}
/* rede de segurança: se o Groq negar algo que está no catálogo, o Gênesis corrige na hora */
const CAP28_DENY=/\bn[aã]o (tenho|possuo) (acesso|como acessar|a capacidade|capacidade|permiss[aã]o)|\bn[aã]o consigo (ver|acessar|enxergar|ouvir|usar|ler)|\bcomo (uma )?(ia|intelig[eê]ncia artificial|modelo de linguagem|assistente virtual)\b|\bn[aã]o posso (acessar|ver|controlar|usar)/i;
if(typeof think==='function'){const _think28=think;think=async function(text,onPartial){const r=await _think28.apply(this,arguments);
  try{if(r&&r.src==='Groq'&&CAP28_DENY.test(r.text||'')){const c=cap28Find(norm(text));if(c){const fix=' Correção: '+cap28Answer(c);try{if(r.streamed)await r.streamed;}catch(e){}speak(fix);return {...r,text:(r.text||'')+fix,streamed:null};}}}catch(e){}
  return r;};}

/* ======================================================= sua fala interrompe o Gênesis (barge-in) */
const barge28Mode=()=>{const m=cfg.barge||'normal';if(m==='off')return 'off';return (typeof CB!=='undefined'&&CB.on)?'combate':m;};
function barge28Arm(on){if(!(typeof NATIVE!=='undefined'&&NATIVE&&typeof AurenNative.bargeArm==='function'))return;if(on&&V28.noBarge)return;const m=barge28Mode();try{AurenNative.bargeArm(!!on&&m!=='off',m);}catch(e){}}
if(typeof setState==='function'){const _ss28=setState;setState=function(s){const prev=state;const r=_ss28.apply(this,arguments);
  if(s==='speaking'&&prev!=='speaking')barge28Arm(true);else if(prev==='speaking'&&s!=='speaking')barge28Arm(false);return r;};}
/* depois de cortar, nada da resposta antiga volta a tocar */
if(typeof Speaker!=='undefined'){const _pb=Speaker.begin.bind(Speaker),_pp=Speaker.push.bind(Speaker);Speaker.begin=function(){this.muted=false;return _pb();};Speaker.push=function(t,l){if(this.muted)return;return _pp(t,l);};}
window.__bargeIn=()=>{if(state!=='speaking')return;V28.bargeT=Date.now();
  try{aiCancel();}catch(e){}Speaker.muted=true;stopSpeaking();showSub('Pode falar…','you');
  let n=0;const go=()=>{if(listening)return;if(busy&&n++<30){setTimeout(go,60);return;}try{if(typeof useWhisper==='function'&&useWhisper()&&typeof whisperListen==='function')whisperListen();else{startListening.t=0;startListening();}}catch(e){}};setTimeout(go,40);};
/* a palavra “Gênesis” dita por você vale mesmo quando a frase do Gênesis também tem “Gênesis” */
if(typeof window.__wakeHit==='function'){const _wh28=window.__wakeHit;window.__wakeHit=function(){
  try{if(state==='speaking'&&Speaker.hasAuren&&typeof AurenNative.bargeRecent==='function'&&+AurenNative.bargeRecent()<900){Speaker.hasAuren=false;aiCancel();Speaker.muted=true;}}catch(e){}
  return _wh28.apply(this,arguments);};}

/* ======================================================= roteador da v28 */
async function v28Route(raw,n,pre){
  /* resposta a uma pergunta do Gênesis */
  if(V28.ask){const r=await ask28Answer(raw,n);if(r!=null)return r;}
  /* configurações por voz */
  {const r=await set28Route(raw,n);if(r!=null)return r;}
  /* foto e vídeo automáticos */
  const isQ28=/^(como|qual|quais|por que|porque|quando|onde|quem|o que e|e possivel|da pra|da para)\b/.test(n);
  if(!isQ28&&/\b(tir\w*|bat[ae]\w*|faz\w*|faca)\b.*\bfotos?\b|\bfotograf\w*\b/.test(n)&&!/\b(galeria|escolh\w*|arquivo|existente|salvas?|minhas fotos|da tela|print|backup|apag\w*|organiz\w*|envi\w*|mand\w*|compartilh\w*|junt\w*|pdf|album|edit\w*|das fotos|de fotos|bateria)\b/.test(n)&&!/\b(foto de perfil|papel de parede)\b/.test(n))return photo28(raw,n);
  if(!isQ28&&/\b(grav\w*|film\w*|registr\w*)\b.*\b(video|segundos|filme|clipe)\b|\b(grav\w*|film\w*) e analis\w*\b|\bfilme (\d+|dez|cinco|quinze) segundos\b/.test(n)&&!/\b(tela|nota de voz|lembrete|mensagem de voz)\b/.test(n)&&!(/\baudio\b/.test(n)&&!/\bvideo\b/.test(n)))return video28(raw,n);
  /* sensores */
  {const r=await sens28Route(raw,n);if(r!=null)return r;}
  /* pessoas */
  if(/\b(pare|para|pode parar|chega) de (avisar|vigiar|olhar)\b|\b(desliga|desligue) o aviso de pessoas\b/.test(n)){return watch28Stop()?`Parei de avisar, ${U()}.`:`Eu não estava avisando, ${U()}.`;}
  if(/\b(avis\w*|me (diga|fala|fale)) quando (entrar|chegar|aparecer|passar) (alguem|gente|uma pessoa|pessoas)\b|\bfique de olho (em quem entra|na porta)\b/.test(n))return watch28Start();
  if(/\bquant[ao]s pessoas\b|\bquanta gente\b|\btem (alguem|gente|pessoas?) (aqui|ai|na frente|na sala)\b/.test(n)&&!(typeof CB!=='undefined'&&CB.on&&/\bround\b/.test(n)))return people28Count();
  /* memória do ambiente */
  if(typeof amb28Route==='function'){const r=await amb28Route(raw,n);if(r!=null)return r;}
  /* “o que você está vendo?” com a câmera do HUD desligada */
  if(/\b(o que (voce )?(esta |ta )?(ve|vendo)|o que (voce )?ve (na|pela) camera|o que tem (na|a) minha frente|descrev\w* (o que|a cena|o ambiente))\b/.test(n)&&!/\b(como (isso |isto )?funciona|consert\w*)\b/.test(n)){
    const hv=$('#hudcam');if(!(HUD.stream&&hv&&hv.videoWidth)&&!(typeof arl!=='undefined'&&arl.on))return look28(raw,n);}
  return null;}
SKILLS.unshift({n:'v28',t:/./,run:(m,raw,n)=>v28Route(raw,n,false)});
SKILLS.push({n:'cap28',t:/./,run:(m,raw,n)=>cap28Route(raw,n)});
if(typeof vuiRoute==='function'){const _vui28=vuiRoute;vuiRoute=async function(text,n){let r=null;try{r=await v28Route(text,n,true);}catch(e){console.warn('v28',e);}if(r!=null)return r;return _vui28.apply(this,arguments);};}

/* ======================================================= configurações da v28 (abertas por voz) */
function set28Inject(){const m=document.getElementById('modal');if(!m||document.getElementById('g28'))return;const last=[...m.querySelectorAll('.grp')].pop();if(!last)return;
  last.insertAdjacentHTML('afterend',`<div class="grp" id="g28"><div class="grp-t">Gênesis v28</div>
<div class="set-row"><span class="t">Interromper quando eu falar<small>Sua voz corta a fala do Gênesis e ele já ouve o novo pedido. Com fone de ouvido funciona melhor.</small></span><select id="barge28"><option value="off">Desligado</option><option value="normal">Normal</option><option value="sensivel">Sensível</option></select></div>
<div class="set-row"><span class="t">Gesto de reserva<small>Segurar o relógio (ou o nome Gênesis) por 2 segundos abre estas configurações</small></span><input id="setg28" type="checkbox"></div>
<div class="set-row"><span class="t">Memória do ambiente<small>Com a câmera ligada, lembra onde viu os objetos (sem guardar imagens e sem pessoas)</small></span><input id="amb28" type="checkbox"></div>
<div class="set-row"><span class="t">Prédios extras do Overture Maps<small>Na cidade 3D, completa as casas que o OpenStreetMap não tem (experimental)</small></span><input id="ov28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: visão nativa<small>Câmera e pontos do corpo no lado nativo, até 60 quadros por segundo</small></span><input id="cbn28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: modo análise ao entrar<small>Contorno, alcance, etiquetas e previsão do golpe</small></span><input id="cba28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: dicas por voz<small>Golpes, guarda, alcance (desligado: só na tela)</small></span><input id="cbv28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: vibrar nas dicas</span><input id="cbvb28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: mostrar pontos do corpo</span><input id="cbp28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: mostrar pontos das mãos</span><input id="cbm28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: descrever pessoas ao entrar<small>Quantas, estatura e porte (só categorias, com “aparenta”)</small></span><input id="cbd28" type="checkbox"></div>
<div class="set-row"><span class="t">Combate: alerta de objeto vindo</span><input id="cbo28" type="checkbox"></div></div>`);}
if(typeof openSettings==='function'){const _os28=openSettings;openSettings=function(){_os28.apply(this,arguments);try{set28Inject();const g=id=>document.getElementById(id);
  g('barge28').value=cfg.barge||'normal';g('setg28').checked=cfg.setGesture!==false;g('amb28').checked=cfg.amb!==false;g('ov28').checked=cfg.ov28!==false;
  g('cbn28').checked=cfg.cb.nativo!==false;g('cba28').checked=cfg.cb.analise!==false;g('cbv28').checked=!!cfg.cb.voz;g('cbvb28').checked=!!cfg.cb.vib;g('cbp28').checked=!!cfg.cb.pontos;g('cbm28').checked=!!cfg.cb.maos;g('cbd28').checked=cfg.cb.pessoas!==false;g('cbo28').checked=cfg.cb.alertaObj!==false;}catch(e){console.warn('v28 ⚙',e);}};}
try{set28Inject();}catch(e){}
document.getElementById('saveSet')&&document.getElementById('saveSet').addEventListener('click',()=>{try{const g=id=>document.getElementById(id);if(!g('g28'))return;
  cfg.barge=g('barge28').value;cfg.setGesture=g('setg28').checked;cfg.amb=g('amb28').checked;cfg.ov28=g('ov28').checked;
  Object.assign(cfg.cb,{nativo:g('cbn28').checked,analise:g('cba28').checked,voz:g('cbv28').checked,vib:g('cbvb28').checked,pontos:g('cbp28').checked,maos:g('cbm28').checked,pessoas:g('cbd28').checked,alertaObj:g('cbo28').checked});saveCfg();}catch(e){}});
/* aviso único sobre o botão de configurações */
setTimeout(()=>{if(cfg.v28aviso)return;cfg.v28aviso=1;try{saveCfg();}catch(e){}toast('O botão ⚙ saiu: diga “abrir configurações do Gênesis” ou segure o relógio por 2 segundos.',9000);},6000);
if(typeof CAL_MOD==='object')Object.assign(CAL_MOD,{'Visão nativa (v28)':'Vision Engine','Sensores do celular':'Vision Engine','Interrupção por voz':'Voice Engine','Catálogo de funções':'AI Engine','Memória do ambiente':'Memory Engine'});
AUREN.reg('base28','Gênesis v28','Câmera sob demanda, sensores, catálogo de funções, interrupção por voz e configurações por voz',()=>({s:'ok',d:`catálogo com ${V28.cap?V28.cap.n:CAP28.length} funções · interromper: ${cfg.barge||'normal'}${typeof AurenNative!=='undefined'&&typeof AurenNative.bargeArm==='function'?'':' (só no app Android)'}`}));
