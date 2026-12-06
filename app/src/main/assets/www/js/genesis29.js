/* ======================================================= v29: GÊNESIS — MOTOR DE MODELOS 3D E HOLOGRAMAS
   O assistente agora se chama Gênesis e usa o motor Gênesis (app Android) para tudo o que é 3D:
   • texto → Groq (planeja e melhora o pedido) → FLUX.1 schnell na Cloudflare (texto → imagem, 2 a 4 imagens conferidas e escolhidas pela IA) → SF3D na nuvem (imagem → 3D)
     → núcleo C++ no celular (volume, reparo, peças, refino, textura);
   • foto da câmera ou da galeria → 3D; escaneamento guiado; modelos da biblioteca 3D (Thingiverse, Sketchfab…);
   • hologramas na realidade aumentada do app: pedestal, anéis de luz, feixe, visão explodida, pirâmide e vídeo;
   • exportar GLB, OBJ e STL; galeria, desfazer/refazer, refinar, corrigir, separar e juntar peças.
   Saíram do app: o gerador 3D antigo (peças paramétricas, CAD, montagens, escultor orgânico, fusão), os hologramas
   desses modelos e a preparação para impressão (3MF, fatiar, mandar para a Creality). A K1 Max (andamento,
   câmera, aviso ao terminar) e a pesquisa na biblioteca 3D continuam.
   Tudo por voz; as opções do motor ficam em Configurações › “Modelos 3D e hologramas”. */
const G29={st:{},t:0,gal:null,galT:0,gk:null,hud:null,lastPct:-1,said:{}};
const G29N=()=>{try{return NATIVE&&typeof window.GenesisNative!=='undefined'&&GenesisNative.available();}catch(e){return false;}};
const g29J=s=>{try{return JSON.parse(s);}catch(e){return null;}};
function g29St(){if(!G29N())return null;const j=g29J(GenesisNative.status());if(j&&j.ready!==undefined)G29.st=j;return j;}
const g29Busy=()=>{const s=g29St();return !!(s&&s.busy);};
const g29Has=()=>{const s=g29St();return !!(s&&s.hasMesh);};
const g29Touch=()=>{G29.t=Date.now();};
const g29Recent=()=>Date.now()-G29.t<45*60000;
const G29_NO=()=>NATIVE?`O motor 3D do Gênesis não carregou neste aparelho, ${U()}. Veja o registro em Configurações › Modelos 3D e hologramas.`
  :`Os modelos 3D e hologramas do Gênesis rodam no app Android, ${U()}. Aqui no navegador eu não consigo gerar.`;

/* ---------- a chave do Groq é a mesma do assistente (fica só no celular) ---------- */
function g29SyncGroq(force){if(!G29N())return;const k=cfg.groqKey||'';if(!force&&k===G29.gk)return;G29.gk=k;
  try{GenesisNative.setGroq(k,cfg.groqModel||'',cfg.groqVision||'');}catch(e){}}
if(typeof saveCfg==='function'){const _sc29=saveCfg;saveCfg=function(){const r=_sc29.apply(this,arguments);try{g29SyncGroq(false);}catch(e){}return r;};}

/* ---------- eventos do motor (progresso, fim, exportar, vídeo) ---------- */
function g29Say(t,tag){if(!t)return;toast(t,9000);addMsg('assistant',t,tag||'Gênesis 3D');
  if(typeof appHidden!=='undefined'&&appHidden&&typeof bgCard==='function')bgCard('answer',t);
  if(typeof busy!=='undefined'&&!busy&&!listening)speak(t);else setTimeout(()=>{if(!busy)speak(t);},3500);}
function g29Chip(){
  let el=G29.hud;if(!el){el=document.createElement('div');el.id='g29chip';
    el.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;transform:translateX(-50%);z-index:60;padding:6px 14px;border-radius:16px;background:rgba(10,15,46,.88);border:1px solid rgba(77,217,255,.55);color:#bdf3ff;font:600 12px system-ui;letter-spacing:.4px;display:none;max-width:86vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer';
    el.onclick=()=>{try{GenesisNative.studio('');}catch(e){}};document.body.appendChild(el);G29.hud=el;}
  const s=G29.st||{};
  if(s.busy){el.textContent=`◈ ${s.title||'Gerando'} · ${Math.round((s.progress||0)*100)}%${s.paused?' · pausado':''}${s.queue?` · +${s.queue} na fila`:''}`;el.style.display='block';}
  else if(s.recording){el.textContent=`◈ Gravando o vídeo do holograma · ${s.recPct||0}%`;el.style.display='block';}
  else el.style.display='none';
}
window.__g29ev=ev=>{
  if(!ev)return;if(ev.s)G29.st=ev.s;
  if(ev.t==='state'){g29Chip();return;}
  if(ev.t==='done'){g29Chip();const o=String(ev.outcome||'');g29Touch();
    if(/^pronto/.test(o)){const s=ev.s||{};const via=/várias vistas/.test(o)?' O 3D veio das várias vistas.':/nuvem/.test(o)?' O 3D veio do SF3D na nuvem.':'';
      const ar=s.ar?' Já está na mesa.':' Vou pôr na mesa: aponte a câmera para a mesa.';
      g29Say(`Pronto, ${U()}: ${ev.title||'o modelo'}${s.tris?` (${Number(s.tris).toLocaleString('pt-BR')} triângulos)`:''}.${via}${ar}`);
      const flow=G29.arAfter&&Date.now()-G29.arAfter<3600000;
      if(s.hasMesh&&(flow||cfg.g29&&cfg.g29.autoAr)){G29.arAfter=0;try{if(!s.ar)GenesisNative.arOpen();GenesisNative.arCmd('posicionar-auto',0);}catch(e){}}}
    else if(/^cancel/.test(o))g29Say(`${ev.title||'A tarefa'} foi cancelada, ${U()}.`);
    else g29Say(`Não consegui terminar ${ev.title||'o modelo'}, ${U()}: ${o.replace(/^erro:\s*/,'')}.`);
    return;}
  if(ev.t==='export'){g29Touch();
    if(ev.ok)g29Say(`Salvei em Download/Genesis, ${U()}: ${(ev.files||[]).slice(0,3).join(', ')}${(ev.files||[]).length>3?` e mais ${ev.files.length-3}`:''}${ev.kind==='stl'?` (${Math.round(ev.mm||0)} mm de altura)`:''}.`);
    else g29Say(`Não consegui exportar, ${U()}: ${ev.err||'erro'}.`);return;}
  if(ev.t==='video'){g29Chip();g29Touch();
    if(ev.ok)g29Say(`Vídeo do holograma${ev.pyramid?' (pirâmide)':''} salvo em Filmes/Genesis, ${U()}.`);
    else g29Say(`O vídeo falhou, ${U()}: ${ev.err||'erro'}.`);return;}
  if(ev.t==='cftest'){if(ev.ok)g29Say(`Cloudflare funcionando, ${U()}: o FLUX gerou a imagem de teste em ${Math.round(ev.secs||0)} segundos.`);
    else g29Say(`O teste da Cloudflare falhou, ${U()}: ${ev.err||'erro'}.`);return;}
  if(ev.t==='arvideo'){g29Touch();if(ev.ok)g29Say(`Vídeo da realidade aumentada salvo em Filmes/Genesis, ${U()}.`);else g29Say(`A gravação da realidade aumentada falhou, ${U()}: ${ev.err||'erro'}.`);return;}
  if(ev.t==='log'){const l=String(ev.line||'');if(l&&!G29.said[l]){G29.said[l]=1;toast(l.slice(0,160),7000);}}
};

/* v30: peça tocada no holograma (a tela de RA avisa): fala o nome e guarda para “junte com a 2”, “esconda essa” */
window.__g29sel=(i,name)=>{G29.sel={i,name:name||'',t:Date.now()};const t=`Peça ${i+1}${name?`: ${name}`:''}.`;toast(t,4000);if(typeof busy==='undefined'||!busy)speak(t);};
const g29Sel=()=>G29.sel&&Date.now()-G29.sel.t<300000?G29.sel:null;

/* v30: pedidos anteriores (“faça igual à caneca de ontem, só que vermelha”) */
function g29Hist(){return (kvGet('g29hist',[])||[]);}
function g29HistAdd(pedido){try{const L=g29Hist();L.push({t:Date.now(),p:pedido,n:norm(pedido)});kvPut('g29hist',L.slice(-80));}catch(e){}}
function g29Same(raw,n){
  const m=n.match(/\b(igual|parecid\w*|mesm[oa]|como)\s+(a|o|à|ao|aquela|aquele|daquela|daquele)?\s*(.+?)\s+(de ontem|de hoje|de anteontem|da semana passada|anterior|que (eu )?(fiz|fizemos|criei|criamos|voce fez|voce criou|gerou))\b/);
  if(!m)return null;
  const alvo=m[3].replace(/^(a|o|as|os|uma|um)\s+/,'').trim();
  const mud=(n.split(/\b(so que|mas|porem|com a diferenca que)\b/).slice(2).join(' ')||'').trim();
  const day=86400000,now=new Date(),d0=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  const win=/ontem/.test(m[4])&&!/anteontem/.test(m[4])?[d0-day,d0]:/anteontem/.test(m[4])?[d0-2*day,d0-day]:/hoje/.test(m[4])?[d0,d0+day]:/semana/.test(m[4])?[d0-14*day,d0-6*day]:[0,Date.now()];
  const words=alvo.split(' ').filter(w=>w.length>2);
  const L=g29Hist().filter(h=>h.t>=win[0]&&h.t<win[1]&&words.every(w=>h.n.includes(w))).sort((a,b)=>b.t-a.t);
  const L2=L.length?L:g29Hist().filter(h=>words.some(w=>h.n.includes(w))).sort((a,b)=>b.t-a.t);
  if(!L2.length)return `Não achei ${alvo} ${m[4]} nos pedidos que eu guardei, ${U()}. Diga o pedido inteiro, por exemplo: “crie um modelo 3D de ${alvo}”.`;
  const old=L2[0];const novo=mud?`${old.p}, ${mud}`:old.p;
  const st=g29St()||{};if(st.flux===false)return G29_CF();
  const r=GenesisNative.genText(novo,false);if(r==='ok')g29HistAdd(novo);
  return g29Gen(r,`de novo “${old.p}”${mud?`, só que ${mud}`:''}`);}
