/* ======================================================= v22: INTEGRAÇÃO COM O PC (rede de casa, sem nuvem) */
/* No computador roda o programa Gênesis PC (Genesis-PC.exe no Windows, ou genesis_pc.py). O celular acha o PC no
   Wi-Fi, pareia uma vez com o código de 6 números da janela dele e, daí em diante:
   “abra o Creality Print no PC”, “abra o YouTube no computador”, “pause a música do PC”, “aumente o volume do PC”,
   “bloqueie o PC”, “desligue o PC” (pede “sim”), “digite … no PC” (pede “sim”), “o que tem na tela do PC?”,
   “mande o modelo para o PC” (abre no fatiador de lá), “pegue o último arquivo do PC”, “avise no PC que…”,
   “como está o PC?”. No PC, o painel http://localhost:8765 conversa com o Gênesis pelo teclado e manda arquivos. */
if(!cfg.pc||typeof cfg.pc!=='object')cfg.pc={host:'',token:'',name:'',port:8765,speak:false};
const PC={link:false,last:0,poll:false,await:0,found:[],finding:null,failN:0,auth:true};
const pcPort=()=>+cfg.pc.port||8765;
async function pcReq(path,body,o={}){
  const host=o.host||cfg.pc.host;if(!host)throw Object.assign(new Error('sem PC'),{status:0});
  const ac=new AbortController(),to=setTimeout(()=>ac.abort(),o.ms||9000);
  try{
    const h={'content-type':'application/json'};if(cfg.pc.token&&!o.noAuth)h['x-auren-token']=cfg.pc.token;
    const r=await gfetch(`http://${host}:${pcPort()}${path}`,{method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined,signal:ac.signal,lan:true});
    let j={};try{j=await r.json();}catch(e){}
    if(!r.ok){const e=new Error(j.err||('http '+r.status));e.status=r.status;if((r.status===401)&&!o.noAuth){PC.auth=false;PC.link=false;}throw e;}
    if(!o.noAuth){PC.link=true;PC.auth=true;PC.last=Date.now();}
    return j;
  }catch(e){if(e.status==null||e.status===0||e.name==='AbortError'){if(!o.host||o.host===cfg.pc.host)PC.link=false;}throw e;}
  finally{clearTimeout(to);}
}
const pcCmd=(b,ms)=>pcReq('/cmd',b,{ms:ms||12000});
function pcErr(e){
  if(e&&(e.status===401))return `O Gênesis PC não reconhece mais este celular, ${U()}. Diga “conectar ao PC” e o código que aparece nele.`;
  if(e&&e.status===403)return `O Gênesis PC recusou o pedido, ${U()}.`;
  return `Não consegui falar com o PC${cfg.pc.name?' '+cfg.pc.name:''}, ${U()}. O Gênesis PC está aberto e no mesmo Wi-Fi?`;
}

/* ---------- achar e parear ---------- */
function pcFindList(){
  if(PC.finding)return PC.finding;
  PC.finding=new Promise(res=>{
    if(NATIVE&&typeof AurenNative.pcFind==='function'){const t=setTimeout(()=>{window.__pcFound=null;res([]);},16000);
      window.__pcFound=j=>{clearTimeout(t);window.__pcFound=null;let L=[];try{L=JSON.parse(j);}catch(e){}res(Array.isArray(L)?L:[]);};
      try{AurenNative.pcFind(pcPort());}catch(e){clearTimeout(t);res([]);}}
    else res([]);
  }).then(async ips=>{
    if(cfg.pc.host&&!ips.includes(cfg.pc.host))ips.unshift(cfg.pc.host);
    const out=[];for(const ip of ips.slice(0,8)){try{const j=await pcReq('/auren',null,{host:ip,noAuth:true,ms:3500});if(j&&/^(genesis|auren)-pc$/.test(j.app))out.push({ip,name:j.name||ip,os:j.os||'',v:j.v||''});}catch(e){}}
    PC.found=out;PC.finding=null;return out;});
  return PC.finding;
}
async function pcConnect(){
  holoText&&holoText('PROCURANDO O PC');
  const L=await pcFindList();
  if(!L.length)return `Não encontrei o Gênesis PC na rede, ${U()}. No computador, abra o programa Gênesis PC e deixe a janela aberta, com os dois no mesmo Wi-Fi. Depois diga “conectar ao PC” de novo, ou digite o endereço que aparece nele nas Configurações → PC.`;
  const p=L.find(x=>x.ip===cfg.pc.host)||L[0];const changed=p.ip!==cfg.pc.host;cfg.pc.host=p.ip;cfg.pc.name=p.name;saveCfg();
  if(cfg.pc.token&&!changed){try{await pcCmd({a:'ping'},5000);pcPollStart();return `Conectado ao PC ${p.name}, ${U()}.`;}catch(e){if(e.status!==401)return pcErr(e);cfg.pc.token='';saveCfg();}}
  PC.await=Date.now()+180000;
  return `Encontrei o computador ${p.name}${L.length>1?`, e mais ${L.length-1}`:''}. Diga o código de 6 números que aparece na janela do Gênesis PC.`;
}
const PC_NUM={zero:'0',um:'1',uma:'1',dois:'2',duas:'2',tres:'3',quatro:'4',cinco:'5',seis:'6',meia:'6',sete:'7',oito:'8',nove:'9'};
function pcDigits(n){return n.split(/\s+/).map(w=>/^\d+$/.test(w)?w:PC_NUM[w]||'').join('');}
async function pcPair(code){
  const j=await pcReq('/pair',{code:String(code),device:'Gênesis no celular'},{noAuth:true,ms:8000});
  if(!j.token)throw new Error('sem token');
  cfg.pc.token=j.token;cfg.pc.name=j.name||cfg.pc.name;saveCfg();PC.link=true;PC.auth=true;PC.last=Date.now();PC.await=0;pcPollStart();return j;
}

