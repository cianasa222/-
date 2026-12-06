import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolveLocalScalars} from './parameter-source.mjs';

const recipePath=fileURLToPath(new URL('../examples/shader-lab/',import.meta.url));
const scalarDefs={amplitude:['m',.001,1],wavelength:['m',.03,6],roughness:['1',.04,1],exposure:['1',.10,4],ior:['1',1.001,2.5],seed:['rad',0,6.29]};
export const surfaceSpecs=new Map(['ice','snow','water'].flatMap(name=>Object.entries(scalarDefs).map(([key,[unit,min,max]])=>[name+'.'+key,{unit,min,max}])));
const literal=x=>JSON.stringify(x).replaceAll('<','\\u003c');
export async function buildShaderLab(root=recipePath,requestFile=path.join(recipePath,'sources.json')){
 const request=JSON.parse(await readFile(requestFile,'utf8'));
 const ledger=await resolveLocalScalars(root,request,surfaceSpecs);
 const pending=ledger.filter(x=>x.state!=='RESOLVED');
 if(pending.length)throw Error('unresolved inputs: '+pending.map(x=>x.id+':'+x.state).join(', '));
 const config={};
 for(const {id,value} of ledger){const [name,key]=id.split('.');(config[name]??={})[key]=value;}
 const [fragment,js]=await Promise.all(['surface.frag','runtime.js'].map(file=>readFile(path.join(recipePath,file),'utf8')));
 if(/<\/script/i.test(js))throw Error('unexpected inline script delimiter');
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GameKit · 材质实验室</title>'+
 '<style>html{color-scheme:dark}body{margin:0 auto;padding:1.25rem;max-width:920px;font:16px system-ui;background:#0b131d;color:#e5edf7}h1{margin:.4rem 0}p{color:#adc1d0}canvas{width:100%;display:block;border-radius:12px;background:#182a3b}button{background:#23394f;color:#f1f6fa;border:1px solid #557085;border-radius:8px;margin:.3rem .3rem .3rem 0;padding:.6rem 1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>'+
 '<h1>程序化材质实验室</h1><p>三种材质，共用光线。无外部图片或模型。</p><nav aria-label="材质"></nav><button id="play">播放</button><output></output><canvas aria-label="材质渲染"></canvas><pre aria-live="polite"></pre>'+
 '<script>try{('+js+')('+literal(config)+','+literal(fragment)+')}catch(e){document.body.dataset.qa="SHADER_SAMPLE_FAIL";document.querySelector("pre").textContent=String(e);throw e}</script></html>';
 return {html,ledger};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [cmd,out,root,request]=process.argv.slice(2);
 try{
  if(cmd!=='build'||!out||!out.endsWith('.html')||Boolean(root)!==Boolean(request))throw Error('usage: node tools/shader-lab.mjs build OUTPUT.html [PROJECT_ROOT REQUEST.json]');
  const {html,ledger}=await buildShaderLab(root,request);
  await writeFile(out,html,{flag:'wx'});await writeFile(out+'.ledger.json',JSON.stringify(ledger,null,2)+'\n',{flag:'wx'});
 }catch(e){console.error(e.message);process.exitCode=1;}
}

