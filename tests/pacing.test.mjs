import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as E from '../lib/engine-v2.ts';
const menu=JSON.parse(readFileSync(new URL('../lib/menu.json',import.meta.url),'utf8'));
const apply=(s,a,extra={})=>E.act(s,menu,a,{actor:'host',admin:true,id:crypto.randomUUID(),now:new Date().toISOString(),...extra});
const order=(s,id='1')=>apply(s,{type:'enqueue',drinkId:id});
test('new recipes: correct ABV, assigned glass, independent strength and pacing',()=>{
 const s=E.initialState(menu);s.pacing.referenceAlcoholMl=8;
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
 let s=order(E.initialState(menu),'4');const id=s.queue[0].id;s=apply(s,{type:'startOrder',orderId:id});
 const requestId=crypto.randomUUID(),a={type:'advanceTurn',orderId:id,expectedTurn:0};s=apply(s,a,{id:requestId});assert.strictEqual(apply(s,a,{id:requestId}),s);assert.throws(()=>apply(s,a),/Прогресс/);
 const entryId=s.history.at(-1).id;s=apply(s,{type:'undo',entryId});assert.equal(s.active.turnsDone,0);assert.equal(E.sessionSummary(s,menu).portions,0);
 s=apply(s,a);s=apply(s,{type:'cancelActive',orderId:id});assert.equal(s.active,null);assert.equal(E.sessionSummary(s,menu).portions,1/3);
});
test('turn configuration changes waiting orders and shots without rewriting active plans',()=>{
 let s=order(E.initialState(menu),'61');s=apply(s,{type:'turnRule',drinkId:'61',turns:3});assert.equal(E.plannedTurns(s,menu,s.queue[0]),3);
 const id=s.queue[0].id;s=apply(s,{type:'startOrder',orderId:id});s=apply(s,{type:'turnRule',drinkId:'61',turns:2});assert.equal(s.active.turnsTotal,3);
 s=apply(s,{type:'turnRule',drinkId:'37',turns:2});assert.equal(E.plannedTurns(s,menu,{drinkId:'37'}),2);assert.throws(()=>apply(s,{type:'pacing',referenceAlcoholMl:0}));assert.throws(()=>apply(s,{type:'advanceTurn',orderId:id,expectedTurn:0},{admin:false}));
});
test('legacy recipes and removed IDs survive migration without entering new choices',()=>{
 let s=E.initialState(menu);delete s.menuVersion;delete s.pacing;s.history=[{id:'old',drinkId:'5',quantity:1,source:'manual',created:'old',serving:'low'}];s.queue=[{id:'paid',drinkId:'1',source:'donation',created:'old',serving:'goblet'}];s.votes={a:'5@low',b:'1@goblet',c:'1@highball'};
 s=E.normalizeState(s,menu);assert.equal(s.history[0].recipeSnapshot.volume,140);assert.equal(s.queue[0].recipeSnapshot.volume,100);assert.equal(s.queue[0].recipeSnapshot.parts.find(p=>p.id==='i2').amount,5.6);assert.equal(E.sessionSummary(s,menu).portions,1);assert.deepEqual(s.votes,{c:'1@highball'});
 s=apply(s,{type:'startOrder',orderId:'paid'});assert.equal(s.active.serving,'goblet');assert.ok(s.active.recipeSnapshot);assert.ok(!E.availableVariants(s,menu).some(v=>v.drinkId==='5'));
});

test('all cocktails have alcohol, a non-alcoholic flavour component and unique ingredient combinations',()=>{
 const signatures=new Set();for(const d of menu.drinks){
  assert.ok(d.parts.some(p=>p.amount>0&&menu.ingredients.find(i=>i.id===p.id).group==='Алкоголь'),d.name);
  assert.ok(d.parts.some(p=>p.amount>0&&['Основы','Энергетики','Сиропы'].includes(menu.ingredients.find(i=>i.id===p.id).group)),d.name);
  const signature=d.parts.filter(p=>p.amount>0).map(p=>p.id).sort().join(',');assert.ok(!signatures.has(signature),'Duplicate: '+d.name);signatures.add(signature);
 }
});

