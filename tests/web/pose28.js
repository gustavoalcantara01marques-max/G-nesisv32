/* AUREN v28: pessoa SIMULADA para os testes do modo de combate (sem câmera real e sem MediaPipe real).
   window.__p28 = {sway:true, det:'person'|'chair'|null, waist:0.045} controla o que o "modelo" devolve. */
(function(){if(window!==top)return;
  const B=[[.5,.18],[.49,.165],[.485,.165],[.48,.165],[.51,.165],[.515,.165],[.52,.165],[.47,.17],[.53,.17],[.49,.2],[.51,.2],
    [.44,.27],[.56,.27],[.42,.37],[.58,.37],[.46,.25],[.54,.25],[.455,.24],[.545,.24],[.46,.235],[.54,.235],[.462,.245],[.538,.245],
    [.46,.52],[.54,.52],[.455,.69],[.545,.69],[.45,.86],[.55,.86],[.45,.88],[.55,.88],[.44,.89],[.56,.89]];
  window.__p28=Object.assign({sway:true,det:'person',waist:.045,on:true},window.__p28||{});
  window.__p28pose=t=>{const P=window.__p28;if(!P.on)return {landmarks:[],worldLandmarks:[]};const s=P.sway?Math.sin(t/180)*.006:0;
    const lm=B.map(([x,y],i)=>({x:x+((i>=13&&i<=22)?s:0),y:y+((i>=13&&i<=22)?s*.7:0)+((i<11)?s*.3:0),z:(i===27||i===29||i===31)?-.08:(i===28||i===30||i===32)?.05:0,visibility:.95}));
    const wl=lm.map(p=>({x:(p.x-.5)*1.9,y:(p.y-.52)*1.9,z:p.z,visibility:.95}));return {landmarks:[lm],worldLandmarks:[wl]};};
  window.__p28obj=(t,v)=>{const P=window.__p28;const W=(v&&v.videoWidth)||640,H=(v&&v.videoHeight)||480;if(!P.on||!P.det)return {detections:[]};
    return {detections:[{categories:[{categoryName:P.det,score:.9}],boundingBox:{originX:.38*W,originY:.12*H,width:.24*W,height:.8*H}}]};};
  window.__p28seg=()=>{const w=64,h=48,a=new Float32Array(w*h);const P=window.__p28;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const nx=x/w,ny=y/h;if(ny>.15&&ny<.9&&Math.abs(nx-.5)<(ny>.4&&ny<.6?P.waist:.07))a[y*w+x]=1;}
    return {confidenceMasks:[{width:w,height:h,getAsFloat32Array:()=>a,close(){}}],close(){}};};
  window.__mp=Object.assign(window.__mp||{},{pose:t=>window.__p28pose(t),poseFull:t=>window.__p28pose(t),obj:(t,v)=>window.__p28obj(t,v),seg:()=>window.__p28seg()});
})();
