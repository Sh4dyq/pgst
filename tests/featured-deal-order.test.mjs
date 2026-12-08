import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('featured deals open the normal order for the exact quoted serving',async()=>{
 const app={innerHTML:'',querySelectorAll:()=>[]}, clicks=[];
 const sandbox={URLSearchParams,Intl,URL,console,queueMicrotask,location:{search:''},setTimeout,clearTimeout,document:{querySelector:q=>q==='#app'?app:null,querySelectorAll:()=>[],addEventListener(type,fn){if(type==='click')clicks.push(fn);}},addEventListener(){},fetch:async()=>({ok:true,json:async()=>JSON.parse(read('lib/menu.json'))}),setInterval(){}};
 sandbox.window=sandbox;vm.createContext(sandbox);
 const run=script=>vm.runInContext(script,sandbox);
 for(const f of ['config.js','copy-review.js','supabase.js','domain.js','app.js','ui-v2.js','roulette-events.js','tavern/tavern.js']){
  run(read('web/'+f));if(f==='config.js')sandbox.PANDEMONIUM_CONFIG={supabaseUrl:'',publishableKey:''};
 }
 await new Promise(r=>setImmediate(r));
 const key=run("s=V.initialState(menu);host=false;online=true;busy=false;s.paused=false;var item=menu.drinks[0], serving=V.defaultServing(item);vk(item.id,serving)");
 run("s.promotion={id:'fixture-offer',drinkId:item.id,kind:'ordinary',discountBps:2500,prices:{[vk(item.id,serving)]:{price:225,basePrice:300}}}");
 const panel=()=>run("window.PandemoniumTavern.shell()").match(/<aside class="pg-featured-deal.*?<\/aside>/s)?.[0];
 for(const kind of ['ordinary','devilish']){
  run("s.promotion.kind='"+kind+"';s.promotion.discountBps="+(kind==='ordinary'?2500:6660)+";s.promotion.prices[vk(item.id,serving)].price="+(kind==='ordinary'?225:100));
  const tile=panel(),button=tile.match(/<button[^>]+pg-deal-order[^>]*>[\s\S]*?<\/button>/)?.[0];
  assert.ok(button,kind); assert.ok(button.includes('data-action="v2-donate"'));
  assert.ok(button.includes('data-id="'+key+'"')); assert.ok(!button.includes('disabled'));
  assert.ok(tile.includes(kind==='ordinary'?'225':'100'));
 }
 run("var call;donation=(...a)=>{call=a;};");
 const click={target:{closest:()=>({dataset:{action:'v2-donate',id:key},disabled:false})},stopImmediatePropagation(){}};
 const routed=clicks.find(fn=>String(fn).includes("startsWith('v2-')"));
 assert.ok(routed);
 await routed(click);
 assert.equal(run('JSON.stringify(call)'),JSON.stringify([key,false]));
 for(const reason of ['busy=true','online=false','s.paused=true']){
  run('busy=false;online=true;s.paused=false;'+reason);
  assert.match(panel(),/<button[^>]+pg-deal-order[^>]*disabled/);
 }
 run('s.promotion=null');
 assert.equal(panel(),undefined);
});
