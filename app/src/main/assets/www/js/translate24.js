/* ======================================================= v24: “TRADUZA ISSO” PELA CÂMERA, SEM INTERNET */
/* Lê o texto da câmera (ML Kit: alfabeto latino, chinês e devanágari/híndi), descobre o idioma e traduz no
   próprio celular para o português. Idiomas: inglês, espanhol, chinês (mandarim), híndi e árabe.
   A tradução aparece por cima da foto, no lugar do texto original, e o Gênesis lê em voz alta.
   Na primeira vez cada idioma baixa um pacote (cerca de 30 MB): diga “baixar os idiomas” no Wi-Fi.
   Árabe: o ML Kit não lê a escrita árabe na foto; com internet, o Gênesis lê pela visão do Groq e traduz
   offline. Textos ditados (“como se diz … em inglês”) também passam a ser traduzidos offline. */
const TR24={cb:{},dl:null,langs:{en:'inglês',es:'espanhol',zh:'chinês',hi:'híndi',ar:'árabe'},have:null};
const trNative=()=>NATIVE&&typeof AurenNative.trCam==='function';
Object.assign(LANGS,{hindi:{c:'hi',v:'hi-IN',n:'híndi'},arabe:{c:'ar',v:'ar-SA',n:'árabe'},mandarim:{c:'zh',v:'zh-CN',n:'chinês'}});
window.__trResult=(id,j)=>{const f=TR24.cb[id];delete TR24.cb[id];let o=null;try{o=JSON.parse(j);}catch(e){}if(f)f(o);};
window.__trDl=j=>{let o={};try{o=JSON.parse(j);}catch(e){}TR24.dlSt=o;if(o.done){const f=TR24.dl;TR24.dl=null;f&&f(o);}};
function trCall(fn,...a){return new Promise(res=>{const id='t'+Date.now()+Math.random().toString(36).slice(2,6);TR24.cb[id]=res;setTimeout(()=>{if(TR24.cb[id]){delete TR24.cb[id];res(null);}},90000);
  try{AurenNative[fn](id,...a);}catch(e){delete TR24.cb[id];res(null);}});}
