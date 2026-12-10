import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const preset=JSON.parse(read('lib/menu.json'));
const source=['lib/engine-v2.ts','backend/projection.ts','backend/donatex.ts','backend/bar.ts'].map(read).join('\n');
const D=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes('const menu='+JSON.stringify(preset)+';\n'+source)).toString('base64'));
const now=new Date().toISOString();
const ctx=(options={})=>({actor:'owner',admin:true,id:crypto.randomUUID(),now,...options});
const edit=(s,type,extra={},c=ctx())=>D.actCatalog(s,preset,{type,expectedRevision:s.menuCatalog.revision,...extra},c);
const empty=()=>D.enableCatalog(D.initialState(D.emptyCatalog()),preset);
const menu=s=>D.activeCatalog(s,preset);
const published=()=>edit(edit(empty(),'restoreCatalogPreset'),'publishCatalog');
const act=(s,a,options={})=>D.act(s,menu(s),a,ctx(options));

test('authoritative initial state is empty; importing is a private draft; publishing reconciles the complete preset',()=>{
 const s=empty();
 assert.deepEqual(D.viewerProjection(s,menu(s)).catalog.drinks,[]);
 assert.deepEqual(D.viewerProjection(s,menu(s)).variantPrices,{});
 assert.equal(D.viewerProjection(s,menu(s)).promotion,null);
 assert.equal(D.roulettePool(s,menu(s)).length,0);
 assert.throws(()=>act(s,{type:'createIntent',kind:'roulette'}));
 const draft=edit(s,'restoreCatalogPreset');
 assert.equal(draft.menuCatalog.draft.drinks.length,87);
 assert.equal(draft.menuCatalog.draft.ingredients.length,43);
 assert.equal(draft.menuCatalog.draft.categories.length,8);
 assert.deepEqual(draft.menuCatalog.draft,D.catalogContents(preset));
 assert.deepEqual(D.viewerProjection(draft,menu(draft)).catalog.drinks,[]);
 assert.equal(D.viewerProjection(draft,menu(draft)).catalogEditor,undefined);
 const p=edit(draft,'publishCatalog'),m=menu(p);
 assert.deepEqual({...D.catalogContents(m),version:preset.version},D.catalogContents(preset));
 assert.deepEqual(m.retired.filter(d=>d.id!=='pgst-water'),[...preset.drinks,...preset.retired]);
 assert.deepEqual(m.legacy,preset.legacy);
 assert.deepEqual(m.previousMenus,preset.previousMenus);
 assert.equal(D.roulettePool(p,m).length,87);
 assert.equal(p.menuCatalog.draft,null);
});

test('rejects unauthorized writes, stale drafts, invalid recipe links, and deleting stable IDs',()=>{
 const s=published();
 assert.throws(()=>edit(s,'restoreCatalogPreset',{},ctx({admin:false})),/host access/);
 assert.throws(()=>edit(s,'restoreCatalogPreset',{expectedRevision:s.menuCatalog.revision-1}),/another tab/);
 const bad=structuredClone(s.menuCatalog.published);
 bad.drinks[0].parts[0].id='missing';
 assert.throws(()=>edit(s,'saveCatalogDraft',{catalog:bad}),/quantities/);
 const removed=structuredClone(s.menuCatalog.published);removed.drinks.shift();
 assert.throws(()=>edit(s,'saveCatalogDraft',{catalog:removed}),/archive/);
 const retry=ctx();
 const once=edit(s,'restoreCatalogPreset',{},retry);assert.strictEqual(edit(once,'restoreCatalogPreset',{},retry),once);
});

