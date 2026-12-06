import { createHash } from 'node:crypto';
import { open, readFile, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEvidencePng } from './quality-contract.mjs';

const HASH = /^[a-f0-9]{64}$/;
const text = v => typeof v === 'string' && v.trim().length > 0;
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const kinds = new Set(['extracted','measured','derived','fitted','estimated','unknown']);
const digest = value => createHash('sha256').update(value).digest('hex');
const verdict = (failures, pending, pass) => ({
  status: failures.length ? 'FAIL' : pending.length ? 'PENDING' : pass, failures, pending,
});

export function auditParameters(entries, { requireResearchTrail = false } = {}) {
  if (!Array.isArray(entries) || !entries.length) return { pass:false, errors:['empty ledger'] };
  const errors = [], by = new Map();
  for (const e of entries) {
    if (!object(e) || !text(e.id) || by.has(e.id)) { errors.push('invalid or duplicate id'); continue; }
    by.set(e.id,e);
    if (!kinds.has(e.kind)) errors.push(e.id+': invalid provenance');
    if (e.exactOriginal === true && !['extracted','measured'].includes(e.kind)) errors.push(e.id+': false original claim');
    if (requireResearchTrail &&
      (!Array.isArray(e.attempts) || !e.attempts.length || !e.attempts.every(a => text(a?.source) && text(a?.result)))) {
      errors.push(e.id+': missing source-search record');
    }
    if (e.kind === 'unknown') {
      if (e.value !== null || e.locked) errors.push(e.id+': unknown cannot have value or lock');
      continue;
    }
    if (!Number.isFinite(e.value) || !text(e.unit) || !text(e.source) || !text(e.method) ||
      !Array.isArray(e.bounds) || e.bounds.length !== 2 || !e.bounds.every(Number.isFinite) ||
      e.bounds[0] > e.value || e.bounds[1] < e.value) errors.push(e.id+': incomplete value/evidence');
    if (e.locked && (e.kind === 'estimated' || !e.validation || !e.evidence)) errors.push(e.id+': unverified lock');
  }
  const state = new Map();
  for (const root of by.keys()) {
    if (state.has(root)) continue;
    const stack = [{id:root,end:false}];
    while (stack.length) {
      const {id,end}=stack.pop();
      if (end) { state.set(id,2); continue; }
      const s=state.get(id);
      if (s===1) { errors.push('cycle: '+id); continue; }
      if (s===2) continue;
      const e=by.get(id); state.set(id,1); stack.push({id,end:true});
      if (e.depends===undefined) continue;
      if (!Array.isArray(e.depends) || !e.depends.every(text)) { errors.push(id+': invalid dependencies'); continue; }
      for (const d of new Set(e.depends)) {
        if (!by.has(d)) { errors.push('missing dependency '+d); continue; }
        if (e.locked && !by.get(d).locked) errors.push(id+': unlocked dependency '+d);
        stack.push({id:d,end:false});
      }
    }
  }
  return { pass:!errors.length, errors };
}

export async function optimize({parameters,evaluate,budget=25}) {
  if (typeof evaluate!=='function' || !Number.isInteger(budget) || budget<1 || budget>500 ||
    !auditParameters(parameters).pass || parameters.some(p=>p.kind==='unknown')) throw Error('invalid optimization config or ledger');
  const active=parameters.filter(p=>!p.locked&&p.bounds[1]>p.bounds[0]);
  const initial=Object.fromEntries(parameters.map(p=>[p.id,p.value])), ids=Object.keys(initial).sort(), history=[], seen=new Set();
  let best=null;
  async function trial(values) {
    if (history.length>=budget) return;
    const key=JSON.stringify(ids.map(id=>values[id]));
    if(seen.has(key))return;
    seen.add(key);
    const snapshot={...values};
    const r=await evaluate({...snapshot});
    if(!r||!Number.isFinite(r.loss)||!text(r.evidence)||typeof r.feasible!=='boolean') throw Error('evaluation must provide loss, feasibility and evidence');
    const row={values:snapshot,loss:r.loss,evidence:r.evidence,feasible:r.feasible};
    history.push(row);
    if(row.feasible&&(!best||row.loss<best.loss))best=row;
  }
  await trial(initial);
  for(let scale=.25;active.length&&history.length<budget&&scale>=1/1024;scale/=2) {
    for(const p of active){
      const origin={...(best?.values??initial)};
      for(const sign of [-1,1]){
        if(history.length>=budget)break;
        const v=Math.max(p.bounds[0],Math.min(p.bounds[1],origin[p.id]+sign*scale*(p.bounds[1]-p.bounds[0])));
        if(v!==origin[p.id])await trial({...origin,[p.id]:v});
      }
    }
  }
  return {best,history,status:best?'CANDIDATE_ONLY':'NO_FEASIBLE_CANDIDATE'};
}

