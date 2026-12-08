import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const menu=JSON.parse(read('lib/menu.json'));
const src=['lib/engine-v2.ts','backend/projection.ts','backend/donatex.ts','backend/bar.ts'].map(read).join('\n');
const D=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes('const menu='+JSON.stringify(menu)+';\n'+src)).toString('base64'));
const R=(...values)=>()=>{assert.ok(values.length,'unexpected call to promotion RNG');return values.shift();};
const first=()=>D.ensurePromotion(D.initialState(menu),menu,R(.5,0));
const now=new Date().toISOString();
const apply=(state,action,options={})=>D.act(state,menu,action,{actor:'viewer',admin:true,id:crypto.randomUUID(),now,...options});
const order=(s,options={})=>apply(s,{type:'donate',drinkId:'1',serving:'highball',amount:D.quoteDrink(s,menu,'1','highball').price},options);
test('first offer only starts once, exposes a concrete quote, and preserves base/roulette',()=>{
 const s=first(), p=D.publicPromotion(s,menu), snapshot=D.viewerProjection(s,menu);
 assert.equal(s.promotionState.chanceBps,666);
 assert.equal(p.kind,'ordinary'); assert.equal(p.discountBps,2500);
 assert.equal(p.drinkId,menu.drinks[0].id);assert.deepEqual(p.prices['1@highball'],{price:225,basePrice:300});
 assert.equal(snapshot.variantPrices['1@highball'],300);
 assert.deepEqual(snapshot.promotion,p);
 assert.equal(D.price(s,'1',menu),300); assert.equal(D.roulettePrice(s),300);
 assert.strictEqual(D.ensurePromotion(s,menu,R()),s);
});
test('devil draw uses 666 basis-point threshold and 66.6% discount',()=>{
 const devil=D.ensurePromotion(D.initialState(menu),menu,R(.06659,0));
 const ordinary=D.ensurePromotion(D.initialState(menu),menu,R(.06660,0));
 assert.equal(D.publicPromotion(devil,menu).kind,'devilish');
 assert.equal(D.publicPromotion(ordinary,menu).kind,'ordinary');
 assert.equal(D.quoteDrink(devil,menu,'1').price,100);
 devil.settings.base=1;
 assert.equal(D.quoteDrink(devil,menu,'1').price,0);
});
test('weighted start uses existing rarity once per drink after availability',()=>{
 const two={...menu,drinks:menu.drinks.slice(0,2).map((d,k)=>k===0?{...d,allowedServings:['low','highball','goblet']}:d)};
 const initial=D.initialState(two);
 const firstDrink=two.drinks[0], second=two.drinks[1];
 initial.history.push({id:'h',drinkId:firstDrink.id,quantity:2,source:'manual',created:now,recipeSnapshot:firstDrink});
 assert.ok(D.rarity(initial,two,firstDrink.id)<D.rarity(initial,two,second.id));
 const target=firstDrink.parts.find(p=>!second.parts.some(q=>p.id===q.id));
 assert.ok(target);
 const off=structuredClone(initial); off.stocks[target.id].available=false;
 assert.equal(D.ensurePromotion(off,two,R(.5,0)).promotionState.offer.drinkId,second.id);
 const unweightedMid=.49;
 assert.equal(D.ensurePromotion(initial,two,R(.5,unweightedMid)).promotionState.offer.drinkId,second.id);
});
test('only successfully recorded concrete purchases advance; exact +666 pp basis-point computation is bounded',()=>{
 const s=first(), base=s.promotionState.offer.id;
 const loose=apply(s,{type:'enqueue',drinkId:'1'}, {promotionRandom:R()});
 const roll=apply(loose,{type:'spinDonate',amount:300}, {random:()=>.3,promotionRandom:R()});
 assert.equal(roll.promotionState.chanceBps,666);
 assert.equal(roll.promotionState.offer.id,base);
 assert.throws(()=>apply(roll,{type:'donate',drinkId:'1',amount:1},{promotionRandom:R()}));
 const id=crypto.randomUUID();
 const next=order(roll,{id,promotionRandom:R(.13319,.99)});
 assert.equal(next.promotionState.chanceBps,1332);
 assert.equal(next.promotionState.offer.kind,'devilish');
 assert.notEqual(next.promotionState.offer.id,base);
 assert.strictEqual(order(next,{id,promotionRandom:R()}),next);
 const capped=structuredClone(next);capped.promotionState.chanceBps=9900;capped.promotionState.offer={...capped.promotionState.offer,kind:'ordinary',discountBps:2500};
 const final=order(capped,{promotionRandom:R(.9999,0)});
 assert.equal(final.promotionState.chanceBps,10000);
 assert.equal(final.promotionState.offer.kind,'devilish');
});
test('quote is frozen across rotation, pricing and pre-feature intents',()=>{
 const s=first();
 const state=apply(s,{type:'createIntent',kind:'drink',key:'1@highball'},{promotionRandom:R()});
 const intent=state.intents[0];
 const after=order(state,{promotionRandom:R(.5,.9)});
 after.settings.base=999;
 const pay=(st,it,price)=>D.prepareDonation(st,menu,{id:crypto.randomUUID(),username:'Viewer',message:'[PGST:'+it.id+']',currency:'RUB',amountInRub:price,isTest:false,timestamp:now},now);
 assert.equal(intent.price,225);assert.equal(intent.basePrice,300);assert.equal(intent.promotion.id,s.promotionState.offer.id);
 assert.equal(pay(after,intent,224.99).receipt.status,'review');
 const honored=pay(after,intent,225);
 assert.equal(honored.receipt.status,'processed');assert.equal(honored.state.intents[0].used,true);
 assert.equal(honored.state.promotionState.chanceBps,1998);
 const legacy=structuredClone(after);delete legacy.intents[0].basePrice;delete legacy.intents[0].promotion;legacy.intents[0].price=300;
 assert.equal(pay(legacy,legacy.intents[0],300).receipt.status,'processed');
});
test('empty stock leaves promotion uninitialized and stock sync does not advance chance',()=>{
 const empty=D.initialState(menu);
 for(const stock of Object.values(empty.stocks))stock.available=false;
 assert.strictEqual(D.ensurePromotion(empty,menu,R()),empty);
 assert.equal(D.publicPromotion(empty,menu),null);assert.equal(empty.promotionState.chanceBps,666);
 let s=first(), seen=s.promotionState.offer, ingredientId=menu.drinks[0].parts[0].id;
 s=apply(s,{type:'stockAvailability',ingredientId,available:false},{promotionRandom:R()});
 assert.equal(D.publicPromotion(s,menu),null);assert.deepEqual(s.promotionState.offer,seen);
 s=apply(s,{type:'stockAvailability',ingredientId,available:true},{promotionRandom:R()});
 assert.deepEqual(s.promotionState.offer,seen);
});
test('session reset uses existing stock, reopens the initial chance and stores a new offer',()=>{
 const s=order(first(),{promotionRandom:R(.5,.99)});
 assert.equal(s.promotionState.chanceBps,1332);
 const next=apply(s,{type:'resetSession',confirmation:'\u0421\u0411\u0420\u041e\u0421',expectedRound:s.round},{promotionRandom:R(.5,0)});
 assert.equal(next.generation,s.generation+1);assert.equal(next.promotionState.chanceBps,666);
 assert.equal(next.promotionState.offer.kind,'ordinary');assert.notEqual(next.promotionState.offer.id,s.promotionState.offer.id);
 assert.equal(next.donations.length,0);
});