test('archiving and editing recipes preserve the locked recipe, serving and rounded quote',()=>{
 const start=published(),snapshot=start.menuCatalog.published.drinks[0];
 const opened=act(start,{type:'createIntent',kind:'drink',key:snapshot.id+'@'+snapshot.preferredServing});
 const intent=opened.intents[0];
 const next=structuredClone(opened.menuCatalog.published);
 next.drinks[0].name='Altered';next.drinks[0].parts[0].amount+=5;next.drinks[0].archived=true;
 const changed=edit(edit(opened,'saveCatalogDraft',{catalog:next}),'publishCatalog');
 assert.throws(()=>act(changed,{type:'createIntent',kind:'drink',key:intent.key}));
 assert.equal(D.roulettePool(changed,menu(changed)).length,86);
 const event={id:crypto.randomUUID(),currency:'RUB',amountInRub:intent.price,message:'[PGST:'+intent.id+']',isTest:false,timestamp:now};
 const paid=D.prepareDonation(changed,menu(changed),event,now);
 assert.equal(paid.receipt.status,'processed');
 assert.deepEqual(paid.state.donationQueue[0].recipeSnapshot,snapshot);
 assert.equal(paid.state.donationQueue[0].serving,snapshot.preferredServing);
 assert.equal(paid.state.donationQueue[0].amount,intent.price);
 assert.equal(D.prepareDonation(paid.state,menu(paid.state),event,now).state.donationQueue.length,1);
 const running=act(paid.state,{type:'startOrder',orderId:paid.state.donationQueue[0].id});
 assert.deepEqual(running.donationActive.recipeSnapshot,snapshot);
 const reset=act(running,{type:'resetSession',confirmation:'\u0421\u0411\u0420\u041e\u0421',expectedRound:running.round});
 assert.deepEqual(reset.menuCatalog,running.menuCatalog);
 assert.deepEqual(reset.queue,[]);assert.equal(reset.active,null);
});

test('existing session migration empties storefront without losing sessions, existing stock settings or signed intents',()=>{
 const prior=D.initialState(preset);
 prior.settings.base=401;prior.stocks.i2.available=false;
 const old=D.act(prior,preset,{type:'createIntent',kind:'drink',key:'2@'+preset.drinks[1].preferredServing},ctx());
 const upgraded=D.enableCatalog(old,preset),live=menu(upgraded);
 const normalized=D.normalizeState(upgraded,live);
 assert.equal(normalized.settings.base,401);
 assert.equal(normalized.stocks.i2.available,false);
 assert.equal(normalized.intents[0].recipeSnapshot.id,'2');
 assert.equal(normalized.intents[0].price,old.intents[0].price);
 assert.deepEqual(D.viewerProjection(normalized,live).catalog.drinks,[]);
 assert.equal(D.viewerProjection(normalized,live).catalog.retired.length,0);
});

