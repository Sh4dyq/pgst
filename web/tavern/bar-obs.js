/* Broadcast status: uses only the anonymous, read-only snapshot. */
(()=>{
'use strict';
const byId=id=>document.getElementById(id);
const useText=(id,text)=>{const node=byId(id);if(node.textContent!==text)node.textContent=text;};
const natural=n=>Number.isFinite(Number(n))?Math.max(0,Math.floor(Number(n))):0;
const plural=(n,forms)=>forms[n%100>=11&&n%100<=14?2:n%10===1?0:n%10>=2&&n%10<=4?1:2];
const serving={shot:'шот',highball:'хайбол',low:'рокс',goblet:'бокал'};
const recipeBook=menu=>new Map([...(Array.isArray(menu?.retired)?menu.retired:[]),...(Array.isArray(menu?.drinks)?menu.drinks:[])].map(d=>[String(d.id),d]));
function buildModel(state, fallback, now){
 if(!state)return {mode:'loading',round:'Подключение',current:'—',turns:'—',done:0,total:0,voteTitle:'Голосование',vote:'—',voteNote:''};
 const book=recipeBook(state.catalog||fallback);
 const recipeForKey=key=>book.get(String(key||'').split('@')[0]);
 const thumb=(d,type)=>{if(!d)return null;const allowed=t=>Object.hasOwn(serving,t);return {type:allowed(type)?type:allowed(d.preferredServing)?d.preferredServing:d.volume<=45?'shot':'highball',color:/^#[0-9a-f]{6}$/i.test(d.color||'')?d.color:'#b983a2'};};
 const getName=(key)=>key==='random'?'Случайный напиток':recipeForKey(key)?.name||'Напиток';
 const pickRecipe=o=>o?.recipeSnapshot||recipeForKey(o?.drinkId);
 const pickName=o=>o?.recipeSnapshot?.name||getName(o?.drinkId);
 const events=Array.isArray(state.rouletteEvents)?state.rouletteEvents.filter(e=>e.mode==='vote'):[];
 const spinning=events.filter(e=>Number.isFinite(e.revealAt)&&now<e.revealAt&&e.id).sort((a,b)=>a.revealAt-b.revealAt);
 const pending=id=>!!id&&spinning.some(e=>e.id===id);
 const revealed=events.filter(e=>e.mode==='vote'&&Number.isFinite(e.revealAt)&&e.revealAt<=now&&e.winner).sort((a,b)=>b.revealAt-a.revealAt)[0];
 const animation=spinning.find(e=>e.mode==='vote');
 const active=state.active?.source==='donation'?null:state.active,hideActive=pending(active?.spinId);
 const total=hideActive?0:natural(active?.turnsTotal), done=Math.min(total,natural(active?.turnsDone));
 const tally=Object.entries(state.tally||{}).map(([k,v])=>[k,natural(v)]).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]);
 const votes=tally.reduce((q,[,n])=>q+n,0),suffix=plural(votes,['голос','голоса','голосов']);
 const open=state.voting===true&&!state.paused;
 const recent=!!revealed&&now<(Number(revealed.endAt)||revealed.revealAt)+9000;
 const winner=revealed&&(revealed.winner.recipe?.name||getName(revealed.winner.key));
 let voteTitle='Голосование', vote=open?'Открыто':state.paused?'На паузе':'Закрыто', voteNote=votes+' '+suffix, mode=state.paused?'pause':open?'vote':'idle';
 if(animation){mode='spin';vote='Подводим итоги';voteNote='Раунд '+natural(animation.roundNumber??animation.round)+' · результат после прокрутки';}
 else if(recent){mode=state.paused?'pause':'result';voteTitle='Рулетка · раунд '+natural(revealed.roundNumber??revealed.round);vote=winner;voteNote=revealed.winner.origin==='random'?'Случайный выбор':'Выпал в рулетке';}
 else if(!open&&winner){voteNote+=' · прошлый итог: '+winner;}
 const voteKey=recent&&!animation?revealed.winner.key:null;
 const voteRecipe=voteKey&&(recent?revealed.winner.recipe||recipeForKey(voteKey):recipeForKey(voteKey));
 return {currentThumb:hideActive?null:thumb(pickRecipe(active),active?.serving),voteThumb:thumb(voteRecipe,voteKey?.split('@')[1]),mode,round:(state.paused?'Пауза · ':'')+'Раунд '+(natural(state.roundNumber??state.round)||1),
  current:hideActive?'Итог скоро':active?pickName(active):'Стойка свободна',
  turns:hideActive?'Результат ещё не показан':total?'Ходы: '+done+' из '+total+(active?.serving==='shot'&&done>0?' · Отдых':serving[active?.serving]?' · '+serving[active.serving]:''):active?'Напиток начат':'Нет начатого напитка',
  done,total,voteTitle,vote,voteNote};
}
const fixtureMenu={drinks:[{id:'soft',name:'Velvet Hex',color:'#b65876',preferredServing:'low'},{id:'pink',name:'Femme Soule',color:'#eb6495',preferredServing:'highball'},{id:'violet',name:'Midnight Violet',color:'#774fbc',preferredServing:'low'}]};
function fixture(mode,now){
 const active={drinkId:'soft',serving:'rocks',turnsTotal:4,turnsDone:2};
 
 const event={id:'fixture-roll',mode:'vote',round:7,revealAt:mode==='spin'?now+3600000:now-3000,endAt:now+3600000,winner:{recipe:fixtureMenu.drinks[1],origin:'votes',key:'pink@highball'}};
 if(mode==='idle')return {round:8,voting:false,tally:{},catalog:fixtureMenu,queue:[]};
 return {round:8,paused:mode==='pause',voting:true,active:{...active,serving:'low'},
  catalog:fixtureMenu,tally:{'pink@highball':12,'violet@low':8,random:3},rouletteEvents:['spin','result'].includes(mode)?[event]:[]};
}
window.PandemoniumObsStatus={buildModel,fixture};
if(!byId('broadcast'))return;
const parameters=new URLSearchParams(location.search),parameter=parameters.get('preview'),panel=parameters.get('panel');
byId('broadcast').dataset.panel=['current','vote'].includes(panel)?panel:'all';
if(panel==='next'){byId('broadcast').hidden=true;return;}
const preview=['1','vote','result','pause','idle','spin'].includes(parameter);
const client=preview?null:new PandemoniumSupabase(window.PANDEMONIUM_CONFIG,{storage:{getItem:()=>null}});
const fixedNow=Date.now();
let state=preview?fixture(parameter==='1'?'vote':parameter,fixedNow):null,catalog=null,version=-1,offset=0,lastSync=0,requestError=false;
function showThumb(id,art){
 const node=byId(id),img=node.firstElementChild;
 if(!art){node.hidden=true;img.removeAttribute('src');node.removeAttribute('data-type');node.style.removeProperty('--pg-fill');return;}
 const src='./tavern/catalog-glass/'+art.type+'-art.webp';
 if(img.getAttribute('src')!==src)img.setAttribute('src',src);
 node.dataset.type=art.type;node.style.setProperty('--pg-fill',art.color);node.hidden=false;
}
function render(){
 const now=Date.now(),m=buildModel(state,catalog,preview?fixedNow:now+offset);
 const connection=byId('connection');let warning='';
 if(preview)warning='Демо';
 else if(!client.configured)warning='Нет подключения к бару';
 else if(requestError||lastSync&&now-lastSync>Math.max(18000,client.pollMs*3))warning=state?'Связь потеряна · данные могут устареть':'Бар недоступен';
 connection.hidden=!warning;useText('connection',warning);
 for(const [id,value] of [['round',m.round],['current',m.current],['turns',m.turns],['vote-title',m.voteTitle],['vote',m.vote],['vote-note',m.voteNote]])useText(id,value);
 for(const [id,art] of [['current-thumb',m.currentThumb],['vote-thumb',m.voteThumb]])showThumb(id,art);
 byId('broadcast').dataset.mode=m.mode;
 const meter=byId('turnmeter');meter.max=m.total||1;meter.value=m.done;meter.hidden=!m.total;
}
async function poll(){
 try{
  const fresh=await client.snapshot(version);
  if(!fresh.unchanged)state=fresh;
  if(Number.isFinite(fresh.version))version=fresh.version;
  if(Number.isFinite(fresh.serverNow))offset=fresh.serverNow-Date.now();
  lastSync=Date.now();requestError=false;
 }catch{requestError=true;}
 finally{render();setTimeout(poll,client.pollMs);}
}
render();
if(!preview){
 fetch('./menu.json').then(r=>r.ok?r.json():null).then(m=>{catalog=m;render();}).catch(()=>{});
 if(client.configured)void poll();
 setInterval(render,500);
}
})();
