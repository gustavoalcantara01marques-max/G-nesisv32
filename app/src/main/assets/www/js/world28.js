/* ======================================================= v28: ENTIDADES E MEMÓRIA DO AMBIENTE
   • AUREN.world: cada coisa vista vira uma entidade {classe, vivo, estado, velocidade, tempo para contato…}.
     Vivo = pessoa ou animal (categorias do detector). O resto é objeto. Estado: parado, movendo, aproximando,
     afastando (o movimento do próprio celular é descontado: com o celular girando rápido ele não decide).
   • Tempo para contato: tamanho aparente ÷ velocidade com que cresce na imagem (com ARCore, distância real).
     Serve para o alerta "objeto vindo" do modo de combate. Não é um sistema de segurança.
   • Memória do ambiente: com a câmera ligada (e o app aberto), lembra em que lugar e quando viu cada objeto.
     Não guarda imagens, não guarda pessoas (nem animais) e nada sai do celular. "Esqueça o que viu" apaga. */
const VIVO28=new Set(['person','cat','dog','bird','horse','sheep','cow','elephant','bear','zebra','giraffe']);
const W28={ents:[],nid:1,t:0,camMoving:false,lastAlert:0};
AUREN.world=W28;
/* movimento do próprio celular (giroscópio da fusão de sensores, ou do fluxo óptico) */
function cam28Moving(){try{if(typeof FLOW!=='undefined'&&FLOW.gyroFast)return true;if(typeof SF!=='undefined'&&SF.rate){const r=SF.rate;return Math.hypot(r[0],r[1],r[2])>0.9;}}catch(e){}return false;}
/* atualiza as entidades com uma lista de detecções {n,s,x,y,w,h} em coordenadas 0..1 */
function ent28Update(D,now,o={}){
  const iou=(a,b)=>{const x0=Math.max(a.x,b.x),y0=Math.max(a.y,b.y),x1=Math.min(a.x+a.w,b.x+b.w),y1=Math.min(a.y+a.h,b.y+b.h);const i=Math.max(0,x1-x0)*Math.max(0,y1-y0);return i/(a.w*a.h+b.w*b.h-i||1);};
  const moving=cam28Moving();W28.camMoving=moving;const used=new Set();
  for(const e of W28.ents){let best=-1,bi=0;D.forEach((d,i)=>{if(used.has(i)||d.n!==e.cls)return;const v=iou(e.box,d);if(v>bi){bi=v;best=i;}});
    if(best>=0&&bi>0.2){used.add(best);const d=D[best];const dt=Math.max(.02,(now-e.t)/1000);
      const cx=d.x+d.w/2,cy=d.y+d.h/2,pcx=e.box.x+e.box.w/2,pcy=e.box.y+e.box.h/2,sz=Math.sqrt(d.w*d.h),psz=Math.sqrt(e.box.w*e.box.h);
      const vc=Math.hypot(cx-pcx,cy-pcy)/dt,gs=(sz-psz)/Math.max(1e-3,psz)/dt;/* crescimento relativo por segundo */
      e.vc=e.vc==null?vc:e.vc*.6+vc*.4;e.gs=e.gs==null?gs:e.gs*.6+gs*.4;e.box={x:d.x,y:d.y,w:d.w,h:d.h};e.t=now;e.n++;e.conf=d.s;e.miss=0;
      e.hist.push({t:now,sz});while(e.hist.length>8)e.hist.shift();
      if(o.dist&&o.dist(d)>0){const dd=o.dist(d);e.vd=e.dist?(dd-e.dist)/dt:0;e.dist=dd;}
      e.ttc=e.gs>0.05?1/e.gs:Infinity;if(e.dist&&e.vd<-0.2)e.ttc=e.dist/(-e.vd);
      e.estado=moving?'incerto':e.gs>0.25?'aproximando':e.gs<-0.25?'afastando':e.vc>0.12?'movendo':'parado';}
    else e.miss++;}
  D.forEach((d,i)=>{if(used.has(i))return;W28.ents.push({id:W28.nid++,cls:d.n,vivo:VIVO28.has(d.n),box:{x:d.x,y:d.y,w:d.w,h:d.h},t:now,t0:now,n:1,miss:0,conf:d.s,estado:'novo',hist:[{t:now,sz:Math.sqrt(d.w*d.h)}],ttc:Infinity});});
  W28.ents=W28.ents.filter(e=>e.miss<4&&now-e.t<3000);W28.t=now;return W28.ents;}
