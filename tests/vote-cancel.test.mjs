import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as engine from '../lib/engine-v2.ts';
const menu=JSON.parse(readFileSync(new URL('../lib/menu.json', import.meta.url),'utf8'));
const actor='viewer';
const act=(state,type,elapsed,extra={})=>engine.act(state,menu,{type,round:state.round,...extra},{actor,admin:false,id:crypto.randomUUID(),now:new Date(100000+elapsed).toISOString()});
test('explicit cancellation removes a random or cocktail ballot and never re-adds it',()=>{
 let state=act(engine.initialState(menu),'setNickname',0,{nickname:'Viewer'});
 state=act(state,'spinVote',0); assert.equal(state.votes[actor],'random');assert.equal(engine.tally(state,menu).random,1);
 state=act(state,'cancelVote',5000); assert.equal(state.votes[actor],undefined);assert.equal(engine.tally(state,menu).random??0,0);
 state=act(state,'cancelVote',10000);assert.equal(state.votes[actor],undefined);
 state=act(state,'vote',15000,{drinkId:'1'});assert.match(state.votes[actor],/^1@/);
 state=act(state,'spinVote',20000); assert.equal(state.votes[actor],'random');
 state=act(state,'vote',25000,{drinkId:'1'});assert.match(state.votes[actor],/^1@/);
 state=act(state,'cancelVote',30000);assert.equal(state.votes[actor],undefined);
});

test('rendered random cancellation explicitly routes to cancelVote in both skins',()=>{
 const files=['../web/tavern/tavern.js','../web/ui-v2.js'].map(n=>readFileSync(new URL(n,import.meta.url),'utf8'));
 for(const source of files)assert.match(source,/s\?\.myVote==='random'\?'cancel':'random',s\?\.myVote==='random'\?'random':''/);
 assert.match(files[1],/a==='cancel'\?\{type:'cancelVote'\}:a==='random'\?\{type:'spinVote'\}/);
});