const G29_CF=()=>`Para criar pelo texto eu preciso da Cloudflare, ${U()}: abra Configurações › Modelos 3D e hologramas e coloque o ID da conta e o token do Workers AI. Foto → 3D funciona sem ela.`;

/* ---------- foto para o 3D ---------- */
async function g29Photo(src){
  if(src!=='galeria'){try{const u=typeof hudShot==='function'?hudShot(1536):null;if(u)return u.split(',')[1];}catch(e){}}
  const p=await getPhoto(src==='galeria'?'galeria':'camera');return p&&p.b64?p.b64:null;}

/* ---------- textos ---------- */
const G29_GEN=/\b(gere|gera|gerar|crie|cria|criar|faca|faz|fazer|modele|modela|modelar|monte|construa|projete|desenhe|produza|quero|preciso|me de|transform\w*|convert\w*|vir[ae]|recri\w*)\b/;
const G29_MAKE=/\b(gere|gera|gerar|crie|cria|criar|faca|faz|fazer|modele|modela|modelar|monte|construa|projete|desenhe|produza|recri\w*|transform\w*|convert\w*)\b/;
const G29_SHOW=/\b(mostr\w*|ver|veja|abr\w*|exib\w*|coloqu\w*|coloca|poe|ponha|projet\w*|traz\w*)\b/;
const G29_LIB=/\b(thing\s?i?verse|thingverse|sketchfab|printables|maker\s?world|myminifactory|smithsonian|nasa|nih 3d|biblioteca|internet|baix\w*|pesquis\w*|procur\w*|busqu\w*|busca)\b/;
const G29_3D=/\b(3d|modelo 3d|modelos 3d|stl|glb|holograma|hologramas|holografic\w*|escultura|miniatura)\b/;
const G29_MAPX=/\b(mapa|cidade|bairro|rua|ambiente|sala|quarto|comodo|casa (inteira|toda))\b/;
const G29_IMG=/\b(foto|fotos|imagem|imagens|camera|galeria|isso aqui|isto aqui|esse objeto|este objeto|desse objeto|deste objeto|o que (a camera|voce) (ve|esta vendo)|na minha frente|na minha mao)\b/;
const G29_HELP=`Com o motor Gênesis eu crio modelos 3D e hologramas, ${U()}. Diga, por exemplo: “crie um modelo 3D de uma caneca”, “crie uma caneca e mostre na mesa”, “faça igual à caneca de ontem, só que vermelha”, “transforme essa foto em 3D”, “escanear um objeto”, “mostre o holograma”, “explodir”, “modo normal”, “pirâmide holográfica”, “deixe com 10 centímetros de altura”, “ponha o vaso ao lado”, “grave a realidade aumentada”, “deixe a alça mais grossa”, “tire a base”, “separe as peças”, “refine o modelo”, “desfaça”, “exporte em STL”, “meus modelos 3D” e “abra o estúdio 3D”. Na mesa, toque numa peça para ouvir o nome e diga “junte com a 2” ou “esconda essa”. As opções ficam em Configurações › Modelos 3D e hologramas.`;
function g29Obj(raw){
  let s=String(raw||'').replace(/^\s*(g[eê]n[eê]sis|jenesis|genesys)[,\s]+/i,'').replace(/[.!?]+$/,'').trim();
  s=s.replace(/^(por favor[, ]+)?(me\s+)?(gere|gera|gerar|crie|cria|criar|fa[çc]a|faz|fazer|modele|modelar|monte|construa|projete|desenhe|produza|quero|preciso de|preciso|me d[eê])\s+/i,'');
  s=s.replace(/^(um|uma|o|a)?\s*(novo\s+)?(modelo|objeto|pe[çc]a|holograma|escultura|miniatura)?\s*(3\s?d|tridimensional)?\s*(hologr[aá]fic[oa])?\s*(por partes|em pe[çc]as)?\s*(de|do|da|dos|das|com)?\s+/i,'');
  s=s.replace(/\s+(em|no|como)\s+(3\s?d|holograma|stl)\b.*$/i,'').replace(/\b(em|no formato|para)\s+3\s?d\b/ig,'').replace(/\s+(por partes|em pe[çc]as)$/i,'').trim();
  return s;}
function g29Num(n){const m=n.match(/\b(\d+(?:[.,]\d+)?)\s*(mm|milimetros?|cm|centimetros?|m|metros?)\b/);if(!m)return 0;const v=parseFloat(m[1].replace(',','.'));return /^c/.test(m[2])?v*10:/^m(m|ili)/.test(m[2])?v:v*1000;}
const G29_ORD={primeir:1,segund:2,terceir:3,quart:4,quint:5,sext:6,setim:7,oitav:8,non:9,decim:10,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10};
function g29Ints(n){const out=[];for(const m of n.matchAll(/\b(\d{1,2}|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa]|setim[oa]|oitav[oa]|non[oa]|decim[oa]|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/g)){const w=m[1];out.push(/^\d/.test(w)?+w:G29_ORD[w.replace(/[oa]$/,'')]||G29_ORD[w]);}return out.filter(x=>x>0);}

/* ---------- respostas das ações ---------- */
function g29Gen(r,what){
  if(r==='ok'){g29Touch();const s=g29St()||{};const q=s.busy&&s.queue?` Está na fila (${s.queue}).`:'';
    return `Gerando ${what}, ${U()}.${q} ${s.groq?'':'Sem a chave do Groq eu gero direto, sem planejar nem conferir. '}Leva alguns minutos; pode minimizar que eu aviso quando ficar pronto.`;}
  if(r==='fila')return `A fila do motor está cheia (10 pedidos), ${U()}. Diga “limpe a fila” ou espere terminar.`;
  if(r==='imagem')return `Não consegui ler a imagem, ${U()}.`;
  if(r==='vazio')return `Modelo 3D de quê, ${U()}?`;
  if(r==='nao-pronto')return G29_NO();
  return `O motor 3D respondeu: ${r}.`;}
function g29Busy1(r){return r==='ocupado'?`O motor está ocupado com outra tarefa, ${U()}. Espere terminar (diga “como está o modelo?”).`:r==='sem'?`Ainda não há modelo aberto, ${U()}. Diga “crie um modelo 3D de …”.`:null;}

async function g29GenImage(raw,n){
  const holo=/\b(recri\w*|reimagin\w*|foto de (um|uma) holograma|desse holograma|deste holograma)\b/.test(n);
  const src=/\b(galeria|da foto que|escolh\w*|do celular)\b/.test(n)?'galeria':'camera';
  showSub(src==='galeria'?'Escolha a foto…':'Fotografando…');
  const b64=await g29Photo(src);if(!b64)return `Não recebi a foto, ${U()}.`;
  const label=g29Obj(raw).replace(/\b(dessa|desta|da|a|essa|esta)?\s*(foto|imagem|camera)\b.*$/i,'').trim().slice(0,60)||(holo?'holograma':'foto');
  return g29Gen(GenesisNative.genImage(b64,label,holo),holo?'o objeto recriado pela IA':'o modelo 3D da foto');}

function g29Status(){
  const s=g29St();if(!s)return G29_NO();
  if(s.busy){const pr=Math.round((s.progress||0)*100);
    return `${s.title||'Gerando'}: ${pr}%${s.stage?`, etapa ${s.stage}`:''}${s.paused?` (pausado${s.pauseReason?': '+s.pauseReason:''})`:''}${s.remaining?`, falta ${s.remaining}`:''}${s.queue?`. Mais ${s.queue} na fila`:''}, ${U()}.`;}
  if(s.recording)return `Gravando o vídeo do holograma: ${s.recPct||0}%, ${U()}.`;
  if(s.separating)return `Separando as peças, ${U()}.`;
  if(!s.hasMesh)return `Nenhum modelo aberto agora, ${U()}. Diga “crie um modelo 3D de …” ou “meus modelos 3D”.`;
  const p=s.parts>=2?`, ${s.parts} peças`:s.parts===1?', uma peça só':'';
  return `Modelo aberto: ${s.label||'sem nome'}, ${Number(s.tris).toLocaleString('pt-BR')} triângulos${p}${s.textured?', com textura':''}${s.lastOutcome?`. Última tarefa: ${s.lastOutcome}`:''}, ${U()}.`;}

