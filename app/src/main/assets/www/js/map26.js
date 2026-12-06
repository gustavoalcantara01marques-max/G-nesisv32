/* ======================================================= v26: MAPA HOLOGRÁFICO (Gênesis Spatial)
   Duas telas no mesmo estilo de holograma azul, sobre fundo preto, giradas com o dedo ou com as mãos:
   1) MAPA DO AMBIENTE (o que o SLAM mapeou): pontos azuis, chão, paredes e mesas translúcidos com contorno
      luminoso, móveis como caixas de luz, o caminho que você andou em neon com nós vermelhos, e a sua posição.
      “mostrar o mapa” · depois de “salvar o mapa” ele abre sozinho.
   2) CIDADE 3D: prédios transparentes com contornos luminosos, ruas em neon azul, rios, parques com árvores,
      pontos de interesse flutuando sobre os prédios, painéis translúcidos (clima, hora, resumo) e bússola.
      “mostre a cidade em 3D” · “rota até o hospital” · “iniciar navegação” · “raio de 1 km”.
      Dados reais do OpenStreetMap (Overpass, sem chave) e rota pelo OSRM. A sua posição vai para esses
      servidores públicos só para buscar o mapa; nada mais é enviado. Fica guardado no celular para abrir sem internet.
   A exportação do mapa do ambiente (.ply) agora sai como MALHA colorida (cubinhos, paredes e chão),
   que qualquer visualizador 3D abre; antes saía só como nuvem de pontos e alguns apps desenhavam espinhos. */
const MAP26={on:false,mode:null,E:null,el:null,live:0,pins:[],src:null,city:null,route:null,R:500,hand:null};
coreCSS(`#map26{position:fixed;inset:0;z-index:73;background:#000;display:none;color:#dff6ff;font-family:Inter,sans-serif;overflow:hidden}
#map26.on{display:block}#map26 canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#map26 .mp{position:absolute;z-index:3;border:1px solid rgba(110,190,255,.42);background:linear-gradient(160deg,rgba(14,40,90,.55),rgba(6,14,40,.45));border-radius:14px;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:0 0 18px rgba(60,140,255,.25),inset 0 0 14px rgba(80,160,255,.12)}
#map26 .mtl{left:10px;top:calc(env(safe-area-inset-top) + 10px);padding:9px 12px;max-width:47%}
#map26 .mtl .hd{display:flex;align-items:center;gap:7px;font:800 15px/1 Orbitron,Inter,sans-serif;letter-spacing:.14em;color:#eaf6ff;text-shadow:0 0 10px #4ab0ff}
#map26 .mtl .sb{font-size:10.5px;color:#9fd2ff;margin:3px 0 6px;letter-spacing:.03em}
#map26 .row{display:flex;justify-content:space-between;gap:10px;font-size:11.5px;line-height:1.55;color:#cfe8ff}#map26 .row b{color:#fff;font-weight:600}
#map26 .mtr{right:10px;top:calc(env(safe-area-inset-top) + 10px);padding:8px 12px;text-align:right;min-width:112px}
#map26 .mtr .tp{font:700 22px/1.1 Inter,sans-serif;color:#fff;text-shadow:0 0 10px #4ab0ff}#map26 .mtr small{display:block;font-size:10.5px;color:#9fd2ff}
#map26 .mtr .hr{font:700 18px/1.1 Orbitron,Inter,sans-serif;color:#bfe3ff;margin-top:5px}
#map26 .mmenu{right:10px;top:calc(env(safe-area-inset-top) + 118px);padding:6px;display:flex;flex-direction:column;gap:4px}
#map26 .mmenu button{display:flex;align-items:center;gap:7px;background:none;border:0;color:#d8ecff;font-size:12px;padding:7px 8px;border-radius:9px;text-align:left}
#map26 .mmenu button:active{background:rgba(90,160,255,.25)}#map26 .mmenu svg{width:17px;height:17px;flex:none}
#map26 .mrt{left:10px;bottom:calc(env(safe-area-inset-bottom) + 30px);padding:10px 12px;min-width:170px;display:none}
#map26 .mrt.on{display:block}#map26 .mrt .t{font-size:11.5px;color:#9fd2ff}#map26 .mrt .v{font:700 21px/1.2 Inter,sans-serif;color:#fff}#map26 .mrt .v small{font-size:12px;font-weight:500;color:#cfe3ff}
#map26 .mrt .s{font-size:10.5px;color:#8ec5ff;margin-bottom:7px}
#map26 .mrt button{width:100%;border:1px solid rgba(120,200,255,.6);background:rgba(40,110,255,.25);color:#fff;border-radius:10px;padding:7px;font-size:12.5px;font-weight:600}
#map26 .mcp{right:12px;bottom:calc(env(safe-area-inset-bottom) + 28px);width:74px;height:74px;border-radius:50%;padding:0}
#map26 .mcp svg{width:100%;height:100%}
#map26 .mx{position:absolute;z-index:3;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top) + 10px);width:38px;height:38px;border-radius:50%;border:1px solid rgba(127,200,255,.45);background:rgba(4,14,34,.6);color:#cfe8ff;font-size:18px;line-height:36px;text-align:center}
#map26 .mosm{position:absolute;z-index:3;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 6px);text-align:center;font-size:9.5px;color:rgba(160,200,255,.6);pointer-events:none}
#map26 #mpPins{position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden}
#map26 .pin{position:absolute;left:0;top:0;pointer-events:none;will-change:transform;white-space:nowrap}
#map26 .pin .bx{position:absolute;left:0;bottom:0;transform:translate(-14px,0);display:flex;align-items:center;gap:6px;padding:4px 9px 4px 4px;border-radius:10px;background:rgba(8,20,48,.7);border:1px solid var(--c);box-shadow:0 0 12px var(--c)}
#map26 .pin .ic{width:22px;height:22px;border-radius:50%;background:var(--c);display:flex;align-items:center;justify-content:center;flex:none}
#map26 .pin .ic svg{width:14px;height:14px}#map26 .pin .nm{font-size:11px;font-weight:600;color:#fff;line-height:1.15}#map26 .pin .nm small{display:block;font-weight:500;color:#cfe3ff;font-size:10px}
#map26 .pin.me .bx{background:rgba(10,40,70,.75)}#map26 .pin.lbl .bx{padding:3px 8px;transform:translate(-50%,0)}#map26 .pin.lbl .ic{display:none}
#map26 .mhint{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 112px);text-align:center;font-size:11px;color:rgba(170,215,255,.7);pointer-events:none}
@media (max-width:420px){#map26 .mtl{max-width:52%}#map26 .mmenu button span{display:none}#map26 .mmenu{top:calc(env(safe-area-inset-top) + 104px)}}`);
const MP_ICON={
  hospital:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4z"/></svg>',
  parque:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M8 1l4.5 6H10l3 4H9v3.5H7V11H3l3-4H3.5z"/></svg>',
  compras:'<svg viewBox="0 0 16 16"><path fill="none" stroke="#fff" stroke-width="1.6" d="M1.5 2.5h2l1.6 7.5h7.2l1.4-5.5H4.3"/><circle cx="6" cy="13" r="1.2" fill="#fff"/><circle cx="11.5" cy="13" r="1.2" fill="#fff"/></svg>',
  escola:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M8 2L.5 6 8 10l6-3.2V11h1.4V6zM3.5 8.6v3c1.2 1.4 2.8 2 4.5 2s3.3-.6 4.5-2v-3L8 11z"/></svg>',
  farmacia:'<svg viewBox="0 0 16 16"><rect x="2" y="5.5" width="12" height="5" rx="2.5" fill="none" stroke="#fff" stroke-width="1.6"/><path stroke="#fff" stroke-width="1.6" d="M8 5.5v5"/></svg>',
  combustivel:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M3 2h6v12H3zM10 5l2.5 2v5a1 1 0 0 0 2 0V6L12 3.5"/><rect x="4.3" y="3.3" width="3.4" height="3" fill="#123"/></svg>',
  banco:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M8 1.5L1.5 5h13zM3 6.5h2v5H3zm4 0h2v5H7zm4 0h2v5h-2zM1.5 12.5h13V14h-13z"/></svg>',
  comida:'<svg viewBox="0 0 16 16"><path fill="none" stroke="#fff" stroke-width="1.5" d="M4 1.5v13M2.5 1.5v4a1.5 1.5 0 0 0 3 0v-4M11 14.5v-13c-2 1-2.5 4-2.5 6h2.5"/></svg>',
  seguranca:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M8 1l6 2.5v4c0 3.6-2.6 6.3-6 7.5-3.4-1.2-6-3.9-6-7.5v-4z"/></svg>',
  cultura:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M8 1l7 4H1zM2.5 6h2v6h-2zm4.5 0h2v6H7zm4.5 0h2v6h-2zM1 13h14v2H1z"/></svg>',
  hotel:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M1 4h2v5h12v4h-2v-2H3v2H1zM4 6.5a1.6 1.6 0 1 1 3.2 0A1.6 1.6 0 0 1 4 6.5zM8 6h5a2 2 0 0 1 2 2v.5H8z"/></svg>',
  voce:'<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4" fill="#fff"/></svg>',
  rota:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M14.5 1.5L1.5 7l5.5 2 2 5.5z"/></svg>',
  pino:'<svg viewBox="0 0 16 16"><path fill="#fff" d="M8 1a4.5 4.5 0 0 0-4.5 4.5C3.5 9 8 15 8 15s4.5-6 4.5-9.5A4.5 4.5 0 0 0 8 1zm0 6.3a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6z"/></svg>',
  clima:'<svg viewBox="0 0 16 16"><circle cx="6" cy="6" r="2.6" fill="#ffd166"/><path fill="#cfe8ff" d="M5 14h7.5a2.5 2.5 0 0 0 0-5 3.5 3.5 0 0 0-6.7.8A2.1 2.1 0 0 0 5 14z"/></svg>',
  centro:'<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="8" cy="8" r="1.8" fill="#fff"/></svg>'
};
function mpFlush(E,G,o){const out=[];if(G.sP.length)out.push(E.surf(new Float32Array(G.sP),new Float32Array(G.sC),new Float32Array(G.sU)));if(G.L.length)out.push(E.lines(G.L,o||{}));return out;}

