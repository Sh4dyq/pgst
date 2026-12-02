import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as E from '../lib/engine-v2.ts';
const menu=JSON.parse(readFileSync(new URL('../lib/menu.json',import.meta.url),'utf8'));
const apply=(s,a,extra={})=>E.act(s,menu,a,{actor:'host',admin:true,id:crypto.randomUUID(),now:new Date().toISOString(),...extra});
const order=(s,id='1')=>apply(s,{type:'enqueue',drinkId:id});
test('new recipes: correct ABV, assigned glass, independent strength and pacing',()=>{
 const s=E.initialState(menu);
 for(const d of menu.drinks){assert.deepEqual(E.allowedServings(d),[d.preferredServing]);assert.equal(E.cocktailStrength(s,menu,d.id),d.estimatedAbv);assert.equal(E.plannedTurns(s,menu,{drinkId:d.id}),d.recommendedTurns);assert.equal(d.parts.filter(p=>menu.ingredients.find(i=>i.id===p.id).unit==='мл').reduce((n,p)=>n+p.amount,0),d.volume);assert.equal(d.energy,d.parts.some(p=>menu.ingredients.find(i=>i.id===p.id).group==='Энергетики'));}
 assert.throws(()=>E.parseVariant(menu,'5@low'),/снят/);assert.throws(()=>E.parseVariant(menu,'1@goblet'));
 assert.equal(E.plannedTurns(s,menu,{drinkId:'37'}),1);assert.equal(E.plannedTurns(s,menu,{drinkId:'61'}),3);
});
test('started drink spans turns; priority donation waits without interrupting it',()=>{
 let s=order(E.initialState(menu),'61');const first=s.queue[0].id;s=order(s,'1');s=apply(s,{type:'startOrder',orderId:first});
 s=apply(s,{type:'donate',drinkId:'2',amount:300});assert.equal(s.active.id,first);assert.equal(s.queue[0].drinkId,'2');
 assert.throws(()=>apply(s,{type:'startOrder',orderId:s.queue[0].id}),/заверши/);
 s=apply(s,{type:'advanceTurn',orderId:first,expectedTurn:0});assert.equal(s.active.turnsDone,1);assert.equal(E.sessionSummary(s,menu).portions,1/3);
 s=apply(s,{type:'stockAvailability',ingredientId:'i1',available:false});
 s=apply(s,{type:'advanceTurn',orderId:first,expectedTurn:1});s=apply(s,{type:'advanceTurn',orderId:first,expectedTurn:2});assert.equal(s.active,null);assert.equal(E.sessionSummary(s,menu).portions,1);assert.equal(s.queue[0].drinkId,'2');
 s=apply(s,{type:'startOrder',orderId:s.queue[0].id});assert.equal(s.active.drinkId,'2');
});
test('double click, retries, turn undo and interruption preserve counts',()=>{
 let s=order(E.initialState(menu));const id=s.queue[0].id;s=apply(s,{type:'startOrder',orderId:id});
 const requestId=crypto.randomUUID(),a={type:'advanceTurn',orderId:id,expectedTurn:0};s=apply(s,a,{id:requestId});assert.strictEqual(apply(s,a,{id:requestId}),s);assert.throws(()=>apply(s,a),/Прогресс/);
 const entryId=s.history.at(-1).id;s=apply(s,{type:'undo',entryId});assert.equal(s.active.turnsDone,0);assert.equal(E.sessionSummary(s,menu).portions,0);
 s=apply(s,a);s=apply(s,{type:'cancelActive',orderId:id});assert.equal(s.active,null);assert.equal(E.sessionSummary(s,menu).portions,.5);
});
test('turn configuration changes waiting orders; active plans and shots stay fixed',()=>{
 let s=order(E.initialState(menu),'61');s=apply(s,{type:'turnRule',drinkId:'61',turns:4});assert.equal(E.plannedTurns(s,menu,s.queue[0]),4);
 const id=s.queue[0].id;s=apply(s,{type:'startOrder',orderId:id});s=apply(s,{type:'turnRule',drinkId:'61',turns:2});assert.equal(s.active.turnsTotal,4);
 assert.throws(()=>apply(s,{type:'turnRule',drinkId:'37',turns:2}),/один ход/);assert.throws(()=>apply(s,{type:'pacing',referenceAlcoholMl:0}));assert.throws(()=>apply(s,{type:'advanceTurn',orderId:id,expectedTurn:0},{admin:false}));
});
test('legacy recipes and removed IDs survive migration without entering new choices',()=>{
 let s=E.initialState(menu);delete s.menuVersion;delete s.pacing;s.history=[{id:'old',drinkId:'5',quantity:1,source:'manual',created:'old',serving:'low'}];s.queue=[{id:'paid',drinkId:'1',source:'donation',created:'old',serving:'goblet'}];s.votes={a:'5@low',b:'1@goblet',c:'1@highball'};
 s=E.normalizeState(s,menu);assert.equal(s.history[0].recipeSnapshot.volume,140);assert.equal(s.queue[0].recipeSnapshot.volume,100);assert.equal(s.queue[0].recipeSnapshot.parts.find(p=>p.id==='i2').amount,5.6);assert.equal(E.sessionSummary(s,menu).portions,1);assert.deepEqual(s.votes,{c:'1@highball'});
 s=apply(s,{type:'startOrder',orderId:'paid'});assert.equal(s.active.serving,'goblet');assert.ok(s.active.recipeSnapshot);assert.ok(!E.availableVariants(s,menu).some(v=>v.drinkId==='5'));
});

test('all active cocktails include a real non-alcoholic ingredient; new combinations are unique',()=>{const signatures=new Set();for(const d of menu.drinks){assert.ok(d.parts.some(p=>p.amount>0&&p.id!=='i5'&&menu.ingredients.find(i=>i.id===p.id).group!=='Алкоголь'),d.name);const signature=d.parts.filter(p=>p.amount>0).map(p=>p.id).sort().join(',');assert.ok(!signatures.has(signature),'Duplicate ingredient combination: '+d.name);signatures.add(signature);}assert.equal(menu.drinks.filter(d=>d.preferredServing==='goblet').length,12);assert.equal(menu.drinks.filter(d=>d.parts.some(p=>['i21','i23'].includes(p.id))).length,15);});

test('expanded shots include six distinct medium recipes and all alcohol types',()=>{const newShots=menu.drinks.filter(d=>Number(d.id)>=78&&Number(d.id)<=83);assert.equal(newShots.length,6);for(const d of newShots){assert.equal(d.volume,30);assert.ok(d.estimatedAbv>=8&&d.estimatedAbv<15);assert.equal(E.strengthGroup(d.estimatedAbv),'medium');assert.equal(E.plannedTurns(E.initialState(menu),menu,{drinkId:d.id}),1);assert.ok(d.parts.length<=4);}for(const i of menu.ingredients.filter(i=>i.group==='Алкоголь'))assert.ok(newShots.some(d=>d.parts.some(p=>p.id===i.id)),i.name);assert.equal(menu.drinks.filter(d=>d.preferredServing==='shot').length,16);});
