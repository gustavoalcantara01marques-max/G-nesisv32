/* AUREN v28: lado nativo SIMULADO da visão nativa (sem Camera2 e sem MediaPipe de verdade).
   nvStart responde "running"; os pontos chegam por __nvPose a ~60 por segundo; os quadros vêm de /nv/frame (rota do teste). */
(function(){if(window!==top)return;const A=window.AurenNative;if(!A)return;window.__nvCalls=[];
  let iv=0,k=0;
  A.nvStart=function(o){window.__nvCalls.push(['start',o]);if(window.__nvFail){setTimeout(()=>__nvState(JSON.stringify({state:'error',why:window.__nvFail})),80);return;}
    setTimeout(()=>{__nvState(JSON.stringify({state:'running',w:640,h:480,fps:60,rot:90,obj:true}));
      iv=setInterval(()=>{const t=performance.now();const r=window.__p28pose(t);const lm=[],wl=[];
        for(const p of (r.landmarks[0]||[]))lm.push(p.x,p.y,p.z,p.visibility);for(const p of (r.worldLandmarks[0]||[]))wl.push(p.x,p.y,p.z);
        const o={ts:t-12,fps:60,th:0,w:480,h:640,poses:lm.length?[{lm,wl}]:[]};
        if(k++%6===0&&window.__p28.det)o.objs=[[window.__p28.det,.9,.38,.12,.24,.8]];
        __nvPose(JSON.stringify(o));},16);},120);};
  A.nvStop=function(){window.__nvCalls.push(['stop']);clearInterval(iv);setTimeout(()=>__nvState(JSON.stringify({state:'stopped'})),30);};
})();
