import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,symlink,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {auditParameters,optimize,imageMetrics,visualGate,verifyVisualEvidence,visualPlanHash} from '../tools/visual-quality.mjs';

const p={id:'exposure',kind:'fitted',value:0,unit:'EV',source:'reference frames',method:'fit',bounds:[-2,2],locked:false};
const plan={id:'frozen',baselineRevision:'baseline',referenceRevision:'reference',release:true,cases:[{id:'view',contextHash:'ctx',metrics:[{id:'mae',direction:'max',limit:0.1}]}]};
const img=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGPk9e38z8DAwMDEAAUAG9wB5pMwvj8AAAAASUVORK5CYII=','base64');
const sha=b=>createHash('sha256').update(b).digest('hex');
const qa=Buffer.from('{"note":"synthetic review fixture"}'), perf=Buffer.from('{"note":"synthetic performance fixture"}');
const frame={id:'view',capture:'frame.png',captureHash:sha(img),reviewEvidence:'review.json',reviewHash:sha(qa),build:'build',contextHash:'ctx',synthetic:false,actualTarget:true,independentReview:true,defects:[],reviewPass:true,functionalPass:true,metrics:{mae:.05}};
const report={build:'build',planId:'frozen',baselineRevision:'baseline',referenceRevision:'reference',developer:'dev',reviewer:'qa',realGpuVerified:true,deviceVerified:true,performancePass:true,cases:[frame],performanceEvidence:{path:'perf.json',sha256:sha(perf)}};
const frameAs=o=>({...report,cases:[{...frame,...o}]});
const verify=(root,r=report,q=plan,extra={})=>verifyVisualEvidence(q,r,{root,approvedPlanHash:visualPlanHash(plan),expectedBuild:'build',release:true,...extra});
async function temp(t){
 const root=await mkdtemp(path.join(tmpdir(),'gamekit-visual-'));
 t.after(()=>rm(root,{recursive:true,force:true}));return root;
}
async function assets(root){await Promise.all([writeFile(path.join(root,'frame.png'),img),writeFile(path.join(root,'review.json'),qa),writeFile(path.join(root,'perf.json'),perf)]);}
test('parameter provenance rejects duplicate, missing, cyclic, and unknown-as-exact records',()=>{
 assert.ok(auditParameters([p]).pass);
 assert.ok(auditParameters([{id:'mip',kind:'unknown',value:null}]).pass);
 for(const e of [[],[p,p],[{...p,exactOriginal:true}],[{...p,locked:true,kind:'estimated'}],[{...p,depends:[p.id]}],[{...p,depends:['missing']}],[{id:'mip',kind:'unknown',value:null,exactOriginal:true}]])assert.equal(auditParameters(e).pass,false);
 assert.equal(auditParameters([p],{requireResearchTrail:true}).pass,false);
 assert.equal(auditParameters([{...p,attempts:[{source:'R2 exact table',result:'reference captured'}]}],{requireResearchTrail:true}).pass,true);
});
test('parameter graph handles long chains without recursion',()=>{
 const records=Array.from({length:14000},(_,i)=>({...p,id:'p'+i,depends:i?['p'+(i-1)]:[]}));
 assert.equal(auditParameters(records.reverse()).pass,true);
});
test('bounded optimizer deduplicates clipped candidates and does not sign off',async()=>{
 const r=await optimize({parameters:[p],budget:12,evaluate:async v=>({loss:(v.exposure-1)**2,feasible:true,evidence:'synthetic'})});
 assert.equal(r.best.loss,0);assert.ok(r.history.length<=12);assert.equal(r.status,'CANDIDATE_ONLY');
 const seen=[];await optimize({parameters:[{...p,bounds:[0,1],value:.99}],budget:25,evaluate:async v=>{seen.push(v.exposure);return {loss:1,feasible:true,evidence:'synthetic'};}});
 assert.equal(seen.length,new Set(seen).size);assert.equal(seen.filter(v=>v===1).length,1);
});
test('pixel MAE',()=>assert.equal(imageMetrics([0,0,0,255],[255,0,0,255]).mae,1/3));
test('structure check distinguishes evidence from a report and rejects malformed claims',()=>{
 assert.equal(visualGate(plan,report).status,'STRUCTURE_PASS');
 for(const r of [{...report,reviewer:' DEV '},{...report,deviceVerified:false},{...report,cases:[]},frameAs({synthetic:true}),frameAs({contextHash:'changed'}),frameAs({defects:[null]}),frameAs({captureHash:'placeholder'})])assert.equal(visualGate(plan,r).status,'PENDING');
 for(const r of [frameAs({metrics:{mae:.2}}),frameAs({defects:[{severity:'major'}]}),{...report,cases:[frame,frame]}])assert.equal(visualGate(plan,r).status,'FAIL');
});
test('evidence verifier reads files and verifies all hashes, including independent review and performance',async t=>{
 const root=await temp(t);assert.equal((await verify(root)).status,'PENDING');
 await assets(root);assert.equal((await verify(root)).status,'EVIDENCE_PASS');
 await writeFile(path.join(root,'frame.png'),'not a capture');
 assert.equal((await verify(root)).status,'FAIL');
 assert.equal((await verify(root,frameAs({captureHash:sha('not a capture')}))).status,'FAIL');
});
test('refuses altered scope, undeclared build, non-release shortcut and input escapes',async t=>{
 const root=await temp(t);await assets(root);
 const changed={...plan,cases:[{...plan.cases[0],metrics:[{id:'mae',direction:'max',limit:10}]}]};
 assert.equal((await verify(root,report,changed)).status,'FAIL');
 assert.equal((await verify(root,report,plan,{expectedBuild:'another'})).status,'FAIL');
 assert.equal((await verify(root,report,{...plan,release:false})).status,'FAIL');
 assert.equal((await verify(root,frameAs({capture:'../frame.png'}))).status,'FAIL');
 const outside=await temp(t);await writeFile(path.join(outside,'frame.png'),img);
 await symlink(path.join(outside,'frame.png'),path.join(root,'alias.png'));
 assert.equal((await verify(root,frameAs({capture:'alias.png'}))).status,'FAIL');
});
test('an unavailable manual audit file never passes with a plausible name',async t=>{
 const root=await temp(t);await assets(root);await rm(path.join(root,'review.json'));
 assert.equal((await verify(root)).status,'PENDING');
});
test('reused release PNG parser rejects a truncated frame even if hashes match',async t=>{
 const root=await temp(t);await assets(root);
 const part=img.subarray(0,img.length-12);
 await writeFile(path.join(root,'frame.png'),part);
 assert.equal((await verify(root,frameAs({captureHash:sha(part)}))).status,'FAIL');
});
test('rejects duplicate frozen metric ids rather than double counting them',()=>{
 const same=plan.cases[0].metrics[0];
 const duplicate={...plan,cases:[{...plan.cases[0],metrics:[same,same]}]};
 assert.equal(visualGate(duplicate,report).status,'FAIL');
});