/* ======================================================= tela (comum às duas) */
function mpEl(){
  if(MAP26.el)return MAP26.el;const el=document.createElement('div');el.id='map26';
  el.innerHTML=`<canvas></canvas><div id="mpPins"></div><div class="mx" id="mpX" role="button" aria-label="Fechar">✕</div>
  <div class="mp mtl"><div class="hd"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9b8cff" stroke-width="1.4"><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/><circle cx="12" cy="12" r="1.6" fill="#cfe"/></svg>Gênesis</div>
   <div class="sb" id="mpSub">Visão da cidade</div><div id="mpRows"></div></div>
  <div class="mp mtr" id="mpWx"><div class="tp" id="mpTemp">--</div><small id="mpWd"></small><div class="hr" id="mpHr"></div><small id="mpDt"></small></div>
  <div class="mp mmenu" id="mpMenu">
   <button data-a="rota">${MP_ICON.rota}<span>Rotas</span></button><button data-a="poi">${MP_ICON.pino}<span>Pontos de interesse</span></button>
   <button data-a="clima">${MP_ICON.clima}<span>Clima</span></button><button data-a="centro">${MP_ICON.centro}<span>Centralizar</span></button></div>
  <div class="mp mrt" id="mpRt"><div class="t" id="mpRtT">Rota até o destino</div><div class="v" id="mpRtV"></div><div class="s" id="mpRtS"></div><button id="mpGo">➤ Iniciar navegação</button></div>
  <div class="mp mcp"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="rgba(120,190,255,.55)" stroke-width="1.5"/><circle cx="50" cy="50" r="34" fill="none" stroke="rgba(120,190,255,.25)"/>
   <g id="mpRose"><path d="M50 14 L57 50 L50 44 L43 50Z" fill="#5fb6ff"/><path d="M50 86 L57 50 L50 56 L43 50Z" fill="rgba(120,170,220,.5)"/><text x="50" y="12" text-anchor="middle" font-size="11" font-weight="700" fill="#e6f3ff" font-family="Inter,sans-serif">N</text></g></svg></div>
  <div class="mhint" id="mpHint"></div><div class="mosm" id="mpOsm"></div>`;
  document.body.appendChild(el);MAP26.el=el;
  el.querySelector('#mpX').onclick=()=>mpClose();
  el.querySelector('#mpMenu').onclick=e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset.a;
    if(a==='centro'){MAP26.E&&MAP26.E.reset();}
    else if(a==='poi'){showSub(mpPoiText());}
    else if(a==='clima'){handleUser('previsão do tempo');}
    else if(a==='rota'){const p=MAP26.city&&MAP26.city.poi[0];showSub(p?`Diga “rota até ${p.n}” ou “rota até o hospital”.`:'Diga “rota até” e o lugar.');}};
  el.querySelector('#mpGo').onclick=()=>mpNavigate();
  return el;
}
function mpOpenShell(mode){
  const el=mpEl();el.classList.add('on');el.dataset.mode=mode;document.body.classList.add('map26on');
  if(typeof HG26!=='undefined'&&HG26.on)hgClose();
  if(MAP26.E){MAP26.E.destroy();MAP26.E=null;}
  const cv0=el.querySelector('canvas'),cv=cv0.cloneNode();cv0.replaceWith(cv);
  const E=HGE.create(cv,{auto:0.05,bloom:1.2,clear:[0,0,0.004]});if(!E)return null;
  MAP26.E=E;MAP26.on=true;MAP26.mode=mode;MAP26.pins=[];el.querySelector('#mpPins').innerHTML='';
  const city=mode==='cidade';for(const s of ['#mpWx','#mpMenu','.mcp'])el.querySelector(s).style.display=city?'':'none';
  el.querySelector('#mpRt').classList.remove('on');el.querySelector('#mpOsm').textContent=city?'Dados do mapa © colaboradores do OpenStreetMap · rotas: OSRM':'';
  el.querySelector('#mpHint').textContent='Arraste para girar · dois dedos aproximam · pinça com a mão gira · punho fechado fecha';
  setTimeout(()=>{const h=el.querySelector('#mpHint');if(h)h.textContent='';},7000);
  HGE.hand={E,close:mpClose};
  E.onFrame=(now,dt)=>{mpPinsUpdate();const r=el.querySelector('#mpRose');if(r)r.setAttribute('transform',`rotate(${(-(E.cam.yaw+Math.PI/2)*180/Math.PI).toFixed(1)} 50 50)`);
    if(MAP26.anim)MAP26.anim(now,dt);};
  E.start();return E;
}
function mpClose(){MAP26.on=false;clearInterval(MAP26.live);MAP26.live=0;clearInterval(MAP26.clk);MAP26.anim=null;if(MAP26.E){MAP26.E.destroy();MAP26.E=null;}
  if(MAP26.el){MAP26.el.classList.remove('on');MAP26.el.querySelector('#mpPins').innerHTML='';}document.body.classList.remove('map26on');MAP26.pins=[];if(HGE.hand&&HGE.hand.close===mpClose)HGE.hand=null;}