async function trCamera(raw){
  if(!HUDAR()||!HUD.stream)return `Preciso da câmera ligada para ler o texto, ${U()}.`;
  const url=hudShot(1600);if(!url)return `A câmera ainda não está pronta, ${U()}.`;
  if(!trNative())return null;
  holoText&&holoText('LENDO E TRADUZINDO');
  let o=await trCall('trCam',url.split(',')[1]);
  if(o&&!o.text&&hasGroq()&&navigator.onLine){/* escrita que o ML Kit não lê (ex.: árabe): a visão do Groq transcreve, a tradução continua offline */
    try{const t=await visionAsk('Transcreva exatamente o texto visível nesta imagem, no idioma e na escrita originais. Responda só com o texto, sem comentários. Se não houver texto, responda: NADA',url,'Você transcreve texto de imagens com fidelidade.',400);
      if(t&&!/^nada\b/i.test(t.trim())){const r=await trCall('trText',t.trim(),'auto','pt');if(r&&r.tr)o={text:t.trim(),lang:r.lang,tr:r.tr,blocks:[],w:0,h:0,via:'groq'};}}catch(e){}}
  if(!o)return `Não consegui ler agora, ${U()}.`;
  if(o.err==='model'||o.need)return `Para traduzir ${TR24.langs[o.lang]||'esse idioma'} sem internet preciso baixar o pacote uma vez, ${U()}. Diga “baixar os idiomas” com Wi-Fi.`;
  if(!o.text)return `Não encontrei texto na imagem, ${U()}. Aproxime o celular e tente de novo.`;
  if(o.lang==='pt')return `O texto já está em português: ${o.text.slice(0,300)}`;
  if(!o.tr)return o.lang&&o.lang!=='und'?`Li o texto, mas não consigo traduzir ${TR24.langs[o.lang]||'o idioma “'+o.lang+'”'} offline, ${U()}.`:`Li o texto, mas não reconheci o idioma, ${U()}.`;
  if(o.blocks&&o.blocks.length)trShow(url,o);
  const nm=TR24.langs[o.lang]||o.lang;
  return {text:`Do ${nm}: ${o.tr}`,parts:[{t:`Do ${nm}: ${o.tr.slice(0,600)}`,l:'pt'}]};
}
/* foto com a tradução por cima, no lugar de cada bloco de texto */
function trShow(url,o){
  let m=$('#trv');if(!m){m=document.createElement('div');m.id='trv';m.className='modal v22m';m.innerHTML='<div class="card" style="padding:8px;max-width:96vw"><canvas id="trc" style="display:block;max-width:100%;max-height:78vh;border-radius:10px"></canvas><div class="set-foot"><button class="btn pri" id="trok">Fechar</button></div></div>';document.body.appendChild(m);
    m.onclick=e=>{if(e.target.id==='trv')m.classList.remove('open');};$('#trok').onclick=()=>m.classList.remove('open');}
  const im=new Image();im.onload=()=>{const c=$('#trc');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);const sx=im.width/(o.w||im.width),sy=im.height/(o.h||im.height);
    for(const b of o.blocks){if(!b.tr)continue;const [l,t,r,bt]=b.box;const X=l*sx,Y=t*sy,W=(r-l)*sx,H=(bt-t)*sy;x.fillStyle='rgba(6,18,34,.88)';x.fillRect(X-2,Y-2,W+4,H+4);
      let fs=Math.max(10,Math.min(H*.8,40));x.fillStyle='#e9fdff';const words=b.tr.split(' ');let lines;
      for(;;){x.font=`600 ${fs}px Inter,sans-serif`;lines=[];let ln='';for(const w of words){const tt=ln?ln+' '+w:w;if(x.measureText(tt).width>W&&ln){lines.push(ln);ln=w;}else ln=tt;}if(ln)lines.push(ln);if(lines.length*fs*1.15<=H+fs*.4||fs<=10)break;fs-=2;}
      lines.forEach((ln,i)=>x.fillText(ln,X+2,Y+fs*(i+.9)*1.1));}
    m.classList.add('open');};im.src=url;
}
/* traduções ditadas: offline primeiro (pacotes baixados), depois a internet como antes */
const _translate24=translate;
translate=async function(raw){
  if(trNative()){const lm=raw.match(/(ingl[eê]s|espanhol|chin[eê]s|mandarim|h[ií]ndi|[aá]rabe|portugu[eê]s)/i);
    if(lm){const L=LANGS[norm(lm[1])];if(L&&TR24.langs[L.c]||L&&L.c==='pt'){
      let p=raw.replace(/^\s*(genesis[, ]*)?(por favor[, ]*)?(traduz\w*|como (se )?(diz|fala|falo|digo)|diga)\s*/i,'').replace(new RegExp('\\b(para o|para|pro|pra|em|no|ao|do|de)\\s+'+lm[0],'i'),' ').replace(lm[0],' ').replace(/^[\s:,"“”'-]+|[\s:,"“”'?.!-]+$/g,'').trim();
      if(p){const r=await trCall('trText',p,L.c==='pt'?'auto':'pt',L.c==='pt'?'pt':L.c);
        if(r&&r.tr){if(L.c==='pt')return {text:`Em português: ${r.tr}`,parts:[{t:`Em português: ${r.tr}`,l:'pt'}]};return {text:`Em ${L.n}: ${r.tr}`,parts:[{t:`Em ${L.n}.`,l:'pt'},{t:r.tr,l:L.v}]};}}}}}
  return _translate24(raw);
};
async function trDownloadAll(){
  if(!trNative())return `Os pacotes de tradução offline só existem no app Android, ${U()}.`;
  if(TR24.dl)return `Já estou baixando os idiomas, ${U()}.`;
  const p=new Promise(r=>TR24.dl=r);try{AurenNative.trDownload('en,es,zh,hi,ar');}catch(e){TR24.dl=null;return `Não consegui começar o download.`;}
  toast('Baixando os pacotes de tradução (inglês, espanhol, chinês, híndi e árabe)…',6000);
  p.then(o=>{const ok=(o.ok||[]).length,bad=(o.fail||[]).length;const t=bad?`Baixei ${ok} de 5 idiomas. Faltaram: ${(o.fail||[]).map(c=>TR24.langs[c]||c).join(', ')}. Tente de novo no Wi-Fi.`:`Pronto: os 5 idiomas traduzem sem internet.`;showSub(t);speak(t);});
  return `Baixando os 5 idiomas para traduzir sem internet, ${U()}. São uns 30 MB cada; eu aviso quando terminar.`;
}
SKILLS.unshift({n:'traduzir-camera',t:/\b(traduz\w*|tradução|o que (esta|ta) escrito|o que diz (aqui|isso|essa placa|esse texto)|baix\w* (os )?(idiomas|pacotes de traducao|linguas))\b/,run:async(m,raw,n)=>{
  if(/\bbaix\w* (os )?(idiomas|pacotes|linguas)\b/.test(n))return trDownloadAll();
  const cam=/\b(traduz\w* (isso|isto|aqui|o que (eu )?(estou|to) vendo|essa placa|esse texto|esse cardapio|essa etiqueta|a placa|o cardapio|o texto|a etiqueta|pela camera|da camera)|o que (esta|ta) escrito|o que diz (aqui|isso|essa placa|esse texto))\b/.test(n)||/^traduz\w*$/.test(n);
  if(!cam)return null;const r=await trCamera(raw);return r==null?null:r;}});
AUREN.reg('traducao','Tradução offline','Câmera e voz, 5 idiomas',()=>!trNative()?{s:'ok',d:'Só no app Android (online continua)'}:{s:'ok',d:'Inglês, espanhol, chinês, híndi e árabe → português'});