function g29Ar(cmd,v){
  const s=g29St()||{};
  if(cmd==='abrir'){if(!s.hasMesh&&!s.busy)return `Ainda não há modelo para pôr na mesa, ${U()}. Diga “crie um modelo 3D de …” ou “meus modelos 3D”.`;
    if(s.ar)return `Já está na mesa, ${U()}.`;
    GenesisNative.arOpen();g29Touch();return `Pondo ${s.label||'o modelo'} na mesa, ${U()}: aponte a câmera para a mesa.`;}
  const r=GenesisNative.arCmd(cmd,v||0);g29Touch();
  if(cmd==='explodir'){if(r==='sem')return `Ainda não há modelo aberto, ${U()}.`;if(r==='uma')return `Este modelo ficou como uma peça só, ${U()}.`;
    if(r==='separando')return `Separando as peças; ${s.ar?'já explode na mesa':'quando terminar, diga “mostre o holograma” para ver explodido'}, ${U()}.`;
    return `Visão explodida: ${r.split(':')[1]||'várias'} peças, ${U()}.${s.ar?'':' Diga “mostre o holograma” para ver na mesa.'}`;}
  const T={montar:'Montado',holograma:'Modo holograma',normal:'Modo normal, com as cores',girar:'Girando',parar:'Parei de girar',virar:'Virei',reposicionar:'Aponte a câmera para o novo lugar na mesa',maior:'Maior',menor:'Menor',fechar:'Tirei o modelo da mesa','sair-piramide':'Saí da pirâmide'};
  return `${T[cmd]||'Feito'}, ${U()}.`;}

function g29Gallery(){
  let L=g29J(GenesisNative.gallery())||[];G29.gal=L;G29.galT=Date.now();
  if(!L.length)return `A galeria do Gênesis está vazia, ${U()}.`;
  L=L.slice().sort((a,b)=>b.time-a.time);G29.gal=L;
  return `Você tem ${L.length} modelo${L.length>1?'s':''} na galeria, ${U()}. Os últimos: ${L.slice(0,5).map((e,i)=>`${i+1}, ${e.label||'sem nome'}`).join('; ')}. Diga “abra o 1”, por exemplo.`;}
function g29OpenGal(i){
  if(!G29.gal)g29Gallery();const L=G29.gal||[];const e=L[i];if(!e)return `Não achei o modelo ${i+1} na galeria, ${U()}.`;
  const all=g29J(GenesisNative.gallery())||[];const idx=all.findIndex(x=>x.time===e.time);
  const r=GenesisNative.openGallery(idx);if(r==='ocupado')return g29Busy1(r);if(r==='nao')return `Não consegui abrir esse modelo, ${U()}.`;
  g29Touch();return `Abri ${e.label||'o modelo'}, ${U()}. Diga “mostre o holograma” para ver na mesa.`;}

/* ---------- ajustes por voz ---------- */
function g29SetVoice(n){
  const set=(k,v,t)=>{GenesisNative.setPref(k,String(v));return `${t}, ${U()}.`;};
  const on=/\b(lig\w*|ativ\w*|use|usar|quero)\b/.test(n)&&!/\b(deslig\w*|desativ\w*|sem)\b/.test(n);
  let m;
  if(/\btextura\w*\b/.test(n)&&(m=n.match(/\b(512|1024|2048)\b/)))return set('texSize',+m[1],`Textura de ${m[1]} pixels`);
  if(/\btextura\w*\b/.test(n)&&/\b(lig\w*|deslig\w*|ativ\w*|desativ\w*|com|sem)\b/.test(n))return set('textures',on||/\bcom\b/.test(n),(on||/\bcom\b/.test(n))?'Texturas ligadas':'Texturas desligadas');
  if(/\bresolucao\b/.test(n)&&(m=n.match(/\b(96|128|160|192|256)\b/)))return set('res',+m[1],`Resolução ${m[1]}`);
  if(/\bnucleos?\b/.test(n)&&(m=n.match(/\b(2|4|6|8)\b/)))return set('threads',+m[1],`${m[1]} núcleos`);
  if(/\b(candidatos?|imagens)\b/.test(n)&&(m=n.match(/\b(2|3|4|duas|tres|quatro)\b/))){const k={duas:2,tres:3,quatro:4}[m[1]]||+m[1];return set('cfImages',k,`${k} imagens do FLUX por pedido (a IA escolhe a melhor)`);}
  if(/\bpassos\b/.test(n)&&(m=n.match(/\b([4-8])\b/)))return set('cfSteps',+m[1],`${m[1]} passos no FLUX`);
  if(/\bplanejador\b/.test(n))return set('planner',on,on?'Planejador ligado':'Planejador desligado');
  if(/\brefin\w* automatic\w*\b/.test(n))return set('autoRefine',on,on?'Refino automático ligado':'Refino automático desligado');
  if(/\b(apu|npu|nnapi)\b/.test(n))return set('processor',on?'NNAPI':'CPU',on?'Usando a APU (NNAPI)':'Usando só a CPU');
  if(/\b(holograma|normal) (por padrao|como padrao)\b/.test(n))return set('arHolo',/holograma/.test(n),/holograma/.test(n)?'Na RA começa em holograma':'Na RA começa no modo normal');
  return null;}

