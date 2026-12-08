import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../web/tavern/catalog-editor.js',import.meta.url),'utf8');
const item=(id,name=id)=>({id,name,group:'Основы',unit:'мл'});
const drink=(id,name,parts,more={})=>({id,name,category:'Ночь',profile:'Профиль',parts,method:'Влить',volume:100,glass:'Бокал',preferredServing:'goblet',allowedServings:['goblet'],color:'#cd7990',energy:false,...more});
const water=item('i1','Вода'),syrup=item('i2','Сироп');
const first=drink('d1','Ночной',[{id:'i1',amount:90},{id:'i2',amount:10}]);
const keep=drink('d2','Оставить',[{id:'i1',amount:100}]);
const base={version:'draft-old',categories:['Ночь'],ingredients:[water,syrup],drinks:[first,keep]};
const patch=(drinks=[],ingredients=[],categories=[])=>({drinks,ingredients,categories});
const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function harness(draft=base){
 const document={listeners:{},addEventListener(k,f){this.listeners[k]=f;},querySelector(){return null;}};
 const window={addEventListener(){}};
 const acts=[];
 const env={window,document,host:true,s:{admin:true,catalogEditor:{draft,revision:12},catalog:patch()},esc:escape,btn:()=>'',sortByFlavor:x=>x,render(){},structuredClone,TextEncoder,act:async data=>{acts.push(data);return false;}};
 runInNewContext(source.replace('Object.freeze({screen,clear:clean,beforeRender,afterRender})','Object.freeze({screen,clear:clean,beforeRender,afterRender,planImport,applyImport,importSources,inspect:()=>({model,dirty,pendingFile}),importReview,submit})'),env);
 const api=window.PGSTCatalogEditor;api.screen();
 return {...api,env,document,acts};
}
const plain=x=>JSON.parse(JSON.stringify(x));
test('sparse patch checks current draft references and omits unchanged rows',()=>{
 const {planImport}=harness();
 const revised={...first,profile:'Ягодный',parts:[{id:'i1',amount:95},{id:'i2',amount:5}]};
 const diffs=planImport(base,patch([revised,{...keep,archived:false}]));
 assert.equal(diffs.length,1);assert.equal(diffs[0].key,'drinks:d1');
 assert.throws(()=>planImport(base,patch([{...first,id:'i1'}])),/ID рецепта/);
 assert.equal(planImport(base,patch([{...first,parts:[{id:'unknown',amount:100}]}])).length,1);
});
test('selective apply keeps omitted and unchecked records, and ignores file-level metadata',()=>{
 const {planImport,applyImport}=harness();
 const diffs=planImport(base,{...patch([{...first,profile:'Изменён'},{...keep,name:'Не выбран'},drink('d3','Новый',[{id:'i1',amount:100}])]),version:'import-version'});
 const next=applyImport(base,diffs,new Set(['drinks:d1','drinks:d3']));
 assert.equal(next.version,'draft-old');
 assert.deepEqual(plain(next.drinks.map(d=>[d.id,d.name,d.profile])),[['d1','Ночной','Изменён'],['d2','Оставить','Профиль'],['d3','Новый','Профиль']]);
 assert.equal(first.profile,'Профиль');
});
test('a new ingredient or category is not silently applied with its recipe',()=>{
 const {planImport,applyImport}=harness();const d=drink('d3','Новый',[{id:'i3',amount:100}],{category:'День'});
 const diffs=planImport(base,patch([d],[item('i3','Газировка')],['День']));
 assert.throws(()=>applyImport(base,diffs,new Set(['drinks:d3'])),/категория/);
 assert.throws(()=>applyImport(base,diffs,new Set(['drinks:d3','categories:День'])),/i3/);
 const m=applyImport(base,diffs,new Set(['drinks:d3','ingredients:i3','categories:День']));
 assert.equal(m.drinks[2].id,'d3');assert.equal(m.ingredients[2].name,'Газировка');assert.equal(m.categories[1],'День');
});
function inputFile(json){
 return {size:400,name:'меню.json',text:async()=>JSON.stringify(json)};
}
function actions(h){
 const root={querySelectorAll:()=>[],querySelector:()=>null};
 return {
   file:file=>h.document.listeners.change({target:{matches:()=>true,files:[file]}}),
   choice:(value,checked)=>h.document.listeners.input({target:{closest:()=>root,hasAttribute:()=>false,matches:q=>q==='[data-cat-import-choice]',value,checked}}),
   click:cmd=>h.document.listeners.click({target:{closest:()=>({closest:()=>root,dataset:{catAct:cmd}})}})
 };
}
test('preview renders escaped old/new ingredient doses; nothing is selected or sent until chosen and saved',async()=>{
 const h=harness();const q=actions(h);
 await q.file(inputFile(patch([{...first,profile:'<новый>',parts:[{id:'i1',amount:95},{id:'i2',amount:5}]},{...keep,name:'Не переносить'}])));
 let screen=h.screen();
 assert.match(screen,/<del>Вода · 90 мл<\/del><ins>Вода · 95 мл<\/ins>/);
 assert.match(screen,/<del>Сироп · 10 мл<\/del><ins>Сироп · 5 мл<\/ins>/);
 assert.match(screen,/<ins>&lt;новый&gt;<\/ins>/);
 assert.match(screen,/value="drinks:d1">/);
 assert.match(screen,/data-cat-act="merge" disabled/);
 assert.equal(h.inspect().model.drinks[0].profile,'Профиль');assert.equal(h.acts.length,0);
 q.choice('drinks:d1',true);q.click('merge');
 assert.equal(h.inspect().model.drinks[0].profile,'<новый>');assert.equal(h.inspect().model.drinks[1].name,'Оставить');assert.equal(h.acts.length,0);
 await h.submit('save');assert.equal(h.acts[0].type,'saveCatalogDraft');assert.equal(h.acts[0].expectedRevision,12);
 assert.deepEqual(plain(h.env.s.catalog.drinks),[]);
});
test('if draft changes after preview, recalculate and require selection again',async()=>{
 const h=harness(),q=actions(h);
 await q.file(inputFile(patch([{...first,profile:'Из файла'}])));
 q.choice('drinks:d1',true);
 h.inspect().model.drinks[0].profile='Ручная правка';
 q.click('merge');
 assert.equal(h.inspect().model.drinks[0].profile,'Ручная правка');assert.equal(h.inspect().pendingFile.selection.size,0);
 assert.match(h.screen(),/<del>Ручная правка<\/del><ins>Из файла<\/ins>/);
});

