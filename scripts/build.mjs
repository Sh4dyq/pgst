import {readMenuPreset} from './menu-preset.mjs';
import {mkdir,writeFile,cp,rm,readdir,readFile,lstat,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {readConfig} from './check-config.mjs';
await readConfig();
const root=new URL('../',import.meta.url),out=new URL('dist/',root);
const rootPath=resolve(fileURLToPath(root)),outPath=resolve(fileURLToPath(out));
if(dirname(outPath)!==rootPath)throw Error('Build output must stay inside the project.');
const existing=await lstat(out).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
if(existing&&(existing.isSymbolicLink()||!existing.isDirectory()||dirname(await realpath(out))!==await realpath(root)))throw Error('Refusing to overwrite an unexpected dist path.');
// dist is exclusively generated output. Drop the obsolete Worker/local deployment.
await rm(outPath,{recursive:true,force:true});
await mkdir(out,{recursive:true});
await cp(new URL('web/',root),out,{recursive:true});
for(const name of (await readdir(out)).filter(n=>n.endsWith('.html'))){
 const entry=new URL(name,out), html=await readFile(entry,'utf8');
 const rev=new Map();
 for(const [,asset] of html.matchAll(/(?:src|href)="(\.\/[^"?#]+\.(?:css|js))(?:\?[^"#]*)?"/g)){
  if(!rev.has(asset))rev.set(asset,createHash('sha256').update(await readFile(new URL(asset,entry))).digest('hex').slice(0,12));
 }
 await writeFile(entry,html.replace(/((?:src|href)=")(\.\/[^"?#]+\.(?:css|js))(?:\?[^"#]*)?"/g,(_,head,asset)=>head+asset+'?v='+rev.get(asset)+'"'));
}

await writeFile(new URL('menu.json',out),JSON.stringify({version:'catalog-0',categories:[],ingredients:[],drinks:[]}));
await writeFile(new URL('.nojekyll',out),'');
const menu=await readMenuPreset();
console.log(`GitHub Pages build: ${menu.drinks.filter(d=>!d.archived).length} recipes saved as an importable host preset; public static catalog starts empty.`);
