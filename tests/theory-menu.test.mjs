import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readMenuPreset} from '../scripts/menu-preset.mjs';
import {initialState,cocktailStrength,pureAlcohol,plannedTurns,turnMinimumOk,missing,normalizeState,recipeForServing} from '../lib/engine-v2.ts';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('every active position has a review and the card respects serving, mixer, syrup, and bottle rules',async()=>{
 const m=await readMenuPreset(),s=initialState(m),active=m.drinks.filter(d=>!d.archived),known=new Map(m.ingredients.map(i=>[i.id,i]));
 assert.equal(digest(active.map(d=>d.id).sort()),'07a40ff9150bf3125e7314175198482e808048be80274a8baa40e935675a3842');
 for(const d of active){
  assert(d.theoryAudit?.leading&&d.theoryAudit?.contrast&&d.theoryAudit?.rationale,d.name);
  assert.equal(d.theoryAudit.tastingValidated,false);
  assert.deepEqual(d.allowedServings,[d.preferredServing]);
  const liquid=recipeForServing(m,d.id,d.preferredServing).filter(p=>(p.unit||known.get(p.id).unit)==='мл'&&p.amount>0);
  assert(liquid.length>=3,d.name);
  assert(liquid.every(p=>p.amount>=5&&p.amount%5===0),d.name);
  assert.equal(liquid.reduce((n,p)=>n+p.amount,0),m.servingSpecs[d.preferredServing].liquidMl,d.name);
  assert(liquid.some(p=>['Основы','Энергетики'].includes(known.get(p.id).group)),d.name);
  assert(!liquid.some(p=>p.id==='i6'),d.name);
  const syrups=liquid.filter(p=>known.get(p.id).group==='Сиропы');
  assert.equal(d.theoryAudit.syrupReview.length,syrups.length,d.name);
  assert(syrups.reduce((n,p)=>n+p.amount,0)<=m.editorialPolicy.syrupBudgetMl[d.preferredServing],d.name);
  for(const p of syrups.filter(p=>['i20','i25'].includes(p.id))){assert.equal(p.amount,5,d.name);assert.equal(d.preferredServing,'highball',d.name);assert(syrups.some(p=>!['i20','i25'].includes(p.id)),d.name);}
  assert.equal(cocktailStrength(s,m,d.id),d.estimatedAbv,d.name);
  assert(Math.abs(pureAlcohol(s,m,d.id)-d.pureAlcoholMl)<1e-8,d.name);
  assert.equal(plannedTurns({...s,pacing:{...s.pacing,referenceAlcoholMl:8}},m,{drinkId:d.id}),d.recommendedTurns,d.name);
  assert(turnMinimumOk(s,m,{drinkId:d.id}),d.name);
  if(d.preferredServing==='highball')assert(d.estimatedAbv<15,d.name);
 }
 for(const i of m.ingredients.filter(i=>i.group==='Энергетики'))assert.equal(active.filter(d=>d.parts.some(p=>p.id===i.id&&p.amount>0)).length,2,i.name);
});

test('old IDs, archived records, candy amounts and waiting recipe snapshots survive the theory revision',async()=>{
 const m=await readMenuPreset(),old={...m,...m.previousMenus['pandemonium-menu-15-raspberry'],version:'pandemonium-menu-15-raspberry'};
 for(const d of old.drinks){
  const updated=m.drinks.find(x=>x.id===d.id);assert(updated,d.id);
  if(d.archived)assert.deepEqual(updated,d);
  assert.deepEqual(updated.parts.filter(p=>p.id.startsWith('c')),d.parts.filter(p=>p.id.startsWith('c')),d.name);
 }
 assert.equal(digest(m.retired),'dfbed806e7e298b9c53da16278214097a03ee4934d5992da76f263f89d76bc8c');
 let s=initialState(old);s.queue=[{id:'waiting',drinkId:'8',serving:'highball',source:'vote',created:'before'}];
 s=normalizeState(s,m);
 const expected=structuredClone(old.drinks.find(d=>d.id==='8'));
 expected.parts=expected.parts.map(p=>({...p,unit:p.unit||old.ingredients.find(i=>i.id===p.id).unit}));
 assert.deepEqual(s.queue[0].recipeSnapshot,expected);
 assert.notDeepEqual(s.queue[0].recipeSnapshot.parts,m.drinks.find(d=>d.id==='8').parts);
});

test('coconut uses 37.5% and leading fruit syrups are not left at a universal 5 ml',async()=>{
 const m=await readMenuPreset(),s=initialState(m);
 assert.equal(s.alcoholStrengths.i40,37.5);assert.equal(s.alcoholStrengths.i39,21);
 const shot=m.drinks.find(d=>d.id==='coconut-familiar');
 assert.equal(cocktailStrength(s,m,shot.id),18.8);
 assert.equal(missing(s,m,shot.id).length,0);s.stocks.i40.available=false;
 assert(missing(s,m,shot.id).length>0);
 for(const [id,syrup,ml] of [['8','i14',15],['31','i24',15],['45','i3',10],['49','i3',10],['pgst-jade-temptation','i24',15],['coconut-jade','i24',10]])assert.equal(m.drinks.find(d=>d.id===id).parts.find(p=>p.id===syrup).amount,ml,id);
 for(const [id,syrup] of [['raspberry-garnet','i15'],['pgst-velvet-deal','i11']])assert(!m.drinks.find(d=>d.id===id).parts.some(p=>p.id===syrup),id);
});
