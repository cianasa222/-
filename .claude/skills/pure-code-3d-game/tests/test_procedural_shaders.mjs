import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {buildShaderLab,surfaceSpecs} from '../tools/shader-lab.mjs';
import {resolveLocalScalars} from '../tools/parameter-source.mjs';
import {planParameterDiscovery} from '../tools/parameter-discovery.mjs';

test('lab builds from 18 traced scalar parameters; no external renderer or media', async()=>{
 const {html,ledger}=await buildShaderLab();
 assert.equal(ledger.length,18);
 const a=ledger.find(x=>x.id==='ice.amplitude');
 assert.equal(a.value,.018000000000000002);
 assert.equal(a.candidates[0].inputUnit,'mm');
 assert.equal(a.candidates[0].role,'project-design');
 assert.ok(ledger.every(x=>x.state==='RESOLVED'&&surfaceSpecs.has(x.id)));
 assert.match(html,/readPixels/);
 assert.doesNotMatch(html,/(?:<img|<video|<script src|https?:\/\/|data:image)/i);
 assert.equal((await buildShaderLab()).html,html);
});

test('source mappings convert, retain conflicts, and preserve missing',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'gk-resolve-'));
 try{
  const content='{"measurements":{"a/b":10, "alt":15}}';
  await writeFile(path.join(root,'values.json'),content);
  const sha256=createHash('sha256').update(content).digest('hex');
  const req={schema:'gamekit-local-parameters-v1',sources:[{id:'project',file:'values.json',sha256,role:'project-design'}],
    bindings:[{id:'length',source:'project',unit:'cm',pointer:'/measurements/a~1b'}]};
  const specs=new Map([['length',{unit:'m',min:0,max:1}],['missing',{unit:'m',min:0,max:1}]]);
  const [x,y]=await resolveLocalScalars(root,req,specs);
  assert.equal(x.value,.1);assert.equal(y.state,'MISSING');assert.equal(y.value,null);
  req.bindings.push({...req.bindings[0],pointer:'/measurements/alt'});
  const [conflict]=await resolveLocalScalars(root,req,specs);
  assert.equal(conflict.state,'CONFLICT');assert.equal(conflict.value,null);assert.equal(conflict.candidates.length,2);
  req.bindings[1].unit='s';await assert.rejects(resolveLocalScalars(root,req,specs),/incompatible unit/);
  req.bindings.pop();req.bindings[0].pointer='/measurements/absent';
  await assert.rejects(resolveLocalScalars(root,req,specs),/missing value/);
  req.bindings[0].pointer='/measurements/a~1b';
  await writeFile(path.join(root,'values.json'),content+'\n');
  await assert.rejects(resolveLocalScalars(root,req,specs),/source changed/);
  await symlink('/etc/hosts',path.join(root,'foreign.json'));
  req.sources[0].file='foreign.json';await assert.rejects(resolveLocalScalars(root,req,specs),/escapes project/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('one-line television and computer goals choose appropriate details',()=>{
 const tv=planParameterDiscovery({profile:'television',goal:'电视'});
 const cpu=planParameterDiscovery({profile:'computer',goal:'打开侧盖',inspectInternals:true});
 const background=planParameterDiscovery({profile:'computer',goal:'远处摆设'});
 assert.deepEqual(tv.tasks.find(x=>x.id==='tv.panel.active-size').depends,['tv.panel.diagonal','tv.panel.aspect']);
 assert.ok(tv.tasks.some(x=>x.id==='tv.panel.subpixel'));assert.ok(cpu.tasks.some(x=>x.id==='pc.cable.endpoints'));
 assert.ok(!background.tasks.some(x=>x.id==='pc.board.components'));
 assert.ok([...tv.tasks,...cpu.tasks].every(x=>x.source===null&&x.value===null));
});

