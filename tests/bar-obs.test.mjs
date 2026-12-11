import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const js=await readFile(new URL('../web/tavern/bar-obs.js',import.meta.url),'utf8');
const sandbox={window:{},document:{getElementById:()=>null}};
vm.runInNewContext(js,sandbox);
const {buildModel,fixture}=sandbox.window.PandemoniumObsStatus;
test('OBS status shows the current drink and total votes, not the leader or queue',()=>{
 const s=buildModel(fixture('vote',10000),null,10000);
 assert.equal(s.current,'Velvet Hex');
 assert.equal(s.next,undefined);
 assert.equal(s.done,2);assert.equal(s.total,4);
 assert.match(s.voteNote,/23/);
 assert.doesNotMatch(s.vote,/Femme Soule/);
 assert.equal(s.currentThumb.type,'low');assert.equal(s.voteThumb,null);
});
test('OBS status never shows an unrevealed winner through current or next orders',()=>{
 const now=10000,s=fixture('spin',now);
 s.active={drinkId:'pink',spinId:'fixture-roll'};
 const shown=buildModel(s,null,now);
 assert.equal(shown.mode,'spin');
 for(const str of [shown.current,shown.vote,shown.voteNote])assert.doesNotMatch(str,/Femme Soule/);
 assert.equal(shown.total,0);
 for(const a of [shown.currentThumb,shown.voteThumb])assert.equal(a,null);
});
test('OBS status shows the right round and winner after the published reveal',()=>{
 const now=10000,s=buildModel(fixture('result',now),null,now);
 assert.equal(s.mode,'result');assert.match(s.voteTitle,/7/);assert.equal(s.vote,'Femme Soule');
});
test('OBS status handles pause, empty queue, and archived recipe snapshots',()=>{
 assert.match(buildModel(fixture('pause',10),null,10).round,/Пауза/);
 assert.equal(buildModel(fixture('idle',10),null,10).currentThumb,null);
 assert.equal(buildModel({active:{recipeSnapshot:{name:'Archived title'}}},null,10).current,'Archived title');
});
test('OBS status treats untrusted names as text and exposes no session or write actions',async()=>{
 const html=await readFile(new URL('../web/bar-obs.html',import.meta.url),'utf8');
 const css=await readFile(new URL('../web/tavern/bar-obs.css',import.meta.url),'utf8');
 assert.match(html,/bar-obs\.js/);assert.match(css,/background:transparent/);
 assert.match(js,/storage:\{getItem:\(\)=>null\}/);
 assert.doesNotMatch(js,/innerHTML|\.act\(|\.login\(/);
});

test('archived art falls back safely; unknown and tied candidates show no vote thumbnail',()=>{
 const s=fixture('vote',10);s.tally={'pink@highball':2,'violet@low':2};
 s.active={recipeSnapshot:{name:'Old',color:'url(unsafe)',preferredServing:'goblet'},serving:'../bad'};
 const m=buildModel(s,null,10);assert.equal(m.voteThumb,null);assert.equal(m.currentThumb.type,'goblet');assert.equal(m.currentThumb.color,'#b983a2');
});

test('OBS shows rest after the shot, without hiding the running vote',()=>{
 const s=fixture('vote',10000);s.active.serving='shot';s.active.turnsTotal=2;s.active.turnsDone=0;
 assert.doesNotMatch(buildModel(s,null,10000).turns,/Отдых/);
 s.active.turnsDone=1;const m=buildModel(s,null,10000);
 assert.match(m.turns,/1 из 2 · Отдых/);assert.equal(m.mode,'vote');
});
