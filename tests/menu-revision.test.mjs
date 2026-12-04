import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as E from '../lib/engine-v2.ts';
const menu=JSON.parse(readFileSync(new URL('../lib/menu.json',import.meta.url),'utf8'));
test('V13 preserves candy units and excludes sweets from liquid volume and ABV',()=>{
 const state=E.initialState(menu),shots=menu.drinks.filter(d=>d.preferredServing==='shot');
 assert.equal(shots.filter(d=>d.parts.some(p=>p.id.startsWith('c'))).length,9);
 assert.equal(Math.max(...shots.map(d=>d.estimatedAbv)),30);
 assert.ok(menu.drinks.every(d=>d.pureAlcoholMl/d.recommendedTurns>4));
 assert.ok(menu.drinks.every(d=>d.pureAlcoholMl/d.recommendedTurns<=12));
 for(const d of menu.drinks){const liquid=d.parts.filter(p=>menu.ingredients.find(i=>i.id===p.id).unit==='мл');assert.equal(liquid.reduce((n,p)=>n+p.amount,0),d.volume);assert.ok(liquid.every(p=>p.amount>=5&&p.amount%5===0));}
 const candy=shots.find(d=>d.id==='117');assert.equal(E.cocktailStrength(state,menu,candy.id),14.6);
 state.stocks.c1.available=false;assert.ok(!E.availableVariants(state,menu).some(v=>v.drinkId===candy.id));
 assert.equal(menu.drinks.find(d=>d.id==='59').estimatedAbv,14.6);
});
test('V12 waiting recipes retain former strength and sweets through V13 migration',()=>{
 const before=menu.previousMenus['pandemonium-menu-12'];let state=E.initialState(menu);state.menuVersion='pandemonium-menu-12';
 state.queue=[{id:'prior',drinkId:'41',serving:'shot',source:'vote',created:'before'}];
 state=E.normalizeState(state,menu);assert.equal(state.queue[0].recipeSnapshot.estimatedAbv,20);assert.equal(E.cocktailStrength(state,menu,'41',state.queue[0].recipeSnapshot),20);assert.equal(E.cocktailStrength(state,menu,'41'),30);assert.equal(state.menuVersion,menu.version);
});