/* ---------- roteador de voz ---------- */
async function g29Route(raw,n){
  if(!n)return null;
  if(G29N())g29St();
  const has3=G29_3D.test(n),q=(typeof isQuestion==='function'&&isQuestion(n))||(typeof CAP28_Q!=='undefined'&&CAP28_Q.test(n));
  /* gerar: verbo de criar, ou “quero/preciso” sem ser “quero ver/abrir…”; pesquisar na biblioteca não é gerar */
  const gen=!G29_LIB.test(n)&&(G29_MAKE.test(n)||G29_GEN.test(n)&&!G29_SHOW.test(n));
  const st=G29.st||{},ctx=g29Recent()||st.busy||st.ar||st.hasMesh&&/\b(modelo|holograma|peca|pecas|3d)\b/.test(n);
  /* ajuda */
  if(/\b(ajuda|comandos|o que (voce )?(sabe|pode|consegue) fazer)\b.*\b(3d|holograma\w*|modelos?)\b|\b(motor|estudio) (3d|genesis)\b.*\b(como funciona|o que faz)\b/.test(n))return G29_HELP;
  /* configurações do motor (a tela) */
  if(/\b(configurac\w*|ajustes|opcoes)\b.*\b(3d|holograma\w*|modelos?|sf3d|cloudflare|flux|motor)\b/.test(n)&&!/\b(celular|android)\b/.test(n)&&typeof openSettings28==='function')return openSettings28('Modelos 3D e hologramas');
  /* preparação para impressão: saiu */
  if(/\b(fati\w*|3mf|gcode|g-code|creality cloud|creality print)\b|\b(imprim\w*|mand\w*|envi\w*|coloqu\w*)\b.*\b(modelo|holograma|isso|ele|peca)\b.*\b(impressora|imprimir|k1)\b|^imprim\w*( (o|esse|este) (modelo|holograma))?$/.test(n)&&!/\b(como esta|andamento|camera|paus\w*|retom\w*|cancel\w*) (a )?impress/.test(n)){
    if(!G29N()||!g29Has())return `A preparação para impressão saiu do Gênesis, ${U()}. Eu cuido da K1 Max (andamento, câmera e aviso ao terminar), e o motor 3D exporta STL para você fatiar no Creality Print.`;
    confirmAct={until:Date.now()+30000,f:()=>{GenesisNative.export('stl',0,false);return `Exportando o STL, ${U()}.`;}};
    return `A preparação para impressão saiu do Gênesis, ${U()}. Posso exportar o modelo em STL para Download/Genesis, e você fatia no Creality Print. Quer? Diga “sim”.`;}
  /* abrir um arquivo 3D do celular (a janela “Abrir modelo 3D” e o arquivo escolhido nela) */
  if(typeof pendingModelFile!=='undefined'&&pendingModelFile&&/\b(abr\w*|import\w*|carreg\w*)\b/.test(n)){const f=pendingModelFile;pendingModelFile=null;return importModel(f);}
  if(!q&&!/\b(thing\s?i?verse|sketchfab|printables|maker\s?world|biblioteca|internet|pesquis\w*|procur\w*)\b/.test(n)&&(/\b(abr\w*|import\w*|carreg\w*|escolh\w*)\b.*\b(stl|obj|glb|gltf|3mf|ply)\b/.test(n)||/\b(abr\w*|import\w*|carreg\w*)\b.*\b(arquivo|modelo) (3d )?(do celular|de fora|externo|baixado|que (eu )?baixei)\b/.test(n))){
    $('#m3pick').classList.add('open');return `Toque em Escolher arquivo e selecione o modelo 3D, ${U()}. Eu abro STL, OBJ, GLB, glTF, 3MF e PLY no motor Gênesis.`;}
  if(!G29N()){if((gen&&has3&&!G29_MAPX.test(n))||/\bholograma\b/.test(n)&&!G29_MAPX.test(n))return q?null:G29_NO();return null;}
  /* v30: igual a um pedido anterior, só que diferente */
  if(gen||/\b(igual|parecid\w*)\b/.test(n)){const r=g29Same(raw,n);if(r)return r;}
  /* v30: peça tocada na RA */
  const sel=g29Sel(),arst=st.arState||{};
  if(sel||arst.selected>=0){
    const si=sel?sel.i:arst.selected;
    if(/\b(junt\w*|un[ae]\w*|grud\w*|cole)\b.*\b(com|a|na|no)\b/.test(n)&&g29Ints(n).length===1){const k=g29Ints(n)[0];
      if(k-1===si)return `Essa já é a peça ${k}, ${U()}.`;
      const r=GenesisNative.mergeParts(si,k-1);G29.sel=null;return r==='ok'?`Juntei a peça ${si+1} com a ${k}, ${U()}.`:`Não consegui juntar a peça ${si+1} com a ${k}, ${U()}.`;}
    if(/\b(escond\w*|ocult\w*|some com|tir\w*|sum\w*)\b.*\b(essa|esta|ela|isso|peca)\b/.test(n)&&!/\b(foto|selfie|print|video)\b/.test(n)&&!g29Ints(n).length){const r=GenesisNative.arCmd('esconder',-1);G29.sel=null;
      return r.startsWith('ok')?`Escondi ${r.slice(3)||'a peça'}, ${U()}. Diga “mostre todas as peças” para voltar.`:r==='ultima'?`É a última peça visível, ${U()}.`:`Toque numa peça primeiro, ${U()}.`;}
    if(/\b(desmarqu\w*|desselecion\w*|solt\w* a peca)\b/.test(n)){GenesisNative.arCmd('desmarcar',0);G29.sel=null;return `Ok, ${U()}.`;}
    if(/\b(qual|que) (e )?(essa|esta) peca\b/.test(n))return `É a peça ${si+1}${sel&&sel.name?`: ${sel.name}`:''}, ${U()}.`;
  }
  if(/\b(escond\w*|ocult\w*)\b.*\bpeca\b/.test(n)&&g29Ints(n).length){const k=g29Ints(n)[0];const r=GenesisNative.arCmd('esconder',k-1);
    return r.startsWith('ok')?`Escondi a peça ${k}${r.slice(3)?` (${r.slice(3)})`:''}, ${U()}.`:`Não achei a peça ${k}, ${U()}.`;}
  if(/\b(mostr\w*|volt\w*|reapare\w*)\b.*\btodas as pecas\b/.test(n)){const r=GenesisNative.arCmd('mostrar-pecas',0);return `Todas as peças à mostra, ${U()}.`;}
  if(/\b(selecion\w*|escolh\w*|marqu\w*)\b.*\bpeca\b/.test(n)&&g29Ints(n).length){const k=g29Ints(n)[0];const r=GenesisNative.arCmd('selecionar',k-1);
    if(r.startsWith('ok')){G29.sel={i:k-1,name:r.slice(3),t:Date.now()};return `Peça ${k}${r.slice(3)?`: ${r.slice(3)}`:''}, ${U()}.`;}return `Não achei a peça ${k}, ${U()}.`;}
  /* v30: medida real (“deixe com 10 cm de altura”) */
  if(st.hasMesh&&/\b(\d+(?:[.,]\d+)?)\s*(mm|milimetros?|cm|centimetros?|m|metros?)\b/.test(n)&&/\b(altura|alto|alta|de altura|tamanho real|tamanho de verdade|fique com|deixe com|deixa com)\b/.test(n)&&!/\b(export\w*|stl|glb|obj|salv\w*)\b/.test(n)){
    const mm=g29Num(n);if(mm<10||mm>3000)return `Use uma altura entre 1 centímetro e 3 metros, ${U()}.`;
    const r=GenesisNative.arCmd('altura',mm/1000);if(r!=='ok')return `Ainda não consigo medir esse modelo, ${U()}.`;g29Touch();
    const cm=(mm/10).toLocaleString('pt-BR',{maximumFractionDigits:1});
    return st.ar?`O modelo está com ${cm} centímetros de altura na mesa, ${U()}: a régua amarela mostra a medida. O STL sai com essa altura.`
      :`Pronto, ${U()}: o modelo fica com ${cm} centímetros. Diga “mostre o holograma” para ver na mesa com a régua; o STL também sai com essa altura.`;}
  /* v30: oclusão (o holograma some atrás de objetos reais) */
  if(/\boclus\w*\b|\b(atras|por tras) (de|dos) objetos\b/.test(n)&&(st.ar||ctx)){const on=!/\b(deslig\w*|desativ\w*|sem|tir\w*)\b/.test(n);GenesisNative.arCmd('oclusao',on?1:0);
    return on?`Oclusão ligada, ${U()}: o holograma some atrás de objetos reais (precisa de celular com profundidade).`:`Oclusão desligada, ${U()}: o holograma fica sempre na frente.`;}
  /* v30: gravar a RA com a câmera */
  if(/\b(par\w*|termin\w*|encerr\w*)\b.*\bgrava\w*\b|^pare de gravar$/.test(n)&&arst.recording){GenesisNative.arCmd('parar-gravacao',0);return `Parando a gravação, ${U()}. Aviso quando salvar.`;}
  if(/\bgrav\w*\b/.test(n)&&/\b(realidade aumentada|ra|mesa|camera|tela de ra)\b/.test(n)&&(st.hasMesh||st.ar)){
    if(!st.ar){GenesisNative.arOpen();GenesisNative.arCmd('posicionar-auto',0);}
    const r=GenesisNative.arCmd('gravar',0);if(r==='ja')return `Já estou gravando, ${U()}.`;g29Touch();
    return `Gravando a realidade aumentada com a câmera, ${U()}${st.ar?'':' (abrindo a RA e pondo o pedestal na mesa)'}. Diga “pare de gravar” para terminar.`;}
  /* v30: vários modelos na mesa */
  if(/\b(limp\w*|esvazi\w*)\b.*\bmesa\b/.test(n)&&st.ar){const r=GenesisNative.arCmd('limpar-mesa',0);return `Tirei os outros modelos da mesa, ${U()}.`;}
  {const m=n.match(/\b(ponha|poe|coloqu\w*|coloca|adicion\w*|bot\w*|traz\w*)\s+(tambem\s+)?(o|a|um|uma|os|as)?\s*(.+?)\s+(ao lado|do lado|junto|perto|na mesa|tambem)\b/);
   if(m&&!/\b(pedestal|holograma|modelo|ele|ela|isso)$/.test(m[4])&&(st.ar||/\b(ao lado|do lado|junto)\b/.test(n))&&!gen){
    const r=GenesisNative.arAdd(m[4]);
    if(r==='atual')return st.ar?`${m[4]} já é o modelo do pedestal, ${U()}.`:g29Ar('abrir');
    if(r==='cheio')return `A mesa já tem 4 modelos extras, ${U()}. Diga “limpe a mesa”.`;
    if(r.startsWith('ok')){if(!st.ar){GenesisNative.arOpen();GenesisNative.arCmd('posicionar-auto',0);}g29Touch();return `Pus ${r.slice(3)} ao lado, ${U()}.`;}
    return `Não achei ${m[4]} na galeria, ${U()}. Diga “crie um modelo 3D de ${m[4]}” e depois peça para pôr na mesa.`;}}
  {const m=n.match(/\b(tir\w*|remov\w*)\s+(o|a)\s+(.+?)\s+da mesa\b/);if(m&&st.ar){const r=GenesisNative.arRemove(m[3]);return r.startsWith('ok')?`Tirei ${r.slice(3)} da mesa, ${U()}.`:`${m[3]} não está ao lado, ${U()}.`;}}
  /* v30: editar o modelo por voz com a IA (“deixe a alça mais grossa”, “tire a base”) */
  if(st.hasMesh&&(ctx||st.ar)&&!q&&!/\b(volume|brilho|som|musica|tela|letra|fonte|velocidade|voz|luz|lanterna|mesa|foto|fotos|selfie|print|captura|video|duvida|prova)\b/.test(n)&&(
     /\b(deix\w*|torn\w*|faca|faz)\s+(a|o|as|os)\s+\w+.*\b(mais|menos)\s+\w+/.test(n)||
     /\b(tir\w*|remov\w*|retir\w*|apag\w*|elimin\w*)\s+(a|o|as|os)\s+(?!peca\b|pecas\b)\w+/.test(n)||
     /\b(engross\w*|afin\w*|alarg\w*|estreit\w*|along\w*|encurt\w*|aument\w*|diminu\w*|arredond\w*)\s+(a|o|as|os)\s+(?!(modelo|holograma|pedestal|tamanho|zoom)\b)\w+/.test(n)||
     /\bfech\w* (o|os) (buraco|furo)s?\b|\b(adicion\w*|coloqu\w*|ponha|faca|faz) (um|uma) (furo|buraco|alca|base|tampa|pe)\b/.test(n))){
    const r=GenesisNative.edit(raw.replace(/^\s*(g[eê]n[eê]sis|jenesis|genesys)[,\s]+/i,''));
    if(r==='sem-groq')return `Para editar o modelo por voz eu preciso da chave do Groq, ${U()} (Configurações › Inteligência).`;
    const b=g29Busy1(r);if(b)return b;g29Touch();
    return `Editando com a IA, ${U()}: vou olhar o modelo e mudar o volume. Leva um minuto; aviso quando terminar (se piorar, eu desfaço).`;}
  /* andamento */
  if(/\b(como (esta|ta|vai)|andamento|progresso|quanto (falta|tempo)|ja (terminou|acabou|ficou pronto)|terminou|status)\b/.test(n)&&(has3||/\b(modelo|geracao|motor)\b/.test(n)||st.busy&&/^(e )?(ja )?(terminou|acabou|ficou pronto|quanto falta)\b/.test(n))&&!/\b(impress\w*|k1)\b/.test(n))return g29Status();
  /* pausar, continuar, cancelar, fila */
  if(st.busy||ctx){
    if(/\bpaus\w*\b/.test(n)&&(/\b(geracao|modelo|3d|holograma|motor)\b/.test(n)||st.busy&&/^paus\w*( isso)?$/.test(n))&&!/\b(musica|video|impress\w*)\b/.test(n)){const r=GenesisNative.pause();return r==='parado'?`Não há geração em andamento, ${U()}.`:`Pausado, ${U()}. Diga “continue a geração”.`;}
    if(/\b(continu\w*|retom\w*)\b.*\b(geracao|modelo|3d|holograma)\b/.test(n)){const r=GenesisNative.unpause();return r==='parado'?`Não há geração pausada, ${U()}.`:`Continuando, ${U()}.`;}
    if(/\b(cancel\w*|interromp\w*|par[ea] (a |de )?(geracao|gerar))\b/.test(n)&&/\b(geracao|modelo|3d|holograma)\b/.test(n)&&!/\bimpress\w*\b/.test(n)){const r=GenesisNative.cancel();return r==='parado'?`Não há geração em andamento, ${U()}.`:`Cancelando, ${U()}.`;}
    if(/\b(limp\w*|esvazi\w*|apag\w*)\b.*\bfila\b/.test(n)){const k=GenesisNative.clearQueue();return `Fila limpa (${k} pedido${k==='1'?'':'s'}), ${U()}.`;}
    if(/\bfila\b.*\b(modelos?|geracao|3d|motor)\b|\bo que (esta|tem) na fila\b/.test(n)){const s=g29St()||{};return s.queue?`Na fila: ${(s.queueTitles||[]).join('; ')}, ${U()}.`:`A fila está vazia, ${U()}.`;}
  }
  /* estúdio e telas de toque */
  if(/\b(abr\w*|mostr\w*|ir para|entr\w*)\b.*\b(estudio|editor)( 3d| do genesis| de modelos)?\b/.test(n)||/^estudio( 3d)?$/.test(n)){GenesisNative.studio('');return `Abrindo o Estúdio 3D, ${U()}.`;}
  if(/\b(registro|log)\b.*\b(motor|3d|genesis 3d)\b/.test(n)){GenesisNative.studio('registro');return `Abrindo o registro do motor 3D, ${U()}.`;}
  if(/\bdiagnostic\w*\b.*\b(motor|3d)\b/.test(n)){GenesisNative.studio('diagnostico');return `Abrindo o diagnóstico do motor 3D, ${U()}.`;}
  if(/\b(escane\w*|scanear|scanner|escaneamento)\b/.test(n)&&!/\b(qr|codigo|documento|texto|rede|wi-?fi)\b/.test(n)){GenesisNative.studio('escanear');g29Touch();return `Abrindo o escaneamento 3D, ${U()}: siga as marcas na tela e fotografe o objeto inteiro.`;}
  /* galeria */
  if(/\b(galeria (3d|do genesis|de modelos)|meus modelos( 3d)?|modelos (que (voce )?(fez|gerou|criou)|salvos|gerados|anteriores)|ultimos modelos)\b/.test(n)&&!q||/\b(quais|que) modelos\b.*\b(fez|gerou|criou|tenho)\b/.test(n))return g29Gallery();
  if(G29.gal&&Date.now()-G29.galT<180000&&/^(abr\w*|carreg\w*|mostr\w*|quero|o|a|numero)\b/.test(n)){const k=g29Ints(n)[0];if(k)return g29OpenGal(k-1);}
  if(/\b(abr\w*|carreg\w*|volt\w*)\b.*\b(ultimo|anterior) modelo\b|\bmodelo (que fizemos|anterior)\b/.test(n)&&!st.hasMesh){G29.gal=null;g29Gallery();return g29OpenGal(0);}
  /* foto / câmera → 3D */
  if(gen&&!q&&(G29_IMG.test(n)||/\b(transform\w*|convert\w*|vir[ae])\b/.test(n)&&/\b(isso|isto|esse|este|essa|esta|ele|ela)\b/.test(n))&&(has3||/\b(modelo|objeto)\b/.test(n))&&!/\b(gere|crie|faca) (uma )?(imagem|foto)\b/.test(n))return g29GenImage(raw,n);
  /* texto → 3D (inclui “gere um holograma de …”) */
  const flowHint=G29_MAKE.test(n)&&/\s+e\s+(ja\s+)?(mostr|coloqu|ponha|poe|abr|projet|exib|bot)\w*\b.*\b(mesa|realidade aumentada|holograma|pedestal)\b/.test(n);
  if(gen&&(has3||flowHint)&&!q&&!(G29_MAPX.test(n)&&!/\bmodelo 3d\b/.test(n))&&!/\b(codigo|programa|imagem de|foto de|pdf|planilha|video)\b/.test(n)){
    const flowRe=/\s+e\s+(j[aá]\s+)?(mostr\w*|coloqu\w*|ponha|p[oõ]e|abr\w*|projet\w*|exib\w*|bot\w*)\b.*$/i;
    const flow=flowRe.test(raw)&&/\b(mesa|realidade aumentada|ra|holograma|pedestal)\b/.test(n.replace(/^.*?\s+e\s+(ja\s+)?(mostr|coloqu|ponha|poe|abr|projet|exib|bot)/,''));
    const obj=g29Obj(flow?raw.replace(flowRe,''):raw);const parts=/\b(por partes|em pecas|peca por peca|separad\w* em pecas)\b/.test(n);
    if(st.flux===false)return G29_CF();
    if(!obj||obj.length<2||/^(isso|isto|esse|este|ele|ela|o modelo|holograma)$/i.test(obj)){
      if(/\bholograma\b/.test(n)&&g29Has())return g29Ar('abrir');
      return `Modelo 3D de quê, ${U()}? Diga, por exemplo: “crie um modelo 3D de uma caneca”.`;}
    const r=GenesisNative.genText(obj,parts);const msg=g29Gen(r,`“${obj}”`);
    if(r==='ok'){g29HistAdd(obj);if(flow){G29.arAfter=Date.now();return msg.replace(/ Leva alguns minutos;.*$/,'')+` Quando ficar pronto, eu abro a realidade aumentada e ponho na mesa sozinho: aponte o celular para a mesa.`;}}
    if(r==='ok'&&/\bholograma\b/.test(n))return msg.replace(/\.$/,'')+' Quando ficar pronto, diga “mostre o holograma”.';
    return msg;}
  /* RA: mostrar o holograma / o modelo na mesa */
  if(/\b(mostr\w*|abr\w*|coloqu\w*|coloca|poe|ponha|projet\w*|ver|veja|exib\w*|traz\w*)\b/.test(n)&&/\b(holograma|modelo( 3d)?|pedestal|objeto 3d)\b/.test(n)&&!/\b(galeria|cidade|mapa)\b/.test(n)&&(st.hasMesh||st.busy||/\b(holograma|mesa|realidade aumentada|ra)\b/.test(n)))return g29Ar('abrir');
  /* comandos do holograma (com a RA aberta, ou falando do modelo) */
  const arOn=!!st.ar,hctx=arOn||/\b(holograma|modelo|pecas?|pedestal)\b/.test(n)&&(st.hasMesh||ctx);
  if(hctx){
    if(/\bpiramide\b/.test(n)){if(/\b(sai\w*|fech\w*|deslig\w*|tir\w*)\b/.test(n))return arOn?g29Ar('sair-piramide'):`Ok, ${U()}.`;
      if(!st.hasMesh)return `Ainda não há modelo, ${U()}.`;
      if(arOn)return g29Ar('piramide')&&`Pirâmide holográfica, ${U()}: deite o celular e ponha a pirâmide de acrílico no centro.`;
      GenesisNative.studio('piramide');return `Pirâmide holográfica no Estúdio, ${U()}: deite o celular e ponha a pirâmide de acrílico no centro.`;}
    if(/\b(explod\w*|vista explodida|desmont\w*|separ\w* as pecas no holograma)\b/.test(n))return g29Ar('explodir');
    if(arOn&&/\b(mont\w*|junt\w* (de novo|tudo)|fech\w* a (vista )?explodida)\b/.test(n))return g29Ar('montar');
    if(/\b(modo|em|vira|como) holograma\b|\bholograma (azul|translucido)\b/.test(n)&&!gen)return g29Ar('holograma');
    if(/\b(modo normal|cores? (normais|originais|de verdade)|com (as )?cores|com textura|modo solido|sem holograma)\b/.test(n))return g29Ar('normal');
    if(/\b(pare|para|parar) de girar\b|\bnao gir\w*\b/.test(n))return g29Ar('parar');
    if(/\b(gir\w*|rod\w*|vir\w*)\b/.test(n)&&!/\bcamera\b/.test(n)){const g=(n.match(/\b(\d{1,3}) graus\b/)||[])[1];if(g)return g29Ar('virar',+g*(/\b(esquerda|anti)\b/.test(n)?-1:1));return g29Ar('girar');}
    if(arOn&&/\b(aument\w*|maior|amplia\w*)\b/.test(n))return g29Ar('maior');
    if(arOn&&/\b(diminu\w*|menor|reduz\w*)\b/.test(n))return g29Ar('menor');
    if(arOn&&/\b(mud\w*|troc\w*) (de |o )?lugar\b|\b(reposicion\w*|coloque em outro lugar|outro lugar)\b/.test(n))return g29Ar('reposicionar');
    if(arOn&&(/\b(fech\w*|sai\w*|feche|guard\w*|esconda|tir\w*)\b.*\b(realidade aumentada|ra|holograma|camera|modelo( 3d)?)\b/.test(n)&&!/\bpeca\b/.test(n)||/^(fechar|sair)$/.test(n)))return g29Ar('fechar');
  }
  /* vídeo */
  if(/\bvideo\b/.test(n)&&/\b(grav\w*|faca|faz|crie|gere|quero)\b/.test(n)&&(has3||/\b(modelo|piramide)\b/.test(n))){
    const r=GenesisNative.video(/\bpiramide\b/.test(n),+((n.match(/\b(\d{1,2}) segundos\b/)||[])[1]||0));
    if(r==='sem')return g29Busy1(r);if(r==='gravando')return `Já estou gravando, ${U()}.`;g29Touch();
    return `Gravando o vídeo do holograma${/\bpiramide\b/.test(n)?' para a pirâmide':''}, ${U()}. Aviso quando salvar em Filmes/Genesis.`;}
  /* peças */
  if(/\b(separ\w*|divid\w*|segment\w*) (as )?pecas\b|\b(em|por) pecas\b.*\b(modelo|separ\w*)\b/.test(n)&&(st.hasMesh||ctx)){
    const r=GenesisNative.parts(/\b(de novo|novamente|refaz\w*)\b/.test(n));const b=g29Busy1(r);if(b)return b;
    if(r.startsWith('pronto'))return `Já está separado em ${r.split(':')[1]} peças, ${U()}. Diga “explodir” para ver afastadas, ou “separe as peças de novo”.`;
    return `Separando as peças, ${U()}.`;}
  if(/\b(quantas|quais) (sao as )?pecas\b/.test(n)&&(st.hasMesh||ctx)){const s=g29St()||{};return s.parts>=1?`${s.parts} peça${s.parts>1?'s':''}: ${(s.partNames||[]).slice(0,8).join(', ')}, ${U()}.`:`Ainda não separei as peças, ${U()}. Diga “separe as peças”.`;}
  if(/\bjunt\w*\b.*\bpecas?\b/.test(n)&&(st.hasMesh||ctx)){const k=g29Ints(n);if(k.length<2)return `Quais peças, ${U()}? Diga “junte as peças 1 e 2”.`;
    const r=GenesisNative.mergeParts(k[0]-1,k[1]-1);return r==='ok'?`Juntei as peças ${k[0]} e ${k[1]}, ${U()}.`:`Não consegui juntar essas peças, ${U()}.`;}
  if(/\b(divid\w*|quebr\w*|part\w*) (a )?peca\b/.test(n)&&(st.hasMesh||ctx)){const k=g29Ints(n);if(!k.length)return `Qual peça, ${U()}?`;
    const r=GenesisNative.splitPart(k[0]-1);return r==='ok'?`Dividindo a peça ${k[0]}, ${U()}.`:`Não consegui dividir essa peça, ${U()}.`;}
  /* editar */
  if(st.hasMesh&&(ctx||has3||/\bmodelo\b/.test(n))){
    if(/\b(refin\w*|mais detalh\w*|melhor\w* (os )?detalhes|aument\w* (a )?qualidade)\b/.test(n)){
      const r=GenesisNative.refine(!/\bso (os )?detalhes\b/.test(n),!/\bso (a )?(forma|geometria)\b/.test(n),!/\bsem (aumentar|subir)\b/.test(n));
      return g29Busy1(r)||`Refinando o modelo, ${U()}.`;}
    if(/\b(corrij\w*|consert\w*|arrum\w*|repar\w*)\b.*\b(modelo|isso|ele|3d|holograma)\b|^(corrija|conserte|arrume)$/.test(n)){
      const r=GenesisNative.fix();if(r==='sem-volume')return `Esse modelo não tem o volume do motor (veio de fora), ${U()}. Diga “refine o modelo” ou “suavize o modelo”.`;
      return g29Busy1(r)||`Conferindo e corrigindo o modelo com a IA, ${U()}.`;}
    if(/\b(suaviz\w*|alis\w*)\b/.test(n))return g29Busy1(GenesisNative.smooth())||`Suavizando a malha, ${U()}.`;
    if(/^(desfaz\w*|desfaca|volt\w* (como|o que) (era|estava))\b|\bdesfa(ca|z)\b.*\b(modelo|isso|ultima)\b/.test(n))return GenesisNative.undo()==='ok'?`Desfeito, ${U()}.`:`Não há nada para desfazer no modelo, ${U()}.`;
    if(/^(refaz\w*|refaca)\b/.test(n))return GenesisNative.redo()==='ok'?`Refeito, ${U()}.`:`Não há nada para refazer, ${U()}.`;
  }
  /* exportar */
  if(/\b(export\w*|salv\w*|baix\w*|gere o arquivo|me (de|mande) o arquivo)\b/.test(n)&&(/\b(stl|glb|obj|gltf)\b/.test(n)||/\b(modelo|holograma|3d)\b/.test(n)&&st.hasMesh)&&!/\b(de (um|uma)|thing\s?i?verse|sketchfab|printables|maker\s?world|biblioteca|internet|procur\w*|pesquis\w*)\b/.test(n)){
    if(!st.hasMesh)return `Ainda não há modelo para exportar, ${U()}.`;
    const kind=/\bstl\b/.test(n)?'stl':/\bobj\b/.test(n)?'obj':'glb';const sep=/\b(cada peca|pecas separadas|por peca|uma por peca)\b/.test(n);
    GenesisNative.export(kind,g29Num(n),sep);g29Touch();return `Exportando em ${kind.toUpperCase()}${sep?', uma peça por arquivo':''}, ${U()}.`;}
  /* ajustes por voz */
  if(/\b(lig\w*|deslig\w*|ativ\w*|desativ\w*|use|usar|mud\w*|troc\w*|coloqu\w*)\b/.test(n)&&/\b(textura\w*|resolucao|nucleos?|candidatos?|imagens do flux|passos do flux|planejador|refin\w* automatic\w*|apu|npu|nnapi|holograma por padrao|normal por padrao)\b/.test(n)){const r=g29SetVoice(n);if(r)return r;}
  return null;}