/* "algo vai me atingir?": objeto (não vivo), crescendo de forma consistente, no meio da imagem e perto */
function ttc28Check(now){
  if(W28.camMoving)return null;
  for(const e of W28.ents){if(e.vivo||e.n<3||now-e.t>400)continue;const cx=e.box.x+e.box.w/2,sz=Math.sqrt(e.box.w*e.box.h);
    const H=e.hist;if(H.length<3)continue;let grow=true;for(let i=1;i<H.length;i++)if(H[i].sz<H[i-1].sz*0.99){grow=false;break;}
    if(grow&&e.ttc<(cfg.cb&&cfg.cb.ttc||1.5)&&Math.abs(cx-.5)<.22&&sz>.2)return e;}
  return null;}

/* ======================================================= memória do ambiente */
const AMB28={last:0,dirty:false,saveT:0,busy:false,obsT:0,db:null,place:null};
function amb28Db(){if(AMB28.db)return AMB28.db;let d=null;try{d=kvGet('amb28');}catch(e){}AMB28.db=d&&d.objs?d:{v:1,objs:{},ev:[],pl:{}};return AMB28.db;}
function amb28Save(force){if(!AMB28.dirty)return;if(!force&&Date.now()-AMB28.saveT<20000)return;AMB28.saveT=Date.now();AMB28.dirty=false;try{kvPut('amb28',AMB28.db);}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)amb28Save(true);});
const amb28Place=()=>cfg.ambPlace&&cfg.ambPlace.n?cfg.ambPlace.n:'aqui';
/* posição 3D (no sistema do marcador, para valer em outro dia) quando o ARCore e o mapa estão ligados */
function amb28Pos(d){
  try{if(typeof ARC==='undefined'||!ARC.on||!ARC.meta||!ARC.meta.pose||!ARC.meta.fx)return null;const m=ARC.meta;
    const nx=d.x+d.w/2,ny=d.y+d.h*.6;const z=arcDepthAt(nx,ny);if(!(z>0.2&&z<6))return null;
    const r=ARC.rot||0;let sx,sy;if(r===90){sx=ny;sy=1-nx;}else if(r===180){sx=1-nx;sy=1-ny;}else if(r===270){sx=1-ny;sy=nx;}else{sx=nx;sy=ny;}
    const u=sx*(m.iw||ARC.ld),v=sy*(m.ih||ARC.ld*.75);const pc=[(u-m.cx)/m.fx*z,-(v-m.cy)/(m.fy||m.fx)*z,-z];
    const M=q2m(m.pose.slice(3)),t=m.pose.slice(0,3);let w=[M[0]*pc[0]+M[1]*pc[1]+M[2]*pc[2]+t[0],M[3]*pc[0]+M[4]*pc[1]+M[5]*pc[2]+t[1],M[6]*pc[0]+M[7]*pc[1]+M[8]*pc[2]+t[2]];
    if(!m.marker)return {p:w.map(v=>+v.toFixed(2)),f:'sessao'};
    const I=AMB28.mk&&Date.now()-AMB28.mkT<5000?AMB28.mk:(AMB28.mk=typeof slamInfo==='function'?slamInfo():null,AMB28.mkT=Date.now(),AMB28.mk);
    if(!I||!I.mpose)return {p:w.map(v=>+v.toFixed(2)),f:'sessao'};return {p:mpInvPose(I.mpose)(w).map(v=>+v.toFixed(2)),f:'marcador'};}catch(e){return null;}}