/* ---------- mensagens e arquivos que vêm do PC (painel http://localhost:8765) ---------- */
function pcPollStart(){if(PC.poll||!cfg.pc.token||!cfg.pc.host)return;PC.poll=true;pcPollLoop();}
async function pcPollLoop(){
  while(PC.poll&&cfg.pc.token&&cfg.pc.host){
    let wait=offScreen()?20000:2500;
    try{const j=await pcReq('/inbox?wait=8',null,{ms:13000});PC.failN=0;wait=offScreen()?12000:250;
      if(j&&Array.isArray(j.items))for(const it of j.items){try{await pcInbox(it);}catch(e){console.warn('pc inbox',e);}}}
    catch(e){if(e.status===401){PC.poll=false;toast('O Gênesis PC não reconhece mais este celular. Diga “conectar ao PC” para parear de novo.',9000);break;}
      PC.failN++;wait=Math.min(60000,PC.failN*5000);}
    await pause(wait);
  }
  PC.poll=false;
}
const pcKind=n=>/\.(stl|3mf|obj|glb|gltf)$/i.test(n)?'model':/\.(png|jpe?g|webp|gif)$/i.test(n)?'img':/\.pdf$/i.test(n)?'pdf':'file';
async function pcInbox(it){
  /* v24: outra IA (pelo MCP do Gênesis PC) quer fazer algo sensível: pede o seu “sim” por voz aqui */
  if(it.type==='confirm'){
    const send=ok=>pcReq('/confirm',{id:it.id,ok}).catch(()=>{});const desc=String(it.desc||'Ação no PC').slice(0,140);
    const cat=SEC_CATS.find(c=>c.id===it.cat)?it.cat:'pc-controle';
    const r=await secGate(cat,`${desc} (pedido pelo MCP do PC)`,async()=>{await send(true);return `Feito: ${desc}.`;},{onNo:()=>send(false),ms:40000,q:`Uma IA no PC quer: ${desc}. Confirma? Diga “sim” ou “não”.`});
    addMsg('assistant',r,'PC · MCP');showSub(r);
    if(confirmAct&&confirmAct.sec){await speak(r);if(!listening&&!busy)startListening();}
    return;
  }
  if(it.type==='say'){const t=String(it.text||'').slice(0,600);if(t){addMsg('assistant',t,'PC');showSub(t);speak(t);}try{await pcReq('/reply',{id:it.id,text:'Falei no celular.'});}catch(e){}return;}
  if(it.type==='ask'){
    const t=await coreRun(String(it.text||'').slice(0,2000),{silent:!cfg.pc.speak,from:'PC'});
    try{await pcReq('/reply',{id:it.id,text:t||'(sem resposta)'});}catch(e){}
  }else if(it.type==='file'){
    const f=await pcFetchFile(it.name);
    try{await pcReq('/reply',{id:it.id,text:f?`Recebi ${f.name} no celular (${f.where||'Downloads/Genesis'}).`:`Não consegui receber ${it.name}.`});}catch(e){}
    if(f){toast(`Arquivo do PC: ${f.name}`,6000);addMsg('assistant',`Recebi ${f.name} do PC.`,'PC');}
  }
}
async function pcFetchFile(name){
  const j=await pcReq('/file?name='+encodeURIComponent(name),null,{ms:60000});if(!j||!j.b64)return null;
  const blob=new Blob([b64u8(j.b64)],{type:j.mime||'application/octet-stream'});
  const w=await deliver(blob,j.name||name,pcKind(j.name||name));
  return {name:j.name||name,blob,where:w||''};
}

