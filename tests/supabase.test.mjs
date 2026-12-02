import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const menu=JSON.parse(read('lib/menu.json'));
const code='const menu='+JSON.stringify(menu)+';'+read('lib/engine-v2.ts')+'\n'+read('backend/projection.ts')+'\n'+read('backend/bar.ts');
const domain=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code)).toString('base64'));
const owner='11111111-1111-4111-8111-111111111111',viewer='22222222-2222-4222-8222-222222222222',origin='https://sh4dyq.github.io';
function backend(){
 let body=domain.initialState(menu),version=0;const calls=[];let ipCalls=0;
 const fetch=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user')){const token=options.headers.Authorization;if(token==='Bearer owner-token')return Response.json({id:owner,is_anonymous:false});if(token==='Bearer viewer-token')return Response.json({id:viewer,is_anonymous:true});return Response.json({error:'invalid'},{status:401});}
  assert.equal(options.headers.apikey,'sb_secret_server_only');
  if(url.endsWith('/rpc/bar_ip_request')){ipCalls++;return Response.json({allowed:ipCalls<=(body.security.requestsPerMinute||Infinity),retryAfter:30});}
  if(url.endsWith('/rpc/bar_service_read')){const args=JSON.parse(options.body);return Response.json({body,version,admin:args.p_user_id===owner});}
  if(url.endsWith('/rpc/bar_service_write')){const args=JSON.parse(options.body);if(args.p_expected!==version)return Response.json(false);body=structuredClone(args.p_state);version++;return Response.json(true);}
  assert.fail('Unexpected service call');
 };
 const handler=domain.createBarHandler({url:'https://example.supabase.co',publicKey:'sb_publishable_public',secretKey:'sb_secret_server_only',origins:[origin],fetch,sleep:async()=>{}});
 const call=async(action,token='owner-token',overrides={})=>{
  const headers={Origin:origin,'cf-connecting-ip':'203.0.113.1',...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',...overrides.headers};
  const request=new Request('https://example.supabase.co/functions/v1/bar',{method:action?'POST':'GET',headers,...(action?{body:JSON.stringify({requestId:crypto.randomUUID(),...action})}:{}),...overrides,headers});
  const response=await handler(request);return {status:response.status,data:await response.json(),headers:response.headers};
 };
 return {call,handler,calls,state:()=>({body,version})};
}
test('Edge denies forged/missing sessions and viewer administration',async()=>{
 const b=backend();assert.equal((await b.call(null,null)).status,401);assert.equal((await b.call(null,'forged')).status,401);
 assert.equal((await b.call({type:'stockAvailability',ingredientId:'i1',available:false},'viewer-token')).status,403);
 assert.equal((await b.call({type:'claim'},'viewer-token')).status,403);
 assert.equal(b.state().version,0);
});
test('Edge CORS preflight works and refuses another origin',async()=>{
 const b=backend(),r=await b.handler(new Request('https://example.supabase.co/functions/v1/bar',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Headers':'authorization,apikey,content-type'}}));
 assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
 const foreign=await b.handler(new Request('https://example.supabase.co/functions/v1/bar',{headers:{Origin:'https://evil.example'}}));assert.equal(foreign.status,403);assert.equal(foreign.headers.get('Access-Control-Allow-Origin'),null);assert.equal(b.calls.length,0);
});
test('Edge updates shared state, replaces a vote and returns no voter IDs to viewers',async()=>{
 const b=backend();await b.call({type:'setNickname',nickname:'Зритель'},'viewer-token');assert.equal((await b.call({type:'vote',drinkId:'1',round:1},'viewer-token')).status,200);
 b.state().body.voteTimes[viewer]=0;const next=await b.call({type:'vote',drinkId:'2',round:1},'viewer-token');assert.equal(next.data.myVote,'2@goblet');assert.deepEqual(next.data.tally,{'2@goblet':1});assert.equal(next.data.votes,undefined);assert.equal(next.data.processed,undefined);assert.deepEqual(next.data.donations,[]);
 const closed=await b.call({type:'closeRound'});assert.equal(closed.data.admin,true);assert.ok(menu.drinks.some(d=>d.id===closed.data.queue[0].drinkId));assert.equal(closed.data.round,2);
 assert.equal((await b.call({type:'vote',drinkId:'1',round:1},'viewer-token')).status,400);
});
test('Edge double submission is idempotent and concurrent consumption cannot duplicate',async()=>{
 const b=backend(),id=crypto.randomUUID(),a={type:'donate',drinkId:'1',amount:300,requestId:id};
 await b.call(a);await b.call(a);assert.equal(b.state().body.donations.length,1);
 const orderId=b.state().body.queue[0].id;
 assert.equal((await b.call({type:'startOrder',orderId})).status,200);const results=await Promise.all([b.call({type:'advanceTurn',orderId,expectedTurn:0}),b.call({type:'advanceTurn',orderId,expectedTurn:0})]);assert.deepEqual(results.map(x=>x.status).sort(),[200,400]);assert.equal(b.state().body.history.length,1);
});
test('viewer projection keeps summary but strips full history, ledger and identities',()=>{
 let s=domain.initialState(menu);s=domain.act(s,menu,{type:'consume',drinkId:'1',quantity:.5},{actor:owner,admin:true,id:crypto.randomUUID(),now:new Date().toISOString()});
 const p=domain.viewerProjection(s,menu);assert.equal(p.summary.portions,.5);assert.equal(p.summary.byServing.highball,.5);assert.deepEqual(p.history,[]);assert.deepEqual(p.donations,[]);const encoded=JSON.stringify(p);assert.ok(!encoded.includes(owner));assert.ok(!encoded.includes('processed'));assert.ok(!encoded.includes('deductions'));
});
test('SQL grants anonymous users only the public snapshot and preserves existing session',()=>{
 const sql=read('supabase/setup.sql');assert.match(sql,/alter table bar_private.state enable row level security/i);assert.match(sql,/revoke all on function public.bar_service_write\(bigint,jsonb,jsonb\) from public,anon,authenticated/i);assert.match(sql,/grant execute on function public.bar_service_write\(bigint,jsonb,jsonb\) to service_role/i);assert.match(sql,/on conflict \(id\) do nothing/i);assert.match(sql,/s\.version=p_known_version/);assert.ok(!sql.includes('-- INITIAL_DATA'));
});
test('generated single-file function starts with the same tested handler and no dependencies',async()=>{
 const source=stripTypeScriptTypes(read('supabase/functions/bar/index.ts'));
 let handler;
 const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:'sb_publishable_public'}),SUPABASE_SECRET_KEYS:JSON.stringify({default:'sb_secret_server_only'}),ALLOWED_ORIGINS:origin};
 globalThis.Deno={env:{get:key=>env[key]},serve:value=>handler=value};
 try{await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));assert.equal(typeof handler,'function');const r=await handler(new Request('https://example.supabase.co/functions/v1/bar',{headers:{Origin:origin}}));assert.equal(r.status,401);}finally{delete globalThis.Deno;}
});
function client(fetch,config={}){
 const values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const sandbox={fetch,URL,AbortSignal,Date,JSON,console,atob,localStorage:storage,navigator:{}};sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext(read('web/supabase.js'),sandbox);
 return new sandbox.PandemoniumSupabase({supabaseUrl:'https://example.supabase.co',publishableKey:'sb_publishable_public',...config},{fetch,storage});
}
const session=(anonymous=true)=>({access_token:anonymous?'guest-token':'owner-token',refresh_token:'refresh-token',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:anonymous?viewer:owner,is_anonymous:anonymous}});
test('public reads create no accounts; first vote signs in once and sends a JWT, not cookies',async()=>{
 const calls=[];const c=client(async(url,options)=>{calls.push({url,options});if(url.endsWith('/rpc/bar_snapshot'))return Response.json({version:0,admin:false});if(url.endsWith('/auth/v1/signup'))return Response.json(session());if(url.endsWith('/functions/v1/bar')){assert.equal(options.headers.Authorization,'Bearer guest-token');return Response.json({version:1});}assert.fail(url);});
 await c.snapshot(-1);assert.equal(calls.length,1);assert.equal(c.session,null);const id=crypto.randomUUID();await c.mutate({type:'vote',drinkId:'1',round:1,requestId:id});await c.mutate({type:'vote',drinkId:'2',round:1,requestId:crypto.randomUUID()});assert.equal(calls.filter(x=>x.url.endsWith('/signup')).length,1);assert.ok(calls.every(x=>x.options.credentials==='omit'));assert.equal(JSON.parse(calls.find(x=>x.url.endsWith('/functions/v1/bar')).options.body).requestId,id);
});
test('host login obtains protected snapshot and never stores the password',async()=>{
 let calls=0;const c=client(async(url,options)=>{calls++;if(url.endsWith('grant_type=password')){assert.equal(JSON.parse(options.body).password,'test-password');return Response.json(session(false));}if(url.endsWith('/rpc/bar_snapshot'))return Response.json({version:0,admin:true});if(url.endsWith('/functions/v1/bar'))return Response.json({version:0,admin:true,history:[]});assert.fail(url);});
 assert.equal((await c.login('host@example.test','test-password')).admin,true);assert.equal(calls,3);assert.ok(!JSON.stringify(c.session).includes('test-password'));
});
test('expired session refreshes once across simultaneous reads',async()=>{
 let refreshes=0;const c=client(async url=>{if(url.endsWith('grant_type=refresh_token')){refreshes++;return Response.json(session());}return Response.json({version:0,admin:false});});c.saveSession({...session(),expires_at:1});await Promise.all([c.snapshot(-1),c.snapshot(-1)]);assert.equal(refreshes,1);
});
test('401 retry reuses mutation ID; secret keys are rejected in browser config',async()=>{
 const ids=[];let posts=0;const c=client(async(url,options)=>{if(url.endsWith('grant_type=refresh_token'))return Response.json(session());if(url.endsWith('/functions/v1/bar')){ids.push(JSON.parse(options.body).requestId);return Response.json(posts++?{version:1}:{error:'expired'},{status:posts===1?401:200});}assert.fail(url);});c.saveSession(session());const id=crypto.randomUUID();await c.mutate({type:'vote',drinkId:'1',round:1,requestId:id});assert.deepEqual(ids,[id,id]);assert.equal(client(async()=>{}, {publishableKey:'sb_secret_do_not_publish'}).configured,false);
});

