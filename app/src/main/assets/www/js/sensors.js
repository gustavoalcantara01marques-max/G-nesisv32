/* ======================================================= v24: FUSÃO DE SENSORES (giroscópio + acelerômetro) */
/* Filtro de Madgwick: o giroscópio dá o giro rápido e sem atraso, o acelerômetro corrige o "para baixo" devagar.
   O resultado (orientação do celular) é mais estável que o sensor de orientação comum:
   • o modelo 3D na interface e no óculos para de tremer;
   • no modo óculos o HUD pode seguir a cabeça suavemente, ficar fixo no ambiente ou fixo na tela;
   • o modo de combate usa o giro da cabeça para descontar o movimento da câmera no fluxo óptico.
   O desvio do giroscópio é medido sozinho quando o celular fica parado. */
const SF={on:false,ok:false,q:[1,0,0,0],t:0,beta:.6,bias:[0,0,0],still:0,n:0,hz:0,hzN:0,hzT:0,rate:[0,0,0],acc:[0,0,9.81],
  hud:{y:0,p:0,init:false},recenter:false,last:0,err:''};
function sfMotion(e){
  const r=e.rotationRate,a=e.accelerationIncludingGravity;if(!r||!a||a.x==null)return;
  const now=performance.now();let dt=SF.t?(now-SF.t)/1000:(e.interval>0?(e.interval>1?e.interval/1000:e.interval):.016);SF.t=now;
  if(!(dt>0)||dt>.25)dt=.016;
  const D=Math.PI/180;let gx=(r.beta||0)*D,gy=(r.gamma||0)*D,gz=(r.alpha||0)*D;
  /* desvio do giroscópio: aprende quando o celular está parado */
  const an=Math.hypot(a.x,a.y,a.z);const mov=Math.hypot(gx,gy,gz);
  if(mov<.06&&Math.abs(an-9.81)<.35){SF.still+=dt;if(SF.still>.8){const k=.02;SF.bias=[SF.bias[0]+(gx-SF.bias[0])*k,SF.bias[1]+(gy-SF.bias[1])*k,SF.bias[2]+(gz-SF.bias[2])*k];}}else SF.still=0;
  gx-=SF.bias[0];gy-=SF.bias[1];gz-=SF.bias[2];SF.rate=[gx,gy,gz];SF.acc=[a.x,a.y,a.z];
  /* nos primeiros instantes o acelerômetro manda mais (converge rápido); depois o giroscópio */
  SF.n++;const beta=SF.n<60?.9:SF.beta;sfUpdate(gx,gy,gz,a.x,a.y,a.z,dt,beta);
  if(SF.n>40)SF.ok=true;SF.on=true;SF.last=now;
  SF.hzN++;if(now-SF.hzT>1000){SF.hz=SF.hzN;SF.hzN=0;SF.hzT=now;}
}
/* Madgwick (só IMU): q = orientação do celular no mundo (Z para cima) */
function sfUpdate(gx,gy,gz,ax,ay,az,dt,beta){
  let [q0,q1,q2,q3]=SF.q;
  let qd0=.5*(-q1*gx-q2*gy-q3*gz),qd1=.5*(q0*gx+q2*gz-q3*gy),qd2=.5*(q0*gy-q1*gz+q3*gx),qd3=.5*(q0*gz+q1*gy-q2*gx);
  const n=Math.hypot(ax,ay,az);
  if(n>.1){ax/=n;ay/=n;az/=n;
    const _2q0=2*q0,_2q1=2*q1,_2q2=2*q2,_2q3=2*q3,_4q0=4*q0,_4q1=4*q1,_4q2=4*q2,_8q1=8*q1,_8q2=8*q2,q0q0=q0*q0,q1q1=q1*q1,q2q2=q2*q2,q3q3=q3*q3;
    let s0=_4q0*q2q2+_2q2*ax+_4q0*q1q1-_2q1*ay;
    let s1=_4q1*q3q3-_2q3*ax+4*q0q0*q1-_2q0*ay-_4q1+_8q1*q1q1+_8q1*q2q2+_4q1*az;
    let s2=4*q0q0*q2+_2q0*ax+_4q2*q3q3-_2q3*ay-_4q2+_8q2*q1q1+_8q2*q2q2+_4q2*az;
    let s3=4*q1q1*q3-_2q1*ax+4*q2q2*q3-_2q2*ay;
    const sn=Math.hypot(s0,s1,s2,s3);if(sn>0){s0/=sn;s1/=sn;s2/=sn;s3/=sn;qd0-=beta*s0;qd1-=beta*s1;qd2-=beta*s2;qd3-=beta*s3;}}
  q0+=qd0*dt;q1+=qd1*dt;q2+=qd2*dt;q3+=qd3*dt;const qn=Math.hypot(q0,q1,q2,q3)||1;SF.q=[q0/qn,q1/qn,q2/qn,q3/qn];
}
/* matriz (linha a linha) celular → mundo, igual à devRot(); "ms" adianta o giro para compensar o atraso da tela */
function sfR(ms=0){
  let [w,x,y,z]=SF.q;
  if(ms>0){const [gx,gy,gz]=SF.rate,h=ms/2000;const d=[-x*gx-y*gy-z*gz,w*gx+y*gz-z*gy,w*gy-x*gz+z*gx,w*gz+x*gy-y*gx];w+=d[0]*h;x+=d[1]*h;y+=d[2]*h;z+=d[3]*h;const n=Math.hypot(w,x,y,z)||1;w/=n;x/=n;y/=n;z/=n;}
  let R=[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y), 2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x), 2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];
  const ang=((screen.orientation&&screen.orientation.angle)||window.orientation||0)*Math.PI/180;
  if(ang){const c=Math.cos(-ang),s=Math.sin(-ang);const Z=[c,-s,0,s,c,0,0,0,1];const o=[];for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[i*3+j]=R[i*3]*Z[j]+R[i*3+1]*Z[3+j]+R[i*3+2]*Z[6+j];R=o;}
  return R;
}
/* para onde a câmera de trás aponta: rumo (yaw) e inclinação (pitch), em radianos */
function sfLook(R){R=R||sfR();const f=[-R[2],-R[5],-R[8]];return {yaw:Math.atan2(f[0],f[1]),pitch:Math.asin(Math.max(-1,Math.min(1,f[2])))};}
const sfFresh=()=>SF.ok&&performance.now()-SF.last<400;
addEventListener('devicemotion',sfMotion,true);