/* ---------- mandar coisas para o PC ---------- */
async function pcSendBlob(blob,name,open){
  const b64=await blobToB64(blob);if(b64.length>80*1024*1024)return `O arquivo é grande demais para mandar pela rede, ${U()}.`;
  const j=await pcReq('/file',{name,b64,open:!!open},{ms:120000});
  return j.ok?`Mandei ${j.name} para o PC${j.opened?' e abri lá':''}. Fica na pasta Downloads/Genesis do computador.`:`O PC não aceitou o arquivo, ${U()}.`;
}
async function pcSendWhat(n){
  const model=(H3.on&&H3.m)||(typeof v3Open!=='undefined'&&v3Open&&v3Model)||(lastModel&&lastModel.mesh);
  const wantModel=/\b(modelo|peca|stl|3d|objeto|projeto)\b/.test(n)||(/\b(isso|isto|esse|essa)\b/.test(n)&&H3.on);
  if(wantModel){if(!model)return `Primeiro abra ou gere um modelo 3D, ${U()}.`;
    const title=(H3.on&&H3.title)||(lastModel&&lastModel.title)||'modelo';return pcSendBlob(buildSTL(model),fileSafe(title)+'.stl',!/\b(nao abr\w*|sem abrir|so salv\w*|so mand\w*)\b/.test(n));}
  if(/\b(imagem|foto|figura|print|desenho)\b/.test(n)||(/\b(isso|isto)\b/.test(n)&&IV.open)){
    if(IV.open&&IV.cur){const b=await new Promise(r=>IV.cur.toBlob(r,'image/jpeg',.92));if(b)return pcSendBlob(b,fileSafe((IV.items[IV.i]||{}).name||'imagem').replace(/-(jpe?g|png|webp)$/,'')+'.jpg',true);}
    const f=FILES.find(x=>x.blob&&(x.kind==='img'||isImgName(x.name)));if(!f)return `Não achei uma imagem recente para mandar, ${U()}.`;return pcSendBlob(f.blob,f.name,true);}
  if(/\b(arquivo|pdf|documento|planilha|codigo|programa)\b/.test(n)){
    const want=/\bpdf\b/.test(n)?x=>/\.pdf$/i.test(x.name):()=>true;const f=FILES.find(x=>x.blob&&want(x));if(!f)return `Não achei um arquivo recente para mandar, ${U()}.`;return pcSendBlob(f.blob,f.name,true);}
  if(/\b(texto|resposta|isso que voce disse|o que voce disse|isso|isto)\b/.test(n)&&lastReply){
    return pcSendBlob(new Blob([lastReply],{type:'text/plain'}),'genesis-'+new Date().toISOString().slice(0,16).replace(/[:T]/g,'-')+'.txt',true);}
  return `O que devo mandar para o PC, ${U()}? Pode ser o modelo, a imagem, o último arquivo ou a minha última resposta.`;
}

/* ---------- o que tem na tela ---------- */
async function pcScreen(raw,n){
  holoText&&holoText('OLHANDO A TELA DO PC');
  const j=await pcCmd({a:'screenshot',max:1600},30000);
  if(!j.ok||!j.b64)return `Não consegui ver a tela do PC, ${U()}.`;
  const blob=new Blob([b64u8(j.b64)],{type:j.mime||'image/jpeg'}),url=URL.createObjectURL(blob),dataUrl=`data:${j.mime||'image/jpeg'};base64,${j.b64}`;
  const ask=/\b(o que|oque|qual|quais|descrev\w*|leia|ler|explique|resum\w*|traduz\w*|ajud\w*|tem algum|tem alguma|esta escrito|ta escrito|erro)\b/.test(n);
  if(ask&&hasGroq()){try{const a=await visionAsk(raw.replace(/\b(no|do|na) (meu )?(pc|computador|notebook)\b/i,'nesta tela de computador'),dataUrl,'Você é o Gênesis. A imagem é a tela do computador do usuário. Responda em português do Brasil, em até 4 frases curtas, sem markdown.',450);
    if(cfg.pcShowShot!==false)ivOpenItems([{name:'tela-do-pc.jpg',t:Date.now(),url,blob,mime:j.mime}]);return a;}catch(e){return `Peguei a tela, mas não consegui analisar: ${visionWhy(e)}.`;}}
  await ivOpenItems([{name:'tela-do-pc.jpg',t:Date.now(),url,blob,mime:j.mime}]);
  return `Aqui está a tela do PC, ${U()}. Pergunte “o que tem na tela do PC?” para eu descrever.`;
}
async function pcStatusText(){
  const j=await pcCmd({a:'status'},9000);const p=[];
  if(j.up!=null){const h=Math.floor(j.up/3600),m=Math.floor(j.up%3600/60);p.push(`ligado há ${h?h+(h===1?' hora':' horas'):''}${h&&m?' e ':''}${m||!h?m+' minutos':''}`);}
  if(j.cpu!=null)p.push(`processador em ${j.cpu}%`);if(j.ram!=null)p.push(`memória em ${j.ram}%`);
  if(j.bat!=null)p.push(`bateria ${j.bat}%${j.plug?' carregando':''}`);
  return `O PC ${j.name||cfg.pc.name} (${j.os||''}) está ${p.join(', ')||'respondendo'}.`;
}