test('fresh SQL starts with no sale; host preset import reproduces the baseline offer and reset is host-managed',()=>{
 const state=D.initialState(menu);delete state.promotionState;state.logicVersion=3;
 assert.equal(D.viewerProjection(state,menu).promotion,null);
 assert.equal(D.quoteDrink(state,menu,'1').price,300);
 const get=(sql)=>[...read(sql).matchAll(/'((?:[^']|'')*)'::jsonb/g)]
  .map(m=>{try{return JSON.parse(m[1].replace(/''/g,"'"))}catch{return null}})
  .filter(x=>x?.menuCatalog||x?.catalog);
 const [body,publicSeed]=get('supabase/setup.sql');
 assert.equal(body.promotionState.serial,0);
 assert.equal(publicSeed.promotion,null);
 assert.deepEqual(publicSeed.catalog.drinks,[]);
 assert.doesNotMatch(read('supabase/reset-session.sql'),/update\s+bar_private/i);
 const draft=D.actCatalog(body,menu,{type:'restoreCatalogPreset',expectedRevision:0},{actor:'admin',admin:true,id:'restore',now});
 const published=D.actCatalog(draft,menu,{type:'publishCatalog',expectedRevision:1},{actor:'admin',admin:true,id:'publish',now});
 const current=D.activeCatalog(published,menu);
 const offer=D.viewerProjection(published,current).promotion;
 assert.equal(published.promotionState.serial,1);
 assert.equal(Object.keys(offer.prices).length,D.allowedServings(menu.drinks.find(d=>d.id===offer.drinkId)).length);
});

