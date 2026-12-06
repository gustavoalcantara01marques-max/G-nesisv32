/* ======================================================= v25: Gênesis VISION
   “Gênesis, o que é isso e como funciona?” — aponte a câmera para um equipamento.
   • No celular, sem internet: detector de objetos e leitura da etiqueta (marca, modelo, tensão).
   • Com o Groq: identifica o equipamento, explica como funciona, marca os componentes na foto e
     guia o reparo passo a passo (“como conserto?”, “próximo passo”), sempre com os alertas de segurança.
   Equipamentos perigosos (rede elétrica aberta, micro-ondas, gás, bateria estufada) recebem o aviso
   de chamar um técnico. */
const VIS={last:null,guide:null};
const VIS_SYS=`Você é um técnico experiente que explica equipamentos para leigos, em português do Brasil.
Olhe a foto e responda SOMENTE com JSON:
{"equipamento":"nome","marca_modelo":"se der para ler, senão vazio","confianca":"alta|media|baixa",
 "como_funciona":"3 a 5 frases simples",
 "componentes":[{"nome":"...","funcao":"uma frase","x":0.0,"y":0.0}],
 "seguranca":["alertas importantes"],"perigoso":false}
"x" e "y" são a posição do componente na foto (0 a 1, da esquerda e de cima). No máximo 8 componentes visíveis.
"perigoso": true para alta tensão interna, micro-ondas, gás, bateria de lítio estufada ou danificada, airbag.`;
const VIS_REP=`Você é um técnico que guia um reparo simples por voz, em português do Brasil. Responda SOMENTE com JSON:
{"diagnostico":"causa mais provável em 1 frase","passos":[{"titulo":"...","texto":"instrução curta e clara","ferramenta":"opcional","alerta":"opcional","alvo":{"nome":"a parte que a pessoa deve tocar neste passo (ex.: parafuso de cima)","x":0.5,"y":0.5}}],
 "chamar_tecnico":"quando parar e chamar um técnico","perigoso":false}
"alvo": onde fica essa parte NA FOTO (x,y de 0 a 1, da esquerda e de cima); sem foto ou sem a parte visível, x e y = -1. Serve para a seta holográfica.
Para montagem (“como monto”), os passos são de montagem.
Comece SEMPRE pelos passos de segurança (desligar da tomada, tirar a bateria, esperar esfriar). Máximo 10 passos.
Se o reparo for perigoso para um leigo (alta tensão, gás, micro-ondas, bateria danificada), "perigoso": true e só passos seguros de verificação.`;
async function visClues(shot){
  const out={obj:[],txt:''};
  try{if(typeof objDetect==='function'){const L=await Promise.race([objDetect(),pause(4000).then(()=>null)]);if(L)out.obj=[...new Set(L.map(d=>d.pt))].slice(0,8);}}catch(e){}
  try{if(NATIVE&&shot){out.txt=String(await ocrNative(shot.split(',')[1])||'').replace(/\s+/g,' ').trim().slice(0,400);}}catch(e){}
  return out;
}
function visShow(shot,J){
  const b=m25Modal('vis25','Gênesis VISION','Componentes marcados na foto. Diga “como conserto?” para o passo a passo.');
  b.innerHTML=`<div style="position:relative"><img id="visImg" src="${shot}" style="width:100%;border-radius:10px;display:block"><canvas id="visCv" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none"></canvas></div>
   <div class="calm">${escAttr((J.equipamento||'Equipamento').toUpperCase())}${J.marca_modelo?' · '+escAttr(J.marca_modelo):''}</div><div class="hint">${escAttr(J.como_funciona||'')}</div>
   <div class="v22list">${(J.componentes||[]).map((c,i)=>`<div class="v22it"><span style="min-width:22px;font-weight:700;color:#7ff3ff">${i+1}</span><span class="tx">${escAttr(c.nome)}<small>${escAttr(c.funcao||'')}</small></span></div>`).join('')}</div>
   ${(J.seguranca||[]).length?`<div class="calm">SEGURANÇA</div><div class="hint" style="color:#ffd166">${J.seguranca.map(escAttr).join(' · ')}</div>`:''}`;
  const img=$('#visImg');img.onload=()=>{const cv=$('#visCv'),w=img.clientWidth,h=img.clientHeight,d=devicePixelRatio||1;cv.width=w*d;cv.height=h*d;const x=cv.getContext('2d');x.scale(d,d);
    (J.componentes||[]).forEach((c,i)=>{if(!(c.x>=0&&c.x<=1&&c.y>=0&&c.y<=1))return;const px=c.x*w,py=c.y*h;x.strokeStyle='#7ff3ff';x.lineWidth=2;x.beginPath();x.arc(px,py,11,0,7);x.stroke();
      x.fillStyle='rgba(6,2,15,.75)';x.beginPath();x.arc(px,py,9,0,7);x.fill();x.fillStyle='#7ff3ff';x.font='bold 11px Inter,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(String(i+1),px,py);});};
}
async function visWhat(raw){
  const shot=typeof hudShot==='function'?hudShot(1280):null;
  if(!shot)return `Preciso da câmera do HUD ligada para ver o equipamento, ${U()}. Aponte para ele e pergunte de novo.`;
  holoText&&holoText('ANALISANDO O EQUIPAMENTO');showSub('Olhando o equipamento…');
  const C=await visClues(shot);
  if(!hasGroq()||!navigator.onLine){
    return `Sem ${!hasGroq()?'a chave do Groq':'internet'} eu só consigo identificar o básico, ${U()}.${C.obj.length?` Vejo: ${C.obj.join(', ')}.`:''}${C.txt?` Na etiqueta está escrito: ${C.txt.slice(0,160)}.`:''} Para explicar como funciona e guiar o reparo, preciso da internet.`;}
  const q=`Pergunta: ${raw}\nO detector do celular viu: ${C.obj.join(', ')||'nada específico'}.\nTexto lido na foto (etiqueta): ${C.txt||'nenhum'}`;
  let J=null;try{const t=await visionAsk(q,shot,VIS_SYS,900);J=extractJson(t);}catch(e){if(e&&e.name==='AbortError')return `Cancelado, ${U()}.`;return `Não consegui analisar agora, ${U()}: ${typeof visionWhy==='function'?visionWhy(e):'erro na visão'}.`;}
  if(!J||!J.equipamento)return `Não consegui identificar com segurança, ${U()}. Chegue mais perto ou mostre a etiqueta com o modelo.`;
  VIS.last={J,shot,t:Date.now()};VIS.guide=null;visShow(shot,J);
  const comps=(J.componentes||[]).slice(0,4).map(c=>c.nome).join(', ');
  const conf=J.confianca==='baixa'?' Não tenho certeza: mostre a etiqueta para eu confirmar.':'';
  return `Isto parece ser ${J.equipamento}${J.marca_modelo?`, ${J.marca_modelo}`:''}.${conf} ${J.como_funciona||''}${comps?` Componentes principais: ${comps}.`:''}${J.perigoso?' Atenção: tem partes perigosas por dentro; não abra sem um técnico.':''} Se tiver algum problema, diga “como conserto?”.`;
}
function visStepText(){const G=VIS.guide;if(!G)return '';const s=G.passos[G.i];if(!s)return `Terminamos os passos, ${U()}. ${G.chamar_tecnico?'Se não resolveu: '+G.chamar_tecnico:''}`;
  return `Passo ${G.i+1} de ${G.passos.length}: ${s.titulo?s.titulo+'. ':''}${s.texto}${s.ferramenta?` Ferramenta: ${s.ferramenta}.`:''}${s.alerta?` Atenção: ${s.alerta}.`:''}${G.i+1<G.passos.length?' Diga “próximo passo” quando terminar.':''}`;}
async function visRepair(raw){
  if(!hasGroq()||!navigator.onLine)return `Para guiar o reparo preciso do Groq e da internet, ${U()}.`;
  let shot=typeof hudShot==='function'?hudShot(1024):null;
  const eq=VIS.last&&Date.now()-VIS.last.t<1800000?VIS.last.J:null;if(!shot&&VIS.last)shot=VIS.last.shot;
  holoText&&holoText('PREPARANDO O REPARO');showSub('Montando o passo a passo…');
  const q=`Equipamento: ${eq?`${eq.equipamento} ${eq.marca_modelo||''}`:'o da foto'}.\nProblema relatado: ${raw}`;
  let J=null;try{const t=shot?await visionAsk(q,shot,VIS_REP,1200):await groqCall([{role:'system',content:VIS_REP},{role:'user',content:q}],{max:1200,temp:.3,ms:60000,json:true,cancelable:true});J=extractJson(t);}
  catch(e){if(e&&e.name==='AbortError')return `Cancelado, ${U()}.`;return `Não consegui montar o passo a passo agora, ${U()}.`;}
  if(!J||!Array.isArray(J.passos)||!J.passos.length)return `Não consegui um passo a passo confiável, ${U()}. Descreva melhor o problema (o que acontece, desde quando).`;
  VIS.guide={passos:J.passos.slice(0,10),i:0,chamar_tecnico:J.chamar_tecnico||'',perigoso:!!J.perigoso};
  return `${J.diagnostico?J.diagnostico+' ':''}${J.perigoso?'Este reparo é perigoso para fazer em casa: vou só te guiar nas verificações seguras. ':''}${visStepText()}`;
}
SKILLS.unshift({n:'vision25',t:/\b(o que (e|eh) (isso|isto|esse|essa|este|esta) e como funciona|como (isso|isto|ele|ela|esse aparelho|esse equipamento|essa maquina) funciona|que (equipamento|aparelho|maquina|peca|componente) (e|eh) (esse|essa|este|esta|isso)|identifi\w* (esse|este|o) (equipamento|aparelho|componente)|como (conserto|consertar|arrumo|arrumar|reparo|reparar|monto|montar|instalo|instalar)|consert\w*|reparo|proximo passo|passo anterior|repet\w* (o )?passo|termin\w* (o )?reparo)\b/,run:async(m,raw,n)=>{
  if(VIS.guide){
    if(/\bproximo passo\b|\bpronto\b|\bfeito\b/.test(n)){VIS.guide.i=Math.min(VIS.guide.passos.length,VIS.guide.i+1);const t=visStepText();if(VIS.guide.i>=VIS.guide.passos.length)VIS.guide=null;return t;}
    if(/\bpasso anterior\b/.test(n)){VIS.guide.i=Math.max(0,VIS.guide.i-1);return visStepText();}
    if(/\brepet\w* (o )?passo\b/.test(n))return visStepText();
    if(/\btermin\w* (o )?reparo\b/.test(n)){VIS.guide=null;try{v32TutDraw&&v32TutDraw(null);}catch(e){}return `Reparo encerrado, ${U()}.`;}
  }
  if(/\b(como (conserto|consertar|arrumo|arrumar|reparo|reparar|monto|montar|instalo|instalar)|consert\w*|reparo)\b/.test(n)&&!/\bproximo|anterior\b/.test(n))return visRepair(raw);
  if(/\bproximo passo|passo anterior|repet\w* (o )?passo\b/.test(n))return VIS.guide?null:`Não há reparo em andamento, ${U()}.`;
  return visWhat(raw);}});
AUREN.reg('vision25','Gênesis Vision','O que é, como funciona e reparo guiado',()=>({s:'ok',d:VIS.guide?`Reparo: passo ${VIS.guide.i+1}/${VIS.guide.passos.length}`:VIS.last?`Último: ${VIS.last.J.equipamento}`:'Diga “o que é isso e como funciona?”'}));
/* com um modelo 3D ou imagem aberta, “o que é isso e como funciona?” continua indo para o Gênesis Vision (câmera) */
if(typeof vuiRoute==='function'){const _vr=vuiRoute;vuiRoute=async function(text,n){if(/\b(como (isso|isto|ele|ela|esse aparelho|esse equipamento|essa maquina) funciona|e como funciona|que (equipamento|aparelho|maquina|componente) (e|eh)|como (conserto|consertar|arrumo|arrumar|reparo|reparar|monto|montar|instalo|instalar)|proximo passo|passo anterior)\b/.test(n||norm(text)))return null;return _vr.apply(this,arguments);};}