/* ---------- comandos de voz ---------- */
const PC_RE=/\b(pc|computador|notebook|desktop|meu note)\b/;
const PC_SITES={youtube:'https://www.youtube.com',google:'https://www.google.com',gmail:'https://mail.google.com',whatsapp:'https://web.whatsapp.com','whatsapp web':'https://web.whatsapp.com',netflix:'https://www.netflix.com',spotify:'https://open.spotify.com',
  thingiverse:'https://www.thingiverse.com',makerworld:'https://makerworld.com','maker world':'https://makerworld.com','creality cloud':'https://www.crealitycloud.com',github:'https://github.com',chatgpt:'https://chatgpt.com',instagram:'https://www.instagram.com',facebook:'https://www.facebook.com',x:'https://x.com',twitter:'https://x.com'};
const pcTail=s=>s.replace(/\s+(?:no|do|ao|pro|para o|pelo|em)\s+(?:meu\s+)?(?:pc|computador|notebook|desktop|note)\b.*$/i,'').replace(/^(?:o|a|os|as)\s+/i,'').replace(/\s+(?:por favor|pra mim|para mim|agora)$/i,'').trim();
async function pcSkill(raw,n){
  if(isQuestion(n)&&!/\b(tela|ligado|conectado|status|bateria|memoria|processador|cpu|area de transferencia|copiado|arquivos?|como (esta|vai)|o que tem)\b/.test(n))return null;
  /* conectar / desconectar */
  if(/\b(desconect\w*|despare\w*|esquec\w* (o |meu )?(pc|computador|notebook))\b/.test(n)){if(!cfg.pc.token)return `Não estou pareado com nenhum PC, ${U()}.`;try{await pcCmd({a:'unpair'},5000);}catch(e){}cfg.pc.token='';saveCfg();PC.poll=false;PC.link=false;return `Pronto, ${U()}: desfiz o pareamento com ${cfg.pc.name||'o PC'}.`;}
  if(/\bqr\b|\bqrcode\b|\bcodigo qr\b/.test(n)&&!/\b(ger\w*|cri\w*|faca|faz)\b/.test(n))return pcQrScan();
  if(/\b(conect\w*|pare\w*|vincul\w*|sincroniz\w*|lig\w*) (ao|a|com o|com|no|o|meu|ao meu)? ?(meu )?(pc|computador|notebook|desktop)\b|\b(procur\w*|encontr\w*|ach\w*) (o |meu )?(pc|computador|notebook)\b/.test(n)&&!/\b(deslig\w*|reinici\w*)\b/.test(n))return pcConnect();
  if(!cfg.pc.token)return `Ainda não estou conectado ao seu PC, ${U()}. Abra o Gênesis PC no computador e diga “conectar ao PC”.`;
  try{
    /* energia (pede “sim”) */
    if(/\bcancel\w*\b.*\b(deslig\w*|reinici\w*)\b|\bnao (deslig\w*|reinici\w*)\b/.test(n)){await pcCmd({a:'power',k:'cancel'});return `Cancelei o desligamento do PC, ${U()}.`;}
    if(/\b(deslig\w*|reinici\w*|suspend\w*|hibern\w*|modo de espera|pra dormir|para dormir|coloque .* (para|pra) dormir)\b/.test(n)&&!/\b(tela|monitor|musica|som|luz)\b/.test(n)){
      const k=/\breinici\w*\b/.test(n)?'restart':/\b(suspend\w*|hibern\w*|espera|dormir)\b/.test(n)?'sleep':'shutdown';
      const what={restart:'Reiniciar',sleep:'Colocar para dormir',shutdown:'Desligar'}[k];
      return secGate('pc-energia',`${what} o PC ${cfg.pc.name||''}`.trim(),async()=>{await pcCmd({a:'power',k});return k==='sleep'?`O PC vai dormir agora, ${U()}.`:`O PC vai ${k==='restart'?'reiniciar':'desligar'} em 1 minuto, ${U()}. Diga “cancele o desligamento do PC” se mudar de ideia.`;},
        {q:`${what} o PC ${cfg.pc.name||''}${k==='sleep'?'':'? Ele vai '+(k==='restart'?'reiniciar':'desligar')+' em 1 minuto'}. Confirma? Diga “sim” ou “não”.`.replace(/\s+\?/,'?')});}
    if(/\b(bloquei\w*|tranc\w*)\b/.test(n))return secGate('pc-controle','Bloquear o PC',async()=>{await pcCmd({a:'lock'});return `PC bloqueado, ${U()}.`;});
    /* tela */
    if(/\btela\b/.test(n)&&/\b(o que|oque|mostr\w*|ver|veja|print|captur\w*|tir\w*|foto|descrev\w*|leia|qual|quais|tem|erro|ajud\w*)\b/.test(n))return secGate('pc-controle','Ver a tela do PC',()=>pcScreen(raw,n));
    /* estado */
    if(/\b(como (esta|vai)|status|estado|bateria|memoria|processador|cpu|desempenho|ligado|conectado)\b/.test(n)&&!/\b(abr\w*|mand\w*|envi\w*)\b/.test(n))return pcStatusText();
    /* digitar e área de transferência (pede “sim”) */
    let g=grab(raw,/\b(?:digite|digita|escreva|escreve)\s+(?:no\s+(?:meu\s+)?(?:pc|computador|notebook)\s*:?\s*)?(.+?)\s*(?:\s(?:no|em|ao)\s+(?:meu\s+)?(?:pc|computador|notebook))?\s*$/d);
    if(g&&g[1]&&/\b(digit\w*|escrev\w*)\b/.test(n)){const t=g[1].replace(/^["“]|["”]$/g,'').trim();if(t)return secGate('pc-digitar',`Digitar no PC: “${t.slice(0,80)}”`,async()=>{await pcCmd({a:'type',text:t});return `Digitei no PC, ${U()}.`;});}
    g=grab(raw,/\bcopi\w*\s+(.+?)\s+(?:para|pro|pra|no|na area de transferencia do)\s+(?:o\s+)?(?:meu\s+)?(?:pc|computador|notebook)\b/d);
    if(g&&g[1]&&!/\b(area de transferencia|o que (eu )?copiei)\b/.test(norm(g[1]))){const t=/^(isso|isto|sua resposta|a resposta|o que voce disse)$/.test(norm(g[1]))?lastReply:g[1];
      return secGate('pc-digitar',`Copiar para a área de transferência do PC: “${String(t).slice(0,80)}”`,async()=>{await pcCmd({a:'clip_set',text:t});return `Copiado no PC, ${U()}. É só colar.`;});}
    if(/\b(area de transferencia|copiado|copiei)\b/.test(n))return secGate('pc-digitar','Ler a área de transferência do PC',async()=>{const j=await pcCmd({a:'clip_get'});return j.text?`No PC está copiado: ${j.text.slice(0,400)}`:`A área de transferência do PC está vazia, ${U()}.`;});
    /* aviso na tela do PC */
    g=grab(raw,/\b(?:avis\w*|notifiqu\w*|mostr\w*\s+(?:a\s+|uma\s+)?mensagem|mand\w*\s+(?:um\s+)?aviso)\s+(?:no|ao|pro|para o)\s+(?:meu\s+)?(?:pc|computador|notebook)\s*(?:que|:|dizendo)?\s*(.+)$/d);
    if(g&&g[1])return secGate('pc-controle','Aviso no PC',async()=>{await pcCmd({a:'notify',title:'Gênesis',text:g[1]});return `Avisei no PC, ${U()}.`;});
    /* arquivos */
    if(/\b(peg\w*|baix\w*|traz\w*|traga|receb\w*|puxe|puxa)\b.*\b(arquivo|ultimo|ultima|foto|imagem|pdf|modelo)\b/.test(n)&&/\b(do|no|da) (meu )?(pc|computador|notebook)\b/.test(n))
      return secGate('pc-arquivos','Pegar o último arquivo do PC',async()=>{const j=await pcReq('/files');const L=(j.files||[]);if(!L.length)return `A pasta Downloads/Genesis do PC está vazia, ${U()}. Coloque o arquivo lá ou arraste no painel do Gênesis PC.`;
        const f=await pcFetchFile(L[0].name);return f?`Peguei ${f.name} do PC e ${f.where?f.where.replace(/^salvo em /,'guardei em '):'guardei no celular'}.`:`Não consegui pegar ${L[0].name}, ${U()}.`;});
    if(/\b(quais|liste|lista|mostr\w*)\b.*\barquivos\b/.test(n)){const j=await pcReq('/files');const L=j.files||[];return L.length?`Na pasta Downloads/Genesis do PC: ${L.slice(0,6).map(f=>f.name).join(', ')}${L.length>6?' e mais '+(L.length-6):''}.`:`A pasta Downloads/Genesis do PC está vazia, ${U()}.`;}
    if(/\b(mand\w*|envi\w*|pass\w*|transfir\w*|jog\w*|salv\w*|abr\w*)\b.*\b(para|pro|pra|ao|no) (o )?(meu )?(pc|computador|notebook|desktop)\b/.test(n)&&/\b(modelo|peca|stl|3d|objeto|projeto|imagem|foto|figura|print|desenho|arquivo|pdf|documento|planilha|texto|resposta|isso|isto|esse|essa)\b/.test(n)&&!/\babr\w* (o |a )?(site|programa|app)\b/.test(n))
      return secGate('pc-arquivos','Mandar para o PC',()=>pcSendWhat(n));
    if(/\b(abr\w*|mostr\w*) (a )?pasta\b/.test(n)){await pcCmd({a:'open_folder'});return `Abri a pasta Downloads/Genesis no PC, ${U()}.`;}
    /* música e volume */
    const vol=/\bvolume\b|\bsom\b/.test(n);
    if(/\b(mudo|silenci\w*|tir\w* o som)\b/.test(n)){await pcCmd({a:'media',k:'mute'});return `Som do PC no mudo (ou de volta), ${U()}.`;}
    if(vol&&/\b(aument\w*|sob\w*|mais alto|suba)\b/.test(n)){await pcCmd({a:'media',k:'vol_up',n:5});return `Aumentei o volume do PC.`;}
    if(vol&&/\b(diminu\w*|baix\w*|abaix\w*|mais baixo|desc\w*)\b/.test(n)){await pcCmd({a:'media',k:'vol_down',n:5});return `Diminuí o volume do PC.`;}
    if(/\b(proxim\w*|avanc\w*|pul\w*)\b/.test(n)&&/\b(musica|faixa|video|som)\b/.test(n)||/^proxima\b/.test(n)){await pcCmd({a:'media',k:'next'});return `Próxima no PC.`;}
    if(/\b(anterior|volt\w* a musica|musica anterior)\b/.test(n)){await pcCmd({a:'media',k:'prev'});return `Anterior no PC.`;}
    if(/\b(paus\w*|pause|play|despaus\w*|continu\w*|retom\w*|toqu\w* de novo)\b/.test(n)&&!/\b(abr\w*|site)\b/.test(n)){await pcCmd({a:'media',k:'play'});return /\bpaus/.test(n)?`Pausado no PC.`:`Tocando no PC.`;}
    g=grab(raw,/\b(?:toque|toca|tocar|coloque|bota|ponha)\s+(?:a\s+|o\s+)?(?:musica|video|som)?\s*(.+?)\s+(?:no|do)\s+(?:meu\s+)?(?:pc|computador|notebook)\b/d);
    if(g&&g[1]&&!/^(musica|video|som)$/.test(norm(g[1]))){const q=g[1].trim();return secGate('pc-controle',`Tocar ${q} no PC`,async()=>{await pcCmd({a:'open_url',url:'https://www.youtube.com/results?search_query='+encodeURIComponent(q)});return `Abri ${q} no YouTube do PC, ${U()}.`;});}
    /* pesquisar e abrir */
    g=grab(raw,/\b(?:pesquis\w*|procur\w*|busqu\w*|busca)\s+(?:por\s+)?(.+?)\s+(?:no|em)\s+(?:meu\s+)?(?:pc|computador|notebook)\b/d);
    if(g&&g[1]){const q=g[1].replace(/\s+no google$/i,'');return secGate('pc-controle',`Pesquisar no PC: ${q}`,async()=>{await pcCmd({a:'open_url',url:'https://www.google.com/search?q='+encodeURIComponent(q)}); return `Pesquisando ${q} no PC, ${U()}.`;});}
    g=grab(raw,/\b(?:abra|abre|abrir|inicie|iniciar|execute|executar|rode|rodar|entre\s+n[oa]|entra\s+n[oa]|coloque|bota|ponha)\s+(.+)$/d)||grab(raw,/\b(?:no|ao)\s+(?:meu\s+)?(?:pc|computador|notebook)\s*,?\s*(?:abra|abre|abrir|inicie|execute)\s+(.+)$/d);
    if(g&&g[1]){let t=pcTail(g[1]).replace(/^(?:o |a )?(?:programa|aplicativo|app|software|site|pagina)\s+(?:do |da |de )?/i,'').trim();const nt=norm(t);if(!nt)return null;
      const url=findUrl(t)||PC_SITES[nt]||(/^(o |a )?site (do |da |de )?/.test(norm(g[1]))?'https://'+nt.replace(/\s+/g,'')+'.com':null);
      if(url)return secGate('pc-controle',`Abrir ${t} no PC`,async()=>{await pcCmd({a:'open_url',url});return `Abrindo ${t} no PC, ${U()}.`;});
      return secGate('pc-controle',`Abrir ${t} no PC`,async()=>{const j=await pcCmd({a:'open_app',name:t},15000);return j.ok?`Abrindo ${j.msg} no PC, ${U()}.`:`Não achei “${t}” no PC, ${U()}. Confira o nome, ou abra uma vez pelo menu Iniciar para ele aparecer na lista.`;});}
  }catch(e){console.warn('pc',e);return pcErr(e);}
  return `No PC eu posso abrir programas e sites, controlar a música e o volume, ver a tela, mandar e pegar arquivos, digitar, bloquear e desligar, ${U()}. O que deseja?`;
}
SKILLS.unshift(
 {n:'pc-codigo',t:/\d|\b(zero|um|uma|dois|duas|tres|quatro|cinco|seis|meia|sete|oito|nove)\b/,run:async(m,raw,n)=>{
    if(!PC.await||Date.now()>PC.await)return null;const d=pcDigits(n.replace(/\b(o )?codigo( e)?\b/,''));if(d.length!==6)return d.length>3&&d.length<9?`Preciso dos 6 números do código, ${U()}. Pode repetir?`:null;
    try{const j=await pcPair(d);return `Pareado com o PC ${j.name}, ${U()}. Agora é só pedir: “abra o Creality Print no PC”, “o que tem na tela do PC?” ou “mande o modelo para o PC”.`;}
    catch(e){return e.status===403?`Código errado, ${U()}. Confira na janela do Gênesis PC e diga de novo.`:pcErr(e);}}},
 {n:'pc',t:PC_RE,run:(m,raw,n)=>pcSkill(raw,n)}
);
setTimeout(()=>{if(cfg.pc.token&&cfg.pc.host)pcPollStart();},2500);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cfg.pc.token&&cfg.pc.host&&!PC.poll)pcPollStart();});