/* o modelo 3D (interface e óculos) passa a usar a orientação da fusão, adiantada ~25 ms */
const _h3R24=h3R;
h3R=function(){if(cfg.fusion!==false&&sfFresh())return sfR(25);return _h3R24();};

/* ---------- HUD nos óculos: segue a cabeça suave, fixo no ambiente ou fixo na tela ---------- */
/* devolve o deslocamento do HUD (em radianos de rumo e inclinação) para o óculos desenhar */
function sfHudOffset(dt){
  const mode=(cfg.vr&&cfg.vr.hud)||'suave';if(mode==='cabeca'||!sfFresh())return [0,0];
  const L=sfLook();const H=SF.hud;
  if(!H.init||SF.recenter){H.y=L.yaw;H.p=L.pitch;H.init=true;SF.recenter=false;}
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));let dy=wrap(H.y-L.yaw),dp=H.p-L.pitch;
  if(mode==='suave'){
    /* zona morta: pequenos movimentos não mexem o HUD; fora dela ele vem atrás, devagar */
    const zy=.16,zp=.12,k=Math.min(1,dt*2.6);
    if(Math.abs(dy)>zy){const t=dy-Math.sign(dy)*zy;H.y=wrap(H.y-t*k);dy=wrap(H.y-L.yaw);}
    if(Math.abs(dp)>zp){const t=dp-Math.sign(dp)*zp;H.p-=t*k;dp=H.p-L.pitch;}
  }else if(Math.abs(dy)>1.2||Math.abs(dp)>.9){/* fixo no ambiente: se virar muito, ele reaparece na frente */H.y=L.yaw;H.p=L.pitch;dy=0;dp=0;}
  return [dy,dp];
}
SKILLS.unshift({n:'hud-cabeca',t:/\b(hud|painel|informacoes|interface)\b/,run:(m,raw,n)=>{
  if(/\b(centraliz\w*|recentraliz\w*|na (minha )?frente|volt\w* para (a )?frente)\b/.test(n)){SF.recenter=true;return `HUD na sua frente, ${U()}.`;}
  let mode=null;if(/\b(fix\w* no (ambiente|mundo|lugar|espaco)|parad\w* no (ambiente|lugar))\b/.test(n))mode='mundo';
  else if(/\b(segu\w*|acompanh\w*) (a )?(minha )?cabeca|\bsuave\b/.test(n))mode='suave';else if(/\bfix\w* na tela|\bpres\w* (na tela|no rosto)\b/.test(n))mode='cabeca';
  if(!mode)return null;vrCfg();cfg.vr.hud=mode;SF.recenter=true;saveCfg();
  return {mundo:'O HUD agora fica parado no ambiente. Se você virar muito, ele volta para a sua frente.',suave:'O HUD agora segue a sua cabeça com suavidade, sem tremer.',cabeca:'O HUD agora fica preso na tela, como antes.'}[mode];}});

AUREN.reg('sensores','Fusão de sensores','Giroscópio + acelerômetro',()=>!SF.on?{s:'warn',d:'Sem dados do giroscópio ainda'}:{s:'ok',d:`${SF.hz} leituras/s · ${cfg.fusion===false?'desligada':'estabilizando o holograma'} · HUD ${({suave:'suave',mundo:'fixo no ambiente',cabeca:'fixo na tela'})[(cfg.vr&&cfg.vr.hud)||'suave']}`});
