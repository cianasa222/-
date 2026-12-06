const million=1_000_000,maxFrames=260_000;
const finite=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi;
const int=(x,lo,hi)=>Number.isInteger(x)&&finite(x,lo,hi);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9._-]{1,96}$/.test(x);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function assert(ok,message){if(!ok)throw Error(message);}

export function freezeFramePlan(p){
 assert(p&&p.schema==='gamekit-frame-plan-v1'&&['smoke','highest-tier-device'].includes(p.purpose)&&id(p.planId)&&id(p.buildId),'invalid frame plan');
 const named=p.purpose==='highest-tier-device';
 assert(p.qualityTier==='highest'&&id(p.qualityPreset)&&finite(p.renderScale,.25,4)&&
  int(p.minWidth,240,8192)&&int(p.minHeight,200,8192),'plan must lock highest preset, resolution and scale');
 assert(int(p.runMs,named?600000:600,900000)&&int(p.warmupMs,named?15000:0,90000)&&
  int(p.windowMs,named?10000:300,p.runMs)&&p.runMs%p.windowMs===0,'invalid run/warmup/window durations');
 assert(p.targetFps===60&&finite(p.minimumFps,59.5,60)&&finite(p.maxP95Ms,16.667,17.5)&&
  finite(p.maxP99Ms,p.maxP95Ms,40)&&finite(p.maxSlowPercent,0,2),'unsupported FPS thresholds');
 assert(Array.isArray(p.route)&&p.route.length>0&&p.route.length<=16,'declare the route scenes and dwell times');
 const seen=new Set(), route=p.route.map(s=>{
  assert(s&&id(s.scene)&&!seen.has(s.scene)&&int(s.minMs,named?5000:1,p.runMs),'invalid scene/dwell');
  seen.add(s.scene);return {scene:s.scene,minMs:s.minMs};
 });
 assert(route.reduce((n,r)=>n+r.minMs,0)<=p.runMs,'route cannot fit the run budget');
 return {schema:p.schema,planId:p.planId,buildId:p.buildId,purpose:p.purpose,qualityTier:p.qualityTier,qualityPreset:p.qualityPreset,
  renderScale:p.renderScale,minWidth:p.minWidth,minHeight:p.minHeight,runMs:p.runMs,warmupMs:p.warmupMs,windowMs:p.windowMs,
  targetFps:p.targetFps,minimumFps:p.minimumFps,maxP95Ms:p.maxP95Ms,maxP99Ms:p.maxP99Ms,maxSlowPercent:p.maxSlowPercent,route};
}
function qualityMatches(q,p){
 return q&&q.qualityTier===p.qualityTier&&q.qualityPreset===p.qualityPreset&&q.renderScale===p.renderScale&&
   int(q.width,p.minWidth,8192)&&int(q.height,p.minHeight,8192)&&finite(q.dpr,.5,8);
}
function stamp(q){return {qualityTier:q.qualityTier,qualityPreset:q.qualityPreset,renderScale:q.renderScale,width:q.width,height:q.height,dpr:q.dpr};}

export function makeFrameRecorder(plan,captureKind='browser-smoke'){
 const frozen=freezeFramePlan(plan);
 assert(['browser-smoke','owner-device-capture'].includes(captureKind),'invalid capture kind');
 let startedAt=null,measureAt=null,previousAt=null,quality=null,lastScene=null,endReason=null,endElapsedUs=null;
 const framesUs=[],sceneRuns=[],interruptions=[];
 const interrupt=(reason,observedMs)=>{
  if(endReason)return;
  interruptions.push({reason,atUs:Number.isFinite(observedMs)&&startedAt!==null?Math.max(0,Math.round((observedMs-startedAt)*1000)):0});
  endReason='interrupted';endElapsedUs=framesUs.at(-1)??0;
 };
 return {
  start(atMs){
   assert(startedAt===null&&finite(atMs,0,1e12),'invalid/repeated start');
   startedAt=atMs;
  },
  interrupt,
  record(frameAtMs,frameState){
   if(startedAt===null||endReason)return;
   if(!finite(frameAtMs,0,1e12))return interrupt('bad-frame-clock',frameAtMs);
   // An in-flight rAF callback can have a timestamp earlier than the button event.
   if(frameAtMs<startedAt&&previousAt===null)return;
   if((previousAt!==null&&frameAtMs<=previousAt)||frameAtMs<startedAt)return interrupt('duplicate-or-retrograde-frame',frameAtMs);
   previousAt=frameAtMs;
   if(!frameState?.visible)return interrupt('not-visible',frameAtMs);
   if(!qualityMatches(frameState,frozen))return interrupt('quality-contract-mismatch',frameAtMs);
   if(quality&&!equal(quality,stamp(frameState)))return interrupt('drawing-buffer-or-quality-changed',frameAtMs);
   if(!id(frameState.scene))return interrupt('missing-engine-scene-id',frameAtMs);
   quality??=stamp(frameState);
   if(frameAtMs-startedAt<frozen.warmupMs)return;
   measureAt??=frameAtMs;
   const t=Math.round((frameAtMs-measureAt)*1000);
   if((framesUs.length&&t<=framesUs.at(-1))||framesUs.length>=maxFrames)return interrupt('frame-sample-invalid-or-cap',frameAtMs);
   if(lastScene!==frameState.scene){
    if(sceneRuns.length>=4096)return interrupt('scene-sample-cap',frameAtMs);
    sceneRuns.push({atFrame:framesUs.length,scene:frameState.scene});lastScene=frameState.scene;
   }
   framesUs.push(t);
   if(t>=frozen.runMs*1000){endReason='duration-complete';endElapsedUs=t;}
  },
  get phase(){return endReason??(startedAt===null?'idle':measureAt===null?'warmup':'sampling');},
  get elapsedMs(){return (framesUs.at(-1)??0)/1000;},
  report(){
   return {schema:'gamekit-frame-capture-v1',plan:structuredClone(frozen),source:captureKind,completion:endReason??'incomplete',
     lockedQuality:quality?{...quality}:null,framesUs:[...framesUs],sceneRuns:sceneRuns.map(r=>({...r})),
     interruptions:interruptions.map(r=>({...r})),endElapsedUs,attestation:'NOT_VERIFIED',gpuTiming:'NOT_MEASURED'};
  }
 };
}

