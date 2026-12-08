import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readMenuPreset,readFlavorRules,classifyFlavors} from '../scripts/menu-preset.mjs';
const raw=JSON.parse(readFileSync(new URL('../lib/menu.json',import.meta.url),'utf8'));
test('energy category is redistributed by flavor without losing recipes or recipe metadata',async()=>{
 const rules=await readFlavorRules(),menu=classifyFlavors(raw,rules);
 assert.equal(menu.categories.length,7);assert.equal(menu.drinks.length,87);
 assert.equal(menu.drinks.filter(d=>d.category===rules.removed).length,0);
 assert.equal(menu.drinks.filter(d=>d.energy).length,20);
 assert.deepEqual(menu.categories.map(c=>menu.drinks.filter(d=>d.category===c).length),[13,12,13,17,10,13,9]);
 const source=new Map(raw.drinks.map(d=>[d.id,d]));
 for(const d of menu.drinks)assert.deepEqual({...d,category:source.get(d.id).category},source.get(d.id));
 for(const key of ['ingredients','retired','previousMenus','legacy','servingSpecs','stockPlanning'])assert.deepEqual(menu[key],raw[key]);
 assert.deepEqual(classifyFlavors(menu,rules),menu);
});

test('audited preset retains stable recipe IDs and candy while adding raspberry drinks',async()=>{
 const menu=await readMenuPreset(),rules=await readFlavorRules();
 const active=menu.drinks.filter(d=>!d.archived);
 assert.equal(menu.categories.length,7);
 assert.equal(active.length,103);
 assert.equal(menu.drinks.filter(d=>d.archived).length,1);
 assert.equal(active.filter(d=>d.category===rules.removed).length,0);
 assert.equal(active.filter(d=>d.energy).length,20);
 const lookup=new Map(menu.drinks.map(d=>[d.id,d]));
 for(const old of raw.drinks){
  assert(lookup.has(old.id),old.name);
  assert.deepEqual(lookup.get(old.id).parts.filter(p=>/^c[1-5]$/.test(p.id)),old.parts.filter(p=>/^c[1-5]$/.test(p.id)),old.name);
 }
 const liquid=new Set(menu.ingredients.filter(i=>i.unit==='\u043c\u043b').map(i=>i.id));
 const mean=active.reduce((a,d)=>a+d.parts.reduce((n,p)=>n+(menu.bottleAbv[p.id]||0)*p.amount/d.volume,0),0)/active.length;
 assert(mean>=9&&mean<10);
 for(const d of active){
  const doses=d.parts.filter(p=>liquid.has(p.id));
  assert.equal(doses.reduce((a,p)=>a+p.amount,0),d.volume,d.name);
  assert(doses.every(p=>p.amount%5===0),d.name);
 }
 assert.equal(active.filter(d=>d.parts.some(p=>p.id==='i23'&&p.amount>0)).length,17);
 const raspberry=menu.ingredients.find(i=>i.name==='малиновая настойка');
 assert.equal(raspberry.abv,21);
 assert.equal(active.filter(d=>d.parts.some(p=>p.id===raspberry.id)).length,7);
});
