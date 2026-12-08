import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const source=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8');

function fixture(){
 const events={},nodes={};
 let renders=0,limit=3000;
 const shelf={hidden:false}, cards={innerHTML:''}, count={textContent:''}, calls=[];
 const summary={getBoundingClientRect:()=>({top:(shelf.hidden?920:1100)-window.scrollY})};
 const ingSummary={textContent:''}, clear={disabled:true};
 const token={id:'',dataset:{ingredientFilter:'rose'},checked:false};
 const doc={
  querySelector:k=>nodes[k]??null,
  querySelectorAll:k=>k==='#ingredient-filter [data-ingredient-filter]'?[token]:[],
  addEventListener:(k,fn)=>{(events[k]??=[]).push(fn);}
 };
 const window={BarDomain:{},PandemoniumSupabase:class{},addEventListener(){},scrollY:900,
  scrollTo({top,behavior}){calls.push({top,behavior});this.scrollY=Math.min(Math.max(0,top),limit);}};
 Object.assign(nodes,{'#app':{},'#cards':cards,'#result-count':count,'#pg-catalog-filters > summary':summary,'#ingredient-filter > summary':ingSummary,'#ingredient-filter [data-action="v2-clearIngredients"]':clear,'.v2-recommend-grid':{innerHTML:'',closest:()=>shelf}});
 const ctx=createContext({window,location:{search:''},URLSearchParams,document:doc,setInterval:()=>0,fetch:()=>new Promise(()=>{})});
 runInContext(source('app.js'),ctx);
 runInContext(source('ui-v2.js'),ctx);
 ctx.onRender=()=>{renders++;window.scrollY=0;};
 runInContext("render=onRender; filtered=()=>((vf==='shot'||vs==='strong'||selectedIngredients.size||!only)?[]:[{name:'One'}]);card=d=>d.name;",ctx);
 window.PandemoniumTavern={shownCount:n=>String(n),recommendations:()=>cards.innerHTML==='One'?'One':'',emptyMenu:()=>'<p>No results</p>',refreshMenuFilterCaption(){}};
 return {cards,count,shelf,summary,ingSummary,clear,token,window,ctx,calls,change(t){events.change.forEach(handler=>handler({target:t}));},resetIngredients(){const btn={dataset:{action:'v2-clearIngredients'}};events.click.forEach(handler=>handler({target:{classList:{contains:()=>false},closest:()=>btn},stopImmediatePropagation(){}}));},setLimit(n){limit=n;},renders:()=>renders};
}

test('changing an open menu filter keeps its viewport position as the recommendation shelf collapses',()=>{
 const f=fixture(), before=f.summary.getBoundingClientRect().top;
 f.change({id:'vf',dataset:{},value:'shot'});
 assert.equal(f.cards.innerHTML,'<p>No results</p>');
 assert.equal(f.count.textContent,'0');
 assert.equal(f.shelf.hidden,true);
 assert.equal(f.renders(),0);
 assert.equal(f.window.scrollY,720);
 assert.equal(f.summary.getBoundingClientRect().top,before);
 assert.deepEqual(f.calls,[{top:720,behavior:'instant'}]);
 f.change({id:'vf',dataset:{},value:'all'});
 assert.equal(f.cards.innerHTML,'One');
 assert.equal(f.window.scrollY,900);
 assert.equal(f.summary.getBoundingClientRect().top,before);
});

test('ingredient checkbox and reset update the list and summary without rebuilding controls',()=>{
 const f=fixture();
 f.token.checked=true;f.change(f.token);
 assert.equal(f.ingSummary.textContent,'Ингредиенты · 1');
 assert.equal(f.clear.disabled,false);
 assert.equal(f.token.checked,true);
 f.resetIngredients();
 assert.equal(f.ingSummary.textContent,'Ингредиенты');
 assert.equal(f.clear.disabled,true);
 assert.equal(f.token.checked,false);
 assert.equal(f.window.scrollY,900);
 assert.equal(f.renders(),0);
});

test('a short result list clamps to its scroll boundary, not the top',()=>{
 const f=fixture();f.setLimit(560);
 f.change({id:'vs',dataset:{},value:'strong'});
 assert.equal(f.count.textContent,'0');
 assert.equal(f.window.scrollY,560);
 assert.equal(f.renders(),0);
});

test('availability filter preserves position, too',()=>{
 const f=fixture();
 f.change({id:'available',dataset:{},checked:false});
 assert.equal(f.window.scrollY,720);
 assert.equal(f.renders(),0);
});

