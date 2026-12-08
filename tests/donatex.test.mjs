import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const menu=JSON.parse(read('lib/menu.json'));
const source='const menu='+JSON.stringify(menu)+';'+read('lib/engine-v2.ts')+'\n'+read('backend/projection.ts')+'\n'+read('backend/donatex.ts')+'\n'+read('backend/bar.ts');
const D=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const secret='test-webhook-secret',now=new Date().toISOString();
const apply=(s,a,extra={})=>D.act(s,menu,a,{actor:'guest',admin:false,id:crypto.randomUUID(),now,...extra});
async function signed(data,signatureOverride){return signEnvelope({eventType:'DonationCreated',data},signatureOverride);}
async function signEnvelope(value,signatureOverride){const raw=JSON.stringify(value);const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');return new Request('https://example.test/functions/v1/donatex',{method:'POST',headers:{'X-DonateX-Event':'DonationCreated','X-DonateX-Signature':signatureOverride??signature},body:raw});}
function setup(kind='roulette'){let state=apply(D.initialState(menu),{type:'createIntent',kind,key:'1@highball'}),version=0;const receipts=new Map();const id=state.intents[0].id;const fetch=async(url,o)=>{if(url.endsWith('/auth/v1/user'))return Response.json({id:'11111111-1111-4111-8111-111111111111',is_anonymous:o.headers.Authorization!=='Bearer host'});const a=JSON.parse(o.body);assert.equal(o.headers.apikey,'secret-server');if(url.endsWith('/bar_service_read'))return Response.json({body:state,version,admin:true,donatexReceipts:[...receipts.values()]});if(url.endsWith('/bar_service_write')){if(version!==a.p_expected)return Response.json(false);state=structuredClone(a.p_state);version++;return Response.json(true);}if(url.endsWith('/bar_donatex_read'))return Response.json({body:state,version,receipt:receipts.get(a.p_id)||null});if(url.endsWith('/bar_donatex_commit')){if(receipts.has(a.p_receipt.id)&&(!a.p_resolve||receipts.get(a.p_receipt.id).status!=='review'))return Response.json('duplicate');if(version!==a.p_expected)return Response.json('conflict');receipts.set(a.p_receipt.id,structuredClone(a.p_receipt));state=structuredClone(a.p_state);version++;return Response.json('applied');}assert.fail(url);};const handler=D.createDonatexHandler({url:'https://example.test',secretKey:'secret-server',webhookSecret:secret,fetch,sleep:async()=>{},now:()=>now});const bar=D.createBarHandler({url:'https://example.test',publicKey:'public',secretKey:'secret-server',origins:['https://example.test'],fetch,sleep:async()=>{}});return {bar,handler,id,receipts,get:()=>state,set:s=>state=s,payment:(extra={})=>({id:crypto.randomUUID(),username:'Донатер',message:'[PGST:'+id+']',currency:'RUB',amount:300,amountInRub:300,isTest:false,timestamp:now,...extra})};}
test('webhook rejects spoofed signature before touching database',async()=>{const b=setup();const r=await b.handler(await signed(b.payment(),'0'.repeat(64)));assert.equal(r.status,401);assert.equal(b.receipts.size,0);assert.equal(b.get().queue.length,0);});
test('real roulette payment records one result despite concurrent repeats and session reset',async()=>{const b=setup(),data=b.payment();const replies=await Promise.all([b.handler(await signed(data)),b.handler(await signed(data))]);assert.ok(replies.every(r=>r.status===200));assert.equal(b.get().queue.length,1);assert.equal(b.get().rouletteEvents.length,1);assert.equal(b.get().queue[0].purchaseType,'roulette');b.set(D.act(b.get(),menu,{type:'resetSession',confirmation:'СБРОС',expectedRound:b.get().round},{actor:'host',admin:true,id:crypto.randomUUID(),now}));assert.equal((await b.handler(await signed(data))).status,200);assert.equal(b.get().queue.length,0);assert.equal(b.receipts.size,1);});
test('fixed purchase honors frozen quote, does not spin and does not change roulette price',async()=>{const b=setup('drink');b.get().settings.base=9999;const r=await b.handler(await signed(b.payment()));assert.equal(r.status,200);assert.equal(b.get().queue[0].drinkId,'1');assert.equal(b.get().queue[0].purchaseType,'drink');assert.equal(b.get().rouletteEvents.length,0);assert.equal(D.roulettePrice(b.get()),300);});
test('test donations do not consume intent, queue or paid counters; preview is available',async()=>{const b=setup(),data=b.payment({isTest:true});assert.equal((await b.handler(await signed(data))).status,200);assert.equal(b.get().queue.length,0);assert.equal(b.get().intents[0].used,undefined);assert.equal(b.receipts.get(data.id).status,'test');assert.ok(b.receipts.get(data.id).preview);});
test('underpayment, expired or unavailable requests are retained for review; unrelated donations ignored',async()=>{for(const scenario of ['amount','expired','unavailable','none']){const b=setup('drink'),data=b.payment();if(scenario==='amount')data.amountInRub=1;if(scenario==='expired')data.timestamp=new Date(Date.now()+700000).toISOString();if(scenario==='unavailable')b.get().stocks.i1.available=false;if(scenario==='none')data.message='Привет';const r=await b.handler(await signed(data));assert.equal(r.status,200);assert.equal(b.get().queue.length,0);assert.equal(b.receipts.get(data.id).status,scenario==='none'?'ignored':'review');}});
test('generated DonateX function is executable and requires signed incoming payments',async()=>{let handler;globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://example.test',SUPABASE_SECRET_KEYS:JSON.stringify({default:'secret-server'}),DONATEX_WEBHOOK_SECRET:secret})[k]},serve:h=>handler=h};try{await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('supabase/functions/donatex/index.ts'))).toString('base64'));assert.equal(typeof handler,'function');assert.equal((await handler(new Request('https://example.test',{method:'POST',body:'{}'}))).status,401);}finally{delete globalThis.Deno;}});

test('only host can resolve a review; approval is atomic and consumes intent',async()=>{const b=setup('drink'),data=b.payment({amountInRub:1});await b.handler(await signed(data));const request=token=>new Request('https://example.test/functions/v1/bar',{method:'POST',headers:{Origin:'https://example.test',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({type:'resolveDonation',donationId:data.id,resolution:'approve',kind:'drink',key:'1@highball',requestId:crypto.randomUUID()})});assert.equal((await b.bar(request('viewer'))).status,403);assert.equal((await b.bar(request('host'))).status,200);assert.equal(b.get().queue.length,1);assert.equal(b.get().queue[0].amount,1);assert.equal(b.get().intents[0].used,true);assert.equal(b.receipts.get(data.id).status,'processed');assert.equal((await b.bar(request('host'))).status,400);assert.equal(b.get().queue.length,1);});

test('invalid test donations cannot enter the real-money review approval path',async()=>{const b=setup(),data=b.payment({isTest:true,amountInRub:1});await b.handler(await signed(data));assert.equal(b.receipts.get(data.id).status,'test');assert.equal(b.get().queue.length,0);});
test('insufficient stock for fixed order never falls back to roulette',async()=>{const b=setup('drink'),data=b.payment();b.get().stocks.i1.available=false;await b.handler(await signed(data));assert.equal(b.receipts.get(data.id).status,'review');assert.equal(b.get().rouletteEvents.length,0);assert.equal(b.get().intents[0].used,undefined);});

test('concurrent duplicate concrete receipt only rotates the promotion once',async()=>{
 const b=setup('drink'),data=b.payment(),before=structuredClone(b.get().promotionState);
 const responses=await Promise.all([b.handler(await signed(data)),b.handler(await signed(data)),b.handler(await signed(data))]);
 assert.ok(responses.every(r=>r.status===200));
 assert.equal(b.receipts.size,1);assert.equal(b.get().queue.length,1);
 assert.equal(b.get().promotionState.serial,before.serial+1);
 assert.equal(b.get().promotionState.chanceBps,before.offer.kind==='devilish'?666:before.chanceBps+666);
 assert.notEqual(b.get().promotionState.offer.id,before.offer.id);
});
test('test or underpaid concrete receipt preserves promotion and the unused frozen quote',async()=>{
 for(const extra of [{isTest:true},{amountInRub:1}]){
  const b=setup('drink'),before=structuredClone(b.get().promotionState);
  assert.equal((await b.handler(await signed(b.payment(extra)))).status,200);
  assert.deepEqual(b.get().promotionState,before);assert.equal(b.get().intents[0].used,undefined);
  assert.equal(b.get().queue.length,0);
 }
});

test('signed non-event JSON is rejected without touching storage',async()=>{
 const handler=D.createDonatexHandler({url:'https://example.test',secretKey:'secret-server',webhookSecret:secret,fetch:async()=>assert.fail('Storage must stay untouched')});
 for(const x of [null,[],{},'invalid'])assert.equal((await handler(await signEnvelope(x))).status,400);
});
test('webhook never starts another storage request after its response budget is exhausted',async(t)=>{
 const b=setup();let time=1000; t.mock.method(Date,'now',()=>time);let calls=0;
 const handler=D.createDonatexHandler({url:'https://example.test',secretKey:'secret-server',webhookSecret:secret,now:()=>now,fetch:async(url)=>{
  calls++;assert.ok(url.endsWith('/bar_donatex_read'));time+=8050;
  return Response.json({body:b.get(),version:0,receipt:null});
 }});
 assert.equal((await handler(await signed(b.payment()))).status,503);assert.equal(calls,1);
});
test('DonateX operator commands never silently use a default live endpoint',async()=>{
 const {spawnSync}=await import('node:child_process');
 const {fileURLToPath}=await import('node:url');
 const script=fileURLToPath(new URL('../scripts/donatex.mjs',import.meta.url));
 const bootstrap='data:text/javascript,'+encodeURIComponent("globalThis.fetch=()=>{throw Error('network forbidden in test')};");
 const env={...process.env,DONATEX_TOKEN:'synthetic-test-token',DONATEX_WEBHOOK_SECRET:'synthetic-test-secret',DONATEX_WEBHOOK_URL:''};
 for(const cmd of ['subscribe','recover']){
  const run=spawnSync(process.execPath,['--import',bootstrap,script,cmd],{env,encoding:'utf8'});
  assert.notEqual(run.status,0);assert.match(run.stderr,/Set DONATEX_WEBHOOK_URL explicitly/);
 }
});

test('short payment codes retain matching and do not consume test orders',async()=>{
 const b=setup('drink'), intent=b.get().intents[0], code=intent.paymentCode;
 assert.match(code,/^[1-9][0-9]{7}$/);
 const guest=D.publicState(b.get(),menu,'guest',false);
 assert.equal(guest.myIntents[0].paymentCode,code);
 assert.deepEqual(D.publicState(b.get(),menu,'other',false).myIntents,[]);
 const message='Спасибо! [Бар: '+code+'] Счастливого стрима';
 const demo=b.payment({isTest:true,message});
 await b.handler(await signed(demo));
 assert.equal(b.receipts.get(demo.id).status,'test');
 assert.equal(b.receipts.get(demo.id).intentId,intent.id);
 assert.equal(b.get().intents[0].used,undefined);
 const real=b.payment({message});
 await b.handler(await signed(real));
 assert.equal(b.receipts.get(real.id).status,'processed');
 assert.equal(b.get().queue[0].drinkId,'1');
 assert.equal(b.get().intents[0].used,true);
});
test('mixed or ambiguous short payment codes never select an order',async()=>{
 const b=setup('drink'), intent=b.get().intents[0], tag='[Бар: '+intent.paymentCode+']';
 const mixed=b.payment({message:tag+' [PGST:'+intent.id+']'});
 await b.handler(await signed(mixed));
 assert.equal(b.receipts.get(mixed.id).status,'review');
 b.get().intents.push({...intent,id:crypto.randomUUID()});
 const duplicate=b.payment({message:tag});
 await b.handler(await signed(duplicate));
 assert.equal(b.receipts.get(duplicate.id).status,'review');
 assert.equal(b.get().queue.length,0);
});
