import test from 'node:test';
import assert from 'node:assert/strict';
import {readMenuPreset} from '../scripts/menu-preset.mjs';
import {initialState,cocktailStrength,recipeForServing} from '../lib/engine-v2.ts';
test('raspberry recipes retain measured volumes, bottle ABV, and syrup constraints',async()=>{
 const m=await readMenuPreset(),s=initialState(m);
 const recipes=m.drinks.filter(d=>d.id.startsWith('raspberry-'));
 assert.equal(recipes.length,5);
 for(const d of recipes){
  const parts=recipeForServing(m,d.id,d.preferredServing);
  const liquid=parts.filter(p=>(p.unit||m.ingredients.find(i=>i.id===p.id).unit)==='мл');
  assert.equal(liquid.reduce((n,p)=>n+p.amount,0),d.volume,d.name);
  assert(liquid.every(p=>p.amount>=5&&p.amount%5===0),d.name);
  const pure=parts.reduce((n,p)=>n+p.amount*(m.ingredients.find(i=>i.id===p.id).abv||0)/100,0);
  assert.equal(cocktailStrength(s,m,d.id),Math.round(pure/d.volume*1000)/10,d.name);
  assert(!d.energy,d.name);
  assert(!parts.some(p=>['i20','i25'].includes(p.id)),d.name);
 }
 for(const d of m.drinks.filter(d=>!d.archived)){
  assert.equal(d.estimatedAbv,cocktailStrength(s,m,d.id),d.name);
  assert(!d.method.includes('Газированную')||d.parts.some(p=>p.amount>0&&['i4','i16','i21','i23','i36','i37','i38',...Array.from({length:10},(_,i)=>'i'+(26+i))].includes(p.id)),d.name);
 }
});