test('the draw after devil returns directly to 666 bps, then ordinary increases again',()=>{
 const ordinary=first();
 const devil=order(ordinary,{promotionRandom:R(.13319,.99)});
 assert.equal(devil.promotionState.chanceBps,1332);
 assert.equal(devil.promotionState.offer.kind,'devilish');
 const after=order(devil,{promotionRandom:R(.0666,0)});
 assert.equal(after.promotionState.chanceBps,666);
 assert.equal(after.promotionState.offer.kind,'ordinary');
 const next=order(after,{promotionRandom:R(.13319,0)});
 assert.equal(next.promotionState.chanceBps,1332);
 assert.equal(next.promotionState.offer.kind,'devilish');
 const repeated=order(next,{promotionRandom:R(.06659,0)});
 assert.equal(repeated.promotionState.chanceBps,666);
 assert.equal(repeated.promotionState.offer.kind,'devilish');
});

test('whole-ruble checkout matches the public offer and preserves received money and legacy quotes',()=>{
 const s=D.ensurePromotion(D.initialState(menu),menu,R(0,0));s.settings.base=225;
 assert.equal(D.quoteDrink(s,menu,'1','highball').price,75);
 assert.equal(D.viewerProjection(s,menu).promotion.prices['1@highball'].price,75);
 const opened=apply(s,{type:'createIntent',kind:'drink',key:'1@highball'});const intent=opened.intents[0];assert.equal(intent.price,75);
 const pay=(state,amount)=>D.prepareDonation(state,menu,{id:crypto.randomUUID(),message:'[PGST:'+intent.id+']',currency:'RUB',amountInRub:amount,isTest:false,timestamp:now},now);
 assert.equal(pay(opened,74.99).receipt.status,'review');const confirmed=pay(opened,75.42);assert.equal(confirmed.receipt.status,'processed');assert.equal(confirmed.receipt.amount,75.42);assert.equal(confirmed.state.queue[0].amount,75.42);
 const legacy=structuredClone(opened);legacy.intents[0].price=75.15;assert.equal(pay(legacy,75).receipt.status,'review');assert.equal(pay(legacy,75.15).receipt.status,'processed');
});
test('floors after steps and promotions, and paid roulette uses its own final price',()=>{
 const s=first();s.settings.base=103;assert.equal(D.quoteDrink(s,menu,'1','highball').price,77);
 s.settings={base:100.30,globalEvery:1,globalStep:.60,drinkEvery:1,drinkStep:.50};s.donations.push({drinkId:'1'});
 assert.equal(D.price(s,'1',menu,'highball'),101);assert.equal(D.quoteDrink(s,menu,'1','highball').price,76);
 s.rouletteSettings={base:300.75,every:1,step:.50};s.donations.push({purchaseType:'roulette'});
 assert.equal(D.roulettePrice(s),301);assert.equal(D.viewerProjection(s,menu).roulettePrice,301);assert.equal(apply(s,{type:'createIntent',kind:'roulette'}).intents[0].price,301);
});
