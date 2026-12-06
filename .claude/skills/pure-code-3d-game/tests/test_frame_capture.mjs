import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyzeFrames,makeFrameRecorder} from '../tools/frame-capture.mjs';
import {checkFrameFiles} from '../tools/check-frames.mjs';
import {auditCapabilityIndex} from '../tools/capability-index.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const base={schema:'gamekit-frame-plan-v1',planId:'official-test',buildId:'qa-build',purpose:'highest-tier-device',
 qualityTier:'highest',qualityPreset:'top',renderScale:1,minWidth:640,minHeight:400,
 runMs:600000,warmupMs:15000,windowMs:60000,targetFps:60,minimumFps:59.5,maxP95Ms:17.5,maxP99Ms:25,maxSlowPercent:1,
 route:[{scene:'ice',minMs:5000},{scene:'snow',minMs:5000}]};
const q={qualityTier:'highest',qualityPreset:'top',width:640,height:400,renderScale:1,dpr:2,visible:true,scene:'ice'};
function record({plan=base,step=(i)=>1000/60,scene=(i)=>i<1300?'ice':'snow'}={}){
 const rec=makeFrameRecorder(plan,'owner-device-capture');
 rec.start(0);let t=0;
 for(let i=0;i<80000&&rec.phase!=='duration-complete';i++){
  rec.record(t,{...q,scene:scene(i)});t+=step(i);
 }
 return rec.report();
}
test('raw 60Hz cadence across ten minutes is recomputed but never device-attested',()=>{
 const out=analyzeFrames(base,record());
 assert.equal(out.status,'CADENCE_PASS_DEVICE_UNVERIFIED');
 assert.equal(out.physicalDeviceVerified,false);
 assert.equal(out.stats.windowsFps.length,10);
 assert.ok(out.checks.route);
 assert.throws(()=>analyzeFrames({...base,buildId:'wrong'},record()),/build mismatch/);
});
test('late cadence collapse and missing route do not pass',()=>{
 const slow=analyzeFrames(base,record({step:i=>i>29000?1000/30:1000/60}));
 assert.equal(slow.status,'CADENCE_FAIL');assert.ok(slow.stats.minWindowFps<40);
 const wrong=analyzeFrames(base,record({scene:()=> 'ice'}));
 assert.equal(wrong.status,'CADENCE_FAIL');assert.equal(wrong.checks.route,false);
});
test('backgrounding, resized framebuffer, and duplicate engine timestamps interrupt',()=>{
 for(const variant of ['hidden','resize','duplicate']){
  const r=makeFrameRecorder(base);r.start(0);
  r.record(5,q);
  r.record(variant==='duplicate'?5:22,{...q,...(variant==='hidden'?{visible:false}:variant==='resize'?{width:480}:{})});
  assert.equal(r.phase,'interrupted');assert.equal(analyzeFrames(base,r.report()).status,'INVALID_TRACE');
 }
});
test('all routes have a capability level and scope',()=>{
 const r=auditCapabilityIndex({root});
 assert.equal(r.entries['device-performance'].level,'SAMPLE_EXECUTED');
 assert.equal(r.entries.raea.level,'REFERENCE_ONLY');
 assert.equal(r.notAcceptance,true);
});

const chrome=process.env.GAMEKIT_CHROME;
test('real browser: rendered sample downloads raw report; resized canvas is rejected', {skip:!chrome,timeout:25000},async t=>{
 const {chromium}=createRequire(import.meta.url)('playwright-core');
 const sandbox=await fs.mkdtemp(path.join(os.tmpdir(),'gk-frames-'));t.after(()=>fs.rm(sandbox,{force:true,recursive:true}));
 const files=['/examples/frame-capture/index.html','/examples/frame-capture/demo.mjs','/examples/frame-capture/plan.json','/tools/frame-panel.mjs','/tools/frame-capture.mjs'];
 const payload=new Map(await Promise.all(files.map(async p=>[p,await fs.readFile(path.join(root,p))])));
 const server=http.createServer((req,res)=>{
  const b=payload.get(req.url);
  if(!b){res.statusCode=404;res.end();return;}
  res.setHeader('Content-Type',req.url.endsWith('.mjs')?'text/javascript':req.url.endsWith('.json')?'application/json':'text/html; charset=utf-8');
  res.end(b);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.closeAllConnections();server.close();});
 const browser=await chromium.launch({executablePath:chrome,args:process.env.GAMEKIT_SOFTWARE==='1'?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,acceptDownloads:true}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:'+server.address().port+files[0];
 const planfile=path.join(root,'examples/frame-capture/plan.json');
 await page.goto(url);
 await page.getByRole('button',{name:'开始帧率测试'}).tap();
 await page.waitForFunction(()=>document.querySelector('output')?.dataset.frameStatus==='SMOKE_ONLY');
 const save=page.waitForEvent('download');await page.getByRole('button',{name:'保存诊断报告'}).tap();
 const f=path.join(sandbox,'trace.json');await (await save).saveAs(f);
 const report=checkFrameFiles(planfile,f);
 assert.equal(report.status,'SMOKE_ONLY');assert.equal(report.physicalDeviceVerified,false);assert.ok(report.stats.frames>42);
 await page.goto(url);
 await page.getByRole('button',{name:'开始帧率测试'}).tap();
 await page.waitForTimeout(220);
 await page.evaluate(()=>{document.querySelector('canvas').width=420;});
 await page.waitForFunction(()=>document.querySelector('output')?.dataset.frameStatus==='INVALID_TRACE');
 assert.deepEqual(errors,[]);
});

