/* ======================================================= v25: Gênesis SPATIAL (painéis no espaço, controlados pelas mãos)
   “Modo espacial” abre painéis flutuando ao seu redor (presos no ambiente pela fusão de sensores):
   relógio e clima, sistema, tarefas, projetos, arquivos e o modelo 3D.
   • Aponte com o indicador: o cursor segue o dedo.  • Pinça rápida: toca no item.
   • Pinça e arraste no título: move o painel.        • Pinça e arraste no conteúdo: rola.
   • Mão aberta parada sobre um painel: fecha ele.    • Punho fechado 1 s: sai do modo espacial.
   Sem a fusão de sensores, os painéis ficam fixos na tela. */
const SPA={on:false,cv:null,cx:null,raf:0,panels:[],cur:null,pinch:null,fist:0,palm:0,hover:null,base:0};
const SPA_DEF={
  relogio:{t:'AGORA',items:()=>{const d=new Date();return [{t:d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+' · '+d.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})},
    {t:($('#hWx')&&$('#hWx').textContent)||'Clima: diga “previsão do tempo”',a:'previsão do tempo'},{t:($('#hBatt')&&$('#hBatt').textContent)||'Bateria'}];}},
  sistema:{t:'SISTEMA',items:()=>{const st=(typeof sysState==='function'&&sysState())||{};return ['wifi','bluetooth','dados','aviao','localizacao'].filter(k=>st[k]!=null).map(k=>({t:`${SYS_NOME_C[k]}: ${st[k]?'ligado':'desligado'}`,fn:async()=>{const r=await sysExec(k,!st[k]);showSub(sysResult(k,!st[k],r));}}));}},
  tarefas:{t:'TAREFAS',items:()=>{const L=(typeof taskList==='function'?taskList():[]).filter(x=>!x.ok).slice(0,8);return L.length?L.map((x,i)=>({t:`${i+1}. ${x.t}`,fn:()=>{taskDone(x.id);showSub('Tarefa concluída: '+x.t);}})):[{t:'Nenhuma tarefa. Diga “adicione a tarefa …”.'}];}},
  projetos:{t:'PROJETOS',items:()=>{const L=(typeof bpList==='function'?bpList():[]).slice(0,6);return L.length?L.map(p=>({t:`${p.nome} (${p.status==='pronto'?(p.pecas||'?')+' peças':p.status})`,a:p.status==='pronto'?null:'continue o projeto'})):[{t:'Nenhum projeto grande ainda.'}];}},
  arquivos:{t:'ARQUIVOS',items:()=>(typeof FILES!=='undefined'?FILES:[]).slice(0,8).map((f,i)=>({t:f.name,a:`abrir o ${i+1}`}))},
  modelo:{t:'MODELO 3D',items:()=>{if(!(typeof H3!=='undefined'&&H3.on&&H3.m))return [{t:'Nenhum modelo na tela.'}];const d=(H3.m.dims||[]).map(x=>Math.round(x)).join(' × ');
    return [{t:`${H3.title||'Modelo'} · ${d} mm`},{t:'Girar 90°',a:'gire o modelo 90 graus'},{t:'Vista explodida',a:'vista explodida'},{t:'Mostrar o movimento',a:'mostrar o movimento'},{t:'Preparar para imprimir',a:'prepare para imprimir'}];}}
};
function spaYawPitch(){if(typeof sfR!=='function'||typeof SF==='undefined'||!SF.ok)return null;const L=sfLook(sfR(16));return L;}
function spaOpen(ids){
  if(!SPA.cv){SPA.cv=document.createElement('canvas');SPA.cv.id='spa25';SPA.cv.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:60;pointer-events:none';document.body.appendChild(SPA.cv);SPA.cx=SPA.cv.getContext('2d');}
  const L=spaYawPitch();SPA.base=L?L.yaw:0;
  const list=(ids&&ids.length?ids:['relogio','sistema','tarefas','projetos','modelo']).filter(k=>SPA_DEF[k]);
  SPA.panels=list.map((k,i)=>({k,yaw:SPA.base+(i-(list.length-1)/2)*0.62,pitch:L?L.pitch:0,scroll:0,sx:0,sy:0}));
  SPA.on=true;SPA.cv.hidden=false;if(typeof cfg!=='undefined'&&!cfg.gestures){cfg.gestures=true;saveCfg();}if(typeof GST!=='undefined'&&!GST.on&&typeof gestKick==='function')try{gestKick();}catch(e){}
  cancelAnimationFrame(SPA.raf);SPA.raf=requestAnimationFrame(spaDraw);
}
function spaClose(){SPA.on=false;cancelAnimationFrame(SPA.raf);if(SPA.cv){SPA.cv.hidden=true;SPA.cx.clearRect(0,0,SPA.cv.width,SPA.cv.height);}SPA.panels=[];}
/* posição na tela de um ponto preso no ambiente (rumo e inclinação) */
function spaProject(yaw,pitch,W,H){
  if(typeof sfR!=='function'||typeof SF==='undefined'||!SF.ok)return null;const R=sfR(16);
  const d=[Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)];
  const x=R[0]*d[0]+R[3]*d[1]+R[6]*d[2],y=R[1]*d[0]+R[4]*d[1]+R[7]*d[2],z=R[2]*d[0]+R[5]*d[1]+R[8]*d[2];
  if(-z<0.2)return null;const f=(H/2)/Math.tan(32*Math.PI/180);return {x:W/2+f*x/(-z),y:H/2-f*y/(-z)};
}
function spaDraw(){
  if(!SPA.on)return;SPA.raf=requestAnimationFrame(spaDraw);
  const d=Math.min(2,devicePixelRatio||1),W=innerWidth,H=innerHeight;if(SPA.cv.width!==Math.round(W*d)){SPA.cv.width=Math.round(W*d);SPA.cv.height=Math.round(H*d);}
  const x=SPA.cx;x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);
  const grid=!(typeof SF!=='undefined'&&SF.ok),lh=26,maxL=grid?4:6,pw=grid?Math.min(240,(W-36)/2):Math.min(240,W*0.62);SPA.hover=null;
  SPA.panels.forEach((p,i)=>{const def=SPA_DEF[p.k],items=def.items()||[],ph=44+Math.min(maxL,items.length)*lh;let c=grid?null:spaProject(p.yaw,p.pitch,W,H);
    if(!c){if(!grid)return;/* sem a fusão de sensores: painéis em grade, fixos na tela */c={x:12+(i%2)*(pw+12)+pw/2,y:140+Math.floor(i/2)*(44+maxL*lh+12)+ph/2};}
    const X=c.x-pw/2+p.sx,Y=c.y-ph/2+p.sy;p.box={X,Y,w:pw,h:ph,items};
    x.fillStyle='rgba(6,12,24,.78)';x.strokeStyle='rgba(127,243,255,.75)';x.lineWidth=1.5;x.beginPath();x.roundRect?x.roundRect(X,Y,pw,ph,12):x.rect(X,Y,pw,ph);x.fill();x.stroke();
    x.fillStyle='#7ff3ff';x.font='bold 12px Inter,sans-serif';x.textAlign='left';x.textBaseline='middle';x.fillText(def.t,X+12,Y+18);
    x.font='13px Inter,sans-serif';const from=Math.max(0,Math.min(items.length-maxL,Math.round(p.scroll)));
    items.slice(from,from+maxL).forEach((it,j)=>{const iy=Y+40+j*lh;const cur=SPA.cur;const hov=cur&&cur.x>X&&cur.x<X+pw&&cur.y>iy-lh/2&&cur.y<iy+lh/2;
      if(hov&&(it.fn||it.a)){SPA.hover={p,it};x.fillStyle='rgba(127,243,255,.18)';x.fillRect(X+6,iy-lh/2+2,pw-12,lh-4);}
      x.fillStyle=it.fn||it.a?'#e8fbff':'#9fb6c8';let t=String(it.t);while(x.measureText(t).width>pw-24&&t.length>4)t=t.slice(0,-2);if(t!==String(it.t))t+='…';x.fillText(t,X+12,iy);});});
  if(SPA.cur){x.strokeStyle=SPA.pinch?'#ffd166':'#7ff3ff';x.lineWidth=2;x.beginPath();x.arc(SPA.cur.x,SPA.cur.y,SPA.pinch?7:10,0,7);x.stroke();}
}
function spaHit(pt){for(const p of SPA.panels){const b=p.box;if(b&&pt.x>b.X&&pt.x<b.X+b.w&&pt.y>b.Y&&pt.y<b.Y+b.h)return {p,title:pt.y<b.Y+32};}return null;}
/* as mãos controlam os painéis enquanto o modo espacial está ligado */
if(typeof gestProcess==='function'){const _gp=gestProcess;gestProcess=function(res,s,now){
  if(!SPA.on)return _gp.apply(this,arguments);
  const LL=res&&res.landmarks||[];if(!LL.length){SPA.cur=null;SPA.pinch=null;return;}
  const h=g24Hand(LL[0],res,0,s),tip=h.P[8];SPA.cur={x:tip.x,y:tip.y};
  if(h.mp==='Closed_Fist'){if(!SPA.fist)SPA.fist=now;if(now-SPA.fist>1000){spaClose();showSub('Modo espacial fechado.');}return;}SPA.fist=0;
  if(h.mp==='Open_Palm'){const hit=spaHit(h.c);if(hit){if(!SPA.palm)SPA.palm=now;if(now-SPA.palm>1200){SPA.panels=SPA.panels.filter(p=>p!==hit.p);SPA.palm=0;if(!SPA.panels.length)spaClose();}}return;}SPA.palm=0;
  if(h.pinch){const pt={x:(h.P[4].x+tip.x)/2,y:(h.P[4].y+tip.y)/2};
    if(!SPA.pinch){SPA.pinch={t:now,x:pt.x,y:pt.y,hit:spaHit(pt),moved:false,sx0:0,sy0:0,sc0:0};const hp=SPA.pinch.hit;if(hp){SPA.pinch.sx0=hp.p.sx;SPA.pinch.sy0=hp.p.sy;SPA.pinch.sc0=hp.p.scroll;}}
    const P=SPA.pinch,dx=pt.x-P.x,dy=pt.y-P.y;if(Math.hypot(dx,dy)>14)P.moved=true;
    if(P.hit&&P.moved){if(P.hit.title){P.hit.p.sx=P.sx0+dx;P.hit.p.sy=P.sy0+dy;}else P.hit.p.scroll=Math.max(0,P.sc0-dy/26);}
    SPA.cur=pt;return;}
  if(SPA.pinch){const P=SPA.pinch;SPA.pinch=null;
    if(!P.moved&&now-P.t<450&&SPA.hover){const it=SPA.hover.it;if(it.fn)it.fn();else if(it.a)handleUser(it.a);}
    /* painel arrastado no ambiente: prende na nova direção */
    if(P.moved&&P.hit&&P.hit.title&&typeof SF!=='undefined'&&SF.ok){const f=(innerHeight/2)/Math.tan(32*Math.PI/180);P.hit.p.yaw+=Math.atan2(P.hit.p.sx,f);P.hit.p.pitch-=Math.atan2(P.hit.p.sy,f);P.hit.p.sx=0;P.hit.p.sy=0;}}
};}
SKILLS.unshift({n:'spatial25',t:/\b(modo espacial|paineis|painel (de|do|da) (sistema|tarefas|projetos|arquivos|modelo|relogio|clima)|spatial)\b/,run:async(m,raw,n)=>{
  if(/\b(fech\w*|sai\w*|deslig\w*)\b/.test(n)){if(!SPA.on)return `O modo espacial já está fechado, ${U()}.`;spaClose();return `Modo espacial fechado, ${U()}.`;}
  const ids=Object.keys(SPA_DEF).filter(k=>n.includes(k==='relogio'?'relogio':k)||(k==='relogio'&&/clima|hora/.test(n)));
  spaOpen(ids.length&&!/modo espacial/.test(n)?ids:null);
  return `Modo espacial, ${U()}. Aponte com o indicador, faça pinça para tocar, pinça no título para mover, mão aberta para fechar um painel e punho fechado para sair.${typeof SF!=='undefined'&&SF.ok?'':' A fusão de sensores ainda não começou, então os painéis ficam fixos na tela.'}`;}});
AUREN.reg('spatial25','Gênesis Spatial','Painéis no espaço com as mãos',()=>({s:'ok',d:SPA.on?`${SPA.panels.length} painéis abertos`:'Diga “modo espacial”'}));
