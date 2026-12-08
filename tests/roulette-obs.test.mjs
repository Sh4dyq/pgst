import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';
const path=p=>new URL('../web/'+p,import.meta.url), read=p=>readFileSync(path(p),'utf8');

function harness(search){
 let now=1000, scene, calls=[],raf, timer;
 const nodes={ 'pg-obs-card':{hidden:true}, 'pg-obs-scene':{}, 'pg-obs-phase':{textContent:''}};
 const ctx={URLSearchParams,structuredClone,Date:{now:()=>now},location:{search},document:{getElementById:id=>nodes[id],addEventListener(){}},PandemoniumRouletteSfx:class {constructor(opts){assert.equal(opts.background,true);}unlock(){calls.push("sound");}follow(e){if(e)calls.push("cue:"+e.id);}},requestAnimationFrame:fn=>{raf=fn;},setTimeout:fn=>{timer=fn;},
   PandemoniumRouletteScene:class {constructor(_,opts){scene=this;assert.ok(opts.obs);assert.equal(opts.hand,false);}resize(){} setEvent(event){this.event=event;} render(time){return ctx.PandemoniumSceneMath.phaseAt(this.event,time);}},
   PandemoniumSupabase:class {constructor(_,opts){assert.equal(opts.storage.getItem(),null);this.configured=true;this.pollMs=6000;}async snapshot(v){calls.push(v);return ctx.reply;}},
 };
 ctx.window=ctx;ctx.BarDomain={strengthGroup:()=> 'medium'};
 vm.createContext(ctx);
 for(const p of ['roulette-scene/model.js','roulette-scene/demo-data.js']) vm.runInContext(read(p),ctx);
 const event=vm.runInContext('PandemoniumSceneMath.demoEvent(PANDEMONIUM_DEMO_DATA.events[0],1100)',ctx);
 ctx.reply={version:2,serverNow:1000,rouletteEvents:[event]};
 vm.runInContext(read('roulette-scene/obs.js'),ctx);
 return {nodes,event,calls,step(time){now=time;raf();},reschedule:()=>timer?.()};
}

test('OBS preview stays isolated and shows title, result and transparent idle',()=>{
 const h=harness('?preview=1&sound=0'),card=h.nodes['pg-obs-card'],title=h.nodes['pg-obs-phase'];
 h.step(1000);assert.ok(card.hidden);
 h.step(2001);assert.equal(card.hidden,false);assert.notEqual(title.textContent,'');
 h.step(h.event.revealAt+551);assert.match(title.textContent,/^(?!$).+/);const old=title.textContent;
 h.step(h.event.endAt+551);assert.ok(card.hidden);assert.deepEqual(h.calls,[]);assert.ok(old);
});

test('OBS live shows only the published event in its scheduled window',async()=>{
 const h=harness('?sound=0'),card=h.nodes['pg-obs-card'];
 await new Promise(r=>setImmediate(r));
 h.step(1099);assert.ok(card.hidden);
 h.step(1100);assert.equal(card.hidden,false);
 h.step(h.event.endAt);assert.ok(card.hidden);await h.reschedule();assert.deepEqual(h.calls,[-1,2]);
});

test('OBS source and its local dependencies are bundled',()=>{
 for(const [,ref] of read('roulette-obs.html').matchAll(/(?:src|href)="\.\/([^"]+)"/g))assert.ok(existsSync(path(ref.split('?')[0])),ref);
 assert.match(read('roulette-scene/obs.css'),/background:transparent!important/);
});

test('OBS audio is enabled by default and follows the preview event only while active',()=>{
 const h=harness('?preview=1');assert.deepEqual(h.calls,['sound']);
 h.step(1999);assert.equal(h.calls.length,1);h.step(2001);assert.match(h.calls.at(-1),/^cue:/);
 h.step(40000);assert.equal(h.calls.length,2);
});
