import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {analyzeFrames} from './frame-capture.mjs';

export function checkFrameFiles(planPath,capturePath){
 const read=(p,limit)=>{
   const st=fs.statSync(p);if(!st.isFile()||st.size>limit)throw Error('invalid evidence file or size');
   const bytes=fs.readFileSync(p);if(bytes.length>limit)throw Error('invalid evidence file size');
   return {value:JSON.parse(bytes),sha256:createHash('sha256').update(bytes).digest('hex')};
 };
 const plan=read(planPath,131072),raw=read(capturePath,4*1024*1024);
 return {...analyzeFrames(plan.value,raw.value),planSha256:plan.sha256,captureSha256:raw.sha256};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{
  const [plan,capture]=process.argv.slice(2);
  if(!plan||!capture)throw Error('usage: node tools/check-frames.mjs LOCKED_PLAN.json RAW_CAPTURE.json');
  const result=checkFrameFiles(plan,capture);
  console.log(JSON.stringify(result,null,2));
  if(result.status==='INVALID_TRACE'||result.status==='CADENCE_FAIL')process.exitCode=1;
 }catch(e){console.error('FRAME CHECK FAIL:',e.message);process.exitCode=1;}
}