const _back26m=window.__back;window.__back=()=>{if(MAP26.on){mpClose();return true;}return _back26m?_back26m():false;};
function mpRows(L){MAP26.el.querySelector('#mpRows').innerHTML=L.map(([a,b])=>`<div class="row"><span>${escAttr(a)}</span><b>${escAttr(b)}</b></div>`).join('');}
/* etiquetas presas em pontos 3D (pinos de lugares, rótulos de medidas) */
function mpPin(p,o){const d=document.createElement('div');d.className='pin'+(o.cls?' '+o.cls:'');d.style.setProperty('--c',o.col||'#4aa8ff');
  d.innerHTML=`<div class="bx"><div class="ic">${MP_ICON[o.ic]||''}</div><div class="nm">${escAttr(o.t||'')}${o.s?`<small>${escAttr(o.s)}</small>`:''}</div></div>`;
  MAP26.el.querySelector('#mpPins').appendChild(d);const pin={p,el:d,o};MAP26.pins.push(pin);return pin;}
function mpPinsUpdate(){const E=MAP26.E;if(!E)return;for(const q of MAP26.pins){const s=E.project(q.p);if(!s||s.x<-60||s.y<-60||s.x>innerWidth+60||s.y>innerHeight+60){q.el.style.display='none';continue;}
  q.el.style.display='';q.el.style.transform=`translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;q.el.style.zIndex=String(Math.max(1,100000-Math.round(s.w*10)));}}

/* ======================================================= 1) MAPA DO AMBIENTE (SLAM) */
/* ARCore (Y para cima, -Z para frente) → mapa (Z para cima), com o chão em z = 0 */
function mpRoomData(P,I){
  I=I||{};const N=P.length/4;if(!N)return null;
  /* mapa salvo no sistema do marcador: superfícies e caminho vão para o mesmo sistema */
  const tf=I.inMarker&&I.mpose?mpInvPose(I.mpose):(p=>p);
  const planes=(I.planes||[]).map(p=>Object.assign({},p,{c:tf(p.c),poly:(p.poly||[]).map(tf)}));
  const path=(I.path||[]).map(tf),cam=I.cam&&!I.inMarker?I.cam.slice(0,3):null;
  const ys=[];for(let i=0;i<N;i+=Math.max(1,Math.floor(N/4000)))ys.push(P[i*4+1]);ys.sort((a,b)=>a-b);
  const fl=planes.filter(p=>p.t==='chao').map(p=>p.c[1]);let floor=fl.length?Math.min(...fl):ys[Math.floor(ys.length*0.03)]||0;
  if(!fl.length&&path.length){const py=path.map(q=>q[1]).sort((a,b)=>a-b);const guess=py[Math.floor(py.length/2)]-1.35;if(Math.abs(guess-floor)>0.6)floor=Math.max(floor,guess);}
  const cv=p=>[p[0],-p[2],p[1]-floor];
  const pts=new Float32Array(N*3),cnt=new Float32Array(N);for(let i=0;i<N;i++){const q=cv([P[i*4],P[i*4+1],P[i*4+2]]);pts.set(q,i*3);cnt[i]=P[i*4+3];}
  const pc=(arr,f)=>{const s=Array.from(arr).sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.max(0,Math.floor(s.length*f)))];};
  const X=[],Y=[],Z=[];for(let i=0;i<N;i+=Math.max(1,Math.floor(N/6000))){X.push(pts[i*3]);Y.push(pts[i*3+1]);Z.push(pts[i*3+2]);}
  const box=[pc(X,0.02),pc(Y,0.02),pc(X,0.98),pc(Y,0.98)],top=Math.max(2.2,Math.min(3.2,pc(Z,0.98)||2.5));
  return {floor,pts,cnt,N,box,top,planes:planes.map(p=>Object.assign({},p,{c:cv(p.c),poly:p.poly.map(cv)})),path:path.map(cv),cam:cam?cv(cam):null,
    marker:!!I.marker,dist:I.dist||0,t:I.t||Date.now()};
}
/* móveis: grade de 10 cm no chão, células ocupadas entre 15 cm e 2 m de altura, longe das paredes → caixas */
function mpFurniture(D,walls){
  const S=0.1,map=new Map(),key=(i,j)=>i+','+j;
  for(let i=0;i<D.N;i++){const x=D.pts[i*3],y=D.pts[i*3+1],z=D.pts[i*3+2];if(z<0.15||z>2.0)continue;
    if(x<D.box[0]-0.1||x>D.box[2]+0.1||y<D.box[1]-0.1||y>D.box[3]+0.1)continue;
    let near=false;for(const w of walls){const dx=w[2]-w[0],dy=w[3]-w[1],l2=dx*dx+dy*dy||1;const t=Math.max(0,Math.min(1,((x-w[0])*dx+(y-w[1])*dy)/l2));if(Math.hypot(x-w[0]-t*dx,y-w[1]-t*dy)<0.28){near=true;break;}}if(near)continue;
    const k=key(Math.floor(x/S),Math.floor(y/S));let c=map.get(k);if(!c){c={n:0,z:[]};map.set(k,c);}c.n++;if(c.z.length<40)c.z.push(z);}
  const seen=new Set(),out=[];
  for(const [k,c] of map){if(seen.has(k)||c.n<2)continue;const st=[k],comp=[];seen.add(k);
    while(st.length){const q=st.pop();comp.push(q);const [i,j]=q.split(',').map(Number);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const kk=key(i+a,j+b),cc=map.get(kk);if(cc&&cc.n>=2&&!seen.has(kk)){seen.add(kk);st.push(kk);}}}
    if(comp.length<5||comp.length>500)continue;
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const zs=[];for(const q of comp){const [i,j]=q.split(',').map(Number);x0=Math.min(x0,i*S);y0=Math.min(y0,j*S);x1=Math.max(x1,(i+1)*S);y1=Math.max(y1,(j+1)*S);zs.push(...map.get(q).z);}
    zs.sort((a,b)=>a-b);const zt=zs[Math.floor(zs.length*0.95)]||0.5;out.push({x0,y0,x1,y1,z1:Math.max(0.3,zt),n:comp.length});}
  return out.sort((a,b)=>b.n-a.n).slice(0,24);
}
function mpRoomBuild(D){
  const E=MAP26.E;E.clearObjs();MAP26.pins=[];MAP26.el.querySelector('#mpPins').innerHTML='';
  const G=mpGeo(),W=[0.82,0.9,1.0],B=[0.30,0.62,1.0],RED=[1.0,0.28,0.32];
  const [bx0,by0,bx1,by1]=D.box,top=D.top;
  /* pontos (até 70 mil), mais claros quanto mais vezes foram vistos e mais altos */
  const st=Math.max(1,Math.ceil(D.N/70000)),n=Math.ceil(D.N/st),P=new Float32Array(n*3),C=new Float32Array(n*4),Z=new Float32Array(n);let k=0;
  for(let i=0;i<D.N&&k<n;i+=st,k++){P[k*3]=D.pts[i*3];P[k*3+1]=D.pts[i*3+1];P[k*3+2]=D.pts[i*3+2];const h=Math.min(1,D.pts[i*3+2]/2.2),cf=Math.min(1,0.35+D.cnt[i]/12);
    C.set([0.35+0.5*h,0.62+0.33*h,1.0,0.32+0.4*cf],k*4);Z[k]=0.022;}
  E.points(P,C,Z);
  /* caixa do cômodo: arestas finas e cantos vermelhos (nós) */
  const c4=[[bx0,by0],[bx1,by0],[bx1,by1],[bx0,by1]];
  for(let i=0;i<4;i++){const a=c4[i],b=c4[(i+1)%4];G.L.push({pts:[[a[0],a[1],0],[b[0],b[1],0]],c:[...W,0.55],w:1.1},{pts:[[a[0],a[1],top],[b[0],b[1],top]],c:[...W,0.25],w:0.9},{pts:[[a[0],a[1],0],[a[0],a[1],top]],c:[...W,0.4],w:0.9});}
  /* chão: grade de 50 cm e superfícies do ARCore */
  for(let x=Math.ceil(bx0*2)/2;x<=bx1;x+=0.5)G.L.push({pts:[[x,by0,0.003],[x,by1,0.003]],c:[...B,0.12],w:0.6});
  for(let y=Math.ceil(by0*2)/2;y<=by1;y+=0.5)G.L.push({pts:[[bx0,y,0.003],[bx1,y,0.003]],c:[...B,0.12],w:0.6});
  mpQuad(G,[bx0,by0,0],[bx1,by0,0],[bx1,by1,0],[bx0,by1,0],B,0.035);
  const walls=[];
  for(const p of D.planes){const poly=p.poly&&p.poly.length>2?p.poly:null;
    if(p.t==='parede'){let A,Bp,zlo=0,zhi=top;
      if(poly){/* extremos na horizontal */let best=-1;for(const a of poly)for(const b of poly){const d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(d>best){best=d;A=a;Bp=b;}}zhi=Math.max(top*0.9,...poly.map(q=>q[2]));}
      else{const q=p.q||[0,0,0,1],M=q2m(q),ax=[M[0],-M[6],M[3]],h=(p.ex||1)/2;A=[p.c[0]-ax[0]*h,p.c[1]-ax[1]*h,0];Bp=[p.c[0]+ax[0]*h,p.c[1]+ax[1]*h,0];}
      if(!A||!Bp||Math.hypot(A[0]-Bp[0],A[1]-Bp[1])<0.25)continue;walls.push([A[0],A[1],Bp[0],Bp[1]]);
      mpQuad(G,[A[0],A[1],zlo],[Bp[0],Bp[1],zlo],[Bp[0],Bp[1],zhi],[A[0],A[1],zhi],W,0.05);
      G.L.push({pts:[[A[0],A[1],zlo],[Bp[0],Bp[1],zlo],[Bp[0],Bp[1],zhi],[A[0],A[1],zhi],[A[0],A[1],zlo]],c:[...W,0.75],w:1.3});
      /* moldura de porta/janela: só sugerida pelo vão de pontos? não: mantemos a parede limpa */
    }else if(p.t==='chao'&&poly){for(const t of mpEarcut(poly.map(q=>[q[0],q[1]])))mpTri(G,[t[0][0],t[0][1],0.004],[t[1][0],t[1][1],0.004],[t[2][0],t[2][1],0.004],B,0.06);
      G.L.push({pts:poly.concat([poly[0]]).map(q=>[q[0],q[1],0.006]),c:[...B,0.5],w:1});}
    else if(p.t==='mesa'){const pp=poly||[[p.c[0]-p.ex/2,p.c[1]-p.ez/2,p.c[2]],[p.c[0]+p.ex/2,p.c[1]-p.ez/2,p.c[2]],[p.c[0]+p.ex/2,p.c[1]+p.ez/2,p.c[2]],[p.c[0]-p.ex/2,p.c[1]+p.ez/2,p.c[2]]];
      const h=p.c[2];if(h<0.15)continue;for(const t of mpEarcut(pp.map(q=>[q[0],q[1]])))mpTri(G,[t[0][0],t[0][1],h],[t[1][0],t[1][1],h],[t[2][0],t[2][1],h],W,0.09);
      G.L.push({pts:pp.concat([pp[0]]).map(q=>[q[0],q[1],h]),c:[...W,0.9],w:1.3});
      /* pernas nos cantos mais afastados */
      let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const q of pp){x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}
      for(const [x,y] of [[x0+0.05,y0+0.05],[x1-0.05,y0+0.05],[x1-0.05,y1-0.05],[x0+0.05,y1-0.05]])G.L.push({pts:[[x,y,0],[x,y,h]],c:[...W,0.6],w:1});}}
  /* sem paredes do ARCore: as quatro da caixa, bem suaves */
  if(!walls.length){for(let i=0;i<4;i++){const a=c4[i],b=c4[(i+1)%4];mpQuad(G,[a[0],a[1],0],[b[0],b[1],0],[b[0],b[1],top],[a[0],a[1],top],W,0.03);walls.push([a[0],a[1],b[0],b[1]]);}}
  /* móveis */
  const F=mpFurniture(D,walls);
  for(const f of F){const z=f.z1,cs=[[f.x0,f.y0],[f.x1,f.y0],[f.x1,f.y1],[f.x0,f.y1]];
    mpQuad(G,[f.x0,f.y0,z],[f.x1,f.y0,z],[f.x1,f.y1,z],[f.x0,f.y1,z],W,0.07);
    for(let i=0;i<4;i++){const a=cs[i],b=cs[(i+1)%4];mpQuad(G,[a[0],a[1],0],[b[0],b[1],0],[b[0],b[1],z],[a[0],a[1],z],W,0.035);
      G.L.push({pts:[[a[0],a[1],z],[b[0],b[1],z]],c:[...W,0.85],w:1.1},{pts:[[a[0],a[1],0],[b[0],b[1],0]],c:[...W,0.4],w:0.9},{pts:[[a[0],a[1],0],[a[0],a[1],z]],c:[...W,0.6],w:0.9});}}
  /* caminho: neon e nós vermelhos a cada ~1 m, ligados entre si */
  const pth=D.path.filter(q=>q[0]>bx0-1&&q[0]<bx1+1&&q[1]>by0-1&&q[1]<by1+1).map(q=>[q[0],q[1],0.04]);
  if(pth.length>1){G.L.push({pts:pth,c:[0.45,0.85,1,0.9],w:1.6,flowL:1});
    const nodes=[pth[0]];let acc=0;for(let i=1;i<pth.length;i++){acc+=Math.hypot(pth[i][0]-pth[i-1][0],pth[i][1]-pth[i-1][1]);if(acc>=1){nodes.push(pth[i]);acc=0;}}
    const NP=new Float32Array(nodes.length*3),NC=new Float32Array(nodes.length*4),NZ=new Float32Array(nodes.length);nodes.forEach((q,i)=>{NP.set([q[0],q[1],0.06],i*3);NC.set([...RED,1],i*4);NZ[i]=0.12;});
    E.points(NP,NC,NZ);for(let i=1;i<nodes.length;i++)G.L.push({pts:[[nodes[i-1][0],nodes[i-1][1],0.07],[nodes[i][0],nodes[i][1],0.07]],c:[...RED,0.45],w:0.8});
    for(const q of [c4[0],c4[1],c4[2],c4[3]])G.L.push({pts:hgCircle(q[0],q[1],0.01,0.06,16),c:[...RED,0.9],w:1});}
  const objs=mpFlush(E,G);const fl=objs.find(o=>o.k==='line');
  /* sua posição agora */
  if(D.cam){const c=D.cam;E.lines([{pts:[[c[0],c[1],0.02],[c[0],c[1],1.7]],c:[1,0.85,0.4,0.9],w:1.4},{pts:hgCircle(c[0],c[1],0.02,0.18,32),c:[1,0.85,0.4,0.9],w:1.4}]);
    mpPin([c[0],c[1],1.8],{t:'Você',ic:'voce',col:'#f5b942',cls:'me'});}
  const f=x=>String(Math.round(x*10)/10).replace('.',',');
  mpPin([(bx0+bx1)/2,by1,top+0.15],{t:`${f(bx1-bx0)} × ${f(by1-by0)} m`,cls:'lbl',col:'#5fb6ff'});
  E.fit((bx0+bx1)/2,(by0+by1)/2,0.6,Math.max(1.6,Math.hypot(bx1-bx0,by1-by0)*0.55));E.cam.pitch=0.75;E.home.pitch=0.75;E.cam.yaw=-1.1;E.home.yaw=-1.1;E.lim.p0=0.05;
  mpRows([['Área',`${f(bx1-bx0)} × ${f(by1-by0)} m`],['Pontos',D.N.toLocaleString('pt-BR')],['Paredes',String(D.planes.filter(p=>p.t==='parede').length)],['Móveis',String(F.length)],['Caminho',`${f(D.dist)} m`]]);
  MAP26.el.querySelector('#mpSub').textContent=D.live?'Mapa do ambiente · ao vivo':'Mapa do ambiente'+(D.marker?' · com marcador':'');
  return {F};
}
async function mpRoomOpen(opt={}){
  let P=null,I=null,live=false;
  if(!opt.saved&&typeof SLM!=='undefined'&&SLM.on&&typeof ARC!=='undefined'&&ARC.on){I=slamInfo()||{};P=await slamPoints(false);live=true;}
  if(!P||!P.length){const L=(typeof kvList==='function'?kvList('mapa:'):[]).sort().reverse();
    if(!L.length)return `Ainda não há mapa do ambiente, ${U()}. Diga “mapear o ambiente”, ande um pouco e depois “mostrar o mapa”.`;
    const M=kvGet(L[0]);if(!M||!M.pts)return `Não consegui ler o mapa salvo, ${U()}.`;
    const s=atob(M.pts),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);P=new Float32Array(u.buffer);
    I={planes:M.planes||[],path:M.path||[],dist:M.dist||0,marker:M.marker,mpose:M.mpose||null,inMarker:!!(M.marker&&M.mpose),t:M.t};}
  const D=mpRoomData(P,I);if(!D)return `O mapa está vazio, ${U()}: ande um pouco apontando a câmera para o ambiente.`;D.live=live;MAP26.floor=D.floor;
  const E=mpOpenShell('ambiente');if(!E)return `Este celular não conseguiu desenhar o mapa, ${U()}.`;
  const r=mpRoomBuild(D);
  if(live){MAP26.live=setInterval(async()=>{if(!MAP26.on||MAP26.mode!=='ambiente'||!SLM.on){clearInterval(MAP26.live);return;}
    const I2=slamInfo()||{},P2=await slamPoints(false);if(!P2||!P2.length||!MAP26.on)return;const keep={...MAP26.E.cam,tgt:MAP26.E.cam.tgt.slice()};const D2=mpRoomData(P2,I2);D2.live=true;mpRoomBuild(D2);Object.assign(MAP26.E.cam,keep);},3500);}
  return `Mapa do ambiente em holograma, ${U()}: ${D.N.toLocaleString('pt-BR')} pontos${r.F.length?`, ${r.F.length} ${r.F.length===1?'móvel':'móveis'}`:''}. Arraste para girar, dois dedos para aproximar, ou diga “vista de cima”.`;
}
/* ---------- exportação: malha colorida (.ply) que qualquer visualizador abre ---------- */
const MP_OVER=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
/* v28: a busca vai em duas partes que podem ser pedidas juntas ou separadas: prédios (contornos, relações e pontos de casa) e o resto */
function mpQueryB(a){return `way["building"]${a};relation["building"]${a};node["building"]${a};node["addr:housenumber"]["building"!~"."]${a};`;}
function mpQueryR(a){return `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|footway|cycleway|path|steps|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]${a};`+
  `way["natural"="water"]${a};way["waterway"~"^(river|canal|stream)$"]${a};way["leisure"~"^(park|garden|pitch)$"]${a};way["landuse"~"^(grass|forest|recreation_ground|meadow)$"]${a};`+
  `node["amenity"~"^(hospital|clinic|pharmacy|school|university|college|bank|fuel|police|fire_station|restaurant|cafe|fast_food|theatre|library)$"]${a};way["amenity"~"^(hospital|clinic|school|university|college)$"]${a};`+
  `node["shop"~"^(mall|supermarket|department_store)$"]${a};way["shop"~"^(mall|supermarket|department_store)$"]${a};way["leisure"="park"]["name"]${a};node["tourism"~"^(museum|attraction|hotel)$"]${a};`;}
function mpQuery(lat,lon,R,part){const a=`(around:${R},${lat.toFixed(6)},${lon.toFixed(6)})`;const body=part==='b'?mpQueryB(a):part==='r'?mpQueryR(a):mpQueryB(a)+mpQueryR(a);
  return `[out:json][timeout:${part?50:40}][maxsize:268435456];(${body});out geom tags;`;}
/* resposta incompleta: o Overpass responde "ok" mas avisa no campo remark quando estourou tempo ou memória */
const mpPartial=J=>!!(J&&J.remark&&/runtime error|timed? ?out|out of memory|exceeded|too many|aborted/i.test(J.remark));
async function mpPost(u,q,ms){const ac=new AbortController(),to=setTimeout(()=>ac.abort(),ms||45000);
  try{const r=await fetch(u,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:ac.signal});
    if(!r.ok)throw new Error('HTTP '+r.status);const J=await r.json();if(!J||!Array.isArray(J.elements))throw new Error('resposta inválida');return J;}finally{clearTimeout(to);}}
/* tenta a parte em cada servidor até vir completa */
async function mpFetchPart(lat,lon,R,part){let last=null,partialJ=null,n=0;
  for(const u of MP_OVER){/* tudo junto: no máximo 2 servidores; se a resposta veio pela metade, o problema é o tamanho: vai direto para as buscas menores */
    if(!part&&n>=2)break;n++;
    try{const J=await mpPost(u,mpQuery(lat,lon,R,part),part?55000:40000);if(!mpPartial(J))return {J,ok:true,u};partialJ=partialJ&&partialJ.elements.length>J.elements.length?partialJ:J;last=new Error(J.remark);if(!part)break;}catch(e){last=e;}}
  return {J:partialJ,ok:false,err:last};}
/* v28: busca completa — primeiro tudo junto; se vier incompleta ou falhar, em duas buscas menores (prédios e o resto) */
async function mpFetchOSM(lat,lon,R){
  const all=await mpFetchPart(lat,lon,R,null);
  if(all.ok)return {J:all.J,partial:false,how:'junto'};
  const [B,Rr]=await Promise.all([mpFetchPart(lat,lon,R,'b'),(async()=>{await pause(400);return mpFetchPart(lat,lon,R,'r');})()]);
  if(!B.J&&!Rr.J&&!all.J)throw all.err||B.err||Rr.err||new Error('sem resposta');
  const seen=new Set(),els=[];
  for(const J of [B.J,Rr.J,!(B.ok&&Rr.ok)?all.J:null])for(const e of (J&&J.elements)||[]){const k=e.type+e.id;if(seen.has(k))continue;seen.add(k);els.push(e);}
  return {J:{elements:els},partial:!(B.ok&&Rr.ok),how:'separado',miss:[!B.ok?'prédios':null,!Rr.ok?'ruas e lugares':null].filter(Boolean)};
}
/* OSM → dados compactos em metros (x leste, y norte), centrados em você */
function mpCityBuild(C,Q){
  const E=MAP26.E;E.clearObjs();MAP26.pins=[];MAP26.el.querySelector('#mpPins').innerHTML='';const R=C.R;
  const EL=[],RL=[],FL=[];
  /* plataforma flutuante: disco escuro, anéis e marcas */
  const BLU=[0.30,0.58,1.0],CY=[0.35,0.85,1.0],VI=[0.55,0.42,1.0];
  hgDisc(E,0,0,-1.5,R*1.12,[0.10,0.28,0.75],0.55);
  const ring=[];for(const [f,a,w] of [[1.03,0.9,2.2],[1.08,0.5,1.4],[1.12,0.35,1.1]])ring.push({pts:hgCircle(0,0,-1,R*f,180),c:[...CY,a],w});
  for(let i=0;i<120;i++){const a=i/120*Math.PI*2,r0=R*1.125,r1=R*(i%10?1.14:1.17);ring.push({pts:[[Math.cos(a)*r0,Math.sin(a)*r0,-1],[Math.cos(a)*r1,Math.sin(a)*r1,-1]],c:[...CY,0.45],w:1});}
  E.lines(ring);
  Q=Q||mpCityGeom(C);const {G,TP,TC,TZ,km,nb}=Q;EL.push(...Q.EL);RL.push(...Q.RL);FL.push(...Q.FL);
  if(TP.length)E.points(TP instanceof Float32Array?TP:new Float32Array(TP),TC instanceof Float32Array?TC:new Float32Array(TC),TZ instanceof Float32Array?TZ:new Float32Array(TZ));
  mpFlush(E,G);E.lines(EL);E.lines(RL);const fo=E.lines(FL);fo.flow=0.5;
  /* você: farol no centro */
  const me=[{pts:[[0,0,0.6],[0,0,R*0.16]],c:[0.55,0.9,1,1],w:2.2}];for(const [r,a] of [[R*0.03,1],[R*0.05,0.6],[R*0.075,0.35]])me.push({pts:hgCircle(0,0,0.7,r,64),c:[0.5,0.9,1,a],w:1.6});
  MAP26.meO=E.lines(me);mpPin([0,0,R*0.17],{t:'Você',ic:'voce',col:'#38bdf8',cls:'me'});
  /* pontos de interesse: os mais importantes e mais perto, com feixe de luz */
  const show=C.poi.slice().sort((a,b)=>(b.pr*1000-b.d)-(a.pr*1000-a.d)).slice(0,10);const beams=[];
  for(const p of show){const h=Math.max(p.h||0,R*0.04)+R*0.05;const c=p.col,rgb=[parseInt(c.slice(1,3),16)/255,parseInt(c.slice(3,5),16)/255,parseInt(c.slice(5,7),16)/255];
    beams.push({pts:[[p.x,p.y,0.5],[p.x,p.y,h]],c:[...rgb,0.8],w:1.2},{pts:hgCircle(p.x,p.y,0.6,R*0.018,24),c:[...rgb,0.8],w:1.3});
    mpPin([p.x,p.y,h],{t:p.n,s:mpKm(p.d),ic:p.c,col:c});}
  E.lines(beams);
  E.fit(0,0,0,R*0.45);E.cam.pitch=0.62;E.home.pitch=0.62;E.cam.yaw=-1.25;E.home.yaw=-1.25;E.lim.p0=0.12;E.lim.d1=R*4;E.cam.far=R*12;E.cam.near=Math.max(1,R*0.005);
  const area=Math.PI*Math.pow(R/1000,2);
  const rw=C.raw||{},osmB=(rw.way||0)+(rw.rel||0)+(rw.pt||0);
  mpRows([['Raio',mpKm(R)],['Área',`${area.toLocaleString('pt-BR',{maximumFractionDigits:2})} km²`],['Prédios',nb.toLocaleString('pt-BR')],['Ruas',`${(km/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})} km`],['Lugares',String(C.poi.length)],
    ['OpenStreetMap',C.raw?`${Math.max(0,nb-(C.ov||0)).toLocaleString('pt-BR')} prédios${rw.pt?` (${rw.pt} por ponto)`:''}`:'—'],['Overture',C.ovErr?'indisponível':C.ov!=null?`+${(C.ov||0).toLocaleString('pt-BR')} prédios`:'—']]);
  MAP26.el.querySelector('#mpSub').textContent='Visão da cidade'+(C.cached?' · guardada':'')+(C.partial?' · incompleta':'');
  return {nb,km,show};
}
const mpKm=d=>d<1000?`${Math.round(d/10)*10} m`:`${(d/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})} km`;
function mpClock(){const el=MAP26.el;if(!el)return;const d=new Date();el.querySelector('#mpHr').textContent=d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});el.querySelector('#mpDt').textContent=d.toLocaleDateString('pt-BR');}
async function mpWeather(lat,lon){try{const j=await fetchWeather(lat,lon);const c=j&&j.current;if(!c||!MAP26.on)return;
  MAP26.el.querySelector('#mpTemp').textContent=`${Math.round(c.temperature_2m)}°C`;const t=WCODE(c.weather_code);MAP26.el.querySelector('#mpWd').textContent=t.charAt(0).toUpperCase()+t.slice(1);}catch(e){}}
function mpCacheKey(lat,lon,R){return `cidade:${lat.toFixed(3)},${lon.toFixed(3)},${R}`;}
function mpCacheFind(lat,lon,R){const L=kvList('cidade:');let best=null;for(const k of L){const m=k.match(/^cidade:(-?[\d.]+),(-?[\d.]+),(\d+)$/);if(!m)continue;const d=Math.hypot((+m[1]-lat)*110574,(+m[2]-lon)*111320*Math.cos(lat*Math.PI/180));if(+m[3]>=R*0.8&&d<R*0.4&&(!best||d<best.d)){const c=kvGet(k);if(!c||!c.b||!c.b.length||c.partial)continue;best={k,d};}}return best?kvGet(best.k):null;}
async function mpCityOpen(R){
  R=Math.max(200,Math.min(1500,R||MAP26.R||500));MAP26.R=R;
  let pos;try{pos=await herePos(10);}catch(e){return `Para montar a cidade preciso da sua localização, ${U()}: ${locWhy(e)}.`;}
  const lat=pos.lat,lon=pos.lon;let C=null,note='';
  holoText&&holoText('MONTANDO A CIDADE');showSub('Buscando prédios e ruas do OpenStreetMap…');
  if(navigator.onLine){try{const F=await mpFetchOSM(lat,lon,R);const J=F.J;try{C=typeof w27==='function'?await w27('osmParse',{J,lat,lon,R},60000):null;}catch(e){C=null;}if(!C)C=mpParse(J,lat,lon,R);
      C.partial=!!F.partial;C.miss=F.miss||[];
      /* v28: Overture Maps como fonte extra (prédios que o OpenStreetMap não tem); se falhar, segue só com o OpenStreetMap */
      C.ov=0;C.ovErr='';if(cfg.ov28!==false){showSub('Buscando prédios extras no Overture Maps…');try{if(typeof need28==='function')await need28('ov');const L=await ov28Buildings(lat,lon,R,{ms:20000});C.ov=ov28Merge(C,L);OV28.err='';}catch(e){C.ovErr=String(e&&e.message||e).slice(0,80);if(typeof OV28!=='undefined')OV28.err=C.ovErr;console.warn('overture',e);}}
      /* resultado incompleto não fica guardado (senão ele voltaria pela metade sem internet) */
      if(!C.partial){try{kvPut(mpCacheKey(lat,lon,R),C);}catch(e){}}else note=' (o servidor do mapa respondeu pela metade: faltou '+(C.miss.join(' e ')||'parte dos dados')+')';}catch(e){note=' (não consegui baixar o mapa agora)';}}
  if(!C){C=mpCacheFind(lat,lon,R);if(C){C.cached=true;/* recentra na sua posição de agora */const kx=Math.cos(C.lat*Math.PI/180)*111320,dx=(C.lon-lon)*kx,dy=(C.lat-lat)*110574;if(Math.hypot(dx,dy)>1){const sh=q=>{q[0]+=dx;q[1]+=dy;};C.b.forEach(b=>b.p.forEach(sh));C.r.forEach(b=>b.p.forEach(sh));C.w.forEach(b=>b.p.forEach(sh));C.wl.forEach(b=>b.p.forEach(sh));C.g.forEach(b=>b.p.forEach(sh));C.poi.forEach(p=>{p.x+=dx;p.y+=dy;p.d=Math.hypot(p.x,p.y);});C.lat=lat;C.lon=lon;}}}
  if(!C)return `Não consegui montar a cidade, ${U()}${navigator.onLine?note:': estou sem internet e ainda não há um mapa guardado deste lugar'}.`;
  if(!C.b.length&&!C.r.length)return `O OpenStreetMap não tem prédios nem ruas aqui perto, ${U()}.`;
  const E=mpOpenShell('cidade');if(!E)return `Este celular não conseguiu desenhar o mapa, ${U()}.`;
  MAP26.city=C;MAP26.route=null;let geo=null;try{geo=typeof w27==='function'?await w27('cityGeom',{C},60000):null;}catch(e){console.warn('cidade worker',e&&e.message);}if(!MAP26.on)return null;const r=mpCityBuild(C,geo);mpClock();clearInterval(MAP26.clk);MAP26.clk=setInterval(mpClock,20000);mpWeather(lat,lon);
  const top=r.show.slice(0,3).map(p=>`${p.n} (${mpKm(p.d)})`).join(', ');
  const src=C.ov?` (${(r.nb-C.ov).toLocaleString('pt-BR')} do OpenStreetMap e ${C.ov.toLocaleString('pt-BR')} do Overture Maps)`:'';
  const why=!r.nb?(C.partial?' O servidor do mapa respondeu pela metade, por isso pode faltar casa: tente de novo em alguns minutos.':` O OpenStreetMap não tem prédios mapeados aqui${C.ovErr?' e o Overture Maps não respondeu agora':cfg.ov28===false?'':' e o Overture Maps também não'}.`):C.partial?note:'';
  return `Cidade em 3D, ${U()}: ${r.nb.toLocaleString('pt-BR')} prédios${src} e ${(r.km/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})} km de ruas num raio de ${mpKm(R)}${C.cached?', do mapa guardado'+note:''}.${why}${top?` Perto de você: ${top}.`:''} Diga “rota até” e o lugar.`;
}
function mpPoiText(){const C=MAP26.city;if(!C||!C.poi.length)return 'Não achei pontos de interesse aqui perto.';return 'Perto de você: '+C.poi.slice().sort((a,b)=>a.d-b.d).slice(0,8).map(p=>`${p.n} (${mpKm(p.d)})`).join(', ')+'.';}
function mpFindDest(q){const C=MAP26.city;if(!C)return null;const n=norm(q).replace(/^(o|a|os|as|um|uma|ate|para|pra|ao|na|no)\s+/g,'').trim();if(!n)return null;
  const cat=Object.entries({hospital:/hospital|pronto socorro|upa|clinica/,parque:/parque|praca|jardim/,compras:/shopping|mercado|supermercado|compras/,escola:/escola|faculdade|universidade|colegio/,farmacia:/farmacia|drogaria/,combustivel:/posto|gasolina|combustivel/,banco:/banco|caixa eletronico/,seguranca:/policia|delegacia|bombeiro/,comida:/restaurante|lanchonete|cafe|padaria/,hotel:/hotel/,cultura:/museu|teatro|biblioteca/}).find(([,re])=>re.test(n));
  const byName=C.poi.filter(p=>norm(p.n).includes(n)||n.includes(norm(p.n))).sort((a,b)=>a.d-b.d)[0];if(byName)return byName;
  if(cat){return C.poi.filter(p=>p.c===cat[0]).sort((a,b)=>a.d-b.d)[0]||null;}
  return null;}
async function mpRoute(q,foot){
  const C=MAP26.city;if(!C)return null;const p=mpFindDest(q);
  if(!p)return `Não achei “${q}” no mapa daqui, ${U()}. ${C.poi.length?mpPoiText():''}`;
  const kx=Math.cos(C.lat*Math.PI/180)*111320,lat1=C.lat+p.y/110574,lon1=C.lon+p.x/kx;MAP26.dest={lat:lat1,lon:lon1,n:p.n};
  let geo=null,dist=p.d*1.3,dur=null;
  const url=foot?`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${C.lon},${C.lat};${lon1},${lat1}?overview=full&geometries=geojson`:`https://router.project-osrm.org/route/v1/driving/${C.lon},${C.lat};${lon1},${lat1}?overview=full&geometries=geojson`;
  try{const j=await jget(url,15000);const r=j&&j.routes&&j.routes[0];if(r){geo=r.geometry.coordinates.map(c=>[(c[0]-C.lon)*kx,(c[1]-C.lat)*110574]);dist=r.distance;dur=r.duration;}}catch(e){}
  const E=MAP26.E;if(!E)return null;if(MAP26.routeO){for(const o of MAP26.routeO)E.remove(o);}
  const pts=(geo||[[0,0],[p.x,p.y]]).map(q=>[q[0],q[1],2.5]);
  const o1=E.lines([{pts,c:[0.75,1,1,1],w:4.5},{pts,c:[0.3,0.85,1,0.5],w:11}]);o1.flow=1.1;const o2=E.lines([{pts:hgCircle(p.x,p.y,1,C.R*0.03,48),c:[1,1,1,0.9],w:2}]);MAP26.routeO=[o1,o2];
  const el=MAP26.el;el.querySelector('#mpRt').classList.add('on');el.querySelector('#mpRtT').textContent=`Rota até ${p.n}`;
  const min=dur!=null?Math.max(1,Math.round(dur/60)):Math.max(1,Math.round(dist/(foot?80:400)));
  el.querySelector('#mpRtV').innerHTML=`${min} min <small>(${mpKm(dist)})</small>`;
  el.querySelector('#mpRtS').textContent=geo?(foot?'A pé · rota do OpenStreetMap':'De carro · sem trânsito em tempo real'):'Linha reta: não consegui a rota pelas ruas';
  MAP26.route={p,dist,dur,geo:!!geo};
  return `${geo?'Rota':'Direção'} até ${p.n}: ${mpKm(dist)}, cerca de ${min} ${min===1?'minuto':'minutos'} ${foot?'a pé':'de carro'}${geo?(foot?'':' (sem trânsito em tempo real)'):' em linha reta; não consegui a rota pelas ruas agora'}, ${U()}. Diga “iniciar navegação” para abrir no Google Maps.`;
}
function mpNavigate(){const d=MAP26.dest;if(!d)return `Primeiro peça uma rota, ${U()}: por exemplo, “rota até o hospital”.`;
  const q=`${d.lat.toFixed(6)},${d.lon.toFixed(6)}`;if(typeof PHONE!=='undefined'&&PHONE){const r=phoneDo('route',q);if(r&&r.ok)return `Navegação até ${d.n} aberta no Google Maps, ${U()}.`;}
  openUrl(`https://www.google.com/maps/dir/?api=1&destination=${q}`);return `Abri a rota até ${d.n} no mapa, ${U()}.`;}