export function imageMetrics(a,b) {
  if(!a||!b||a.length!==b.length||!a.length||a.length%4!==0)throw Error('aligned RGBA pixels required');
  let sum=0,max=0,n=0;
  for(let i=0;i<a.length;i+=4)for(let j=0;j<3;j++){
    const x=a[i+j],y=b[i+j];
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>255||y<0||y>255)throw Error('invalid pixel');
    const d=Math.abs(x-y)/255;sum+=d;max=Math.max(max,d);n++;
  }
  return {mae:sum/n,maxError:max};
}

// Only a structural check. Report booleans and names are not verified evidence.
export function visualGate(plan,report) {
  const failures=[],pending=[];
  const done=()=>verdict(failures,pending,'STRUCTURE_PASS');
  if(!object(plan)||!object(report)||!Array.isArray(plan.cases)||!plan.cases.length||!Array.isArray(report.cases)){
    pending.push('missing plan or cases');return done();
  }
  if (![plan.id,plan.baselineRevision,plan.referenceRevision,report.build,report.developer,report.reviewer].every(text) ||
    report.planId!==plan.id || report.baselineRevision!==plan.baselineRevision || report.referenceRevision!==plan.referenceRevision ||
    String(report.developer).trim().toLowerCase()===String(report.reviewer).trim().toLowerCase())pending.push('unbound build/plan/baseline/reference or non-independent review');
  const ids=new Set(),reports=new Map();
  for(const r of report.cases){
    if(!object(r)||!text(r.id)||reports.has(r.id)){failures.push('invalid/duplicate report case');continue;}
    reports.set(r.id,r);
  }
  for(const p of plan.cases){
    if(!object(p)||!text(p.id)||ids.has(p.id)){failures.push('invalid/duplicate plan case');continue;}
    ids.add(p.id);
    const r=reports.get(p.id);
    if(!r){pending.push(p.id+': missing evidence');continue;}
    if(!text(r.capture)||!HASH.test(r.captureHash??'')||!text(r.reviewEvidence)||!text(p.contextHash)||
      r.build!==report.build||r.contextHash!==p.contextHash||r.synthetic!==false||r.actualTarget!==true||r.independentReview!==true)pending.push(p.id+': insufficient capture/review provenance');
    if(!Array.isArray(r.defects)||!r.defects.every(d=>object(d)&&['critical','major','minor','info'].includes(d.severity))||
      typeof r.reviewPass!=='boolean'||typeof r.functionalPass!=='boolean')pending.push(p.id+': missing or invalid verdict');
    else if(!r.reviewPass||!r.functionalPass||r.defects.some(d=>['critical','major'].includes(d.severity)))failures.push(p.id+': blocking defect');
    if(!Array.isArray(p.metrics)||!p.metrics.length){pending.push(p.id+': missing frozen metrics');continue;}
    const metricIds=new Set();
    for(const m of p.metrics){
      if(!object(m)||!text(m.id)||metricIds.has(m.id)||!Number.isFinite(m.limit)||!['max','min'].includes(m.direction)){
        failures.push(p.id+': invalid/duplicate frozen metric');continue;
      }
      metricIds.add(m.id);
      const v=r.metrics&&Object.hasOwn(r.metrics,m.id)?r.metrics[m.id]:undefined;
      if(!Number.isFinite(v))pending.push(p.id+': missing metric '+m.id);
      else if(m.direction==='max'?v>m.limit:v<m.limit)failures.push(p.id+': '+m.id+' outside limit');
    }
  }
  if([...reports.keys()].some(id=>!ids.has(id)))failures.push('evidence for an undeclared case');
  if(plan.release===true&&(report.realGpuVerified!==true||report.deviceVerified!==true||report.performancePass!==true))pending.push('target GPU/device/performance evidence missing');
  return done();
}