/* ---------- configurações ---------- */
coreSettingsGroup('setPc','PC (v24)',`<div class="hint">No computador, abra o <b>Gênesis PC</b> (Genesis-PC.exe, na mesma página de downloads do APK). Diga “conectar ao PC por QR” e aponte para o QR que aparece nele (ou toque em 📷 Ler QR), ou diga “conectar ao PC” e o código de 6 números. Só funciona na rede de casa.</div>
  <div class="set-row col"><span class="t">Endereço do PC na rede<small id="pcStat"></small></span><input type="text" id="pcHost" placeholder="192.168.0.10" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
  <div class="set-row col"><span class="t">Código de pareamento<small>Os 6 números da janela do Gênesis PC</small></span><input type="text" id="pcCode" inputmode="numeric" maxlength="7" placeholder="123456" autocomplete="off"></div>
  <div class="set-row"><span class="t">Procurar, parear ou desconectar</span><span class="set-btns"><button type="button" class="btn sm" id="pcFindB">Procurar</button><button type="button" class="btn sm" id="pcPairB">Parear</button><button type="button" class="btn sm ghost" id="pcOff">Desconectar</button></span></div>
  <label class="set-row"><span class="t">Falar as respostas pedidas pelo PC<small>Quando você escreve no painel do Gênesis PC, o celular também fala a resposta</small></span><input type="checkbox" class="sw" id="pcSpeak"></label>`);
