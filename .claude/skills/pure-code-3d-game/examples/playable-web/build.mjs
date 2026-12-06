import {mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const chosen=process.argv[2];
if(!['dist','dist-repeat'].includes(chosen))throw Error('usage: node build.mjs dist|dist-repeat');
await mkdir(path.join(root,chosen));
for(const f of ['index.html','main.js','icon.css'])await copyFile(path.join(root,'src',f),path.join(root,chosen,f));

