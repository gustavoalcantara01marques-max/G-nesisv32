/* Gênesis v29–v31: motor de modelos 3D e hologramas SIMULADO (o real roda no app Android: Kotlin + C++).
   Simula o estado, a fila, os eventos __g29ev (progresso e fim) e as chamadas da RA, para testar a voz e as configurações. */
(function(){if(window!==top)return;
 const L=(...a)=>(window.__gcalls=window.__gcalls||[]).push(a);
 const S={busy:false,title:'',progress:0,stage:'',queue:0,queueTitles:[],paused:false,pauseReason:'',hasMesh:false,tris:0,textured:false,parts:-1,partNames:[],
   separating:false,via:'',lastOutcome:'',label:'',canUndo:false,canRedo:false,canEditVolume:false,recording:false,recPct:0,groq:false,ar:false,flux:true,arState:{selected:-1,recording:false,occlusion:false,heightCm:0,companions:[]},log:[]};
 const P={};const GAL=[];let timer=null;window.__gn=S;window.__gnPrefs=P;
 const st=()=>Object.assign({ready:true},S);
 const ev=o=>{try{window.__g29ev&&__g29ev(Object.assign({s:st()},o));}catch(e){}};
 function job(title,label,ms,tris,cb){
   if(S.busy){if(S.queue>=10)return 'fila';S.queue++;S.queueTitles.push(title);return 'ok';}
   S.busy=true;S.title=title;S.progress=0;S.stage='Imagem';let k=0;const N=6;
   /* v31: prévia da frente (só quando o teste liga mvPreview explicitamente) */
   const wantPrev=cb!==false&&P.mvPreview==='true'&&P.mvOn!=='false';S.prevRound=0;S.prevDone=!wantPrev;
   timer=setInterval(()=>{if(S.paused)return;
     if(k===1&&!S.prevDone){if(!S.preview){S.preview=true;ev({t:'preview',title:label,round:S.prevRound,img:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='});}
       if(S.prevAns==='sim'){S.prevAns=null;S.preview=false;S.prevDone=true;ev({t:'preview-end'});}
       else if(S.prevAns==='outra'){S.prevAns=null;S.prevRound++;S.preview=false;ev({t:'preview-end'});}
       else if(S.prevAns==='cancelar'){S.prevAns=null;S.preview=false;clearInterval(timer);timer=null;S.busy=false;ev({t:'preview-end'});ev({t:'done',title,outcome:'cancelado'});}
       return;}
     k++;S.progress=k/N;S.stage=['Prompt','Imagem','Reconstrução','Refinamento','Peças','Peças'][Math.min(5,k)];ev({t:'state'});
     if(k>=N){clearInterval(timer);timer=null;S.busy=false;S.hasMesh=true;S.tris=tris;S.label=label;S.parts=-1;S.partNames=[];S.canUndo=GAL.length>0;S.canEditVolume=true;
       S.lastOutcome='pronto (nuvem)';S.via='nuvem';GAL.push({i:GAL.length,title:'04/12 10:00  '+label,label,time:Date.now()+GAL.length,parts:false,project:true});
       cb&&cb();ev({t:'done',title,outcome:'pronto (nuvem)'});}},Math.max(20,ms/N));
   return 'ok';}
 window.GenesisNative={
  available(){return true;},
  status(){return JSON.stringify(st());},
  log(n){return 'linha 1\nlinha 2';},
  genText(t,parts){L('genText',t,parts);if(!t||t.length<2)return 'vazio';return job(t,t,4000,12000);},
  genImage(b64,label,holo){L('genImage',b64.length,label,holo);if(!b64||b64.length<100)return 'imagem';return job(holo?'Recriando o holograma':'Imagem para 3D',label,600,9000);},
  pause(){L('pause');if(!S.busy)return 'parado';S.paused=true;return 'ok';},
  unpause(){L('unpause');if(!S.busy)return 'parado';S.paused=false;return 'ok';},
  cancel(){L('cancel');if(!S.busy)return 'parado';clearInterval(timer);timer=null;S.busy=false;S.lastOutcome='cancelado';setTimeout(()=>ev({t:'done',title:S.title,outcome:'cancelado'}),30);return 'ok';},
  clearQueue(){const n=S.queue;S.queue=0;S.queueTitles=[];return String(n);},
  parts(force){L('parts',force);if(!S.hasMesh)return 'sem';if(S.parts>=0&&!force)return 'pronto:'+S.parts;if(S.busy)return 'ocupado';
    S.separating=true;setTimeout(()=>{S.separating=false;S.parts=3;S.partNames=['corpo','alça','base'];ev({t:'state'});},200);return 'ok';},
  mergeParts(a,b){L('merge',a,b);if(S.parts<2||a<0||b<0||a>=S.parts||b>=S.parts)return 'nao';S.parts--;S.partNames.splice(b,1);return 'ok';},
  splitPart(i){L('split',i);if(i<0||i>=S.parts)return 'nao';S.parts++;S.partNames.push('peça '+S.parts);return 'ok';},
  refine(g,d,r){L('refine',g,d,r);if(!S.hasMesh)return 'sem';if(S.busy)return 'ocupado';return job('Refinando',S.label+' (refinado)',300,S.tris+4000);},
  fix(){L('fix');if(!S.hasMesh)return 'sem';if(!S.canEditVolume)return 'sem-volume';return job('Corrigindo com IA',S.label+' (corrigido)',300,S.tris);},
  smooth(){L('smooth');return S.hasMesh?'ok':'sem';},
  undo(){L('undo');if(!S.canUndo)return 'nao';S.canUndo=false;S.canRedo=true;return 'ok';},
  redo(){L('redo');if(!S.canRedo)return 'nao';S.canRedo=false;S.canUndo=true;return 'ok';},
  gallery(){return JSON.stringify(GAL);},
  openGallery(i){L('openGallery',i);const e=GAL[i];if(!e)return 'nao';if(S.busy)return 'ocupado';S.hasMesh=true;S.label=e.label;S.tris=7000;return e.label;},
  importModel(name,b64){L('importModel',name,b64.length);if(S.busy)return 'ocupado';const n=Math.max(1,Math.round(atob(b64).length/50));S.hasMesh=true;S.label=name.replace(/\.[^.]+$/,'');S.tris=n;S.canEditVolume=false;S.parts=-1;
    GAL.push({i:GAL.length,title:'importado '+name,label:S.label,time:Date.now()+GAL.length,parts:false,project:false});return 'ok:'+n;},
  export(kind,mm,sep){L('export',kind,mm,sep);if(!S.hasMesh)return 'sem';const base='genesis_1';const f=kind==='stl'&&sep&&S.parts>1?S.partNames.map((p,i)=>`${base}_${i+1}_${p}.stl`):[`${base}.${kind}`];
    setTimeout(()=>ev({t:'export',ok:true,kind,files:f,mm:mm>0?mm:+(P.stlHeight||100)}),40);return 'ok';},
  video(pyr,secs){L('video',pyr,secs);if(!S.hasMesh)return 'sem';if(S.recording)return 'gravando';S.recording=true;setTimeout(()=>{S.recording=false;ev({t:'video',ok:true,name:'genesis_1.mp4',pyramid:pyr});},150);return 'ok';},
  arOpen(){L('arOpen');setTimeout(()=>{if(window.__ar31want)__ar31want();else GenesisNative.arStart();},0);return 'ok';},
  arStart(){L('arStart');if(window.__gnArFail){const r=window.__gnArFail;window.__gnArFail=null;return r;}S.ar=true;setTimeout(()=>window.__ar31&&__ar31({t:'open',ok:true,depth:true}),10);return 'ok';},
  arClose(){L('arClose');S.ar=false;setTimeout(()=>window.__ar31&&__ar31({t:'closed',k:'voz'}),10);return 'ok';},
  arTap(x,y){L('arTap',x,y);},arFrameDone(){L('arFrameDone');},arFeed(o){L('arFeed',o);},
  previewAnswer(a){L('previewAnswer',a);if(!S.preview)return 'nada';S.prevAns=a;return 'ok';},
  arCmd(c,v){L('arCmd',c,v);const A=S.arState;if(c==='fechar'){S.ar=false;A.recording=false;A.selected=-1;setTimeout(()=>window.__ar31&&__ar31({t:'closed',k:'voz'}),10);}
    if(c==='explodir'){if(!S.hasMesh)return 'sem';if(S.parts<0){S.parts=3;S.partNames=['corpo','alça','base'];return 'separando';}return S.parts<2?'uma':'ok:'+S.parts;}
    if(c==='selecionar'){const i=Math.round(v);if(i<0||i>=S.parts)return 'nao';A.selected=i;return 'ok:'+S.partNames[i];}
    if(c==='desmarcar'){A.selected=-1;return 'ok';}
    if(c==='esconder'){const i=v<0?A.selected:Math.round(v);if(i<0||i>=S.parts)return 'nao';A.hidden=(A.hidden||[]).concat([i]);if(A.hidden.length>=S.parts){A.hidden.pop();return 'ultima';}A.selected=-1;return 'ok:'+S.partNames[i];}
    if(c==='mostrar-pecas'){A.hidden=[];return 'ok';}
    if(c==='altura'){if(!S.hasMesh)return 'sem';A.heightCm=v*100;P.arHeight=v;return 'ok';}
    if(c==='oclusao'){A.occlusion=v>0;return 'ok';}
    if(c==='gravar'){if(A.recording)return 'ja';A.recording=true;return 'ok';}
    if(c==='parar-gravacao'){if(!A.recording)return 'nao';A.recording=false;setTimeout(()=>ev({t:'arvideo',ok:true,name:'genesis_ra_1.mp4'}),60);return 'ok';}
    if(c==='limpar-mesa'){A.companions=[];return 'ok';}
    return 'ok';},
  arAdd(q){L('arAdd',q);const e=GAL.slice().reverse().find(g=>g.label.toLowerCase().includes(String(q).toLowerCase()));if(!e)return 'nao';if(e.label===S.label)return 'atual';
    if(S.arState.companions.length>=4)return 'cheio';S.arState.companions.push(e.label);return 'ok:'+e.label;},
  arRemove(q){L('arRemove',q);const C=S.arState.companions;const k=C.findIndex(l=>l.toLowerCase().includes(String(q).toLowerCase()));if(k<0)return 'nao';const l=C.splice(k,1)[0];return 'ok:'+l;},
  edit(t){L('edit',t);if(!S.hasMesh)return 'sem';if(!S.groq)return 'sem-groq';if(S.busy)return 'ocupado';return job('Editando com IA',S.label+' (editado)',300,S.tris);},
  setCfToken(t){L('setCfToken',t?'(token)':'');window.__gnCf=t;},
  testCloudflare(){L('testCloudflare');if(!P.cfAccount||!window.__gnCf)return 'falta';
    setTimeout(()=>ev({t:'cftest',ok:true,secs:3}),60);return 'ok';},
  arIsOpen(){return S.ar;},
  studio(a){L('studio',a);return 'ok';},
  prefs(){return JSON.stringify(Object.assign({},P,{_eff:{res:160,threads:4,texSize:1024,smartRounds:2,detailDensity:1,edgeSmooth:2},_flux:{account:P.cfAccount||'',steps:+(P.cfSteps||4),images:+(P.cfImages||3)},
    _cloud:{url:P.cloudUrl||'https://stabilityai-stable-fast-3d.hf.space',official:!P.cloudUrl,remesh:'None',tex:1024,fg:0.85,verts:-1,bg:0,tries:1,retries:2,timeout:8,prepare:true,smooth:0,keepOriginal:true},
    _secrets:{groqKey:!!window.__gnGroq,cloudToken:!!window.__gnTok,cfToken:!!window.__gnCf},_official:'https://stabilityai-stable-fast-3d.hf.space'}));},
  setPref(k,v){L('setPref',k,v);P[k]=v;return true;},
  setGroq(k,t,v){L('setGroq',k?'(chave)':'',t,v);window.__gnGroq=k;S.groq=!!k;},
  setCloudToken(t){L('setCloudToken','(token)');window.__gnTok=t;},
  resetNnapi(){L('resetNnapi');return 'ok';}
 };
})();