test('shots are mixed drinks distributed across flavours and strengths',()=>{
 const shots=menu.drinks.filter(d=>d.preferredServing==='shot');assert.ok(shots.length>=6);
 assert.ok(!menu.categories.some(c=>/Шот/i.test(c)));assert.ok(new Set(shots.map(d=>d.category)).size>=4);
 assert.ok(shots.some(d=>d.estimatedAbv>=8&&d.estimatedAbv<15));assert.ok(shots.some(d=>d.estimatedAbv>=15));
 for(const d of shots){assert.equal(d.volume,40);assert.equal(E.plannedTurns(E.initialState(menu),menu,{drinkId:d.id}),1);}
 for(const i of menu.ingredients.filter(i=>i.group==='Алкоголь'))assert.ok(shots.some(d=>d.parts.some(p=>p.id===i.id)),i.name);
});

test('each energy flavour has two distinct alcoholic recipes and fits the smallest can',()=>{
 for(const i of menu.ingredients.filter(i=>i.group==='Энергетики')){
  const ds=menu.drinks.filter(d=>d.parts.some(p=>p.id===i.id));assert.equal(ds.length,2,i.name);
  const bases=ds.map(d=>d.parts.filter(p=>menu.ingredients.find(i=>i.id===p.id).group==='Алкоголь').map(p=>p.id).sort().join(','));assert.notEqual(bases[0],bases[1],i.name);
  assert.ok(ds.reduce((n,d)=>n+d.parts.find(p=>p.id===i.id).amount,0)<=450,i.name);
 }
});

test('scarce bases, restrained syrups and all forms are represented without fresh juice',()=>{
 for(const d of menu.drinks){assert.ok(!d.parts.some(p=>p.id==='i6'),d.name);
  for(const id of ['i20','i25']){const part=d.parts.find(p=>p.id===id);if(part){assert.equal(part.amount,5,d.name);assert.equal(d.preferredServing,'highball',d.name);assert.ok(d.parts.some(p=>p.id!==id&&menu.ingredients.find(i=>i.id===p.id).group==='Сиропы'),d.name);}}
  assert.ok(d.volume<=d.glassCapacityMl);if(d.preferredServing!=='shot')assert.ok(d.glassCapacityMl-d.volume>=menu.servingSpecs[d.preferredServing].headroomMl,d.name);
 }
 for(const i of menu.ingredients.filter(i=>['Основы','Сиропы'].includes(i.group)))assert.ok(menu.drinks.filter(d=>d.parts.some(p=>p.id===i.id)).length>=(['i20','i25'].includes(i.id)?1:2),i.name);
 assert.ok(menu.drinks.filter(d=>d.parts.some(p=>['i21','i23'].includes(p.id))).length>=12);
 const before=menu.previousMenus['pandemonium-menu-8'];const previousActive=before.drinks.filter(d=>before.activeDrinkIds.includes(d.id));const am=ds=>ds.reduce((n,d)=>n+(d.parts.find(p=>p.id==='i12')?.amount||0),0);assert.ok(am(menu.drinks)<am(previousActive));
 for(const [id,stock]of Object.entries(menu.stockPlanning.amountsMl))assert.ok(menu.drinks.reduce((n,d)=>n+(d.parts.find(p=>p.id===id)?.amount||0),0)<=stock,id);
 for(const form of ['low','highball','goblet','shot'])assert.ok(menu.drinks.filter(d=>d.preferredServing===form).length>=4,form);
});

test('edition 8 queue, active drink, donations and history preserve original recipes',()=>{
 const previous=menu.previousMenus['pandemonium-menu-8'],before=previous.drinks.find(d=>d.id==='1');
 assert.equal(before.parts.find(p=>p.id==='i1').amount,47.5);
 let state=E.initialState(menu);state.menuVersion='pandemonium-menu-8';
 state.queue=[{id:'q',drinkId:'1',serving:'highball',source:'donation',created:'old'}];
 state.history=[{id:'h',drinkId:'1',serving:'highball',quantity:1,source:'manual',created:'old'}];
 state.donations=[{...state.queue[0],id:'d'}];state.active={...state.queue[0],id:'a',turnsTotal:2,turnsDone:1};
 const migrated=E.normalizeState(state,menu);
 for(const e of [...migrated.queue,...migrated.history,...migrated.donations,migrated.active]){assert.equal(e.recipeSnapshot.volume,250);assert.equal(e.recipeSnapshot.parts.find(p=>p.id==='i1').amount,47.5);}
 assert.equal(migrated.active.turnsDone,1);assert.equal(E.cocktailStrength(migrated,menu,'1',migrated.active.recipeSnapshot),7.6);
 const again=E.normalizeState(migrated,menu);assert.deepEqual(again.history,migrated.history);
});

