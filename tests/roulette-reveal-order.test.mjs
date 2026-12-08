import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const ui=read(new URL('../web/ui-v2.js',import.meta.url),'utf8');
test('the drink is disclosed in the center before the host side panel and never exposes a donation',()=>{
 const order={id:'drink',source:'vote',spinId:'spin'};
 let now=1000, next;
 const ctx={s:{active:order,rouletteEvents:[{id:'spin',mode:'vote',revealAt:3000,endAt:11500,timings:{revealMs:1000}}]},window:{PandemoniumRoulette:{getServerTime:()=>now}},setTimeout(fn,delay){next={fn,delay};return delay;},clearTimeout(){},render(){}};
 vm.createContext(ctx);
 vm.runInContext(ui.slice(ui.indexOf('let revealTimer,revealTarget'),ui.indexOf('function visibleCocktail')+ui.slice(ui.indexOf('function visibleCocktail')).indexOf('\n}')+2),ctx);
 assert.equal(ctx.visibleCocktail('side'),null);
 assert.equal(ctx.visibleCocktail(),null);
 assert.equal(next.delay,2025);
 now=3025;next.fn();
 assert.equal(ctx.visibleCocktail(),order);
 assert.equal(ctx.visibleCocktail('side'),null);
 now=4000;
 assert.equal(ctx.visibleCocktail('side'),null);
 now=11500;
 assert.equal(ctx.visibleCocktail('side'),order);
 ctx.s.active={source:'donation'};
 assert.equal(ctx.visibleCocktail(),null);
});
test('decorative spin accelerates, cruises and brakes to a stationary target',()=>{
 const cx=vm.createContext({});
 vm.runInContext(read(new URL('../web/roulette-scene/model.js',import.meta.url),'utf8'),cx);
 const {spinAngle}=cx.PandemoniumSceneMath;
 for(const random of [false,true]){
  const vel=p=>(spinAngle(p+1e-4,random)-spinAngle(p-1e-4,random))/2e-4;
  assert.equal(spinAngle(0,random),0);
  assert.ok(Math.abs(spinAngle(1,random)/(Math.PI*2)-(random?12:8))<1e-10);
  assert.ok(vel(0)<.01&&vel(1)<.01);
  assert.ok(vel(.02)<vel(.09)&&vel(.09)<vel(.19)&&vel(.19)<vel(.3));
  assert.ok(Math.abs(vel(.3)-vel(.4))<1e-6);
  assert.ok(vel(.55)>vel(.7)&&vel(.7)>vel(.84)&&vel(.84)>vel(.96));
 }
});
