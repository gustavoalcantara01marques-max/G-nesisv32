/* métodos nativos SIMULADOS da v32: ligações, voz do dono, agente nos apps, sala, animação, esboço, peça e física.
   Nada disso liga, grava ou mexe em app de verdade: só devolve o que o Android devolveria, para testar a voz e a ponte. */
(function(){if(window!==top)return;const A=window.AurenNative,L=(...a)=>window.__calls.push(a);
 window.__V32={voz:0,dono:true,texto:'sim',wa:'ligou',tela:0,apps:[{l:'iFood',p:'br.com.brainweb.ifood'},{l:'WhatsApp',p:'com.whatsapp'},{l:'Instagram',p:'com.instagram.android'},{l:'Uber',p:'com.ubercab'}]};
 const CONT={'joao':['João Silva','+55 11 98765-4321'],'mae':['Mãe','11912345678']};
 const p0=A.phone;
 Object.assign(A,{
  apps(){return JSON.stringify(__V32.apps);},
  phone(a,arg){L('phone',a,arg);
    if(a==='find'){const k=String(arg||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').split(' ')[0];const c=CONT[k];return JSON.stringify(c?{ok:true,name:c[0],number:c[1],n:1}:{ok:false,msg:'nao'});}
    if(a==='callnow')return JSON.stringify(window.__v32perm?{ok:false,msg:'perm-ligar'}:{ok:true});
    if(a==='wacall'||a==='wavideo')return JSON.stringify({ok:true});
    return p0?p0.apply(this,arguments):'{"ok":false}';},
  waState(){return __V32.wa;},
  agentScreen(){L('agentScreen');__V32.tela++;return JSON.stringify({ok:true,app:'br.com.brainweb.ifood',itens:[{i:0,t:'Buscar',c:'EditText',digitar:true},{i:1,t:'Pizza Margherita R$ 45',toque:true},{i:2,t:'Fazer pedido',toque:true}]});},
  agentAct(i,a,t){L('agentAct',i,a,t);return 'ok';},
  appLaunch(p){L('appLaunch',p);return true;},
  backToGenesis(){L('backToGenesis');},
  voiceEnroll(id,ms){L('voiceEnroll',ms);__V32.voz++;setTimeout(()=>__voiceId(id,{ok:true,amostras:__V32.voz}),30);},
  voiceVerify(id,ms,url,h,f){L('voiceVerify',ms,url,h.includes('Bearer')?'(chave)':'',f);setTimeout(()=>__voiceId(id,{ok:true,texto:__V32.texto,score:__V32.dono?0.8:0.2,dono:__V32.dono}),40);},
  voiceInfo(){return JSON.stringify({amostras:__V32.voz,modelo:__V32.voz>0});},
  voiceReset(){L('voiceReset');__V32.voz=0;}
 });
 const G=window.GenesisNative;if(!G)return;const S=window.__gn;
 Object.assign(G,{
  animParts(){return JSON.stringify(S.partNames.length?S.partNames:['corpo','braço']);},
  animate(spec){L('animate',spec);(window.__gcalls=window.__gcalls||[]).push(['animate',spec]);let j={};try{j=JSON.parse(spec);}catch(e){}
    const a=(j.articulacoes||[]).filter(x=>x.peca>=0&&x.peca<Math.max(2,S.parts));return JSON.stringify(a.length?{ok:true,pecas:a.map(x=>S.partNames[x.peca]||'peça '+x.peca),motivo:j.motivo||''}:{ok:false});},
  stopAnim(){(window.__gcalls=window.__gcalls||[]).push(['stopAnim']);return 'ok';},
  genSketch(b64,d){(window.__gcalls=window.__gcalls||[]).push(['genSketch',b64.length,d]);return 'ok';},
  genPart(spec,l){(window.__gcalls=window.__gcalls||[]).push(['genPart',spec]);let j=null;try{j=JSON.parse(spec.slice(spec.indexOf('{'),spec.lastIndexOf('}')+1));}catch(e){}
    if(!j||!j.formas)return JSON.stringify({ok:false});return JSON.stringify({ok:true,fila:'ok',resumo:`${j.nome} de ${j.largura_mm} × ${j.altura_mm} × ${j.profundidade_mm} mm`,alturaMm:j.altura_mm,conf:j.confianca,ref:j.referencia,obs:j.observacoes||''});},
  roomScan(on){(window.__gcalls=window.__gcalls||[]).push(['roomScan',on]);window.__room=on;return 'ok';},
  roomResult(){return JSON.stringify({ok:true,comprimento:4.2,largura:3.1,area:13.02,areaChao:9.5,peDireito:2.6,paredes:[{comprimento:4.2,altura:2.4},{comprimento:3.1,altura:2.4}],moveis:[{tipo:'mesa ou bancada',altura:0.75,comprimento:1.2,largura:0.8}]});},
  roomFits(l,d){const al=4.2,wd=3.1;const ok=al>=l+0.1&&wd>=d+0.6;return JSON.stringify({ok:true,cabe:ok,porque:ok?'o lado maior tem 4,20 m e sobra espaço para passar':'o maior lado que medi tem 4,20 m'});},
  physics(c){(window.__gcalls=window.__gcalls||[]).push(['physics',c]);if(!S.ar)return 'fechado';
    if(c.startsWith('peso:')){const kg=+c.slice(5);const area=120;const t=kg*9.81/area;return JSON.stringify({ok:t<=5,areaMm2:area,tensao:t,limite:5,alturaMm:80});}
    return c==='derrubar'||c==='empurrar'?'ok:42':'ok';}
 });
})();