/* ---------- biblioteca 3D: o arquivo vira o modelo do Gênesis ---------- */
function g29Stl(m){const T=m.f.length,b=new ArrayBuffer(84+T*50),dv=new DataView(b);dv.setUint32(80,T,true);
  for(let t=0;t<T;t++){const f=m.f[t],o=84+t*50;for(let k=0;k<3;k++){const q=m.v[f[k]];for(let j=0;j<3;j++)dv.setFloat32(o+12+k*12+j*4,q[j]||0,true);}}return new Uint8Array(b);}
async function g29Import(name,buf){
  if(!G29N())return G29_NO();
  let nm=String(name||'modelo');let u8=new Uint8Array(buf);const ext=(nm.toLowerCase().match(/\.([a-z0-9]+)$/)||[])[1]||'';let pm=null;
  const glb=u8.length>4&&u8[0]===0x67&&u8[1]===0x6C&&u8[2]===0x54&&u8[3]===0x46;
  if(!glb&&!['stl','obj'].includes(ext)){
    let r;try{r=await parseModelFile(nm,buf);}catch(e){return `Não consegui abrir ${nm}, ${U()}. Eu abro STL, OBJ, GLB, glTF e 3MF.`;}
    if(!r||!r.m||!r.m.f||!r.m.f.length)return `O arquivo ${nm} não tem nenhuma malha 3D, ${U()}.`;
    pm=r.m;u8=g29Stl(r.m);nm=nm.replace(/\.[^.]+$/,'')+'.stl';}
  else if(glb&&ext!=='glb')nm=nm.replace(/\.[^.]+$/,'')+'.glb';
  const res=GenesisNative.importModel(nm,bytesB64(u8));
  if(res==='ocupado')return `O motor está gerando outro modelo agora, ${U()}. Peça de novo quando terminar.`;
  if(/^erro/.test(res))return `Não consegui abrir ${nm}, ${U()}: ${res.slice(5)}.`;
  if(res==='vazio')return `O arquivo ${nm} não tem nenhuma malha 3D, ${U()}.`;
  g29Touch();const tri=+(res.split(':')[1]||0);
  /* v30: guarda a malha lida para a biblioteca registrar a licença e o histórico de “modelos usados” */
  if(!pm){try{const r=await parseModelFile(String(name||nm),buf);pm=r&&r.m||null;}catch(e){pm=null;}}
  G29.imp={mesh:pm,t:Date.now(),name:nm};
  return `Abri ${nm.replace(/\.[^.]+$/,'')} no motor Gênesis, ${U()}${tri?`: ${tri.toLocaleString('pt-BR')} triângulos`:''}. Diga “mostre o holograma” para ver na mesa, “separe as peças” ou “exporte em STL”.`;}
