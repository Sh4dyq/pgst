import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Pages resources remain within a repository subdirectory',()=>{
 const html=read('web/index.html');
 for(const [,ref]of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const resolved=new URL(ref,'https://owner.github.io/project/');
  assert.ok(resolved.pathname.startsWith('/project/'),ref);
  assert.ok(existsSync(new URL('../web/'+ref,import.meta.url)),ref);
 }
 assert.ok(!existsSync(new URL('../START.cmd',import.meta.url)));
 assert.ok(!existsSync(new URL('../scripts/serve.mjs',import.meta.url)));
 assert.ok(!JSON.parse(read('package.json')).scripts.start);
});

test('recommendations ignore search and every catalogue filter in both skins',async()=>{
 const app={innerHTML:'',querySelectorAll:()=>[]};
 const sandbox={URLSearchParams,Intl,URL,console,queueMicrotask,location:{search:''},setTimeout,clearTimeout,document:{querySelector:q=>q==='#app'?app:null,querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},fetch:async()=>({ok:true,json:async()=>JSON.parse(read('lib/menu.json'))}),setInterval(){}};
 sandbox.window=sandbox;vm.createContext(sandbox);
 for(const f of ['config.js','copy-review.js','supabase.js','domain.js','app.js','ui-v2.js','roulette-events.js','tavern/tavern.js']){
  vm.runInContext(read('web/'+f),sandbox,{filename:f});if(f==='config.js')sandbox.PANDEMONIUM_CONFIG={supabaseUrl:'',publishableKey:''};
 }
 await new Promise(r=>setImmediate(r));
 const tavern=()=>vm.runInContext('window.PandemoniumTavern.recommendations()',sandbox);
 const fallback=()=>vm.runInContext("menuPage().match(/<div class=\"v2-recommend-grid\">([\\s\\S]*?)<\\/div><\\/section>/)[1]",sandbox);
 const before=tavern(),beforeFallback=fallback();assert.ok(before.length>0);assert.ok(beforeFallback.length>0);
 for(const filter of ["query='несуществующий коктейль'","category=menu.categories[1]","vf='shot'","vs='strong'","selectedIngredients.add('i12')","only=false"]){
  vm.runInContext(filter,sandbox);assert.equal(tavern(),before,filter);assert.equal(fallback(),beforeFallback,filter);
 }
 assert.equal(vm.runInContext('filtered().length',sandbox),0);
 // Real availability still affects recommendations, independently of the hidden catalogue.
 const changed=vm.runInContext("s=V.initialState(menu);for(const id of Object.keys(s.stocks))s.stocks[id].available=false;window.PandemoniumTavern.recommendations()",sandbox);
 assert.equal(changed,'');
});
test('static catalogue opens without backend requests or a broken host sign-in',async()=>{
 const calls=[],app={innerHTML:'',querySelectorAll:()=>[]};
 const sandbox={URLSearchParams,Intl,URL,console,location:{search:''},setTimeout,clearTimeout,document:{querySelector:q=>q==='#app'?app:null,querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},fetch:async url=>{calls.push(url);assert.equal(url,'./menu.json');return {ok:true,json:async()=>JSON.parse(read('lib/menu.json'))};},setInterval(fn,ms){assert.equal(ms,250);}};
 sandbox.window=sandbox;vm.createContext(sandbox);
 for(const f of ['config.js','copy-review.js','supabase.js','domain.js','app.js','ui-v2.js','roulette-events.js']){
  vm.runInContext(read('web/'+f),sandbox,{filename:f});
  if(f==='config.js')sandbox.PANDEMONIUM_CONFIG={supabaseUrl:'',publishableKey:''};
 }
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,['./menu.json']);
 assert.ok(app.innerHTML.includes('Femme Soule'));
 assert.ok(app.innerHTML.includes('Berry Blackout'));
 assert.ok(!app.innerHTML.includes('signin-with-chatgpt'));
 assert.ok(!app.innerHTML.includes('notice danger'));
 assert.ok(!app.innerHTML.includes('Я ведущий'));
});
test('configured Pages catalogue reads Supabase without registering idle viewers',async()=>{
 const calls=[],app={innerHTML:'',querySelectorAll:()=>[]};
 const menu=JSON.parse(read('lib/menu.json'));
 const state={stocks:Object.fromEntries(menu.ingredients.map(i=>[i.id,{available:true,remaining:null}])),prices:Object.fromEntries(menu.drinks.map(d=>[d.id,300])),history:[],donations:[],queue:[],summary:{portions:2,volume:360},tally:{'1':1},myVote:null,version:1,admin:false,paused:false,voting:true,round:1};
 const sandbox={URLSearchParams,Intl,URL,AbortSignal,Date,JSON,console,location:{search:''},setTimeout,clearTimeout,document:{querySelector:q=>q==='#app'?app:null,querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},fetch:async(url,options)=>{calls.push(url);if(url==='./menu.json')return Response.json(menu);assert.ok(url.endsWith('/rest/v1/rpc/bar_snapshot'));assert.equal(options.credentials,'omit');return Response.json(state);},setInterval(fn,ms){assert.ok([250,6000].includes(ms));}};
 sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext("window.PANDEMONIUM_CONFIG={supabaseUrl:'https://example.supabase.co',publishableKey:'sb_publishable_public'}",sandbox);
 for(const f of ['copy-review.js','supabase.js','domain.js','app.js','ui-v2.js','roulette-events.js'])vm.runInContext(read('web/'+f),sandbox,{filename:f});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,2);assert.ok(app.innerHTML.includes('Femme Soule'));assert.ok(app.innerHTML.includes('Вход ведущего'));assert.ok(!app.innerHTML.includes('порций · 360 мл'));assert.ok(!app.innerHTML.includes('notice danger'));
});

