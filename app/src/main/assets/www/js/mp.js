/* ======================================================= v24: CENTRAL DE VISÃO (MediaPipe, roda no aparelho) */
/* Um só carregador para todos os modelos do MediaPipe: corpo (33 pontos), mãos (21 pontos), rosto (olhos e
   olhar), objetos, silhueta (segmentação) e sons (YAMNet). Cada modelo é baixado só na primeira vez que for
   usado (precisa de internet nessa hora) e depois fica guardado. Se a placa de vídeo falhar, usa o processador. */
const MPV={mod:null,fs:null,ld:null,task:{},busy:{},err:{},ts:0,audio:null,aload:null};
const MP_URL={
  poseLite:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  poseFull:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  hand:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  face:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  obj:'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
  seg:'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  audio:'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite'
};
const MP_AUDIO_BASE='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@'+MP_VER;
async function mpVision(){
  if(MPV.mod)return MPV;
  if(!MPV.ld)MPV.ld=(async()=>{const mod=await import(MP_BASE+'/vision_bundle.mjs');const fs=await mod.FilesetResolver.forVisionTasks(MP_BASE+'/wasm');MPV.mod=mod;MPV.fs=fs;return MPV;})();
  try{return await MPV.ld;}catch(e){MPV.ld=null;throw e;}
}
/* cria (uma vez) uma tarefa: pose, poseFull, hand, face, obj, seg */
async function mpTask(k){
  if(MPV.task[k])return MPV.task[k];if(MPV.busy[k])return MPV.busy[k];
  MPV.busy[k]=(async()=>{
    const {mod,fs}=await mpVision();let last=null;
    for(const delegate of ['GPU','CPU']){
      const base={baseOptions:{modelAssetPath:'',delegate},runningMode:'VIDEO'};
      try{let t;
        if(k==='pose'||k==='poseFull')t=await mod.PoseLandmarker.createFromOptions(fs,{...base,baseOptions:{...base.baseOptions,modelAssetPath:k==='pose'?MP_URL.poseLite:MP_URL.poseFull},numPoses:2,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5});
        else if(k==='hand')t=await mod.HandLandmarker.createFromOptions(fs,{...base,baseOptions:{...base.baseOptions,modelAssetPath:MP_URL.hand},numHands:2,minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
        else if(k==='face')t=await mod.FaceLandmarker.createFromOptions(fs,{...base,baseOptions:{...base.baseOptions,modelAssetPath:MP_URL.face},numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true});
        else if(k==='obj')t=await mod.ObjectDetector.createFromOptions(fs,{...base,baseOptions:{...base.baseOptions,modelAssetPath:MP_URL.obj},scoreThreshold:.42,maxResults:12});
        else if(k==='seg')t=await mod.ImageSegmenter.createFromOptions(fs,{...base,baseOptions:{...base.baseOptions,modelAssetPath:MP_URL.seg},outputCategoryMask:false,outputConfidenceMasks:true});
        else throw new Error('tarefa desconhecida');
        MPV.task[k]=t;delete MPV.err[k];return t;
      }catch(e){last=e;}
    }
    MPV.err[k]=String(last&&last.message||last||'erro').slice(0,120);throw last||new Error('sem modelo');
  })();
  try{return await MPV.busy[k];}finally{delete MPV.busy[k];}
}
/* carimbo de tempo sempre crescente (o MediaPipe exige) */
const mpTs=()=>{const t=Math.max(performance.now(),MPV.ts+1);MPV.ts=t;return t;};
/* classificador de sons (YAMNet) */
async function mpAudio(){
  if(MPV.audio)return MPV.audio;if(MPV.aload)return MPV.aload;
  MPV.aload=(async()=>{const mod=await import(MP_AUDIO_BASE+'/audio_bundle.mjs');const fs=await mod.FilesetResolver.forAudioTasks(MP_AUDIO_BASE+'/wasm');
    MPV.audio=await mod.AudioClassifier.createFromOptions(fs,{baseOptions:{modelAssetPath:MP_URL.audio},maxResults:6,scoreThreshold:.15});return MPV.audio;})();
  try{return await MPV.aload;}catch(e){MPV.aload=null;MPV.err.audio=String(e&&e.message||e).slice(0,120);throw e;}
}

/* ======================================================= v24: DETECTOR DE OBJETOS NO CELULAR (offline) */
/* “O que tem na minha frente?”, “quantas pessoas tem aqui?”, “onde está a garrafa?”, “mostre os objetos”.
   Usa o EfficientDet-Lite0 (80 tipos de objetos comuns, do conjunto COCO). Não conhece coisas específicas
   (luva de boxe, peça da impressora): para isso continua o “o que é isso?”, que usa a visão do Groq. */
const COCO_PT={person:'pessoa',bicycle:'bicicleta',car:'carro',motorcycle:'moto',airplane:'avião',bus:'ônibus',train:'trem',truck:'caminhão',boat:'barco','traffic light':'semáforo','fire hydrant':'hidrante','stop sign':'placa de pare','parking meter':'parquímetro',bench:'banco',bird:'pássaro',cat:'gato',dog:'cachorro',horse:'cavalo',sheep:'ovelha',cow:'vaca',elephant:'elefante',bear:'urso',zebra:'zebra',giraffe:'girafa',backpack:'mochila',umbrella:'guarda-chuva',handbag:'bolsa',tie:'gravata',suitcase:'mala',frisbee:'frisbee',skis:'esqui',snowboard:'snowboard','sports ball':'bola',kite:'pipa','baseball bat':'taco','baseball glove':'luva de beisebol',skateboard:'skate',surfboard:'prancha','tennis racket':'raquete',bottle:'garrafa','wine glass':'taça',cup:'copo',fork:'garfo',knife:'faca',spoon:'colher',bowl:'tigela',banana:'banana',apple:'maçã',sandwich:'sanduíche',orange:'laranja',broccoli:'brócolis',carrot:'cenoura','hot dog':'cachorro-quente',pizza:'pizza',donut:'rosquinha',cake:'bolo',chair:'cadeira',couch:'sofá','potted plant':'vaso de planta',bed:'cama','dining table':'mesa',toilet:'vaso sanitário',tv:'TV',laptop:'notebook',mouse:'mouse',remote:'controle remoto',keyboard:'teclado','cell phone':'celular',microwave:'micro-ondas',oven:'forno',toaster:'torradeira',sink:'pia',refrigerator:'geladeira',book:'livro',clock:'relógio',vase:'vaso',scissors:'tesoura','teddy bear':'urso de pelúcia','hair drier':'secador','toothbrush':'escova de dentes'};
const ptObj=n=>COCO_PT[n]||n;
const OBJ={on:false,raf:0,last:0,list:[],cv:null};
async function objDetect(){
  const v=$('#hudcam');if(!HUD.stream||!v.videoWidth)return null;
  const t=await mpTask('obj');const r=t.detectForVideo(v,mpTs());
  return (r&&r.detections||[]).map(d=>{const c=d.categories&&d.categories[0]||{};const b=d.boundingBox||{};return {n:c.categoryName||'',pt:ptObj(c.categoryName||''),s:c.score||0,x:b.originX||0,y:b.originY||0,w:b.width||0,h:b.height||0};}).filter(d=>d.n);
}
/* posição de um objeto em palavras (do ponto de vista de quem olha a tela) */
function objWhere(d,v){const cx=(d.x+d.w/2)/v.videoWidth,cy=(d.y+d.h/2)/v.videoHeight;const h=cx<.36?'à esquerda':cx>.64?'à direita':'no meio';const z=d.w*d.h/(v.videoWidth*v.videoHeight)>.18?', bem perto':'';return h+(cy>.72?', embaixo':cy<.25?', em cima':'')+z;}
const OBJ_FEM=new Set(['pessoa','bicicleta','moto','placa de pare','mochila','bolsa','gravata','mala','bola','pipa','luva de beisebol','prancha','raquete','garrafa','taça','faca','colher','tigela','banana','maçã','laranja','cenoura','pizza','rosquinha','cadeira','cama','mesa','TV','geladeira','pia','tesoura','escova de dentes','torradeira','girafa','zebra','vaca','ovelha']);
function objPlural(n){const [a,...r]=n.split(' ');const p=a==='TV'?'TVs':/ão$/.test(a)?a.replace(/ão$/,'ões'):/[rz]$/.test(a)?a+'es':/l$/.test(a)?a.replace(/l$/,'is'):/s$/.test(a)?a:a+'s';return [p,...r].join(' ');}
function objCountText(L){const m=new Map();for(const d of L)m.set(d.pt,(m.get(d.pt)||0)+1);
  return [...m].map(([n,k])=>k>1?`${k} ${objPlural(n)}`:`${OBJ_FEM.has(n)?'uma':'um'} ${n}`).join(', ').replace(/, ([^,]*)$/,' e $1');}
function objOverlay(on){
  OBJ.on=on;cancelAnimationFrame(OBJ.raf);
  let c=$('#objc');if(!c){c=document.createElement('canvas');c.id='objc';c.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4';document.body.appendChild(c);}
  c.hidden=!on;if(!on)return;
  const loop=async now=>{if(!OBJ.on)return;OBJ.raf=requestAnimationFrame(loop);if(now-OBJ.last<350||offScreen())return;OBJ.last=now;
    let L=null;try{L=await objDetect();}catch(e){OBJ.on=false;toast('Não consegui carregar o detector de objetos'+(navigator.onLine?'':' (precisa de internet na primeira vez)')+'.',7000);c.hidden=true;return;}
    if(!L)return;OBJ.list=L;const v=$('#hudcam');const d=Math.min(2,devicePixelRatio||1);const W=innerWidth,H=innerHeight;if(c.width!==Math.round(W*d)){c.width=Math.round(W*d);c.height=Math.round(H*d);}
    const x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);const s=Math.max(W/v.videoWidth,H/v.videoHeight),ox=(W-v.videoWidth*s)/2,oy=(H-v.videoHeight*s)/2;const mir=HUD.facing==='user';
    x.font='600 12px Inter,sans-serif';x.lineWidth=2;
    for(const o of L){let bx=ox+o.x*s;const by=oy+o.y*s,bw=o.w*s,bh=o.h*s;if(mir)bx=W-bx-bw;
      x.strokeStyle='rgba(127,243,255,.9)';x.shadowColor='#3fd8ff';x.shadowBlur=8;x.strokeRect(bx,by,bw,bh);x.shadowBlur=0;
      const t=`${o.pt} ${Math.round(o.s*100)}%`;const tw=x.measureText(t).width+10;x.fillStyle='rgba(4,20,36,.85)';x.fillRect(bx,by-18,tw,17);x.fillStyle='#dff8ff';x.fillText(t,bx+5,by-5);}
  };
  OBJ.raf=requestAnimationFrame(loop);
}
SKILLS.unshift({n:'objetos',t:/\b(objetos?|coisas|pessoas|tem (aqui|na minha frente|na frente)|onde (esta|estao|fica)|quantos|quantas)\b/,run:async(m,raw,n)=>{
  if(!HUDAR())return null;
  if(/\b(mostr\w*|marc\w*|destaq\w*|lig\w*)\b.*\bobjetos\b/.test(n)){if(!HUD.stream)return `Preciso da câmera ligada para marcar os objetos, ${U()}.`;objOverlay(true);return `Marcando os objetos que a câmera vê, ${U()}. Diga “esconder os objetos” para parar.`;}
  if(/\b(escond\w*|tir\w*|desliga\w*|par\w* de marcar)\b.*\bobjetos\b/.test(n)){objOverlay(false);return `Parei de marcar os objetos.`;}
  const here=/\b(aqui|na (minha )?frente|ao redor|em volta|na camera|voce (ve|esta vendo)|vendo)\b/.test(n);
  const q=/\b(o que (tem|ha|existe|voce ve)|quais objetos|que objetos|quantas pessoas)\b/.test(n)&&(here||/\bobjetos|pessoas\b/.test(n))||/\bquant[ao]s\b/.test(n)&&here||/\bonde (esta|estao|fica|ficam) (o|a|os|as|meu|minha|meus|minhas)\b/.test(n);if(!q)return null;
  if(!HUD.stream){if(!here&&!/\bobjetos|pessoas\b/.test(n))return null;camResume('obj');return `A câmera está desligada, ${U()}. Liguei agora: pergunte de novo em um segundo.`;}
  let L;try{L=await objDetect();}catch(e){if(!here&&!/\bobjetos|pessoas\b/.test(n))return null;return `Não consegui carregar o detector de objetos, ${U()}${navigator.onLine?'':': na primeira vez ele precisa de internet para baixar o modelo'}.`;}
  if(!L)return `A câmera ainda não está pronta, ${U()}.`;const v=$('#hudcam');
  const g=n.match(/\b(?:onde (?:esta|estao|fica|ficam)) (?:o |a |os |as |meu |minha |meus |minhas )+(.+?)\??$/);
  if(g){const w=g[1].trim();const hit=L.filter(d=>norm(d.pt).startsWith(w.slice(0,Math.max(3,w.length-2)))||norm(d.n).includes(w));
    if(!hit.length)return here?`Não estou vendo ${w} agora, ${U()}. ${L.length?`Vejo ${objCountText(L)}.`:''}`.trim():null;return `${cap(hit[0].pt)} ${objWhere(hit[0],v)}.`+(hit.length>1?` Vejo ${hit.length} no total.`:'');}
  const k=n.match(/\bquant[ao]s ([a-z ]+?)(?: tem| ha| existem| estao| voce| aqui| na|\?|$)/);
  if(k){const w=k[1].replace(/s$/,'').trim();const hit=L.filter(d=>norm(d.pt).startsWith(w.slice(0,4)));const nm=hit.length?hit[0].pt:w;return hit.length?`Vejo ${hit.length} ${hit.length>1?objPlural(nm):nm}, ${U()}.`:`Não vejo nenhum${OBJ_FEM.has(nm)||/a$/.test(w)?'a':''} ${w} agora.`;}
  if(!L.length)return `Não reconheci objetos comuns na frente da câmera, ${U()}. Para algo específico, diga “o que é isso?”.`;
  return `Vejo ${objCountText(L)}.`;}});
AUREN.reg('objetos','Detector de objetos','Objetos comuns, offline',()=>MPV.task.obj?{s:'ok',d:'Pronto (80 tipos de objetos)'}:MPV.err.obj?{s:'warn',d:'Falhou: '+MPV.err.obj}:{s:'ok',d:'Carrega no primeiro uso'});
