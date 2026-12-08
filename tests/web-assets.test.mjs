import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {relative,isAbsolute} from 'node:path';
const web=new URL('../web/',import.meta.url);
test('all local HTML and CSS assets resolve in the published site',()=>{
 const bad=[];
 function walk(d){
  for(const entry of readdirSync(d,{withFileTypes:true})){
   const f=new URL(entry.name+(entry.isDirectory()?'/':''),d);
   if(entry.isDirectory()){walk(f);continue;}
   const ext=entry.name.split('.').at(-1);if(ext!=='html'&&ext!=='css')continue;
   const source=readFileSync(f,'utf8'), refs=ext==='html'?source.matchAll(/(?:src|href)="([^"]+)"/g):source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g);
   for(const [,ref] of refs){
    if(/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(ref))continue;
    const target=new URL(ref,f),rel=relative(fileURLToPath(web),fileURLToPath(target));
    if(rel.startsWith('..')||isAbsolute(rel)||!existsSync(target))bad.push(entry.name+': '+ref);
   }
  }
 }
 walk(web);assert.deepEqual(bad,[]);
});

test('the chosen portrait is a single static 2172x724 image',()=>{
 const script=readFileSync(new URL('../web/tavern/tavern.js',import.meta.url),'utf8');
 const style=readFileSync(new URL('../web/tavern/tavern.css',import.meta.url),'utf8');
 assert.match(script,/famm-home-v19\.png/);
 assert.match(style,/famm-home-v19\.png/);
 const png=readFileSync(new URL('../web/tavern/famm-home-v19.png',import.meta.url));
 assert.equal(png.toString('ascii',12,16),'IHDR');
 assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[2172,724]);
});