if(typeof libImport==='function')libImport=async function(name,buf,src,url){return g29Import(name,buf);};
if(typeof importModel==='function')importModel=async function(file){
  const nm=String(file&&file.name||'modelo');if(file.size>80e6)return `Esse arquivo é grande demais, ${U()}. O limite é 80 MB.`;
  return g29Import(nm,await file.arrayBuffer());};

/* ---------- tirar o 3D antigo do caminho ---------- */
const G29_DROP=['importar3d','imprimir3d','malha','ver3d','modelo3d','h3mostrar','ar3d-tela','ar3d-imprimir','creality','montagem25','mostrar3d','imprimir','cad25','holo26','holo26-ctl','holograma'];
(function g29Purge(){for(let i=SKILLS.length-1;i>=0;i--)if(G29_DROP.includes(SKILLS[i].n))SKILLS.splice(i,1);
  const g=document.getElementById('setHolo');if(g)g.remove();
  const p=document.querySelector('#m3pick p');if(p)p.textContent='Escolha um arquivo STL, OBJ, GLB, glTF ou 3MF. Ele vira o modelo do motor Gênesis: veja na mesa (realidade aumentada), como holograma, explodido, e exporte de novo.';})();
/* “abra a realidade aumentada” com um modelo do Gênesis aberto: vai para o visual do Gênesis */
if(typeof arStart==='function'){const _ar29=arStart;arStart=async function(opts){const s=g29St();if(s&&(s.hasMesh||s.busy)&&!(opts&&opts.model))return g29Ar('abrir');return _ar29.apply(this,arguments);};}
/* o roteador do Gênesis vem antes de todos (a tela aberta, v27, v28…) */
if(typeof vuiRoute==='function'){const _vui29=vuiRoute;vuiRoute=async function(text,n){let r=null;try{r=await g29Route(text,n);}catch(e){console.warn('g29',e);}if(r!=null)return r;return _vui29.apply(this,arguments);};}
SKILLS.unshift({n:'genesis29',t:/./,run:(m,raw,n)=>g29Route(raw,n)});