function canonical(value) {
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (object(value)) return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  if (value===null || typeof value==='boolean'||typeof value==='string'||Number.isFinite(value)) return JSON.stringify(value);
  throw Error('plan must be finite JSON');
}
export const visualPlanHash=plan=>digest(canonical(plan));
const safeRel = v => text(v)&&!v.includes('\\')&&!v.includes(':')&&!v.includes('\u0000')&&!v.startsWith('/')&&v.split('/').every(x=>x&&x!=='.'&&x!=='..');
const within = (base,target) => {const r=path.relative(base,target);return r&&r!=='..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r);};
// Evidence bytes and frozen inputs are checked; authenticity, independent visual
// review and the hardware identity still need a trusted observer.
export async function verifyVisualEvidence(plan,report,{root,approvedPlanHash,expectedBuild,release=false}={}) {
  const baseVerdict=visualGate(plan,report);
  const failures=[...baseVerdict.failures],pending=[...baseVerdict.pending];
  if (release && plan?.release!==true) failures.push('release requested with a non-release plan');
  if (!HASH.test(approvedPlanHash??'') || !text(expectedBuild) || !text(root))pending.push('trusted plan hash, expected build and evidence root required');
  else {
    try { if(visualPlanHash(plan)!==approvedPlanHash)failures.push('frozen plan hash mismatch'); }
    catch { failures.push('invalid frozen plan'); }
    if (report?.build!==expectedBuild)failures.push('unexpected build');
  }
  if(failures.length||pending.length)return verdict(failures,pending,'EVIDENCE_PASS');
  let base;
  try {base=await realpath(root)}catch{pending.push('evidence root unavailable');return verdict(failures,pending,'EVIDENCE_PASS')}
  const requests=[];
  for(const c of report.cases){
    requests.push({kind:'capture',label:c.id,path:c.capture,sha256:c.captureHash},{kind:'review',label:c.id,path:c.reviewEvidence,sha256:c.reviewHash});
  }
  if(plan.release===true)requests.push({kind:'performance',label:'release',path:report.performanceEvidence?.path,sha256:report.performanceEvidence?.sha256});
  const facts=new Map();
  const capturePaths=new Set(requests.filter(a=>a.kind==='capture').map(a=>a.path));
  for(const a of requests){
    const id=a.label+' '+a.kind;
    if(!text(a.path)||!HASH.test(a.sha256??'')){pending.push(id+': missing artifact path/hash');continue}
    if(!safeRel(a.path)){failures.push(id+': unsafe path');continue}
    try{
      let f=facts.get(a.path);
      if(!f){
        const full=await realpath(path.join(base,a.path));
        if(!within(base,full)){failures.push(id+': path outside evidence root');continue}
        const handle=await open(full,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
        try{
          const st=await handle.stat();
          if(!st.isFile()||st.size<1||st.size>64*1024*1024){failures.push(id+': invalid artifact size or type');continue}
          const bytes=await handle.readFile();
          if(bytes.length!==st.size){failures.push(id+': artifact changed during read');continue}
          f={sha:digest(bytes)};
          if(capturePaths.has(a.path)){ try { parseEvidencePng(bytes,id);f.png=true; } catch { f.png=false; } }
          facts.set(a.path,f);
        }finally{await handle.close()}
      }
      if(f.sha!==a.sha256)failures.push(id+': artifact hash mismatch');
      if(a.kind==='capture') {
        if(!f.png)failures.push(id+': not a complete 8-bit RGB/RGBA PNG capture');
      }
    }catch(e){pending.push(id+': artifact unavailable ('+(e?.code??'read failed')+')')}
  }
  return verdict(failures,pending,'EVIDENCE_PASS');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const [mode,...args]=process.argv.slice(2);
  if(mode==='plan-hash'&&args.length===1)console.log(visualPlanHash(JSON.parse(await readFile(args[0],'utf8'))));
  else if(mode==='verify'&&(args.length===5||(args.length===6&&args[5]==='--release'))){
    const [planFile,reportFile,root,approvedPlanHash,expectedBuild,r]=args;
    const plan=JSON.parse(await readFile(planFile,'utf8')),report=JSON.parse(await readFile(reportFile,'utf8'));
    const v=await verifyVisualEvidence(plan,report,{root,approvedPlanHash,expectedBuild,release:r==='--release'});
    console.log(JSON.stringify(v,null,2));if(v.status!=='EVIDENCE_PASS')process.exitCode=1;
  }else{console.error('visual-quality.mjs plan-hash PLAN | verify PLAN REPORT ROOT LOCKED_HASH EXPECTED_BUILD [--release]');process.exitCode=2}
}