export function analyzeFrames(plan,packet){
 const p=freezeFramePlan(plan);
 assert(packet?.schema==='gamekit-frame-capture-v1'&&equal(freezeFramePlan(packet.plan),p),'plan/build mismatch');
 assert(['browser-smoke','owner-device-capture'].includes(packet.source),'invalid source');
 const result={planId:p.planId,buildId:p.buildId,status:'INVALID_TRACE',physicalDeviceVerified:false,
   visualAcceptance:'PENDING',gpuTiming:'NOT_MEASURED'};
 if(!Array.isArray(packet.interruptions)||packet.interruptions.length||packet.completion!=='duration-complete')return {...result,reason:'run-interrupted-or-incomplete'};
 if(!qualityMatches(packet.lockedQuality,p))return {...result,reason:'quality-contract-mismatch'};
 const f=packet.framesUs,runs=packet.sceneRuns;
 assert(Array.isArray(f)&&f.length>=2&&f.length<=maxFrames&&f[0]===0&&f.every((x,i)=>int(x,0,(p.runMs+120000)*1000)&&(!i||x>f[i-1])),'invalid raw frame timeline');
 assert(packet.endElapsedUs===f.at(-1)&&f.at(-1)>=p.runMs*1000&&f.at(-2)<p.runMs*1000,'inconsistent capture duration');
 assert(Array.isArray(runs)&&runs.length>0&&runs.length<=4096&&runs[0].atFrame===0&&runs.every((r,i)=>r&&id(r.scene)&&
   int(r.atFrame,0,f.length-1)&&(!i||(r.atFrame>runs[i-1].atFrame&&r.scene!==runs[i-1].scene))),'invalid scene timeline');
 const intervals=f.slice(1).map((x,i)=>x-f[i]).sort((a,b)=>a-b);
 const percentile=q=>intervals[Math.ceil(q*intervals.length)-1]/1000;
 const fps=(f.length-1)*million/f.at(-1),slowCount=intervals.filter(dt=>dt>2*million/p.targetFps).length,
       slowPercent=slowCount/intervals.length*100;
 const bins=Array(p.runMs/p.windowMs).fill(0), w=p.windowMs*1000;
 for(const t of f.slice(1)){if(t<=p.runMs*1000)bins[Math.ceil(t/w)-1]++;}
 const windowsFps=bins.map(n=>n*million/w);
 const dwell=new Map();let routeStep=0,acc=0;
 for(let i=0;i<runs.length;i++){
  const r=runs[i], a=f[r.atFrame], b=i+1<runs.length?f[runs[i+1].atFrame]:f.at(-1);
  const d=Math.max(0,Math.min(p.runMs*1000,b)-a)/1000;
  dwell.set(r.scene,(dwell.get(r.scene)??0)+d);
  if(p.route[routeStep]?.scene===r.scene){
   acc+=d;if(acc>=p.route[routeStep].minMs){routeStep++;acc=0;}
  }
 }
 const p95Ms=percentile(.95),p99Ms=percentile(.99),worstMs=intervals.at(-1)/1000,minWindowFps=Math.min(...windowsFps);
 const checks={cadenceAverage:fps>=p.minimumFps,cadenceWindows:minWindowFps>=p.minimumFps,tailP95:p95Ms<=p.maxP95Ms,
  tailP99:p99Ms<=p.maxP99Ms,slowFrames:slowPercent<=p.maxSlowPercent,route:routeStep===p.route.length};
 const passed=Object.values(checks).every(Boolean);
 return {...result,status:p.purpose==='smoke'?'SMOKE_ONLY':passed?'CADENCE_PASS_DEVICE_UNVERIFIED':'CADENCE_FAIL',
  source:packet.source,passed,checks,stats:{fps,p95Ms,p99Ms,worstMs,slowPercent,minWindowFps,windowsFps,dwellMs:Object.fromEntries(dwell),
   frames:f.length,durationMs:f.at(-1)/1000},label:'Engine-reported frame cadence; not GPU time, presented frames, thermal data, or device attestation.'};
}

