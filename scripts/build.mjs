import {readFile,mkdir,writeFile,cp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {readConfig} from './check-config.mjs';
await readConfig();
const root=new URL('../',import.meta.url),out=new URL('dist/',root);
const rootPath=resolve(fileURLToPath(root)),outPath=resolve(fileURLToPath(out));
if(dirname(outPath)!==rootPath)throw Error('Build output must stay inside the project.');
// dist is exclusively generated output. Drop the obsolete Worker/local deployment.
await rm(outPath,{recursive:true,force:true});
await mkdir(out,{recursive:true});
await cp(new URL('web/',root),out,{recursive:true});
await cp(new URL('lib/menu.json',root),new URL('menu.json',out));
await writeFile(new URL('.nojekyll',out),'');
const menu=JSON.parse(await readFile(new URL('menu.json',out),'utf8'));
console.log(`GitHub Pages build: ${menu.drinks.length} recipes, static assets in dist/.`);
