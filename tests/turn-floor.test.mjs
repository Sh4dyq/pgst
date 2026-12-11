import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const preset=JSON.parse(read('lib/presets/audited-menu.json'));
const source=['lib/engine-v2.ts','backend/projection.ts','backend/donatex.ts'].map(read).join('\n');
const D=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const now=new Date().toISOString();
const ctx=(extra={})=>({actor:'owner',admin:true,id:crypto.randomUUID(),now,...extra});
const edit=(s,type,extra={})=>D.actCatalog(s,preset,{type,expectedRevision:s.menuCatalog.revision,...extra},ctx());
const empty=()=>D.enableCatalog(D.initialState(D.emptyCatalog()),preset);
const menu=s=>D.activeCatalog(s,preset);
const live=()=>edit(edit(empty(),'restoreCatalogPreset'),'publishCatalog');
const act=(s,a,extra={})=>D.act(s,menu(s),a,ctx(extra));
const fixture=(s,id,input,serving='highball')=>{
 const d={...s.menuCatalog.published.drinks[0],id,name:'Floor fixture '+id,volume:250,allowedServings:[serving],preferredServing:serving,parts:[{id:'i10',amount:input},{id:'i4',amount:250-input}]};
 return d;
};
const options=(s,d)=>D.turnLimits(s,menu(s),{drinkId:d.id,recipeSnapshot:d});
test('all active published drinks meet 2 mL per normal planned turn with the new default reference',()=>{
 let s=live();
 assert.equal(menu(s).drinks.filter(d=>!d.archived).length,103);
 assert.equal(D.MIN_PURE_ALCOHOL_ML_PER_TURN,2);
 for(const referenceAlcoholMl of [D.DEFAULT_PURE_ALCOHOL_ML_PER_TURN,8,30]) {
  s={...s,pacing:{referenceAlcoholMl,overrides:{}}};
  for(const d of menu(s).drinks.filter(d=>!d.archived)) {
   const n=D.plannedTurns(s,menu(s),{drinkId:d.id});
   const pure=D.pureAlcohol(s,menu(s),d.id);
   assert.ok(n>=1&&pure>=2*(d.preferredServing==='shot'?1:n),d.name);
   if(d.preferredServing==='shot')assert.equal(n,D.strengthGroup(D.cocktailStrength(s,menu(s),d.id))==='strong'?2:1,d.name);
  }
 }
 const d=menu(s).drinks.find(d=>d.id==='117');
 assert.deepEqual(d.parts.filter(p=>['i7','i4'].includes(p.id)).map(p=>p.amount),[15,15]);
 assert.equal(D.pureAlcohol(s,menu(s),'117'),4.775);
 assert.equal(D.cocktailStrength(s,menu(s),'117'),11.9);
});
test('normal turns are never silently capped; invalid new plans are rejected',()=>{
 let s=live();const one=fixture(s,'capone',5,'low'),two=fixture(s,'captwo',10),none=fixture(s,'capnone',9.99/2);
 assert.deepEqual(options(s,one),{min:1,max:Number.MAX_SAFE_INTEGER});
 assert.deepEqual(options(s,two),{min:2,max:Number.MAX_SAFE_INTEGER});
 assert.deepEqual(options(s,none),{min:2,max:Number.MAX_SAFE_INTEGER});
 s.menuCatalog.published.drinks.push(one,two,none);
 s.pacing.overrides.capone=3;
 assert.equal(D.plannedTurns(s,menu(s),{drinkId:'capone'}),3);
 assert.equal(D.turnMinimumOk(s,menu(s),{drinkId:'capone'}),false);
 const viewer=D.viewerProjection(s,menu(s));
 assert.deepEqual(D.turnLimits(viewer,viewer.catalog,{drinkId:'capone'}),{min:1,max:Number.MAX_SAFE_INTEGER});
 assert.equal(D.turnMinimumOk(viewer,viewer.catalog,{drinkId:'capone'}),false);
 assert.equal(D.turnMinimumOk(s,menu(s),{drinkId:'capone'},1),true);
 assert.equal(D.turnMinimumOk(s,menu(s),{drinkId:'captwo'},2),true);
 assert.throws(()=>act(s,{type:'turnRule',drinkId:'capone',turns:2}),/2/);
 assert.throws(()=>act(s,{type:'turnRule',drinkId:'captwo',turns:3}),/2/);
 assert.throws(()=>act(s,{type:'pacing',referenceAlcoholMl:1}),/2/);
 assert.throws(()=>act(s,{type:'createIntent',kind:'drink',key:'capnone@highball'}),/2/);
 assert.throws(()=>act(s,{type:'enqueue',drinkId:'capnone'}),/2/);
 assert.ok(!D.roulettePool(s,menu(s)).some(v=>v.drinkId==='capnone'));
});
test('three focused non-energy recipes sharpen their flavor and approach 8 mL per normal turn',()=>{
 const s=live();
 for(const [id,pure,turns,abv,sizes] of [
  ['109',8,2,20,[5,15,20]],['37',7.8,2,19.5,[10,20,10]],['23',22.45,3,16,[30,55,55]],
 ]){
  const d=menu(s).drinks.find(d=>d.id===id);assert.equal(d.energy,false);
  assert.deepEqual(d.parts.filter(p=>p.id.startsWith('i')&&p.amount).map(p=>p.amount),sizes);
  assert.ok(Math.abs(D.pureAlcohol(s,menu(s),id)-pure)<1e-8);
  assert.equal(D.plannedTurns(s,menu(s),{drinkId:id}),turns);
  assert.equal(D.cocktailStrength(s,menu(s),id),abv);
  assert.equal(d.recommendedTurns,d.preferredServing==='shot'?1:turns);
 }
 assert.equal(menu(s).drinks.find(d=>d.id==='37').parts.find(p=>p.id==='c4').amount,1);
});
test('low strength can be drafted or archived, but not published; no hidden addition to a recipe',()=>{
 let s=live();const low=fixture(s,'low-test',4.99),unknown=fixture(s,'unknown-test',10);
 let draft=structuredClone(s.menuCatalog.published);
 draft.ingredients.push({id:'mystery',name:'Mystery base',unit:'ml',group:'\u0410\u043b\u043a\u043e\u0433\u043e\u043b\u044c',abv:null});
 unknown.parts[0].id='mystery';draft.drinks.push(low,unknown);
 let d=edit(s,'saveCatalogDraft',{catalog:draft});
 assert.deepEqual(d.menuCatalog.draft.drinks.at(-2),low);
 assert.throws(()=>edit(d,'publishCatalog'),error=>/2/.test(error.message)&&/low-test/.test(error.message)&&/unknown-test/.test(error.message));
 for(const item of draft.drinks.slice(-2))item.archived=true;
 d=edit(edit(s,'saveCatalogDraft',{catalog:draft}),'publishCatalog');
 assert.equal(menu(d).drinks.filter(x=>!x.archived).length,103);
 // No ABV confirmation should not allow a numeric override to create extra turns.
 assert.throws(()=>act(s,{type:'alcoholStrength',ingredientId:'i7',value:null}),/2/);
});
test('a checkout and its started order retain the frozen plan despite new pacing',()=>{
 let s=live();const id='1';const r=menu(s).drinks.find(d=>d.id===id);
 s=act(s,{type:'createIntent',kind:'drink',key:id+'@'+r.preferredServing});
 const before=s.intents[0];assert.equal(before.turnsTotal,3);
 s=act(s,{type:'pacing',referenceAlcoholMl:30});
 assert.equal(D.plannedTurns(s,menu(s),{drinkId:id}),2);
 const event={id:crypto.randomUUID(),currency:'RUB',amountInRub:before.price,message:'[PGST:'+before.id+']',isTest:false,timestamp:now};
 const paid=D.prepareDonation(s,menu(s),event,now);
 assert.equal(paid.receipt.status,'processed');assert.equal(paid.state.donationQueue[0].turnsTotal,3);
 assert.deepEqual(paid.state.donationQueue[0].recipeSnapshot,before.recipeSnapshot);
 const orderId=paid.state.donationQueue[0].id;
 s=act(paid.state,{type:'startOrder',orderId});
 assert.equal(s.donationActive.turnsTotal,3);
 s=act(s,{type:'advanceTurn',orderId,expectedTurn:0});
 assert.equal(s.donationActive.turnsDone,1);assert.equal(s.history[0].quantity,1/3);
});
test('pre-floor checkout is grandfathered and cannot be reopened as a new low order',()=>{
 let s=live();const old=fixture(s,'old',4.99,'shot');
 s.menuCatalog.published.drinks.push(old);
 const id=crypto.randomUUID(),key='old@shot';
 s.logicVersion=7;s.intents.push({id,actor:'older',kind:'drink',key,price:200,createdAt:Date.parse(now),expiresAt:Date.parse(now)+600000,generation:s.generation,recipeSnapshot:old});
 const normalized=D.normalizeState(s,menu(s));
 assert.equal(normalized.intents.at(-1).turnsTotal,1);
 assert.throws(()=>act(normalized,{type:'createIntent',kind:'drink',key}),/2/);
 const event={id:crypto.randomUUID(),currency:'RUB',amountInRub:200,message:'[PGST:'+id+']',isTest:false,timestamp:now};
 const paid=D.prepareDonation(s,menu(s),event,now);
 assert.equal(paid.receipt.status,'processed');
 const order=paid.state.donationQueue[0],running=act(paid.state,{type:'startOrder',orderId:order.id});
 assert.equal(running.donationActive.turnsTotal,1);assert.deepEqual(running.donationActive.recipeSnapshot,old);
});