test('Edge migrates v2 session on read and preserves queued historical recipe',async()=>{const b=backend();const old=b.state().body;delete old.menuVersion;delete old.pacing;old.queue=[{id:'legacy',drinkId:'5',serving:'low',source:'donation',created:'old'}];const r=await b.call(null);assert.equal(r.status,200);assert.equal(r.data.menuVersion,menu.version);assert.equal(r.data.queue[0].recipeSnapshot.volume,140);assert.equal(b.state().version,1);assert.equal((await b.call({type:'startOrder',orderId:'legacy'})).status,200);});

test('IP request limit returns 429, Retry-After and exempts host',async()=>{const b=backend();b.state().body.security.requestsPerMinute=1;assert.equal((await b.call(null,'viewer-token')).status,200);const r=await b.call({type:'setNickname',nickname:'Зритель'},'viewer-token');assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'30');assert.equal((await b.call(null)).status,200);assert.equal(b.state().body.profiles[viewer],undefined);});
test('IP missing or malformed fails closed; public payload cannot supply IP; disabled limits permit guests',async()=>{const b=backend();const bad=await b.call({type:'setNickname',nickname:'Гость',ip:'203.0.113.1'},'viewer-token',{headers:{'cf-connecting-ip':''}});assert.equal(bad.status,503);assert.equal((await b.call(null,'viewer-token',{headers:{'cf-connecting-ip':'999.1.1.1'}})).status,503);b.state().body.security={requestsPerMinute:0,participantsPerIp:0};assert.equal((await b.call({type:'setNickname',nickname:'Гость'},'viewer-token',{headers:{'cf-connecting-ip':''}})).status,200);});
test('IP parsing canonicalizes IPv6 and mapped IPv4, rejects chains',()=>{const req=ip=>new Request('https://example.test',{headers:{'cf-connecting-ip':ip}});assert.equal(domain.clientIp(req('2001:0db8:0:0::1')),'2001:db8::1');assert.equal(domain.clientIp(req('::ffff:192.0.2.1')),'192.0.2.1');assert.equal(domain.clientIp(req('192.0.2.1, 198.51.100.2')),null);});

test('SQL function bodies preserve paired dollar delimiters in source and generated upgrades',()=>{for(const file of ['backend/schema.sql','supabase/setup.sql','supabase/upgrade-v2.sql','supabase/upgrade-v3.sql']){const sql=read(file);assert.equal(sql.split('as '+String.fromCharCode(36,36)+'\n').length-1,3,file);assert.equal(sql.split('\n'+String.fromCharCode(36,36)+';').length-1,3,file);}});

test('IP SQL retains full regex and transaction boundaries',()=>{for(const file of ['backend/schema.sql','supabase/setup.sql','supabase/upgrade-v3.sql','supabase/upgrade-v4.sql']){const sql=read(file),d=String.fromCharCode(36);assert.ok(sql.includes("'^[a-f0-9]{64}"+d+"'"),file);assert.equal(sql.split(d+'ip_limit'+d).length-1,2,file);assert.equal(sql.split('\ncommit;').length-1,1,file);assert.ok(sql.indexOf('\ncommit;')>sql.indexOf('grant execute on function public.bar_ip_request'));}});