test('mapping rewrites only approved recipes, does not add source or rename existing ingredient',()=>{
 const {planImport,applyImport,importSources}=harness();
 const source=item('old-mirinda','Миринда'), rename={...water,name:'Не выбранное имя'};
 const d1={...first,parts:[{id:'i1',amount:90},{id:source.id,amount:10}]};
 const d2={...keep,parts:[{id:source.id,amount:100}]};
 const file=patch([d1,d2],[source,rename]);const diffs=planImport(base,file);
 const next=applyImport(base,diffs,new Set(['drinks:d1','ingredients:old-mirinda']),new Map([[source.id,syrup.id]]),importSources(base,file));
 assert.deepEqual(plain(next.drinks),plain(base.drinks));
 assert.deepEqual(plain(next.ingredients),plain(base.ingredients));
});
test('sparse unknown ingredient can be mapped; duplicate targets and incompatible units are blocked',()=>{
 const {planImport,applyImport,importSources}=harness();
 const file=patch([{...first,parts:[{id:'i1',amount:90},{id:'missing',amount:10,unit:'мл'}]}]);const diffs=planImport(base,file), keys=new Set(['drinks:d1']),sources=importSources(base,file);
 assert.throws(()=>applyImport(base,diffs,keys,new Map(),sources),/отметь нужные ингредиенты/);
 assert.throws(()=>applyImport(base,diffs,keys,new Map([['missing','i1']]),sources),/дважды/);
 assert.equal(applyImport(base,diffs,keys,new Map([['missing','i2']]),sources).drinks[0].parts[1].id,'i2');
 const grams={...syrup,unit:'г'};
 assert.throws(()=>applyImport({...base,ingredients:[water,grams]},diffs,keys,new Map([['missing','i2']]),sources),/единицей измерения/);
});
