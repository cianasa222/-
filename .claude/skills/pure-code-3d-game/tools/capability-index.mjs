import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export function auditCapabilityIndex({root=fileURLToPath(new URL('..',import.meta.url)),wanted}={}){
 const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
 const {modules,version}=read('MODULES.json'),{schema,entries}=read('CAPABILITIES.json');
 if(schema!=='gamekit-capabilities-v1'||!entries||JSON.stringify(Object.keys(modules).sort())!==JSON.stringify(Object.keys(entries).sort()))throw Error('capability index must cover every routed module');
 const defined=['REFERENCE_ONLY','TOOLS_AVAILABLE','SAMPLE_EXECUTED'];
 for(const [name,e] of Object.entries(entries)){
  if(!defined.includes(e.level)||typeof e.delivers!=='string'||!e.delivers||typeof e.notProven!=='string'||!e.notProven||
     !Array.isArray(e.anchors)||!e.anchors.length)throw Error('incomplete capability: '+name);
  for(const f of e.anchors){
   if(typeof f!=='string'||!f.match(/^[a-zA-Z0-9][a-zA-Z0-9./_-]*$/)||f.split('/').some(x=>!x||x==='..'||x==='.')||
     !fs.statSync(path.join(root,f)).isFile())throw Error('invalid capability anchor: '+name);
  }
  if(e.level==='SAMPLE_EXECUTED'&&(typeof e.evidence!=='string'||!e.evidence))throw Error('missing evidence scope: '+name);
 }
 if(wanted&&!Object.hasOwn(entries,wanted))throw Error('unknown capability: '+wanted);
 return {version,status:'INDEX_VALID',notAcceptance:true,levels:defined,entries:wanted?{[wanted]:entries[wanted]}:entries};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{console.log(JSON.stringify(auditCapabilityIndex({wanted:process.argv[2]}),null,2));}
 catch(e){console.error(e.message);process.exitCode=1;}
}