/* guarda o que foi visto agora (só objetos; pessoas e animais não entram) */
function amb28Observe(D,now){
  if(cfg.amb===false||document.hidden)return;const db=amb28Db(),pl=amb28Place();const t=Date.now();
  const P=db.pl[pl]||(db.pl[pl]={t0:t,obs:0,t:t});P.obs++;P.t=t;
  const cnt=new Map();for(const d of D){if(VIVO28.has(d.n)||d.s<.5)continue;cnt.set(d.n,(cnt.get(d.n)||0)+1);}
  for(const [c,k] of cnt){const L=db.objs[c]||(db.objs[c]=[]);const det=D.filter(d=>d.n===c&&d.s>=.5);
    for(const d of det.slice(0,4)){const pos=amb28Pos(d);
      let e=L.find(x=>x.pl===pl&&(!pos||!x.p||x.f!==pos.f||Math.hypot(x.p[0]-pos.p[0],x.p[1]-pos.p[1],x.p[2]-pos.p[2])<0.7));
      if(!e){e={pl,t0:t,t,n:k,p:pos?pos.p:null,f:pos?pos.f:null,seen:1};L.push(e);if(t-P.t0>120000)db.ev.push({t,pl,c,k:'novo'});}
      else{if(pos&&e.p&&e.f===pos.f){const mv=Math.hypot(e.p[0]-pos.p[0],e.p[1]-pos.p[1],e.p[2]-pos.p[2]);if(mv>0.7){db.ev.push({t,pl,c,k:'moveu'});}e.p=pos.p;}else if(pos&&!e.p){e.p=pos.p;e.f=pos.f;}
        e.t=t;e.n=Math.max(1,k);e.seen=(e.seen||0)+1;}}}
  if(db.ev.length>600)db.ev=db.ev.slice(-500);AMB28.dirty=true;amb28Save(false);}
/* observador leve: com a câmera do HUD ligada, olha a cada 3 s (o modo de combate alimenta direto) */
async function amb28Tick(){
  try{if(cfg.amb===false||document.hidden||AMB28.busy)return;if(typeof CB!=='undefined'&&CB.on)return;
    const v=$('#hudcam');if(!(HUD.stream&&v&&v.videoWidth&&v.readyState>=2))return;
    if(!MPV.task.obj){if(!navigator.onLine||AMB28.loadTried)return;AMB28.loadTried=true;mpTask('obj').catch(()=>{});return;}
    AMB28.busy=true;const r=MPV.task.obj.detectForVideo(v,mpTs());const W=v.videoWidth,H=v.videoHeight;
    const D=(r&&r.detections||[]).map(d=>{const b=d.boundingBox||{};return {n:d.categories[0].categoryName,s:d.categories[0].score,x:(b.originX||0)/W,y:(b.originY||0)/H,w:(b.width||0)/W,h:(b.height||0)/H};});
    ent28Update(D,performance.now());amb28Observe(D,performance.now());}catch(e){}finally{AMB28.busy=false;}}
setInterval(amb28Tick,3000);
/* ---------- tempo em palavras ---------- */
function ago28(t){const s=Math.max(0,(Date.now()-t)/1000);if(s<90)return 'agora há pouco';const m=Math.round(s/60);if(m<60)return `há ${m} minuto${m>1?'s':''}`;const h=Math.round(m/60);if(h<24)return `há ${h} hora${h>1?'s':''}`;const d=Math.round(h/24);return d===1?'ontem':`há ${d} dias`;}
const PLF28=/^(sala|cozinha|garagem|varanda|sacada|lavanderia|area|academia|oficina|biblioteca|despensa|suite|copa|entrada|recepcao|loja|chacara)\b/;
const plIn28=p=>p==='aqui'?'aqui':PLF28.test(p)?'na '+p:'no '+p;
/* nome falado → classe do detector (COCO) */
function amb28Cls(w){w=norm(w).replace(/\b(meu|minha|meus|minhas|o|a|os|as|de|do|da)\b/g,' ').trim();if(!w)return null;const st=w.replace(/(oes|aes|s)$/,'');
  for(const [k,v] of Object.entries(typeof COCO_PT!=='undefined'?COCO_PT:{})){const n=norm(v);if(n===w||n===st||n.startsWith(st.slice(0,Math.max(4,st.length-1)))||st.startsWith(n))return k;}return null;}
