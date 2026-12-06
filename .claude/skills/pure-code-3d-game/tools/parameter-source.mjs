import {readFile,realpath,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const conversions = new Map([['mm:m',1e-3],['cm:m',1e-2],['in:m',.0254],['deg:rad',Math.PI/180],['ms:s',.001]]);
const clean = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
function fail(message) { throw new Error(message); }

export async function resolveLocalScalars(root, request, specs) {
  const base=await realpath(root);
  if(request?.schema!=='gamekit-local-parameters-v1'||!Array.isArray(request.sources)||request.sources.length>32)fail('invalid parameter request');
  const sources=new Map(), observations=new Map();
  for(const source of request.sources){
    if(!source||!clean.test(source.id)||sources.has(source.id)||typeof source.file!=='string'||!source.file.endsWith('.json')||
       path.isAbsolute(source.file)||source.file.includes('\\')||source.file.split('/').some(s=>!s||s==='.'||s==='..')||
       !/^[0-9a-f]{64}$/.test(source.sha256)||!['project-design','authorized-original','runtime-measured'].includes(source.role))
      fail('invalid or duplicate source declaration');
    const target=await realpath(path.resolve(base,source.file));
    const rel=path.relative(base,target);
    if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))fail('source escapes project root');
    const st=await stat(target);
    if(!st.isFile()||st.size>1048576)fail('source must be a JSON file at most 1 MiB');
    const bytes=await readFile(target);
    if(bytes.length>1048576||sha(bytes)!==source.sha256)fail('source changed: '+source.id);
    sources.set(source.id,{source,document:JSON.parse(bytes.toString('utf8'))});
  }
  if(!Array.isArray(request.bindings)||request.bindings.length>512)fail('invalid bindings');
  for(const bind of request.bindings){
    const spec=specs.get(bind?.id), entry=sources.get(bind?.source);
    if(!spec||!entry||typeof bind.pointer!=='string'||!bind.pointer.startsWith('/')||
       bind.pointer.length>512||/~(?![01])/.test(bind.pointer)||typeof bind.unit!=='string')fail('invalid binding: '+bind?.id);
    let v=entry.document;
    for(const p of bind.pointer.slice(1).split('/').map(s=>s.replaceAll('~1','/').replaceAll('~0','~'))){
      if(v===null||typeof v!=='object'||!Object.hasOwn(v,p))fail('missing value: '+bind.id+' @ '+bind.pointer);
      v=v[p];
    }
    const factor=bind.unit===spec.unit?1:conversions.get(bind.unit+':'+spec.unit);
    if(typeof v!=='number'||!Number.isFinite(v)||factor===undefined)fail('non-scalar or incompatible unit: '+bind.id);
    const normalized=v*factor;
    if(!Number.isFinite(normalized)||normalized<spec.min||normalized>spec.max)fail('out of bounds: '+bind.id);
    const trace={sourceId:entry.source.id,file:entry.source.file,sha256:entry.source.sha256,role:entry.source.role,pointer:bind.pointer,inputValue:v,inputUnit:bind.unit};
    const list=observations.get(bind.id)??[];
    list.push({value:normalized,trace});
    observations.set(bind.id,list);
  }
  return [...specs].map(([id,spec])=>{
    const list=observations.get(id)??[];
    const value=list[0]?.value??null;
    const conflict=list.some(x=>Math.abs(x.value-value)>1e-12*Math.max(1,Math.abs(value),Math.abs(x.value)));
    return {id,unit:spec.unit,bounds:[spec.min,spec.max],state:conflict?'CONFLICT':list.length?'RESOLVED':'MISSING',
      value:conflict?null:value,candidates:list.map(x=>({normalized:x.value,...x.trace}))};
  });
}