test('ingredient checkboxes combine OR within types and AND across types with search and serving',async()=>{const app={innerHTML:'',querySelectorAll:()=>[]};const sandbox={URLSearchParams,Intl,URL,console,location:{search:''},setTimeout,clearTimeout,document:{querySelector:q=>q==='#app'?app:null,querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},fetch:async()=>({ok:true,json:async()=>JSON.parse(read('lib/menu.json'))}),setInterval(){}};sandbox.window=sandbox;vm.createContext(sandbox);for(const f of ['config.js','copy-review.js','supabase.js','domain.js','app.js','ui-v2.js','roulette-events.js']){vm.runInContext(read('web/'+f),sandbox);if(f==='config.js')sandbox.PANDEMONIUM_CONFIG={supabaseUrl:'',publishableKey:''};}await new Promise(r=>setImmediate(r));assert.ok(app.innerHTML.includes('data-ingredient-filter="i10"'));assert.ok(!app.innerHTML.includes('data-ingredient-filter="i5"'));vm.runInContext("selectedIngredients.add('i10');selectedIngredients.add('i1');selectedIngredients.add('i23');render();",sandbox);const ids=JSON.parse(vm.runInContext('JSON.stringify(filtered().map(d=>d.id))',sandbox));const menu=JSON.parse(read('lib/menu.json'));assert.ok(ids.length>0);for(const id of ids){const d=menu.drinks.find(d=>d.id===id);assert.ok(d.parts.some(p=>['i10','i1'].includes(p.id)));assert.ok(d.parts.some(p=>p.id==='i23'));}assert.ok(app.innerHTML.includes('data-ingredient-filter="i10" checked'));vm.runInContext("vf='shot';render();",sandbox);const expected=menu.drinks.filter(d=>d.parts.some(p=>['i10','i1'].includes(p.id))&&d.parts.some(p=>p.id==='i23')&&d.allowedServings.includes('shot')).length;assert.equal(vm.runInContext('filtered().length',sandbox),expected);vm.runInContext("selectedIngredients.clear();vf='all';query='Witch Mark';render();",sandbox);assert.equal(vm.runInContext('filtered().length',sandbox),1);});