/* ======================================================= voz */
SKILLS.unshift({n:'map26',t:/\b(mapa|cidade|bairro|rota|rotas|naveg\w*|pontos de interesse|o que tem (aqui )?perto|raio de)\b/,run:async(m,raw,n)=>{
  const cityWord=/\b(cidade|bairro|regiao|quarteirao)\b/.test(n);
  if(/\b(fech\w*|sai\w*|tir\w*|escond\w*) (o |do |da )?(mapa|cidade)\b/.test(n)){if(!MAP26.on)return null;mpClose();return `Mapa fechado, ${U()}.`;}
  if(cityWord&&/\b(3d|holograma|holografic\w*|mostr\w*|abr\w*|ver|veja|exib\w*|mapa|visao)\b/.test(n)&&!/\b(clima|tempo|previsao)\b/.test(n)){
    const km=n.match(/\braio de (\d+(?:[.,]\d+)?)\s*(km|quilometros?|m|metros)\b/);const R=km?(/^k|^q/.test(km[2])?parseFloat(km[1].replace(',','.'))*1000:+km[1].replace(',','.')):null;return mpCityOpen(R);}
  if(MAP26.on&&MAP26.mode==='cidade'){
    const km=n.match(/\braio (?:de |para )?(\d+(?:[.,]\d+)?)\s*(km|quilometros?|m|metros)\b/);if(km){const R=/^k|^q/.test(km[2])?parseFloat(km[1].replace(',','.'))*1000:+km[1].replace(',','.');return mpCityOpen(R);}
    if(/\biniciar navegacao\b|\bcomec\w* (a )?navegacao\b|\bnaveg\w*\b/.test(n)&&!/\brota (ate|para|pra)\b/.test(n))return mpNavigate();
    const g=raw.match(/\b(?:rota|caminho|como (?:eu )?(?:chego|vou)|me leve|leve-me|ir)\s+(?:a pé\s+|andando\s+)?(?:at[eé]|para|pra|ao|à|a)\s+(.+)$/i);
    if(g){const foot=/\b(a pe|andando|caminhando)\b/.test(n);return mpRoute(g[1].replace(/\s+(a pé|andando|caminhando)\s*$/i,'').replace(/[.!?]+$/,''),foot);}
    if(/\bpontos de interesse\b|\bo que tem (aqui )?perto\b|\blugares\b/.test(n))return mpPoiText();
  }
  if(/\b(mostr\w*|abr\w*|ver|veja|exib\w*|carreg\w* e mostr\w*)\b.*\bmapa\b|\bmapa (3d|holografico|em holograma|do ambiente|da casa|da sala|do comodo|que (eu )?mapeei)\b/.test(n)&&!cityWord&&!/\b(salv(ar|e|a|ou)|export\w*|grav\w*) (o )?mapa\b|\bmarcador\b|\bmapear\b|\bmape\w* o\b/.test(n)&&!/\bmapa de\b/.test(n))
    return mpRoomOpen({saved:/\bsalvo\b/.test(n)});
  if(MAP26.on){const r=hgVoiceCtl(MAP26.E,n);if(r)return r;}
  return null;}});
