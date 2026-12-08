import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=file=>readFileSync(new URL('../web/'+file,import.meta.url),'utf8');

test('presenter uses the last revealed vote snapshot, never current ballots or donation names',()=>{
 const js=read('tavern/tavern.js');
 const winner={recipe:{name:'Frostbite Kiss'},voters:['NightFox','<before>','Blue']};
 const s={admin:true,choices:[{nickname:'New round'}],rouletteEvents:[
  {mode:'vote',revealAt:50,winner},
  {mode:'donation',revealAt:90,winner:{recipe:{name:'Donation'},voters:['Donor']}},
  {mode:'vote',revealAt:101,winner:{recipe:{name:'Hidden winner'},voters:['Hidden']}},
 ]};
 const ctx=vm.createContext({s,host:true,window:{PandemoniumRoulette:{getServerTime:()=>100}},esc:x=>x.replaceAll('<','&lt;').replaceAll('>','&gt;')});
 vm.runInContext(js.slice(js.indexOf('  const voteNames='),js.indexOf('  function stage()')),ctx);
 assert.match(ctx.hostResultVoters(),/Frostbite Kiss:<\/b> NightFox, &lt;before&gt;, Blue/);
 assert.doesNotMatch(ctx.hostResultVoters(),/New round|Donation|Hidden/);
 assert.equal(ctx.winnerVoters(winner,true),'NightFox, &lt;before&gt; +1');
 assert.equal(ctx.winnerVoters({}),'Прямых голосов не было');
 ctx.host=false;assert.equal(ctx.hostResultVoters(),'');
});

test('outcome shows direct voters next to the winner and never attributes random or donation votes to it',()=>{
 class Element {
  constructor(){this.children=[];this.dataset={};this.style={setProperty(){}};}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(){this.children=[];}
 }
 const ctx=vm.createContext({document:{createElement:()=>new Element()},
  PandemoniumSceneMath:{},PandemoniumDrumRenderer:{drinkLayers:()=>({})}});
 vm.runInContext(read('roulette-scene/scene.js'),ctx);
 const proto=ctx.PandemoniumRouletteScene.prototype;
 const result=new Element(),winner={recipe:{name:'Frostbite Kiss'},key:'kiss@highball',origin:'random',
  strength:9,turns:3,probability:.3,directProbability:.2,randomProbability:.1,voters:['One','Two','Three','Four']};
 const render=(mode,obs)=>{proto.buildResult.call({result,options:{obs}, event:{mode,winner,randomVoters:['RandomOnly']}});};
 render('vote',false);
 assert.equal(result.children[0].children.at(-1).children[1].textContent,'One, Two, Three, Four');
 assert.equal(result.children[1].children.at(-1).children[1].textContent,'RandomOnly');
 render('vote',true);
 assert.equal(result.children[0].children.at(-1).children[1].textContent,'One, Two, Three +1');
 assert.match(read('roulette-scene/obs.css'),/\.result-hero>\.result-winner-voters\{display:block/);
 render('donation',false);
 assert.ok(!result.children[0].children.some(el=>el.className?.includes('result-winner-voters')));
});