test('5 mL pacing replaces the old default once without rewriting overrides or locked plans',()=>{
 const s=live();
 assert.equal(s.pacing.referenceAlcoholMl,5);
 const d=menu(s).drinks.find(d=>d.id==='4');
 const order={drinkId:d.id,serving:d.preferredServing,recipeSnapshot:d,turnsTotal:2};
 const prior={...s,logicVersion:11,pacing:{referenceAlcoholMl:8,overrides:{'1':2}},active:order,intents:[{kind:'drink',key:'4@highball',turnsTotal:2}]};
 const migrated=D.normalizeState(prior,menu(s));
 assert.equal(migrated.pacing.referenceAlcoholMl,5);
 assert.equal(migrated.pacing.overrides['1'],2);
 assert.equal(migrated.active.turnsTotal,2);
 assert.equal(migrated.intents[0].turnsTotal,2);
 assert.equal(D.normalizeState({...prior,pacing:{...prior.pacing,referenceAlcoholMl:9}},menu(s)).pacing.referenceAlcoholMl,9);
 assert.equal(D.normalizeState({...migrated,pacing:{...migrated.pacing,referenceAlcoholMl:8}},menu(s)).pacing.referenceAlcoholMl,8);
});

test('strong vote shot: full portion now, no alcohol in the rest turn, ballot advances only after rest',()=>{
 let s=live();const id='37';s=act(s,{type:'setNickname',nickname:'Tester'});
 s=act(s,{type:'vote',drinkId:id,serving:'shot',round:s.round});s=act(s,{type:'closeRound'},{random:()=>0.5});
 const q=s.active,ev=s.rouletteEvents.at(-1),round=s.round;assert.equal(q.drinkId,id);assert.equal(q.turnsTotal,2);
 const progress=turn=>({type:'advanceTurn',orderId:q.id,expectedTurn:turn});
 const afterReveal={now:new Date(ev.revealAt+1).toISOString(),random:()=>0.5};
 s=act(s,progress(0),afterReveal);assert.equal(s.history.at(-1).quantity,1);assert.equal(s.active.turnsDone,1);assert.equal(s.round,round);assert.equal(s.voting,true);
 assert.throws(()=>act(s,progress(0),afterReveal),/Прогресс/);
 const summary=D.sessionSummary(s,menu(s));s=act(s,progress(1),afterReveal);
 assert.equal(s.history.at(-1).quantity,0);assert.deepEqual(D.sessionSummary(s,menu(s)),summary);assert.equal(s.round,round+1);
});
test('manual donation plans above three stay pinned through intake, setting changes, and undo',()=>{
 let s=live();const id='37';s=act(s,{type:'turnRule',drinkId:id,turns:4});
 s=act(s,{type:'createIntent',kind:'drink',key:id+'@shot'});const intent=s.intents.at(-1);assert.equal(intent.turnsTotal,4);
 s=act(s,{type:'turnRule',drinkId:id,turns:null});assert.equal(D.plannedTurns(s,menu(s),{drinkId:id}),2);
 const paid=D.prepareDonation(s,menu(s),{id:crypto.randomUUID(),currency:'RUB',amountInRub:intent.price,message:'[PGST:'+intent.id+']',isTest:false,timestamp:now},now);
 assert.equal(paid.receipt.status,'processed');s=paid.state;
 const q=s.donationQueue[0];assert.equal(q.turnsTotal,4);s=act(s,{type:'startOrder',orderId:q.id});assert.equal(s.donationActive.turnsTotal,4);
 for(let turn=0;turn<4;turn++)s=act(s,{type:'advanceTurn',orderId:q.id,expectedTurn:turn});
 assert.equal(s.donationActive,null);assert.deepEqual(s.history.map(e=>e.quantity),[1,0,0,0]);
 assert.equal(D.sessionSummary(s,menu(s)).portions,1);s=act(s,{type:'undo',entryId:s.history.at(-1).id});
 assert.equal(s.donationActive.turnsDone,3);assert.equal(D.sessionSummary(s,menu(s)).portions,1);
});
