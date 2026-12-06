// Optional development runner. puppeteer-core and Chrome must be supplied by operator.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {checkState,validateStateExpectation} from './state-expectation.mjs';
export async function playtest({url,executablePath,outputDir,viewports=[{width:1280,height:720},{width:390,height:844,isMobile:true,hasTouch:true}],steps=[],timeoutMs=15000,mustAssertInputs=false,allowResources=null,launchProfile='default'}){
 const u=new URL(url);if(!['http:','https:'].includes(u.protocol)||!['127.0.0.1','localhost','[::1]'].includes(u.hostname))throw Error('local dev URL only');
 if(!outputDir||!executablePath||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000||!Array.isArray(steps)||steps.length>100||!viewports.length||viewports.length>6)throw Error('invalid config');
 if(!Array.isArray(viewports)||viewports.some(v=>!v||!Number.isInteger(v.width)||!Number.isInteger(v.height)||!['default','desktop','touch'].includes(v.gamekitInput??'default')))throw Error('invalid viewport');
 if(!['default','container-software'].includes(launchProfile)||typeof mustAssertInputs!=='boolean'||(allowResources!==null&&!Array.isArray(allowResources)))throw Error('invalid browser profile');
 const whitelist=allowResources===null?null:new Set(allowResources);
 const activeSteps=vp=>steps.filter(x=>x?.on===undefined||x.on===vp.gamekitInput);
 for(const s of steps){
  if(!s||typeof s.type!=='string'||(s.on!==undefined&&!['desktop','touch'].includes(s.on)))throw Error('invalid step');
  if(s.expect!==undefined){
   if(!Array.isArray(s.expect)||!s.expect.length||s.expect.length>12)throw Error('invalid expectations');
   s.expect.forEach(validateStateExpectation);
   if(s.settleMs!==undefined&&(!Number.isInteger(s.settleMs)||s.settleMs<0||s.settleMs>2000))throw Error('invalid expectation settle time');
  }
 }
 const inputTypes=new Set(['key','click','tap','tapSelector']);
 if(mustAssertInputs&&viewports.some(vp=>{
  const ss=activeSteps(vp), inputs=ss.filter(s=>inputTypes.has(s.type));
  return ss.some(s=>s.type==='action')||!inputs.length||inputs.some(s=>!s.expect?.length)||
    !inputs.some(s=>s.expect?.some(e=>e.changed===true))||(vp.gamekitInput==='touch'&&!inputs.some(s=>s.type==='tap'||s.type==='tapSelector'))||
    (vp.gamekitInput==='desktop'&&!inputs.some(s=>s.type==='key'||s.type==='click'));
 }))throw Error('strict replay needs observable physical-input transitions on every viewport');
 const {default:puppeteer}=await import('puppeteer-core');await fs.mkdir(outputDir,{recursive:true});const browser=await puppeteer.launch({executablePath,headless:launchProfile==='container-software'?'shell':true,timeout:timeoutMs,...(launchProfile==='container-software'?{args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']}:{})});const reports=[];
 try{for(let i=0;i<viewports.length;i++){const vp=viewports[i],page=await browser.newPage(),errors=[],blocked=[],captures=[],assertions=[],served=new Set();
 try{const {gamekitInput,...browserViewport}=vp;await page.setViewport(browserViewport);if(whitelist)await page.setBypassServiceWorker(true);page.setDefaultTimeout(timeoutMs);await page.setRequestInterception(true);
 page.on('request',r=>{const v=r.url();let ok=false;try{const res=new URL(v);ok=whitelist?res.origin===u.origin&&whitelist.has(res.pathname):res.origin===u.origin||v.startsWith('data:')||v.startsWith('blob:'+u.origin+'/')}catch{}if(!ok)blocked.push(v);(ok?r.continue():r.abort()).catch(()=>{})});
 page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());else if(r.status()<300){const resource=new URL(r.url());if(resource.origin===u.origin)served.add(resource.pathname);}});page.on('requestfailed',r=>errors.push('request failed '+r.url()));
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:timeoutMs});
 await page.waitForFunction(()=>{const h=window.__gamekitRuntime??window.__omGame;const state=typeof h?.getState==='function'?h.getState():null;return !!state&&typeof state.phase==='string'&&state.phase!=='loading'},{timeout:timeoutMs});
 const snap=()=>page.evaluate(()=>{const h=window.__gamekitRuntime??window.__omGame;return {state:h.getState(),stats:h.getStats?.()??null}});
 const before=await snap();
 for(let j=0;j<steps.length;j++){const s=steps[j];if(s.on!==undefined&&s.on!==vp.gamekitInput)continue;
 const prior=s.expect?(await snap()).state:null;
 if(s.type==='key')await page.keyboard.press(s.key,{delay:s.delay??0});
 else if(s.type==='click')await page.click(s.selector);
 else if(s.type==='tap')await page.touchscreen.tap(s.x,s.y);
 else if(s.type==='tapSelector')await page.tap(s.selector);
 else if(s.type==='action')await page.evaluate(a=>{const h=window.__gamekitRuntime??window.__omGame;if(typeof h.sendAction!=='function')throw Error('sendAction missing');return h.sendAction(a)},s.action);
 else if(s.type==='wait'){if(!Number.isFinite(s.ms)||s.ms<0||s.ms>2000)throw Error('invalid wait');await new Promise(r=>setTimeout(r,s.ms))}
 else if(s.type==='screenshot'||s.type==='burst'){const n=s.type==='burst'?Math.min(8,Math.max(2,s.count??4)):1;for(let k=0;k<n;k++){const f='view-'+i+'-step-'+j+'-'+k+'.png';await page.screenshot({path:path.join(outputDir,f)});captures.push(f);if(k+1<n)await new Promise(r=>setTimeout(r,Math.min(1000,Math.max(16,s.intervalMs??100))))}}
 else throw Error('unsupported step '+s.type);
 if(s.expect){
   const until=Date.now()+(s.settleMs??250);let checked;
   do{
     const cur=(await snap()).state;
     checked=s.expect.map(e=>checkState(e,cur,prior));
     if(checked.every(e=>e.pass)||Date.now()>=until)break;
     await new Promise(r=>setTimeout(r,30));
   }while(true);
   assertions.push(...checked.map(e=>({step:j,...e})));
   if(checked.some(e=>!e.pass))throw Error('state assertion failed at step '+j);
 }
 }
 const after=await snap(),checks=await page.evaluate(async()=>{const h=window.__gamekitRuntime??window.__omGame;return typeof h.runSelfTests==='function'?await h.runSelfTests():null});
 const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1}));
 const f='view-'+i+'-final.png';await page.screenshot({path:path.join(outputDir,f)});captures.push(f);
 const entries=checks&&typeof checks==='object'?Object.values(checks):[];const ok=entries.length>0&&entries.every(v=>v===true||v?.pass===true||v?.passed===true);
 reports.push({viewport:vp,before,after,checks,layout,captures,errors,blocked,assertions,served:[...served].sort(),pass:ok&&!layout.overflow&&!errors.length&&!blocked.length&&assertions.every(x=>x.pass)});
 }catch(e){reports.push({viewport:vp,error:String(e),pass:false,errors,blocked,captures,assertions,served:[...served].sort()})}finally{await page.close()}
 }}finally{await browser.close()}
 const result={kind:'browser-functional-evidence',realGpuVerified:false,deviceVerified:false,audibleReview:false,visualSignoff:false,pass:reports.length>0&&reports.every(r=>r.pass),reports};await fs.writeFile(path.join(outputDir,'playtest.json'),JSON.stringify(result,null,2));return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const r=await playtest(JSON.parse(await fs.readFile(process.argv[2],'utf8')));console.log(JSON.stringify(r,null,2));if(!r.pass)process.exitCode=1}