test('preset source bytes are untouched and only public empty menu is shipped',()=>{
 assert.equal(createHash('sha256').update(read('lib/menu.json')).digest('hex'),'40deca3541eb20b40559f94300947edccf79a453f9021586655e84995bcd88cb');
 const build=read('scripts/build.mjs');assert.match(build,/writeFile\(new URL\('menu.json',out\),JSON.stringify\(\{version:'catalog-0',categories:\[\],ingredients:\[\],drinks:\[\]/);
});

test('real Bar and DonateX handlers share the stored catalog via their RPC contracts',async()=>{
 const origin='http://pgst.test',url='https://mock-db.test',key='test-service',secret='test-only-hook';
 const hostId=crypto.randomUUID(),guestId=crypto.randomUUID();
 let state=empty(),version=1,snapshot=D.viewerProjection(state,menu(state));const receipts=new Map();
 const fetch=async(endpoint,options={})=>{
  const u=new URL(String(endpoint));assert.equal(u.origin,url);
  if(u.pathname==='/auth/v1/user'){
   const token=options.headers.Authorization;
   return Response.json({id:token==='Bearer host'?hostId:guestId,is_anonymous:token!=='Bearer host'});
  }
  const p=JSON.parse(options.body),name=u.pathname.split('/').at(-1);assert.equal(options.headers.apikey,key);
  if(name==='bar_service_read')return Response.json({body:state,version,admin:p.p_user_id===hostId});
  if(name==='bar_ip_request')return Response.json({allowed:true});
  if(name==='bar_donatex_read')return Response.json({body:state,version,receipt:receipts.get(p.p_id)||null});
  if(name==='bar_service_write'||name==='bar_donatex_commit'){
   if(p.p_expected!==version)return Response.json(name==='bar_service_write'?false:'conflict');
   state=structuredClone(p.p_state);snapshot=structuredClone(p.p_snapshot);version++;
   if(p.p_receipt)receipts.set(p.p_receipt.id,p.p_receipt);
   return Response.json(name==='bar_service_write'?true:'applied');
  }
  throw Error(name);
 };
 const bar=D.createBarHandler({url,publicKey:'test-pub',secretKey:key,origins:[origin],fetch,catalogMode:true});
 const request=(token,action)=>bar(new Request(origin,{method:action?'POST':'GET',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json','cf-connecting-ip':'192.0.2.1'},body:action?JSON.stringify({...action,requestId:crypto.randomUUID()}):undefined}));
 assert.deepEqual((await (await request('guest')).json()).catalog.drinks,[]);
 assert.equal((await request('guest',{type:'restoreCatalogPreset',expectedRevision:0})).status,403);
 assert.equal((await request('host',{type:'restoreCatalogPreset',expectedRevision:0})).status,200);
 assert.equal(snapshot.catalog.drinks.length,0);
 assert.equal((await (await request('host')).json()).catalogEditor.draft.drinks.length,87);
 let reply=await request('host',{type:'publishCatalog',expectedRevision:1});
 assert.equal(reply.status,200);assert.equal(snapshot.catalog.drinks.length,87);
 assert.equal((await (await request('guest')).json()).catalogEditor,undefined);
 const cart=await (await request('guest',{type:'createIntent',kind:'drink',key:'1@highball'})).json();
 const intent=cart.myIntents[0];assert.ok(Number.isInteger(intent.price));
 const draft=structuredClone(state.menuCatalog.published);
 draft.drinks[0].name='Latest title';draft.drinks[0].method='Updated notes';
 reply=await request('host',{type:'saveCatalogDraft',catalog:draft,expectedRevision:2});
 assert.equal(reply.status,200);
 assert.equal(snapshot.catalog.drinks[0].name,preset.drinks[0].name);
 assert.equal((await request('host',{type:'publishCatalog',expectedRevision:3})).status,200);
 assert.equal(snapshot.catalog.drinks[0].name,'Latest title');
 const donatex=D.createDonatexHandler({url,secretKey:key,webhookSecret:secret,fetch});
 const id=crypto.randomUUID(),data={id,amountInRub:intent.price,isTest:false,message:'[PGST:'+intent.id+']',timestamp:new Date().toISOString()};
 const body=JSON.stringify({eventType:'DonationCreated',data});
 const sig=(await import('node:crypto')).createHmac('sha256',secret).update(body).digest('hex');
 const hook=()=>donatex(new Request(origin,{method:'POST',headers:{'X-DonateX-Signature':sig,'X-DonateX-Event':'DonationCreated'},body}));
 assert.equal((await (await hook()).json()).status,'processed');
 assert.equal(snapshot.catalog.drinks[0].name,'Latest title');
 assert.equal(snapshot.donationQueue,undefined);assert.deepEqual(snapshot.queue,[]);
 assert.equal((await (await request('guest')).json()).donationQueue,undefined);
 assert.equal((await (await request('host')).json()).donationQueue[0].recipeSnapshot.name,preset.drinks[0].name);
 assert.equal((await (await hook()).json()).duplicate,true);
 assert.equal(state.queue.length,0);assert.equal(state.donationQueue.length,1);
});

test('manual donation stays private and can be served without accounting it as payment',()=>{
 for(const seed of [published(),D.initialState(preset)]){
  const catalog=menu(seed),v=D.availableVariants(seed,catalog)[0];
  const action={type:'queueManualDonation',drinkId:v.drinkId,serving:v.serving,donor:'Manual QA'};
  assert.throws(()=>act(seed,action,{admin:false}),/ведущему/);
  assert.throws(()=>act({...seed,paused:true},action),/приостановлен/);
  const added=act(seed,action,{id:'manual-qa'});
  assert.equal(added.donationQueue[0].id,'manual-qa');
  assert.equal(added.donationQueue[0].donor,'Manual QA');
  assert.deepEqual(added.queue,seed.queue);
  assert.deepEqual(added.donations,seed.donations);
  assert.deepEqual(added.promotionState,seed.promotionState);
  const running=act(added,{type:'startOrder',orderId:'manual-qa'});
  assert.equal(running.donationActive.id,'manual-qa');
  assert.deepEqual(running.active,seed.active);
  const advanced=act(running,{type:'advanceTurn',orderId:'manual-qa',expectedTurn:0});
  assert.equal(advanced.round,seed.round);
  const undone=act(advanced,{type:'undo',entryId:advanced.history.at(-1).id});
  assert.equal(undone.donationActive.id,'manual-qa');
  for(const state of [added,running,advanced]){
   const guest=D.viewerProjection(state,catalog);
   assert.equal(guest.donationQueue,undefined);
   assert.equal(guest.donationActive,undefined);
   assert.ok(!JSON.stringify(guest).includes('Manual QA'));
  }
 }
});

test('off-menu water has a fixed share of the free Random branch, never the paid or direct pool',()=>{
 const s=published(),m=menu(s),key='pgst-water@highball';
 const other=D.availableVariants(s,m)[0].key;
 assert(!D.availableVariants(s,m).some(v=>v.key===key));
 assert(!D.roulettePool(s,m).some(v=>v.key===key));
 assert(!D.rouletteOdds(s,m,'donation').some(v=>v.key===key));
 assert(!D.publicState(s,m,'owner',true).catalog.drinks.some(d=>d.id==='pgst-water'));
 assert.throws(()=>D.parseVariant(m,key));
 assert.throws(()=>act(s,{type:'createIntent',kind:'drink',key}));
 assert.throws(()=>act(s,{type:'queueManualDonation',drinkId:'pgst-water',serving:'highball'}));
 for(const votes of [{},{a:other},{a:other,b:'random'},{b:'random'}]){
  s.votes=votes;
  const odds=D.rouletteOdds(s,m),seen=odds.find(x=>x.key===key);
  assert.equal(seen.probability,.0333);
  assert.equal(seen.directProbability,0);
  assert.equal(seen.votes,0);
  assert(Math.abs(odds.reduce((n,x)=>n+x.probability,0)-1)<1e-12);
  assert(Math.abs(odds.reduce((n,x)=>n+x.randomProbability,0)-D.roundRandomChance(s,m))<1e-12);
  assert.equal(D.drawVote(s,m,()=>.033299).key,key);
  assert.notEqual(D.drawVote(s,m,()=>.0333).key,key);
 }
 s.votes={a:other};
 assert.deepEqual(D.drawVote(s,m,()=>.99),{key:other,origin:'votes'});
 assert.equal(D.rouletteOdds(empty(),menu(empty())).length,0);
});

test('off-menu water reaches the stand and advances exactly one turn without affecting donations',()=>{
 const s=published(),m=menu(s);
 const active=act(s,{type:'closeRound'},{random:()=>0}),ev=active.rouletteEvents[0];
 assert.equal(ev.winner.key,'pgst-water@highball');
 assert.equal(ev.winner.recipe.name,'Water');
 assert.equal(ev.winner.strength,0);
 assert.equal(ev.winner.turns,1);
 assert.equal(active.active.turnsTotal,1);
 const viewer=D.viewerProjection(active,m);
 assert(!viewer.catalog.drinks.some(d=>d.id==='pgst-water'));
 assert(viewer.catalog.retired.some(d=>d.id==='pgst-water'));
 assert(viewer.catalog.retiredIngredients.some(i=>i.id==='pgst-plain-water'));
 assert.equal(D.cocktailStrength(viewer,viewer.catalog,'pgst-water'),0);
 const obs={window:{},document:{getElementById:()=>null}};
 runInNewContext(read('web/tavern/bar-obs.js'),obs);
 const {buildModel}=obs.window.PandemoniumObsStatus;
 assert.notEqual(buildModel(viewer,null,ev.revealAt-1).current,'Water');
 const result=buildModel(viewer,null,ev.revealAt);
 assert.equal(result.current,'Water');
 assert.equal(result.vote,'Water');
 assert.equal(result.total,1);
 assert.equal(result.currentThumb.type,'highball');
 assert.equal(D.turnMinimumOk(active,m,active.active),true);
 assert.equal(active.round,s.round+1);
 const advance={type:'advanceTurn',orderId:active.active.id,expectedTurn:0};
 assert.throws(()=>act(active,advance));
 const next=act(active,advance,{now:new Date(ev.endAt+1).toISOString(),random:()=>.5});
 assert.equal(next.history.at(-1).drinkId,'pgst-water');
 assert.equal(next.history.at(-1).quantity,1);
 assert.notEqual(next.active.drinkId,'pgst-water');
 assert.equal(next.round,active.round+1);
 assert.equal(next.donationQueue.length,0);
 assert.equal(next.donations.length,0);
});