function pcStatFill(){const s=$('#pcStat');if(!s)return;s.textContent=!cfg.pc.host?'Ainda não encontrado':!cfg.pc.token?`Encontrado (${cfg.pc.name||cfg.pc.host}), falta parear`:PC.link?`● Conectado: ${cfg.pc.name||cfg.pc.host}`:`○ Pareado com ${cfg.pc.name||cfg.pc.host}, sem resposta agora`;}
CORE.onSettings.push(()=>{$('#pcHost').value=cfg.pc.host||'';$('#pcCode').value='';$('#pcSpeak').checked=!!cfg.pc.speak;pcStatFill();});
CORE.onSave.push(()=>{const h=$('#pcHost').value.trim().replace(/^https?:\/\//,'').replace(/[:/].*$/,'');if(h!==cfg.pc.host){cfg.pc.host=h;cfg.pc.token='';PC.poll=false;}cfg.pc.speak=$('#pcSpeak').checked;});
$('#pcFindB').onclick=async()=>{$('#pcStat').textContent='Procurando no Wi-Fi…';const L=await pcFindList();if(L.length){$('#pcHost').value=L[0].ip;cfg.pc.host=L[0].ip;cfg.pc.name=L[0].name;saveCfg();$('#pcStat').textContent=`Encontrado: ${L[0].name} (${L[0].ip}). Digite o código e toque em Parear.`;}else $('#pcStat').textContent='Não encontrei. O Gênesis PC está aberto no computador?';};
$('#pcPairB').onclick=async()=>{const h=$('#pcHost').value.trim().replace(/^https?:\/\//,'').replace(/[:/].*$/,'');if(!h){$('#pcStat').textContent='Toque em Procurar ou digite o endereço.';return;}cfg.pc.host=h;const d=$('#pcCode').value.replace(/\D/g,'');if(d.length!==6){$('#pcStat').textContent='Digite os 6 números do código.';return;}
  $('#pcStat').textContent='Pareando…';try{const j=await pcPair(d);$('#pcStat').textContent=`● Conectado: ${j.name}`;}catch(e){$('#pcStat').textContent=e.status===403?'Código errado.':'Não consegui falar com o PC nesse endereço.';}};
$('#pcOff').onclick=async()=>{if(cfg.pc.token){try{await pcCmd({a:'unpair'},4000);}catch(e){}}cfg.pc.token='';PC.poll=false;PC.link=false;saveCfg();pcStatFill();};

/* ======================================================= v24: PAREAR COM O QR DO Gênesis PC (um toque) */
/* O Gênesis PC mostra um QR (no painel http://localhost:8765 e na janela). O leitor de QR do Google (ML Kit)
   abre por cima, lê o endereço do PC e o código, e o celular pareia sozinho. Só aceita endereços da rede de casa. */
window.__qrResult=(t,err)=>{const f=PC.qrWait;PC.qrWait=null;f&&f(t||null,err);};
const pcLanIp=h=>/^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(h)||/^10\.\d+\.\d+\.\d+$/.test(h);
async function pcQrScan(){
  let text=null;
  if(NATIVE&&typeof AurenNative.qrScan==='function'){camPause('qr');await pause(300);
    text=await new Promise(res=>{PC.qrWait=t=>res(t);try{AurenNative.qrScan();}catch(e){PC.qrWait=null;res(null);}setTimeout(()=>{if(PC.qrWait){PC.qrWait=null;res(null);}},120000);});camResume('qr');}
  else if('BarcodeDetector' in window&&HUD.stream){try{const bd=new BarcodeDetector({formats:['qr_code']});for(let i=0;i<40&&!text;i++){const r=await bd.detect($('#hudcam'));if(r&&r[0])text=r[0].rawValue;else await pause(250);}}catch(e){}}
  else return `Para ler o QR preciso do app Android, ${U()}. Diga “conectar ao PC” e o código de 6 números.`;
  if(!text)return `Não li nenhum QR, ${U()}.`;
  return pcQrPair(text);
}
async function pcQrPair(text){
  if(!/^(genesis|auren)-pc:\/\/pair\?/i.test(String(text)))return `Esse QR não é do Gênesis PC, ${U()}.`;
  let q;try{q=new URLSearchParams(String(text).split('?')[1]);}catch(e){return `Esse QR não é do Gênesis PC, ${U()}.`;}
  const hosts=(q.get('h')||'').split(',').map(h=>h.trim()).filter(pcLanIp).slice(0,4);const code=(q.get('c')||'').replace(/\D/g,'');const port=+q.get('p');
  if(!hosts.length||code.length!==6)return `Esse QR do Gênesis PC está incompleto, ${U()}.`;
  if(port>0&&port<65536)cfg.pc.port=port;
  for(const h of hosts){
    try{const j=await pcReq('/auren',null,{host:h,noAuth:true,ms:3500});if(!j||!/^(genesis|auren)-pc$/.test(j.app))continue;
      cfg.pc.host=h;cfg.pc.name=j.name||h;cfg.pc.token='';saveCfg();const r=await pcPair(code);setTimeout(()=>typeof mdbSyncPc==='function'&&mdbSyncPc(),3000);return `Pareado com o PC ${r.name} pelo QR, ${U()}.`;}
    catch(e){if(e.status===403)return `O código desse QR já foi usado ou mudou, ${U()}. O Gênesis PC mostra um novo: leia de novo.`;}
  }
  return `Li o QR, mas não achei o PC na rede (${hosts.join(', ')}), ${U()}. Os dois estão no mesmo Wi-Fi?`;
}
(function(){const b=$('#pcFindB');if(!b)return;b.insertAdjacentHTML('beforebegin','<button type="button" class="btn sm" id="pcQrB">📷 Ler QR</button>');
  $('#pcQrB').onclick=async()=>{$('#pcStat').textContent='Abrindo o leitor de QR…';const t=await pcQrScan();$('#pcStat').textContent=t;if(cfg.pc.host)$('#pcHost').value=cfg.pc.host;};})();