/* ---------- Configurações › Modelos 3D e hologramas ---------- */
const G29_SET=[
 ['Como o 3D é gerado (v31)',[
  ['mvOn','b','Gerar por várias vistas','Frente, trás, laterais, cima e baixo do mesmo objeto (FLUX.2 na Cloudflare + Hunyuan3D-2mv no Hugging Face)',null,true],
  ['mvPreview','b','Mostrar a frente antes de continuar','Pergunta por voz “ficou assim, continuo?” antes de gerar as outras vistas',null,true]]],
 ['Geração',[
  ['res','i','Resolução do volume','Mais alta = mais detalhe e mais tempo',[[96,'96'],[128,'128'],[160,'160 (padrão)'],[192,'192'],[256,'256 (lento)']],160],
  ['smartRounds','i','Rodadas de conferência com a IA','O Groq olha o modelo e corrige',[[0,'Nenhuma'],[1,'1'],[2,'2 (padrão)'],[3,'3']],2],
  ['planner','b','IA planejadora','Decide se gera inteiro ou por partes antes de começar',null,true],
  ['autoQc','b','Conferência automática','Mede o modelo e conserta problemas',null,true],
  ['photoCheck','b','Conferir com a foto','Compara a silhueta do modelo com a imagem',null,true],
  ['translate','b','Traduzir o pedido','Os modelos entendem melhor em inglês',null,true],
  ['removeBg','b','Remover o fundo da imagem','',null,true],
  ['autoRepair','b','Reparo automático da malha','',null,true],
  ['keepLargest','b','Ficar só com a peça principal','Tira pedaços soltos',null,true],
  ['simplify','b','Simplificar a malha','Arquivo menor',null,false],
  ['edgeSmooth','i','Suavização que preserva quinas','',[[0,'Desligada'],[1,'Leve'],[2,'Média (padrão)'],[3,'Forte']],2],
  ['autoRefine','b','Refinar sozinho no fim','Geometria e detalhes (mais tempo)',null,false],
  ['refineGeometry','b','Refinar: geometria','',null,true],
  ['refineDetail','b','Refinar: detalhes','',null,true],
  ['detailDensity','i','Quantidade de detalhe','',[[0,'Pouco'],[1,'Médio (padrão)'],[2,'Muito']],1],
  ['detailRaiseRes','b','Subir para 192 antes de detalhar','Detalhes pequenos somem em 128',null,true],
  ['textures','b','Textura (cores pintadas na malha)','',null,false],
  ['texSize','i','Tamanho da textura','',[[512,'512'],[1024,'1024 (padrão)'],[2048,'2048']],1024]]],
 ['Texto → imagem (FLUX.1 schnell na Cloudflare)',[
  ['cfSteps','i','Passos do FLUX','Mais passos = mais detalhe e mais demora',[[4,'4 (padrão)'],[5,'5'],[6,'6'],[7,'7'],[8,'8 (máximo)']],4],
  ['cfImages','i','Imagens por pedido','A IA escolhe a melhor para o 3D (cada uma gasta cota da Cloudflare)',[[2,'2'],[3,'3 (padrão)'],[4,'4']],3]]],
 ['Celular (núcleo C++)',[
  ['threads','i','Núcleos','Volume, peças, refinar e textura',[[2,'2'],[4,'4 (padrão)'],[6,'6'],[8,'8']],4],
  ['thermalLimit','b','Proteção de temperatura','Reduz ou pausa quando o celular esquenta',null,true],
  ['saveTriplane','b','Guardar o projeto completo (~35 MB)','Para refinar depois com as cores exatas',null,true]]],
 ['Nuvem (SF3D)',[
  ['cloudFg','f','Proporção do objeto na imagem','',[[0.6,'0,60'],[0.7,'0,70'],[0.75,'0,75'],[0.8,'0,80'],[0.85,'0,85 (padrão)'],[0.9,'0,90'],[0.95,'0,95'],[1,'1,00']],0.85],
  ['cloudRemesh','s','Remalha','',[['None','Nenhuma (padrão)'],['Triangle','Triângulos'],['Quad','Quadrados']],'None'],
  ['cloudVerts','i','Vértices da malha','',[[-1,'Automático'],[2000,'2.000'],[5000,'5.000'],[8000,'8.000'],[12000,'12.000'],[20000,'20.000']],-1],
  ['cloudTex','i','Textura da nuvem','',[[512,'512'],[1024,'1024 (padrão)'],[2048,'2048']],1024],
  ['cloudBg','i','Remover o fundo','',[[0,'No servidor (melhor)'],[1,'No celular (U²-Net)'],[2,'Não remover']],0],
  ['cloudPrepare','b','Preparar a imagem','Amplia, ajusta contraste e centraliza',null,true],
  ['cloudTries','i','Tentativas por imagem','',[[1,'1 (rápido)'],[2,'2'],[3,'3']],1],
  ['cloudRetries','i','Repetir se o Space estiver ocupado','',[[0,'Não'],[1,'1 vez'],[2,'2 vezes (padrão)'],[3,'3 vezes']],2],
  ['cloudTimeout','i','Tempo limite','',[[3,'3 min'],[5,'5 min'],[8,'8 min (padrão)'],[12,'12 min'],[20,'20 min']],8],
  ['cloudSmooth','i','Suavizar a malha da nuvem','',[[0,'Não'],[1,'Leve'],[2,'Média'],[3,'Forte']],0],
  ['cloudKeepOriginal','b','Mostrar a malha original da nuvem','Desligado: sempre refaz pelo volume',null,true]]],
 ['Peças',[
  ['partCount','i','Número de peças','',[[0,'Automático'],[1,'Peça única'],...[2,3,4,5,6,7,8,9,10,11,12].map(k=>[k,k+' peças'])],0],
  ['partMode','i','Como separar','',[[0,'Automático'],[1,'Pela forma'],[2,'Pela cor']],0],
  ['partMin','f','Tamanho mínimo da peça','',[[0.003,'0,3%'],[0.008,'0,8% (padrão)'],[0.02,'2%'],[0.05,'5%'],[0.1,'10%']],0.008]]],
 ['Hologramas, RA e arquivos',[
  ['arHolo','b','Começar em holograma na RA','Desligado: começa com as cores do modelo',null,true],
  ['arSpin','b','Girar sozinho no pedestal','',null,true],
  ['arOcclusion','b','Esconder atrás de objetos reais','Usa a profundidade do ARCore (nem todo celular tem)',null,true],
  ['arScale','f','Tamanho do pedestal na mesa','',[[0.05,'Pequeno (~13 cm)'],[0.1,'Médio (~26 cm)'],[0.15,'Grande (~40 cm)'],[0.25,'Enorme (~65 cm)']],0.1],
  ['videoSecs','i','Duração do vídeo','',[[4,'4 s'],[6,'6 s'],[8,'8 s (padrão)'],[12,'12 s'],[16,'16 s'],[20,'20 s']],8],
  ['stlHeight','f','Altura do STL (mm)','Para “exporte em STL” sem dizer a medida',[[30,'30'],[50,'50'],[80,'80'],[100,'100 (padrão)'],[150,'150'],[200,'200']],100]]]];
