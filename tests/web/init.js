
if(window===top){
localStorage.setItem("auren_v4",JSON.stringify({ver:20,groqKey:"gsk_teste",online:true,wake:true,gestures:false,calV:window.__calV}));window.__k1d={state:1,printProgress:42,printFileName:'/usr/data/printer_data/gcodes/suporte.gcode',printLeftTime:4500,printJobTime:3000,nozzleTemp:'220.0',bedTemp0:'60.0',layer:41,TotalLayer:98,err:{errcode:0}};window.__msgs=[{app:'com.whatsapp',chat:'Família',from:'Mãe',text:'Vem almoçar domingo?',t:Date.now()-3600e3},{app:'com.whatsapp',chat:'João',from:'João',text:'Conseguiu imprimir a peça?',t:Date.now()-1800e3},{app:'org.telegram.messenger',chat:'Grupo 3D',from:'Ana',text:'Saiu firmware novo da K1',t:Date.now()-600e3}];
window.__calls=[];const L=(...a)=>window.__calls.push(a);let U=0;window.__torchFail=1;
window.AurenNative={
 ttsAvailable(){return true;}, ttsInit(){setTimeout(()=>__nttsState(true,''),50);},
 ttsSpeak(id,t){L('say',t);setTimeout(()=>__nttsDone(id,true),40);}, ttsSpeakP(id,t,r,p){L('sayP',t);setTimeout(()=>__nttsDone(id,true),40);}, ttsStop(){}, ttsInfo(){return '{}';},
 openXiaomiPerms(){}, openXiaomiAutostart(){}, wakeAvailable(){return true;}, wakeStart(){}, wakePause(p){L('wakePause',p);}, wakeStop(){}, wakeWords(c){}, wakeConfig(e,t){}, srConfig(v){},
 wakeInfo(){return JSON.stringify({avail:true,running:true,paused:false,mic:true,overlay:true,heard:'',err:'',oww:true,xiaomi:false});},
 canOverlay(){return true;}, requestOverlay(){}, wakeLaunch(){return false;}, remindersSync(j){}, remindersFired(){return '[]';}, phone(){return '{"ok":false}'},
 listen(l,p){L('listen');}, stopListening(){L('stopListening');}, abortListening(){}, hasMic(){return true;}, requestMic(){}, openExternal(u){L('open',u);}, srAvailable(){return true},
 saveFile(n,m,b){L('saveFile',n);return 'Downloads/AUREN/'+n;},
 saveFile2(n,m,b){U++;L('saveFile2',n,m);return JSON.stringify({p:'Downloads/AUREN/'+n,u:'content://media/downloads/'+U});},
 filesList(){return '[]';}, fileOpen(u,m){L('fileOpen',u,m);}, fileShare(u,m){L('fileShare',u,m);},
 srBias(l){}, whisperStart(id,url,h,f,mx,sil){L('whisperStart');window.__wid=id;}, whisperStop(){}, whisperCancel(){},
 dev(a,arg){L('dev',a,arg);if(a==='torch'&&window.__torchFail>0){window.__torchFail--;return '{"ok":false,"msg":"erro: android.hardware.camera2.CameraAccessException: CAMERA_IN_USE"}';}return JSON.stringify({ok:true,msg:a==='torch'?arg:''});}, apps(){return '[]';},
 bgCard(m,t){L('bgCard',m,t);}, bgOpen(l){L('bgOpen',l);}, bgConfig(b){L('bgConfig',b);},
 shareToPkg(u,m,p){L('shareToPkg',u,m,p);return JSON.stringify({how:'send'});},
 k1Find(){L('k1Find');setTimeout(()=>__k1Found(JSON.stringify(['192.168.0.30'])),300);}, k1Connect(h){L('k1Connect',h);setTimeout(()=>{__k1Link(true,'');__k1State(JSON.stringify(window.__k1d));},200);}, k1Disconnect(){}, k1Set(j){L('k1Set',j);return true;}, k1State(){return '{}';}, k1Live(){return true;},
 k1CamStart(h){L('k1CamStart',h);setTimeout(()=>__k1Frame('data:image/jpeg;base64,'+window.__JPG),300);}, k1CamStop(){L('k1CamStop');},
 notifAccess(){return true;}, notifAccessOpen(){L('notifOpen');}, notifStore(b){L('notifStore',b);}, notifList(p,since){L('notifList',p,since);return JSON.stringify(window.__msgs.filter(m=>!p||p.split(',').includes(m.app)));},
 browse(u,t){L('browse',u,t);}, pcFind(p){L('pcFind',p);setTimeout(()=>__pcFound(JSON.stringify(['127.0.0.1'])),200);}, pkgInstalled(p){return true;}, orient(m){L('orient',m);}, hasMic(){return true;}, requestMic(){}
};
window.__httpRun=(id,url,method,h,body)=>{(async()=>{try{
    const r=await fetch(url,{method:method||(body?'POST':'GET'),headers:JSON.parse(h),body:body||undefined});
    __httpHead(id,r.status);const rd=r.body.getReader();
    for(;;){const {value,done}=await rd.read();if(done)break;let s='';for(const x of value)s+=String.fromCharCode(x);__httpData(id,btoa(s));}
    __httpEnd(id,'');}catch(e){__httpEnd(id,String(e.message||e));}})();};
window.AurenNative.httpCancel=id=>{};
window.AurenNative.httpStart=(id,url,h,body)=>{__httpRun(id,url,'',h,body);};
window.AurenNative.httpStart2=(id,url,m,h,body)=>{__httpRun(id,url,m,h,body);};
}
