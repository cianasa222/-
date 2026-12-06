import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {checkState,validateStateExpectation} from '../tools/state-expectation.mjs';
import {inspectWebBuild} from '../tools/web-accept.mjs';

const exec=promisify(execFile), fixture=fileURLToPath(new URL('../examples/playable-web',import.meta.url));
const kit=fileURLToPath(new URL('../tools/gamekit.mjs',import.meta.url));
const chrome=process.env.GAMEKIT_CHROME, browserTest={skip:!chrome};

async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'gamekit-web-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 for(const name of ['src','gamekit.json','web-accept.json','build.mjs'])await fs.cp(path.join(fixture,name),path.join(root,name),{recursive:true});
 const config=JSON.parse(await fs.readFile(path.join(root,'web-accept.json'),'utf8'));
 config.executablePath=chrome??'/unused';
 if(process.env.GAMEKIT_SOFTWARE==='1')config.launchProfile='container-software';
 const build=async()=>{for(const name of ['dist','dist-repeat'])await exec(process.execPath,[path.join(root,'build.mjs'),name]);};
 const run=async()=>{
   await fs.writeFile(path.join(root,'web-accept.json'),JSON.stringify(config));
   const result=await exec(process.execPath,[kit,'web-accept',root,'--config','web-accept.json']);
   return {console:JSON.parse(result.stdout),evidence:JSON.parse(await fs.readFile(path.join(root,config.evidenceDir,'web-accept.json'),'utf8'))};
 };
 return {root,config,build,run};
}

test('replay assertions reject missing keys, coercion, unchanged state, and inherited keys',()=>{
 const expected=validateStateExpectation({pointer:'/gate/open',op:'eq',value:true,changed:true});
 assert.ok(checkState(expected,{gate:{open:true}},{gate:{open:false}}).pass);
 assert.ok(!checkState(expected,{gate:{open:true}},{gate:{open:true}}).pass);
 assert.ok(!checkState(expected,{gate:{open:1}},{gate:{open:0}}).pass);
 assert.ok(!checkState({pointer:'/missing',op:'ne',value:1},{},{}).pass);
 assert.throws(()=>validateStateExpectation({pointer:'/deep/__proto__/p',op:'eq',value:1}),/unsafe/);
 assert.throws(()=>validateStateExpectation({pointer:'/n',op:'gte',value:'1'}),/finite/);
});

test('emitted build cannot hide an asset or differ from the repeat build',async t=>{
 const {root,config,build}=await setup(t);await build();
 assert.equal((await inspectWebBuild(root,config)).emittedRows.length,3);
 await fs.appendFile(path.join(root,'dist-repeat','main.js'),'\n// change\n');
 await assert.rejects(inspectWebBuild(root,config),/repeat build differs/);
 await fs.copyFile(path.join(root,'dist','main.js'),path.join(root,'dist-repeat','main.js'));
 for(const d of ['dist','dist-repeat'])await fs.writeFile(path.join(root,d,'hidden.png'),'hidden asset');
 await assert.rejects(inspectWebBuild(root,config),/ASSET_FILE/);
 config.assetMode='hybrid';
 await assert.rejects(inspectWebBuild(root,config),/assetMode differs/);
});

test('real browser: code-only keyboard and touch reach the end',browserTest,async t=>{
 const {build,run}=await setup(t);await build();
 const {console,evidence}=await run();
 assert.equal(console.status,'ENGINEERING_PASS');assert.equal(evidence.device,'PENDING');
 assert.equal(evidence.playtest.reports.length,2);
 for(const row of evidence.playtest.reports){
  assert.equal(row.assertions.length,6);assert.equal(row.after.state.player.x,2);
  assert.equal(row.after.state.lighting,'dusk');assert.equal(Object.keys(row.captureHashes).length,4);
 }
});

test('real browser: a clicked gate that does not open fails despite all self-tests returning true',browserTest,async t=>{
 const {root,build,run,config}=await setup(t);
 const p=path.join(root,'src','main.js');let s=await fs.readFile(p,'utf8');
 s=s.replace("if(type==='gate'&&game.player.x===1)game.gate.open=true;","if(type==='gate')return;");
 await fs.writeFile(p,s);await build();
 await assert.rejects(run(),/browser replay failed/);
 const report=JSON.parse(await fs.readFile(path.join(root,config.evidenceDir,'web-accept.json'),'utf8'));
 assert.equal(report.status,'FAIL');assert.equal(report.playtest.reports.length,2);
 assert.ok(report.playtest.reports.every(row=>row.assertions.some(a=>a.pointer==='/gate/open'&&!a.pass&&a.actual===false)));
});

test('real browser: hybrid mounted authorized fixture renders; bad hash blocks',browserTest,async t=>{
 const {root,config,build,run}=await setup(t);
 config.assetMode='hybrid';await fs.writeFile(path.join(root,'gamekit.json'),JSON.stringify({assetMode:'hybrid'}));
 await fs.mkdir(path.join(root,'staged'));
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="7" fill="orange"/></svg>';
 await fs.writeFile(path.join(root,'staged','emblem.svg'),svg);
 const html=path.join(root,'src','index.html');
 await fs.appendFile(html,'<img src="/original/emblem.svg" alt="Test emblem" width="16" height="16">');
 config.assets=[{path:'original/emblem.svg',file:'staged/emblem.svg',kind:'original-authorized',source:'fixture: project-authored authorized test emblem',sha256:createHash('sha256').update(svg).digest('hex')}];
 config.requiredAssets=['original/emblem.svg'];
 await build();
 assert.equal((await run()).evidence.observedAssets[0].observed,true);
 await fs.writeFile(path.join(root,'staged','emblem.svg'),svg+' ');
 await assert.rejects(inspectWebBuild(root,config),/missing or changed hybrid asset/);
});