function g29SetHtml(){
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');let h=`<div class="hint" id="g29Info"></div>
  <div class="set-row"><span class="t">Estúdio 3D<small>Telas de toque do motor: criar, galeria, escanear, fila, registro</small></span><span class="set-btns"><button type="button" class="btn sm" id="g29Studio">Abrir</button><button type="button" class="btn sm ghost" id="g29Log">Registro</button></span></div>
  <div class="hint" style="margin-top:8px">Texto → imagens: <b>FLUX</b> na Cloudflare Workers AI (grátis, com cota diária): a frente com o FLUX.1 [schnell] e as outras vistas com o FLUX.2 [klein], usando a frente como referência.
   Como criar pelo navegador do celular: 1) entre em <b>dash.cloudflare.com</b> e crie a conta; 2) no painel, abra <b>Workers AI</b> (ou a página da conta) e copie o <b>Account ID</b>;
   3) em <b>Meu perfil › Tokens de API › Criar token</b>, use o modelo <b>Workers AI</b> e copie o token (aparece uma vez só). Os dois ficam só neste celular.</div>
  <div class="set-row col"><span class="t">ID da conta Cloudflare<small id="g29CfSt">Account ID (32 letras e números)</small></span><input type="text" id="g29CfAcc" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
  <div class="set-row col"><span class="t">Token da Cloudflare (Workers AI)</span><input type="password" id="g29CfTok" autocomplete="off" placeholder="cole o token"></div>
  <div class="set-row"><span class="t">Testar a Cloudflare<small>Salva e gera uma imagem pequena de teste</small></span><button type="button" class="btn sm" id="g29CfTest">Testar Cloudflare</button></div>
  <div class="set-row col"><span class="t">Servidor do SF3D<small>Space oficial da Stability no Hugging Face (grátis, pode ter fila). Pode trocar por uma cópia sua.</small></span><input type="text" id="g29Url" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" class="btn sm ghost" id="g29UrlReset" style="margin-top:6px">Voltar ao oficial</button></div>
  <div class="set-row col"><span class="t">Token do Hugging Face (recomendado)<small id="g29TokSt">Aumenta a cota grátis de GPU do Hunyuan3D-2mv e do SF3D. Fica só neste celular.</small></span><input type="password" id="g29Tok" placeholder="hf_…" autocomplete="off"></div>`;
  G29_SET.forEach(([sec,L],si)=>{if(si===1)h+=`<details class="v31adv"><summary>Avançado do motor 3D</summary>`;h+=`<div class="hint" style="margin-top:12px;color:var(--acc,#4dd9ff);font-weight:600">${esc(sec)}</div>`;
    for(const [k,t,lab,sub,opts] of L){
      if(t==='b')h+=`<label class="set-row"><span class="t">${esc(lab)}${sub?`<small>${esc(sub)}</small>`:''}</span><input type="checkbox" class="sw" data-g29="${k}"></label>`;
      else h+=`<div class="set-row"><span class="t">${esc(lab)}${sub?`<small>${esc(sub)}</small>`:''}</span><select data-g29="${k}">${opts.map(([v,l])=>`<option value="${v}">${esc(l)}</option>`).join('')}</select></div>`;}});
  /* v31: o modelo sempre vai para a mesa no HUD; a opção antiga fica escondida (compatibilidade) */
  h+=`<input type="checkbox" id="g29AutoAr" hidden></details>`;
  return h;}
function g29Defaults(){const d={};for(const [,L] of G29_SET)for(const [k,,,,,def] of L)d[k]=def;return d;}
(function g29Settings(){
  if(typeof coreSettingsGroup!=='function')return;
  const grp=coreSettingsGroup('setG29','Modelos 3D e hologramas (Gênesis)',`<div class="hint">“Crie um modelo 3D de …”, “transforme essa foto em 3D”, “mostre o holograma”, “explodir”, “pirâmide holográfica”, “exporte em STL”. A chave do Groq é a da seção Inteligência.</div>`+g29SetHtml());
  /* fica logo depois de “Inteligência (Groq)” */
  try{const intel=[...document.querySelectorAll('#modal .grp')].find(g=>/Intelig/.test((g.querySelector('.grp-t')||{}).textContent||''));if(intel&&intel.nextSibling)intel.parentNode.insertBefore(grp,intel.nextSibling);}catch(e){}
  const $g=s=>grp.querySelector(s);
  $g('#g29Studio').onclick=()=>{try{GenesisNative.studio('');}catch(e){toast(G29_NO());}};
  $g('#g29Log').onclick=()=>{try{GenesisNative.studio('registro');}catch(e){toast(G29_NO());}};
  const cfSave=()=>{const a=$g('#g29CfAcc').value.trim(),t=$g('#g29CfTok').value.trim();if(a)GenesisNative.setPref('cfAccount',a);if(t){GenesisNative.setCfToken(t);$g('#g29CfTok').value='';$g('#g29CfTok').placeholder='•••• configurado (deixe vazio para manter)';}};
  $g('#g29CfTest').onclick=()=>{if(!G29N())return toast(G29_NO());cfSave();const r=GenesisNative.testCloudflare();
    toast(r==='falta'?'Coloque o ID da conta e o token primeiro.':'Testando a Cloudflare… (uns segundos)',6000);};
  $g('#g29UrlReset').onclick=()=>{const p=g29J(G29N()?GenesisNative.prefs():'{}')||{};$g('#g29Url').value=p._official||'https://stabilityai-stable-fast-3d.hf.space';};
  CORE.onSettings.push(()=>{
    const ok=G29N();const p=ok?(g29J(GenesisNative.prefs())||{}):{};const d=g29Defaults();
    const s=ok?(g29St()||{}):{};
    $g('#g29Info').textContent=!ok?(NATIVE?'O motor 3D não carregou neste aparelho.':'O motor 3D roda só no app Android.')
      :`Motor pronto${s.hasMesh?` · modelo aberto: ${s.label||'sem nome'}`:''}${s.busy?` · ${s.title} ${Math.round((s.progress||0)*100)}%`:''} · Groq: ${cfg.groqKey?'chave configurada':'sem chave (gera sem planejar)'}`;
    for(const el of grp.querySelectorAll('[data-g29]')){const k=el.dataset.g29;const v=p[k]!==undefined?p[k]:(p._eff&&p._eff[k]!==undefined?p._eff[k]:d[k]);
      if(el.type==='checkbox')el.checked=!!v;else{const want=String(v);const o=[...el.options].find(o=>o.value===want)||[...el.options].find(o=>Math.abs(parseFloat(o.value)-parseFloat(want))<1e-6);if(o)el.value=o.value;}
      el.dataset.g29v=el.type==='checkbox'?String(el.checked):el.value;el.disabled=!ok;}
    const c=p._cloud||{};$g('#g29Url').value=c.url||p._official||'';$g('#g29Url').disabled=!ok;
    $g('#g29Tok').value='';$g('#g29Tok').placeholder=p._secrets&&p._secrets.cloudToken?'•••• configurado (deixe vazio para manter)':'hf_…';
    const fx=p._flux||{};$g('#g29CfAcc').value=fx.account||'';$g('#g29CfAcc').disabled=!ok;$g('#g29CfTok').value='';$g('#g29CfTok').disabled=!ok;
    $g('#g29CfTok').placeholder=p._secrets&&p._secrets.cfToken?'•••• configurado (deixe vazio para manter)':'cole o token';
    $g('#g29CfSt').textContent=fx.ready?'Configurada ✓ (texto → 3D pronto)':'Ainda não configurada: texto → 3D não funciona sem ela';
    $g('#g29AutoAr').checked=!!(cfg.g29&&cfg.g29.autoAr);});
  CORE.onSave.push(()=>{
    cfg.g29=Object.assign({},cfg.g29||{},{autoAr:$g('#g29AutoAr').checked});
    if(!G29N())return;let n=0;
    for(const el of grp.querySelectorAll('[data-g29]')){const v=el.type==='checkbox'?String(el.checked):el.value;if(v!==el.dataset.g29v){if(GenesisNative.setPref(el.dataset.g29,v))n++;el.dataset.g29v=v;}}
    const u=$g('#g29Url').value.trim();const c=(g29J(GenesisNative.prefs())||{})._cloud||{};if(u&&u!==c.url&&/^https:\/\//.test(u)){GenesisNative.setPref('cloudUrl',u);n++;}
    const t=$g('#g29Tok').value.trim();if(t){GenesisNative.setCloudToken(t);$g('#g29Tok').value='';n++;}
    cfSave();
    g29SyncGroq(true);});
})();

/* configurações por voz: “abra as configurações de modelos 3D” vai direto para a seção */
if(typeof SET28_GRP!=='undefined'){SET28_GRP.unshift(['Modelos 3D e hologramas',/\b(modelos? 3d|3d|hologramas?|holografic\w*|sf3d|cloudflare|flux|motor 3d|estudio 3d)\b/,1]);
  for(const g of SET28_GRP)if(g[0]==='Impressão 3D')g[0]='Impressora K1 Max';}

AUREN.reg('genesis29','Gênesis 3D','Motor de modelos 3D e hologramas: Groq + FLUX.1 schnell na Cloudflare + conferência U²-Net + SF3D na nuvem + núcleo C++, RA com pedestal (v30)',
  ()=>{const ok=G29N();if(!ok)return {s:NATIVE?'erro':'warn',d:NATIVE?'motor não carregou':'só no app Android'};const s=G29.st||{};
    return {s:'ok',d:s.busy?`${s.title} ${Math.round((s.progress||0)*100)}%`:s.hasMesh?`modelo: ${s.label||'sem nome'}`:'pronto'};});
setTimeout(()=>{try{g29SyncGroq(true);g29St();g29Chip();}catch(e){}},1500);