/* ---------- comandos ---------- */
async function amb28Route(raw,n){
  /* nome do lugar */
  const pm=n.match(/^(aqui|este lugar|esse lugar|este comodo|esse comodo|onde estou agora) (e|eh|fica) (a |o |minha |meu )?([a-z ]{3,30})$|^(estou|to|tou) (na|no|em) ([a-z ]{3,30})$/);
  const plOk=w=>/^(sala|cozinha|quarto|banheiro|lavabo|garagem|varanda|sacada|escritorio|lavanderia|quintal|area|academia|oficina|corredor|sotao|porao|suite|closet|jardim|loja|trabalho|deposito|despensa|copa|estudio|biblioteca|hall|entrada|recepcao|laboratorio|galpao|sitio|chacara)\b/.test(w);
  if(pm&&!/\b(onde|quanto|como)\b/.test(n)&&plOk((pm[4]||pm[7]||'').trim())){const pl=(pm[4]||pm[7]||'').trim().replace(/\s+(agora|ja)$/,'');if(pl){cfg.ambPlace={n:pl,t:Date.now()};saveCfg();return `Certo, ${U()}: este lugar é ${PLF28.test(pl)?'a':'o'} ${pl}. O que eu vir com a câmera fica guardado aqui.`;}}
  /* apagar */
  if(/\b(esque[cç]\w*|apag\w*|limp\w*|zer\w*) (a |o )?(memoria do ambiente|o que (voce )?viu|os objetos (que voce viu|vistos))\b/.test(n)){
    const pl=(n.match(/\b(?:na|no|da|do) ([a-z]{3,20})$/)||[])[1];const all=!pl||/\btudo|toda\b/.test(n);
    V28.ask={k:'fn',until:Date.now()+30000,fn:()=>{const db=amb28Db();if(all){AMB28.db={v:1,objs:{},ev:[],pl:{}};try{V32.mem={objs:[]};kvPut('mem32',V32.mem);}catch(e){}}else{for(const c in db.objs)db.objs[c]=db.objs[c].filter(e=>e.pl!==pl);db.ev=db.ev.filter(e=>e.pl!==pl);delete db.pl[pl];}
      AMB28.dirty=true;amb28Save(true);return all?`Memória do ambiente apagada, ${U()}.`:`Apaguei o que vi ${plIn28(pl)}, ${U()}.`;}};
    v28ListenSoon();return all?`Apagar toda a memória do ambiente, ${U()}? Diga “sim” para confirmar.`:`Apagar o que eu vi ${plIn28(pl)}? Diga “sim” para confirmar.`;}
  if(/\b(deslig\w*|desativ\w*) (a )?memoria do ambiente\b/.test(n)){cfg.amb=false;cfg.mem32=false;saveCfg();return `Memória do ambiente desligada, ${U()}. O que já estava guardado continua até você pedir para apagar.`;}
  if(/\b(lig\w*|ativ\w*) (a )?memoria do ambiente\b/.test(n)){cfg.amb=true;cfg.mem32=true;saveCfg();return `Memória do ambiente ligada, ${U()}: com a câmera ligada eu lembro onde vi os objetos.`;}
  /* onde deixei / onde está */
  const g=n.match(/\bonde (?:(?:eu )?(?:deixei|botei|coloquei|guardei|larguei|vi)|(?:esta|estao|fica|ficam|ta|tao|foi parar)) (?:o |a |os |as |meu |minha |meus |minhas )*(.+?)\??$/);
  if(g){const w=g[1].replace(/\b(agora|hoje|aqui)\b/g,'').trim();const c=amb28Cls(w);
    /* primeiro: está na frente da câmera agora? (a habilidade de objetos responde) */
    const hv=$('#hudcam');const camOn=HUD.stream&&hv&&hv.videoWidth;
    if(c&&camOn){try{const L=await objDetect();const hit=L&&L.filter(d=>d.n===c);if(hit&&hit.length)return `${cap(hit[0].pt)} está ${objWhere(hit[0],hv)}, agora mesmo, ${U()}.`;}catch(e){}}
    const db=amb28Db();
    if(!c){if(/\b(deixei|botei|coloquei|guardei|larguei)\b/.test(n))return `Ainda não vi ${w}, ${U()}. Com a memória espacial ligada e a câmera do HUD aberta, eu vou anotando onde vejo as coisas (até chaves e carteira).`;return null;}
    const L=(db.objs[c]||[]).slice().sort((a,b)=>b.t-a.t);const nm=ptObj(c);
    if(!L.length)return camOn?`Não estou vendo ${nm} agora e não lembro de ter visto, ${U()}.`:`Não lembro de ter visto ${nm}, ${U()}. Eu só lembro do que vejo com a câmera ligada.`;
    const e=L[0];let t=`Vi ${OBJ_FEM.has(nm)?'a':'o'} ${nm} ${plIn28(e.pl)}, ${ago28(e.t)}`;
    if(e.p&&typeof ARC!=='undefined'&&ARC.on&&ARC.meta&&ARC.meta.pose&&e.f){/* com o ARCore ligado: direção a partir de onde você está */
      try{let me=ARC.meta.pose.slice(0,3);if(e.f==='marcador'){const I=slamInfo();if(I&&I.mpose)me=mpInvPose(I.mpose)(me);else me=null;}
        if(me){const dx=e.p[0]-me[0],dz=e.p[2]-me[2],d=Math.hypot(dx,dz);const M=q2m(ARC.meta.pose.slice(3));const fx=-M[2],fz=-M[8];const ang=Math.atan2(dx*fz-dz*fx,dx*fx+dz*fz)*180/Math.PI;
          t+=`, a uns ${String(Math.round(d*10)/10).replace('.',',')} metros ${Math.abs(ang)<30?'à sua frente':Math.abs(ang)>150?'atrás de você':ang>0?'à sua direita':'à sua esquerda'}`;}}catch(_){}}
    t+='.';const o=L.find(x=>x.pl!==e.pl);if(o)t+=` Antes, ${plIn28(o.pl)}, ${ago28(o.t)}.`;
    return t+` (O objeto pode ter mudado de lugar depois disso.)`;}
  /* o que tem no lugar */
  const q=n.match(/\bo que (?:tem|ha|existe|voce viu) (?:na|no|em) ([a-z ]{3,30})\??$/);
  if(q&&!/\b(frente|camera|tela|mapa|lista|agenda|geladeira de)\b/.test(q[1])){const pl=q[1].trim();const db=amb28Db();
    const items=[];for(const [c,L] of Object.entries(db.objs))for(const e of L)if(e.pl===pl&&Date.now()-e.t<14*864e5)items.push({c,e});
    if(!items.length){const art=(plIn28(pl).startsWith('na ')?'a ':'o ')+pl;return db.pl[pl]?`Não lembro de objetos ${plIn28(pl)}, ${U()}.`:`Ainda não conheço ${art}, ${U()}. Com a câmera ligada, diga “aqui é ${art}”.`;}
    const m=new Map();for(const {c,e} of items){const nm=ptObj(c);m.set(nm,(m.get(nm)||0)+Math.max(1,e.n));}const lastT=Math.max(...items.map(x=>x.e.t));
    return `${cap(plIn28(pl))} eu vi: ${objCountText([...m].flatMap(([nm,k])=>Array(Math.min(k,6)).fill({pt:nm})))}. Última vez ${ago28(lastT)}.`;}
  /* o que mudou */
  if(/\bo que mudou\b|\bmudou alguma coisa\b|\bmudancas (no ambiente|na (sala|casa))\b/.test(n)){
    const db=amb28Db();let since=Date.now()-24*3600e3,lab='desde ontem';
    if(/\bhoje\b/.test(n)){const d=new Date();d.setHours(0,0,0,0);since=d.getTime();lab='hoje';}
    const hm=n.match(/\b(?:nas? ultim[ao]s?|faz|ha) (\d+) (hora|horas|minuto|minutos)\b/);if(hm){since=Date.now()-(+hm[1])*(/hora/.test(hm[2])?3600e3:60e3);lab=`nas últimas ${hm[1]} ${hm[2]}`;}
    const pl=(n.match(/\b(?:na|no) ([a-z]{3,20})$/)||[])[1];
    const ev=db.ev.filter(e=>e.t>=since&&(!pl||e.pl===pl));
    const novo=[...new Set(ev.filter(e=>e.k==='novo').map(e=>ptObj(e.c)+(e.pl!=='aqui'?' '+plIn28(e.pl):'')))];
    const moveu=[...new Set(ev.filter(e=>e.k==='moveu').map(e=>ptObj(e.c)))];
    /* não vistos de novo: vistos antes, mas o lugar foi olhado depois várias vezes sem eles */
    const sumiu=[];for(const [c,L] of Object.entries(db.objs))for(const e of L){if(pl&&e.pl!==pl)continue;const P=db.pl[e.pl];if(e.t<since&&P&&P.t>e.t+600000&&P.obs>(e.seen||1)+8)sumiu.push(ptObj(c));}
    if(!novo.length&&!moveu.length&&!sumiu.length)return `Não notei mudanças ${lab}${pl?' '+plIn28(pl):''}, ${U()}. Lembre: eu só noto o que a câmera viu com o app aberto.`;
    return [`${cap(lab)}:`,novo.length?` apareceu ${novo.slice(0,6).join(', ')}.`:'',moveu.length?` Mudou de lugar: ${moveu.slice(0,5).join(', ')}.`:'',sumiu.length?` Não vi mais: ${[...new Set(sumiu)].slice(0,5).join(', ')}.`:''].join('');}
  /* holograma do ambiente */
  if(/\b(mostr\w*|abr\w*|ver) (a )?(memoria do ambiente|o ambiente (em holograma|digital)|os objetos que voce viu)\b|\bambiente digital\b/.test(n)){
    const db=amb28Db();const pts=[];for(const [c,L] of Object.entries(db.objs))for(const e of L)if(e.p&&e.f==='marcador')pts.push({c,e});
    let txt='';const pls=Object.keys(db.pl);const tot=Object.values(db.objs).reduce((a,L)=>a+L.length,0);
    if(pts.length&&typeof mpRoomOpen==='function'){const r=await mpRoomOpen({saved:true});if(typeof MAP26!=='undefined'&&MAP26.on&&MAP26.mode==='ambiente'&&MAP26.floor!=null){
        for(const {c,e} of pts.slice(0,30))mpPin([e.p[0],-e.p[2],e.p[1]-MAP26.floor+0.1],{t:ptObj(c),s:ago28(e.t),ic:'compras',col:'#7ff3ff'});txt=`Mapa do ambiente com ${pts.length} objeto${pts.length>1?'s':''} marcado${pts.length>1?'s':''}, ${U()}.`;}else txt=r;}
    if(!txt)txt=tot?`Lembro de ${tot} objeto${tot>1?'s':''} em ${pls.length} lugar${pls.length>1?'es':''} (${pls.slice(0,5).join(', ')}). Os que têm posição aparecem no mapa quando o mapa do ambiente foi salvo com o marcador. Pergunte “o que tem na sala?” ou “onde deixei a garrafa?”.`:`Ainda não lembro de nenhum objeto, ${U()}. Com a câmera ligada eu vou guardando.`;
    return txt;}
  return null;}
AUREN.reg('amb28','Memória do ambiente','Onde e quando cada objeto foi visto (v28)',()=>{const db=amb28Db();const n=Object.values(db.objs).reduce((a,L)=>a+L.length,0);return cfg.amb===false?{s:'warn',d:'Desligada'}:{s:'ok',d:`${n} objetos em ${Object.keys(db.pl).length} lugares · lugar atual: ${amb28Place()}`};});
