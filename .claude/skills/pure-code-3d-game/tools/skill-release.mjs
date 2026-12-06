import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('..',import.meta.url));
const pointer=JSON.parse(readFileSync(path.join(root,'CURRENT.json'),'utf8'));
const mode=process.argv[2];
const allowed=new Set(['CURRENT.json','MANIFEST.json','bundle.json']);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const discover=(abs,rel='')=>readdirSync(abs,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0).flatMap(e=>{
 const next=rel+e.name;
 if(e.name.startsWith('.')||(!rel&&allowed.has(e.name)))return [];
 if(e.isDirectory())return discover(path.join(abs,e.name),next+'/');
 if(!e.isFile())throw Error('unexpected source type: '+next);
 return [next];
});
const version=pointer.active_version;
if(!/^\d+\.\d+\.\d+$/.test(version)||!pointer.release_input||!pointer.release_date)throw Error('missing release input');
const files={}, records={};
for(const rel of discover(root)){
 const bytes=readFileSync(path.join(root,rel));
 const text=bytes.toString('utf8');
 if(!Buffer.from(text).equals(bytes))throw Error('bundle expects UTF-8: '+rel);
 files[rel]=text;records['skills/pure-code-3d-game/'+rel]={rel,sha256:sha(bytes),bytes:bytes.length};
}
const prefix='skills/pure-code-3d-game/versions/v'+version+'/';
const pretty=x=>JSON.stringify(x,null,2)+'\n';
const bundle=pretty({name:pointer.skill,version,created_at_cst:pointer.release_date,source_archived:pointer.release_input,file_count:Object.keys(files).length,files,validation:pointer.validation});
const digest=sha(bundle);
const current={...pointer,active_manifest_key:prefix+'MANIFEST.json',single_get_bundle_key:prefix+'bundle.json',
 bundle_sha256:digest,immutable_version_prefix:prefix,module_index_key:prefix+'MODULES.json'};
const manifest=pretty({name:pointer.skill,version,generated_at_cst:pointer.release_date,single_get_bundle_key:current.single_get_bundle_key,
 module_index_key:current.module_index_key,bundle_sha256:digest,source_archive_prefix:pointer.release_input,file_count:Object.keys(files).length,files:records,validation:pointer.validation});
if(!['build','verify'].includes(mode))throw Error('usage: node tools/skill-release.mjs build|verify');
for(const [name,text] of Object.entries({'bundle.json':bundle,'MANIFEST.json':manifest,'CURRENT.json':pretty(current)})){
 const target=path.join(root,name);
 if(mode==='build')writeFileSync(target,text);
 else if(readFileSync(target,'utf8')!==text)throw Error('release file mismatch: '+name);
}
console.log(JSON.stringify({version,files:Object.keys(files).length,bundleSha256:digest,mode}));