test('all recipes belong to a visible category and fit the actual vessels with ice',()=>{
 const sizes={highball:350,low:280,goblet:150,shot:50};
 for(const d of menu.drinks){
  assert.ok(menu.categories.includes(d.category),d.name);assert.ok(/^#[a-f\d]{6}$/i.test(d.color),d.name);
  const spec=menu.servingSpecs[d.preferredServing];assert.equal(d.glassCapacityMl,sizes[d.preferredServing]);
  assert.equal(d.volume,spec.liquidMl);
  assert.ok(d.volume+spec.iceGrams[1]/.917+spec.headroomMl<=spec.capacityMl,d.name);
  if(d.preferredServing==='highball')assert.ok(d.estimatedAbv<15,d.name);
 }
 assert.equal(menu.servingSpecs.shot.liquidMl,40);assert.deepEqual(menu.servingSpecs.shot.capacityRangeMl,[50,60]);
 for(const form of ['highball','low','goblet','shot'])assert.ok(menu.drinks.filter(d=>d.preferredServing===form).length>=12,form);
 assert.ok(menu.drinks.filter(d=>d.preferredServing==='shot').length>16);
 assert.ok(menu.drinks.filter(d=>d.estimatedAbv>=15).length>10);
});

test('edition 9 migration preserves queued volume and ingredients after later recipe changes',()=>{
 const previous=menu.previousMenus['pandemonium-menu-9'].drinks.find(d=>d.id==='35');
 assert.equal(previous.preferredServing,'highball');assert.equal(menu.drinks.find(d=>d.id==='35').volume,250);
 let state=E.initialState(menu);state.menuVersion='pandemonium-menu-9';
 state.queue=[{id:'paid-v9',drinkId:'35',serving:'highball',source:'donation',created:'old'}];
 state=E.normalizeState(state,menu);
 assert.equal(state.queue[0].recipeSnapshot.volume,200);assert.equal(state.queue[0].recipeSnapshot.parts.find(p=>p.id==='i4').amount,162.5);
 state=apply(state,{type:'startOrder',orderId:'paid-v9'});
 assert.equal(state.active.serving,'highball');assert.equal(state.active.recipeSnapshot.volume,200);
});

test('the old eight-milliliter pacing remains available as a manual setting',()=>{
 const s=E.initialState(menu);s.pacing.referenceAlcoholMl=8;
 assert.equal(E.pureAlcohol(s,menu,'1'),22);assert.equal(E.plannedTurns(s,menu,{drinkId:'1'}),3);
 assert.equal(E.pureAlcohol(s,menu,'4'),16);assert.equal(E.plannedTurns(s,menu,{drinkId:'4'}),2);
 assert.equal(E.plannedTurns(s,menu,{drinkId:'63'}),1); // light low
 assert.equal(E.plannedTurns(s,menu,{drinkId:'102'}),1); // light goblet
 assert.equal(E.plannedTurns(s,menu,{drinkId:'9'}),2); // medium low
 assert.equal(E.plannedTurns(s,menu,{drinkId:'25'}),3); // strong low
 for(const d of menu.drinks){
  const turns=E.plannedTurns(s,menu,{drinkId:d.id});assert.ok(turns>=1&&turns<=3,d.name);
  if(d.preferredServing==='shot')assert.equal(turns,1,d.name);
  else if(d.preferredServing==='highball'||d.estimatedAbv>=8)assert.ok(turns>=2,d.name);
 }
});

test('manual pacing has no three-turn cap; automatic pacing and serving minimums stay unchanged',()=>{
 let s=E.initialState(menu);
 assert.throws(()=>apply(s,{type:'turnRule',drinkId:'1',turns:1}),/от 2/);
 s=apply(s,{type:'turnRule',drinkId:'1',turns:4});assert.equal(E.plannedTurns(s,menu,{drinkId:'1'}),4);
 assert.throws(()=>apply(s,{type:'turnRule',drinkId:'25',turns:1}),/от 2/);
 assert.throws(()=>apply(s,{type:'turnRule',drinkId:'37',turns:1.5}),/целое/);
 s=apply(s,{type:'turnRule',drinkId:'63',turns:1});assert.equal(E.plannedTurns(s,menu,{drinkId:'63'}),1);
 s=apply(s,{type:'turnRule',drinkId:'102',turns:3});assert.equal(E.plannedTurns(s,menu,{drinkId:'102'}),3);
 s.pacing.overrides['1']=1;assert.equal(E.plannedTurns(s,menu,{drinkId:'1'}),2);
 s.pacing.overrides['1']=12;assert.equal(E.plannedTurns(s,menu,{drinkId:'1'}),12);
 s.pacing.overrides['37']=12;assert.equal(E.plannedTurns(s,menu,{drinkId:'37'}),12);
 s.pacing.overrides={};s.pacing.referenceAlcoholMl=1;assert.equal(E.plannedTurns(s,menu,{drinkId:'1'}),3);
 s.pacing.referenceAlcoholMl=30;assert.equal(E.plannedTurns(s,menu,{drinkId:'1'}),2);
 s.alcoholStrengths.i10=null;assert.equal(E.plannedTurns(s,menu,{drinkId:'63'}),2);
});

test('serving mix has medium long drinks, balanced low glasses and no light-shot excess',()=>{
 const n=(form,min,max)=>menu.drinks.filter(d=>d.preferredServing===form&&d.estimatedAbv>=min&&d.estimatedAbv<max).length;
 assert.ok(n('highball',0,8)>0);assert.ok(n('highball',8,15)>0);assert.equal(n('highball',15,Infinity),0);
 const low=[n('low',0,8),n('low',8,15),n('low',15,Infinity)];assert.ok(Math.max(...low)-Math.min(...low)<=2);
 assert.ok(n('shot',0,8)<n('shot',8,15));assert.ok(n('shot',0,8)<n('shot',15,Infinity));
 for(const id of ['69','78','79','80','111'])assert.ok(!menu.drinks.some(d=>d.id===id));
 for(const d of menu.drinks.filter(d=>d.preferredServing==='goblet')){
  const aperitif=d.parts.some(p=>p.id==='i7'),fruitLiqueur=d.parts.some(p=>p.id==='i18')&&d.parts.some(p=>['i13','i22'].includes(p.id));assert.ok(aperitif||fruitLiqueur,d.name);assert.ok(!d.parts.some(p=>['i21','i23','i36'].includes(p.id)),d.name);
 }
});

test('stream recipes use only 5 ml steps; sweets never count as liquid or alcohol',()=>{
 const state=E.initialState(menu);
 for(const d of menu.drinks)for(const p of d.parts){
  const i=menu.ingredients.find(i=>i.id===p.id);if(i.unit==='мл'){assert.ok(p.amount>=5,d.name);assert.equal(p.amount%5,0,d.name);}
 }
 const candy=menu.drinks.filter(d=>d.parts.some(p=>menu.ingredients.find(i=>i.id===p.id).group==='Сладости'));
 assert.equal(candy.length,9);
 for(const d of candy){assert.equal(d.preferredServing,'shot');assert.equal(d.volume,40);assert.equal(E.plannedTurns(state,menu,{drinkId:d.id}),1);}
 const plombir=menu.drinks.find(d=>d.id==='119');assert.equal(E.pureAlcohol(state,menu,plombir.id),6.2);
 const unavailable=apply(state,{type:'stockAvailability',ingredientId:'c4',available:false});assert.ok(E.missing(unavailable,menu,plombir.id).includes('мини-маршмеллоу «Пломбир»'));
});
