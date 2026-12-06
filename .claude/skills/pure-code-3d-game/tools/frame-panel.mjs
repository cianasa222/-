import {analyzeFrames,freezeFramePlan,makeFrameRecorder} from './frame-capture.mjs';

// Development/QA page only. Install explicitly; no network, no dependency on a specific renderer.
export function installFramePanel({plan,mount,canvas,readFrameState,captureKind='owner-device-capture'}){
 const frozen=freezeFramePlan(plan);
 if(!mount||!canvas||typeof readFrameState!=='function')throw Error('provide a QA mount, real renderer canvas, and live readFrameState');
 const doc=mount.ownerDocument,w=doc.defaultView;
 const button=doc.createElement('button'), download=doc.createElement('button'), status=doc.createElement('output');
 button.type=download.type='button';button.textContent='开始帧率测试';download.textContent='保存诊断报告';download.disabled=true;
 status.setAttribute('aria-live','polite');status.textContent='等待开始';mount.append(button,download,status);
 let recorder=null,watchdog=null,lastLabel=-Infinity,packet=null,finished=false,disposed=false;
 const ready=()=>{if(disposed)throw Error('frame capture is disposed');};
 const active=()=>recorder&&!finished;
 const finish=()=>{
  if(!active())return;
  finished=true;w.clearTimeout(watchdog);
  packet=recorder.report();
  const v=analyzeFrames(frozen,packet);
  status.textContent=v.stats?
    '采样完成：'+v.stats.fps.toFixed(1)+' fps，P95 '+v.stats.p95Ms.toFixed(2)+' ms，最低窗口 '+v.stats.minWindowFps.toFixed(1)+' fps。'+
      (frozen.purpose==='smoke'?'这是短程工具测试。':v.passed?'帧节奏指标达到，设备和画面仍待复核。':'帧节奏指标未达到。')
    :'采样中断：'+(packet.interruptions[0]?.reason??v.reason);
  status.dataset.frameStatus=v.status;download.disabled=false;
 };
 const stop=(why)=>{
  if(!active())return;
  recorder.interrupt(why,w.performance.now());finish();
 };
 const visibility=()=>{if(doc.visibilityState!=='visible')stop('tab-hidden');};
 const pagehide=()=>stop('page-hidden-or-navigated');
 doc.addEventListener('visibilitychange',visibility);w.addEventListener('pagehide',pagehide);
 button.addEventListener('click',()=>{
  ready();if(recorder)return;
  button.disabled=true;
  recorder=makeFrameRecorder(frozen,captureKind);recorder.start(w.performance.now());
  status.textContent='预热中';status.dataset.frameStatus='RUNNING';
  if(doc.visibilityState!=='visible')stop('tab-hidden');
  if(active())watchdog=w.setTimeout(()=>stop('frame-loop-stalled-or-run-timeout'),frozen.warmupMs+frozen.runMs+10000);
 });
 download.addEventListener('click',()=>{
  if(!packet)return;
  const b=new w.Blob([JSON.stringify(packet)],{type:'application/json'});
  const link=doc.createElement('a'), url=w.URL.createObjectURL(b);
  link.href=url;link.download='gamekit-frame-'+frozen.planId+'.json';mount.append(link);link.click();link.remove();
  w.setTimeout(()=>w.URL.revokeObjectURL(url),30000);
 });
 return {
  frame(rafTime){
   if(!active())return;
   const state=readFrameState();
   if(state?.buildId!==frozen.buildId)return stop('build-id-mismatch');
   recorder.record(rafTime,{scene:state.scene,qualityTier:state.qualityTier,qualityPreset:state.qualityPreset,
     renderScale:state.renderScale,width:canvas.width,height:canvas.height,dpr:w.devicePixelRatio,visible:doc.visibilityState==='visible'});
   if(recorder.phase==='duration-complete'||recorder.phase==='interrupted'){finish();return;}
   if(rafTime-lastLabel>=1000){
    lastLabel=rafTime;
    status.textContent=recorder.phase==='warmup'?'预热中，请保持页面在前台。':
      '已采样 '+(recorder.elapsedMs/1000).toFixed(1)+' / '+(frozen.runMs/1000).toFixed(1)+' 秒。';
   }
  },
  report:()=>packet?structuredClone(packet):null,
  dispose(){
   stop('capture-disposed');disposed=true;w.clearTimeout(watchdog);
   doc.removeEventListener('visibilitychange',visibility);w.removeEventListener('pagehide',pagehide);
   button.remove();download.remove();status.remove();
  }
 };
}