SKILLS.unshift({n:'map26-ctl',t:/\b(gir\w*|rod\w*|aproxim\w*|afast\w*|zoom|mais perto|mais longe|vista de|de cima|de frente|de lado|pare de girar|centraliz\w*|fech\w*|sai\w*)\b/,run:(m,raw,n)=>{
  if(!MAP26.on)return null;if(/\b(fech\w*|sai\w*)\b/.test(n)){mpClose();return `Mapa fechado, ${U()}.`;}return hgVoiceCtl(MAP26.E,n);}});
/* “salvar o mapa”: depois de salvar, abre o mapa em holograma */
if(typeof slamSave==='function'){const _ss26=slamSave;slamSave=async function(){const r=await _ss26.apply(this,arguments);
  if(/^Mapa salvo/.test(String(r||''))){try{await mpRoomOpen({});return r+' Abri o mapa em holograma.';}catch(e){}}return r;};}
/* painel de mapas no modo espacial */
if(typeof SPA_DEF!=='undefined')SPA_DEF.mapas={t:'MAPAS',items:()=>[{t:'Cidade em 3D',a:'mostre a cidade em 3D'},{t:'Mapa do ambiente',a:'mostrar o mapa do ambiente'},{t:'Mapear agora',a:'mapear o ambiente'}]};
AUREN.reg('map26','Mapa holográfico','Ambiente (SLAM) e cidade 3D (OpenStreetMap)',()=>({s:'ok',d:MAP26.on?(MAP26.mode==='cidade'?'Cidade aberta':'Mapa do ambiente aberto'):'Diga “mostre a cidade em 3D” ou “mostrar o mapa”'}));
