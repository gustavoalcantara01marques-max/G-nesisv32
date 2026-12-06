export const FilesetResolver={forVisionTasks:async()=>({}),forAudioTasks:async()=>({})};
const mk=k=>({createFromOptions:async(fs,o)=>{(window.__mpOpts=window.__mpOpts||{})[k]=o;if(window.__mpFail&&window.__mpFail[k])throw new Error('falha simulada');
  return {recognizeForVideo:(v,t)=>window.__mp&&window.__mp.gesture?window.__mp.gesture(t):{landmarks:[],gestures:[],handedness:[]},
    detectForVideo:(v,t)=>window.__mp&&window.__mp[k]?window.__mp[k](t,v):{landmarks:[],worldLandmarks:[],detections:[],faceBlendshapes:[]},
    segmentForVideo:(v,t)=>window.__mp&&window.__mp.seg?window.__mp.seg(t):{confidenceMasks:[],close(){}},
    classify:(a,sr)=>window.__mp&&window.__mp.audio?window.__mp.audio(a,sr):[],close(){}};}});
export const GestureRecognizer=mk('gesture'),PoseLandmarker=mk('pose'),HandLandmarker=mk('hand'),FaceLandmarker=mk('face'),ObjectDetector=mk('obj'),ImageSegmenter=mk('seg'),AudioClassifier=mk('audio');
