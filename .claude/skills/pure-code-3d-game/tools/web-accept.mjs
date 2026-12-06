import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {playtest} from './browser-playtest.mjs';
import {auditProceduralProject} from './procedural-gate.mjs';

const textTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.cjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.wgsl':'text/plain; charset=utf-8','.glsl':'text/plain; charset=utf-8','.vert':'text/plain; charset=utf-8','.frag':'text/plain; charset=utf-8'};
const assetTypes={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.ktx2':'image/ktx2','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav','.wasm':'application/wasm'};
const limit=128*1024*1024, countLimit=4096;
const sha=b=>createHash('sha256').update(b).digest('hex');
const safeRel=s=>typeof s==='string'&&s.length<=240&&s.split('/').every(x=>/^[a-zA-Z0-9_@-][a-zA-Z0-9_.@-]*$/.test(x));
const need=(yes,m)=>{if(!yes)throw Error(m);};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

async function inside(root,name,kind){
 need(safeRel(name),'invalid project-relative path: '+name);
 const full=path.resolve(root,name), real=await fs.realpath(full);
 need(real===full,'symbolic link not allowed: '+name);
 const st=await fs.stat(full);
 need(kind==='file'?st.isFile():st.isDirectory(),'unexpected entry type: '+name);
 return {full,st};
}
async function getBytes(full,st){
 need(st.size<=limit,'file exceeds acceptance runner budget: '+full);
 const bytes=await fs.readFile(full);need(bytes.length<=limit,'file exceeds acceptance runner budget: '+full);return bytes;
}
async function collect(root,remember=false){
 const items=new Map();let total=0;
 async function walk(rel=''){
   for(const e of (await fs.readdir(path.join(root,rel),{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
     const name=rel?rel+'/'+e.name:e.name;
     need(safeRel(name),'invalid emitted pathname '+name);
     if(e.isDirectory()){await walk(name);continue;}
     need(e.isFile(),'non-file entry in emitted build: '+name);
     const f=path.join(root,name), st=await fs.stat(f);
     total+=st.size;need(items.size<countLimit&&total<=limit,'emitted build exceeds acceptance runner budget');
     const bytes=await getBytes(f,st);
     items.set(name,{sha256:sha(bytes),size:bytes.length,...(remember?{bytes}:{})});
   }
 }
 await walk();return items;
}
const manifest=m=>[...m].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,x])=>({path:p,sha256:x.sha256,bytes:x.size}));
export async function inspectWebBuild(project,config){
 const root=await fs.realpath(project);
 const contract=JSON.parse(await fs.readFile((await inside(root,'gamekit.json','file')).full,'utf8'));
 const mode=contract.assetMode;
 need(['code-only','hybrid'].includes(mode),'project must explicitly declare assetMode');
 need(config?.assetMode===mode,'acceptance plan assetMode differs from project');
 const {full:build}=await inside(root,config.buildDir,'dir'), {full:rebuild}=await inside(root,config.rebuildDir,'dir');
 const distinct=(a,b)=>a!==b&&!a.startsWith(b+path.sep)&&!b.startsWith(a+path.sep);
 need(distinct(build,rebuild),'build and repeat build must use separate directories');
 need(Array.isArray(config.sourceRoots)&&config.sourceRoots.length>0&&config.sourceRoots.length<=12,'declare sourceRoots');
 for(const source of config.sourceRoots){
  const {full}=await inside(root,source,'dir');
  need(distinct(full,build)&&distinct(full,rebuild),'source root overlaps an emitted build');
 }
 const dirs=[...config.sourceRoots,config.buildDir,config.rebuildDir];
 if(mode==='code-only'){
  need(config.assets===undefined||(Array.isArray(config.assets)&&config.assets.length===0),'code-only cannot declare imported assets');
  const report=auditProceduralProject(root,{roots:dirs});
  if(!report.ok)throw Error('procedural preflight rejected '+JSON.stringify(report.errors.slice(0,12)));
 }
 const [emitted,repeated]=await Promise.all([collect(build,true),collect(rebuild)]);
 const emittedRows=manifest(emitted);
 need(eq(emittedRows,manifest(repeated)),'repeat build differs in pathname, bytes or SHA-256');
 const assets=new Map();let servingBytes=emittedRows.reduce((n,x)=>n+x.bytes,0);
 need(config.assets===undefined||(Array.isArray(config.assets)&&config.assets.length<=countLimit),'invalid asset manifest');
 for(const a of config.assets??[]){
   need(mode==='hybrid'&&safeRel(a?.path)&&!assets.has(a.path)&&/^[0-9a-f]{64}$/.test(a.sha256)&&
     typeof a.source==='string'&&a.source.trim().length>4&&a.source.length<=512&&
     ['original-extracted','original-authorized','generated-cache','third-party-licensed'].includes(a.kind),
     'invalid hybrid asset manifest row: '+a?.path);
   const extension=path.extname(a.path).toLowerCase();
   need(extension!=='.html'&&extension!=='.js'&&extension!=='.mjs'&&extension!=='.cjs'&&extension!=='.css','executable code is not a staged asset');
   if(a.file!==undefined){
     need(!emitted.has(a.path),'asset mount would shadow emitted file: '+a.path);
     const {full,st}=await inside(root,a.file,'file');
     servingBytes+=st.size;need(servingBytes<=limit,'asset mount exceeds acceptance runner budget');
     const bytes=await getBytes(full,st);emitted.set(a.path,{sha256:sha(bytes),size:bytes.length,bytes});
   }
   need(emitted.get(a.path)?.sha256===a.sha256,'missing or changed hybrid asset: '+a.path);
   assets.set(a.path,{path:a.path,source:a.source,kind:a.kind,sha256:a.sha256,mounted:a.file!==undefined});
 }
 for(const [name,meta] of emitted){
   const extension=path.extname(name).toLowerCase();
   if(!Object.hasOwn(textTypes,extension))need(mode==='hybrid'&&assets.has(name),'undeclared emitted runtime resource: '+name);
   else if(!assets.has(name))need(!meta.bytes.includes(0)&&Buffer.from(meta.bytes.toString('utf8')).equals(meta.bytes),'non-text payload in emitted code: '+name);
 }
 const entry=config.entry??'index.html';
 need(safeRel(entry)&&entry.endsWith('.html')&&emitted.has(entry),'missing HTML entry in emitted build');
 return {root,mode,entry,emitted,emittedRows,assetRows:[...assets.values()]};
}
export async function webAccept(project,config){
 const root=await fs.realpath(project);
 need(config?.schema==='gamekit-web-accept-v1','invalid web acceptance schema');
 need(Array.isArray(config.viewports)&&config.viewports.some(v=>v?.gamekitInput==='desktop'&&!v.hasTouch)&&
   config.viewports.some(v=>v?.gamekitInput==='touch'&&v.hasTouch&&v.isMobile),'declare desktop and touch emulation viewports');
 const dest=config.evidenceDir;
 need(safeRel(dest)&&dest.startsWith('evidence/')&&dest.split('/').length===2,'evidenceDir must be a new direct child of evidence/');
 try{await fs.mkdir(path.join(root,'evidence'));}catch(e){if(e.code!=='EEXIST')throw e;}
 const {full:parent}=await inside(root,'evidence','dir');
 const outputDir=path.join(parent,path.basename(dest));await fs.mkdir(outputDir);
 const report={schema:'gamekit-web-accept-result-v1',status:'FAIL',device:'PENDING',independentVisual:'PENDING'};
 let server;
 try{
   const result=await inspectWebBuild(root,config);
   report.assetMode=result.mode;report.build=result.emittedRows;report.assets=result.assetRows;report.repeatBuildContentMatches=true;
   const csp="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'";
   const allowed=new Map([...result.emitted].map(([k,v])=>['/'+k,v]));
   server=createServer((req,res)=>{
     const uri=req.url?.split('?')[0], file=allowed.get(uri);
     if(!['GET','HEAD'].includes(req.method)||!file){res.writeHead(404);res.end();return;}
     const extension=path.extname(uri).toLowerCase();
     res.writeHead(200,{'Content-Type':textTypes[extension]??assetTypes[extension]??'application/octet-stream','Content-Length':file.size,'Content-Security-Policy':csp,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
     res.end(req.method==='HEAD'?undefined:file.bytes);
   });
   await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
   const url='http://127.0.0.1:'+server.address().port+'/'+result.entry;
   report.playtest=await playtest({url,outputDir,allowResources:[...allowed.keys()],mustAssertInputs:true,steps:config.steps,
     viewports:config.viewports,executablePath:config.executablePath,launchProfile:config.launchProfile});
   for(const row of report.playtest.reports){
     row.captureHashes={};
     for(const f of row.captures)row.captureHashes[f]=sha(await fs.readFile(path.join(outputDir,f)));
   }
   need(report.playtest.pass,'browser replay failed; inspect playtest evidence');
   need(report.playtest.reports.some(row=>row.served.includes('/'+result.entry)),'no emitted HTML load observed');
   report.observedAssets=result.assetRows.map(x=>({path:x.path,observed:report.playtest.reports.some(row=>row.served.includes('/'+x.path))}));
   for(const required of config.requiredAssets??[]){
     need(report.observedAssets.some(x=>x.path===required&&x.observed),'required asset never loaded: '+required);
   }
   report.status='ENGINEERING_PASS';
 }catch(e){report.error=e.message;}
 finally{if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
 await fs.writeFile(path.join(outputDir,'web-accept.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 return report;
}

