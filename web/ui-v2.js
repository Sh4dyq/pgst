
const V=window.BarDomain;let vf='all',vs='all',forms={},pending=null,scope='global',target='';
only=true;
const selectedIngredients=new Set();let ingredientFilterOpen=false;
function ingredientMatch(d){const groups=new Map();for(const id of selectedIngredients){const i=ingredient(id);if(!i)continue;if(!groups.has(i.group))groups.set(i.group,[]);groups.get(i.group).push(id);}return [...groups.values()].every(ids=>ids.some(id=>d.parts.some(p=>p.id===id&&p.amount>0)));}
function ingredientFilterCaption(){return "Ингредиенты"+(selectedIngredients.size?" · "+selectedIngredients.size:"");}
function ingredientFilters(){return `<details class="ingredient-filter" id="ingredient-filter" ${ingredientFilterOpen?'open':''}><summary>${ingredientFilterCaption()}</summary><div class="ingredient-filter-tools"><span>Внутри группы — любой выбранный, между группами — вместе.</span>${vb('Сбросить ингредиенты','clearIngredients','','small ghost',!selectedIngredients.size)}</div><div class="ingredient-filter-groups">${[['Алкоголь','Алкоголь'],['Сиропы','Сиропы'],['Основы','Соки и газировки'],['Энергетики','Энергетики'],['Сладости','Сладости']].map(([group,label])=>`<fieldset><legend>${label}</legend>${menu.ingredients.filter(i=>i.group===group&&i.id!=='i5'&&menu.drinks.some(d=>d.parts.some(p=>p.id===i.id&&p.amount>0))).map(i=>`<label class="ingredient-check"><input type="checkbox" data-ingredient-filter="${i.id}" ${selectedIngredients.has(i.id)?'checked':''}><span>${esc(i.name)}</span></label>`).join('')}</fieldset>`).join('')}</div></details>`;}

function vstate(){return s?.schemaVersion===2?s:V.initialState(menu);}
function vform(d){return vf!=='all'&&V.allowedServings(d).includes(vf)?vf:forms[d.id]||V.defaultServing(d);}
function vk(id,t){return V.variantKey(id,t||V.defaultServing(drink(id)));}
function vb(text,a,id='',cls='ghost',off=false){return btn(text,'v2-'+a,id,cls,off);}
function shortDrinkProfile(d){const text=String(d.profile||d.category||'').trim().replace(/\s+/g,' ');const first=text.split(/;|[.!?]\s/)[0];return first.length>76?first.slice(0,74).replace(/\s+\S*$/,'')+'\u2026':first.replace(/[.]$/,'');}
function drinkOptions(rows,selected){return rows.map(d=>{const short=shortDrinkProfile(d);return '<option value="'+esc(d.id)+'"'+(d.id===selected?' selected':'')+'>'+esc(d.name+(short?' \u00b7 '+short:''))+'</option>';}).join('');}
function vo(map,selected){return Object.entries(map).map(([k,n])=>`<option value="${esc(k)}" ${k===selected?'selected':''}>${esc(n)}</option>`).join('');}
function wait(){return Math.max(0,Math.ceil(((s?.nextVoteAt||0)-Date.now())/1000));}
function strengthLabelFor(n,exact=Boolean(host&&s?.admin)){
 const group=V.strengthGroup(Number.isFinite(n)?n:null);
 return exact&&Number.isFinite(n)?fmt(n)+'%':({light:'Лёгкий',medium:'Средний',strong:'Крепкий',unknown:'Крепость не указана'})[group];
}
function turnLabel(value){const n=Number(value),i=Math.abs(n)%100,d=i%10;return fmt(n)+' '+(i>=11&&i<=14?'ходов':d===1?'ход':d>=2&&d<=4?'хода':'ходов');}
function turnActionLabel(order,form){const done=order.turnsDone||0,total=order.turnsTotal||1,last=done+1>=total;if((order.serving||form)==='shot'&&total>1)return done?(last?'Завершить отдых':'Отметить отдых'):'Шот выпит';return last?'Завершить · 1 ход':'Отметить 1 ход';}
function strength(id,recipe){return strengthLabelFor(V.cocktailStrength(vstate(),menu,id,recipe));}
function cost(id,t){return s?.variantPrices?.[vk(id,t)]??300;}
function promotionQuote(offer,quote){
 if(!offer||typeof offer.id!=='string'||!offer.id||((offer.kind==='ordinary'?2500:offer.kind==='devilish'?6660:-1)!==offer.discountBps)||!quote||
   !Number.isFinite(quote.price)||!Number.isFinite(quote.basePrice)||quote.price<0||quote.price>=quote.basePrice)return null;
 return {kind:offer.kind,price:quote.price,basePrice:quote.basePrice};
}
function menuPromotion(id,t){
 const offer=s?.promotion,key=vk(id,t);
 return !host&&offer?.drinkId===id&&Object.hasOwn(offer.prices||{},key)?promotionQuote(offer,offer.prices[key]):null;
}
function promotionStamp(offer,compact=false){
 if(!offer)return '';
 const full=offer.kind==='devilish'?'Дьявольская скидка −66,6%':'Скидка −25%'; return '<span class="pg-promotion-stamp is-'+offer.kind+'"'+(compact?' aria-label="'+esc(full)+'" title="'+esc(full)+'"':'')+'>'+(compact?(offer.kind==='devilish'?'−66,6%':'−25%'):full)+'</span>';
}
function promotionPriceMarkup(offer){
 if(!offer)return '';
 return '<span class="pg-promotion-price"><del><span class="visually-hidden">Старая цена: </span>'+esc(rub(offer.basePrice))+'</del><strong><span class="visually-hidden">Цена со скидкой: </span>'+esc(rub(offer.price))+'</strong></span>';
}

function pgFireEdge(count, minWidth=15){
 return '<span class="pg-fire-edge" aria-hidden="true">'+Array.from({length:count},(_,i)=>{
 const slot=(i+.5)*100/count, w=minWidth+((i*3)%7), speed=(1.03+((i*7)%11)*.043).toFixed(3);
 const delay=(.07+((i*17+2)%29)*.037).toFixed(3), opacity=(.62+((i*11)%8)*.047).toFixed(3);
 return '<i style="--x:'+slot.toFixed(2)+'%;--w:'+w+'%;--t:'+speed+'s;--d:-'+delay+'s;--o:'+opacity+';--flip:'+(i%2?-1:1)+'"></i>';
 }).join('')+'</span>';
}

function orderButton(id,t,cls,off,offer,tagOnCorner=false){
 const sale=offer&&tagOnCorner;
 const tag=sale?'<span class="pg-sale-corner">'+promotionStamp(offer,true)+(offer.kind==='devilish'?pgFireEdge(10,22):'')+'</span>':'';
 const label=offer?(sale?'<span class="pg-order-text">Заказать</span> ':'Заказать ')+promotionPriceMarkup(offer)+tag:'Заказать · '+esc(rub(cost(id,t))).replace(/\s+₽$/,'\u00a0₽');
 const isNote=tagOnCorner||cls==='pg-deal-order';
 const amountText=rub(offer?offer.price:cost(id,t));
 const amount=esc(amountText);
 const size=Math.max(6,Math.min(11,44/(amountText.replace(/\s/g,'').length)));
 const action='Заказать';
 const noteLabel=isNote?'<span class="visually-hidden">'+action+' · '+amount+'</span><span class="pg-note-face" aria-hidden="true"><strong class="pg-note-amount" style="--pg-note-size:'+size+'px">'+amount+'</strong></span>'+tag:label;
 return vb(noteLabel,'donate',vk(id,t),cls+(offer?' pg-order-sale':'')+(sale?' pg-order-tagged pg-order-'+(offer.kind==='devilish'?'devilish':'ordinary'):''),off);
}
const baseFilter=filtered;
filtered=function(){return baseFilter().filter(d=>ingredientMatch(d)&&(vf==='all'||V.allowedServings(d).includes(vf))&&(vs==='all'||V.strengthGroup(V.cocktailStrength(vstate(),menu,d.id))===vs));};
card=function(d,t=vform(d)){if(window.PandemoniumTavern?.drinkListing)return window.PandemoniumTavern.drinkListing(d,t);if(typeof t!=='string')t=vform(d);if(forms[d.id])t=forms[d.id];const k=vk(d.id,t),selected=s?.myVote===k;return `<article class="drink-card ${selected?'voted':''}"><div class="card-art">${vGlass(d,t)}<span class="v2-badge" title="Крепость готового коктейля до таяния льда">${strength(d.id)}</span>${vb('Рецепт','recipe',k,'icon recipe-link')}</div><div class="card-body"><h2>${esc(d.name)}</h2><small class="turn-label">${turnLabel(V.plannedTurns(vstate(),menu,{drinkId:d.id,serving:t}))}</small><p>${esc(d.profile)}</p><select data-form-choice="${d.id}" aria-label="Подача">${vo(Object.fromEntries(V.allowedServings(d).map(x=>[x,V.SERVINGS[x]])),t)}</select><div class="card-meta">${vb((s?.tally?.[k]||0)+' голосов','voters',k,'text-button')}${vb('Заказать · '+rub(cost(d.id,t)),'donate',k,'text-button',!online)}</div>${vb(selected?'Отменить голос':'Голосовать',selected?'cancel':'vote',k,'vote-button',voteBlocked(selected?'cancel':'vote',k))}</div></article>`;};
let revealTimer,revealTarget=0;
function visibleCocktail(surface='center'){
 const order=s?.active;if(order?.source==='donation')return null;
 const draw=order?.spinId&&s?.rouletteEvents?.find(e=>e.id===order.spinId&&e.mode==='vote');
 if(!draw)return order;
 const shown=draw.revealAt+Math.max(0,draw.timings?.revealMs||0);
 const at=surface==='side'?Math.max(shown,Number(draw.endAt)||0):draw.revealAt;
 const left=at-(window.PandemoniumRoulette?.getServerTime()??Date.now());
 if(left<=0)return order;
 if(!revealTarget||at<revealTarget){
  clearTimeout(revealTimer);revealTarget=at;
  revealTimer=setTimeout(()=>{revealTarget=0;render();},left+25);
 }
 return null;
}
function next(){return '<div class="turn-panels">'+activePanel()+'</div>';}
function activePanel(){const q=visibleCocktail();if(!q)return '';const done=q.turnsDone||0,total=q.turnsTotal||1;return `<section class="active-panel"><span class="eyebrow">СЕЙЧАС В БОКАЛЕ</span><h2>${esc(drink(q.drinkId).name)}</h2><p>${V.SERVINGS[q.serving||V.defaultServing(drink(q.drinkId))]} · ходов ${done} / ${total}</p><progress value="${done}" max="${total}" aria-label="Выпито ходов"></progress>${host?`<div class="toolbar">${vb(turnActionLabel(q,V.defaultServing(q.recipeSnapshot||drink(q.drinkId))),'turn',q.id,'primary',busy||s.paused)}${vb('Прервать','stop',q.id,'ghost',busy)}</div>`:''}</section>`;}

function drum(){return '<img class="v2-drum" src="./roulette-scene/drum.png" width="155" height="155" alt="">';}
function roulette(){const counts=s?.tally||{},n=Object.values(counts).reduce((a,b)=>a+b,0),chance=n?1/6+5/6*(counts.random||0)/n:1;return `<section class="roulette-panel">${drum()}<div><span class="eyebrow">КАМОРА СЛУЧАЯ</span><h2>DEMON’S CHOICE</h2><p>${fmt(chance*100)}% на случайный</p><div class="toolbar">${vb(s?.myVote==='random'?'Отменить случай':'Довериться Фамм',s?.myVote==='random'?'cancel':'random',s?.myVote==='random'?'random':'','primary',busy||!online||wait()>0||s?.paused||!s?.voting)}${vb('♛ Донатная рулетка','spinDonate','','ghost',busy||!online||s?.paused)}${host?vb('Завершить раунд','round','','ghost',busy||s?.paused):''}</div></div></section>`;}
const baseMenu=menuPage;
menuPage=function(){let h=baseMenu(),b=h.indexOf('<div class="section-heading">');const rec=V.recommendations(vstate(),menu,4);h=`<div class="v2-features">${next()}${roulette()}</div><section class="recommendation-section"><h2>Рекомендации</h2><div class="v2-recommend-grid">${rec.map(x=>card(drink(x.drinkId),x.serving)).join('')}</div></section>`+h.slice(b);return h.replace('<div class="filters">',`<div class="v2-filters"><select id="vf">${vo({all:'Любая подача',...V.SERVINGS},vf)}</select><select id="vs">${vo({all:'Любая крепость',...V.STRENGTHS},vs)}</select></div>${ingredientFilters()}<div class="filters">`);};
rail=function(){return `<section class="round-panel"><h2>Чат выбирает</h2><p>Раунд ${(s?.roundNumber??s?.round??1)} · ${voteTotal()} голосов</p>${vb(s?.myNickname?esc(s.myNickname):'Ввести ник','nickname','','primary',!backendReady)}<p data-countdown></p>${s?.myVote?vb('Отменить выбор','cancel',s.myVote,'ghost',voteBlocked('cancel',s.myVote)):''}</section>${next()}`;};
stockPage=function(){return heading('','Ингредиенты','')+['Алкоголь','Сиропы','Основы','Энергетики','Сладости','Прочее'].map(g=>`<section class="stock-group"><h2>${g}</h2><div class="v2-stock-grid">${menu.ingredients.filter(i=>i.group===g).map(i=>`<button class="v2-stock ${s.stocks[i.id].available?'present':'ended'}" data-action="stockToggle" data-id="${i.id}" aria-pressed="${s.stocks[i.id].available}"><b>${esc(i.name)}</b><small>${s.stocks[i.id].available?'Есть':'Закончилось'} · ${fmt(s.summary?.ingredientUsage?.[i.id]||0)} раз</small></button>`).join('')}</div></section>`).join('');};
historyPage=function(){const sum=s.summary;return heading('Журнал смены','Выпито за сессию','Порции и отметки за текущую сессию бара.')+`<div class="v2-stats"><div><strong>${fmt(sum.portions)}</strong>Всего порций</div>${Object.entries(V.SERVINGS).map(([k,n])=>`<div><strong>${fmt(sum.byServing[k]||0)}</strong>${n}</div>`).join('')}</div><div class="toolbar">${btn('Добавить вручную','manual','','primary')}${btn('Экспорт','export','','ghost')}${vb('Сбросить сессию','resetSession','','ghost',busy)}</div><section class="settings-panel"><h2>Записи смены</h2>${s.history.slice().reverse().map(e=>`<div class="history-row ${e.undone?'undone':''}"><span><b>${esc((e.recipeSnapshot||drink(e.drinkId)).name)}${e.quantity===0?' · отдых':' × '+fmt(e.quantity)}</b><small>${V.SERVINGS[e.serving||V.defaultServing(drink(e.drinkId))]}</small></span>${btn('Отменить','undo',e.id,'small ghost',e.undone||busy)}</div>`).join('')||'<p>Пока ничего не отмечено.</p>'}</section>`;};
let priceSearch='',adminPanel='prices',priceBrowse=false,priceServing='all',priceStrength='all';
function drinkSearchMatch(d,q){return !q||[d.name,d.profile,d.category,...d.parts.map(p=>ingredient(p.id).name)].join(' ').toLocaleLowerCase('ru').includes(q.toLocaleLowerCase('ru').trim());}
function drinkPriceList(){return visibleDrinks().filter(d=>(priceServing==='all'||V.allowedServings(d).includes(priceServing))&&(priceStrength==='all'||V.strengthGroup(V.cocktailStrength(vstate(),menu,d.id))===priceStrength));}
function priceMatches(rows){
 if(!priceSearch.trim()&&!priceBrowse)return '';
 if(!rows.length)return '<p class="pg-editor-hint">Ничего не нашлось. Попробуй убрать фильтр.</p>';
 return (priceBrowse?rows:rows.slice(0,6)).map(d=>'<button type="button" class="ghost small" data-action="v2-pricePick" data-id="'+esc(d.id)+'" aria-pressed="'+(d.id===target)+'"><b>'+esc(d.name)+'</b><small>'+esc(shortDrinkProfile(d)||d.category)+'</small></button>').join('');
}
function pricesDrinkInfo(d){
 if(!d)return '';const kind=V.defaultServing(d),q=menuPromotion(d.id,kind),strength=V.STRENGTHS[V.strengthGroup(V.cocktailStrength(vstate(),menu,d.id))];
 return `<article class="pg-admin-drink"><span class="eyebrow">${esc(d.category)} · ${esc(V.SERVINGS[kind])} · ${esc(strength)}</span><b>${esc(d.name)}</b><p>${esc(d.profile||'Вкусовой профиль не записан.')}</p><small>${d.parts.filter(x=>x.amount>0).map(x=>esc(ingredient(x.id).name)).join(' · ')}</small><div class="pg-admin-live"><span>Зритель сейчас платит</span><strong>${rub(q?.price??cost(d.id,kind))}</strong>${q?'<small>Со скидкой</small>':''}</div></article>`;
}
function priceTarget(){
 const key=target||(scope==='serving'?'low':scope==='strength'?'light':visibleDrinks()[0]?.id||''),d=scope==='drink'?drink(key):null;
 const inherited=scope==='drink'&&d?V.effectiveRule(vstate(),menu,key,V.defaultServing(d)):s.settings;
 return {scope,key,rule:scope==='global'?s.settings:s.pricing?.[scope]?.[key]||inherited,custom:scope!=='global'&&!!s.pricing?.[scope]?.[key]};
}
const priceNum=(key,label,value,max=1000000)=>`<label class="pg-admin-number">${label}<input name="${key}" type="number" min="0" max="${max}" step="1" value="${value}" required></label>`;
function recalcPrice(f){const o=f.querySelector('[data-price-preview]');if(!o||!f.dataset.sample)return;const d=drink(f.dataset.sample);if(!d)return;
 const rule=Object.fromEntries([...new FormData(f)].map(([key,v])=>[key,v===''?NaN:Number(v)]));if(Object.values(rule).some(v=>!Number.isInteger(v)||v<0)){o.textContent='—';return;}
 const sc=f.dataset.scope,key=f.dataset.key,copy={...s,settings:sc==='global'?rule:s.settings,pricing:sc==='global'?s.pricing:{...s.pricing,[sc]:{...s.pricing?.[sc],[key]:rule}}};o.textContent=rub(V.price(copy,d.id,menu,V.defaultServing(d)));
}
function renderPriceRules(){
 const list=drinkPriceList();if(scope==='drink'&&list.length&&!list.some(d=>d.id===target))target=list.find(d=>drinkSearchMatch(d,priceSearch))?.id||list[0].id;
 const t=priceTarget(),specific=scope==='drink',sample=specific?drink(t.key):list.find(d=>scope==='global'||scope==='serving'&&V.defaultServing(d)===t.key||scope==='strength'&&V.strengthGroup(V.cocktailStrength(vstate(),menu,d.id))===t.key);
 const priceSelect=specific?`<div class="pg-price-picker"><label for="pg-price-search">Название, вкус или ингредиент</label><input type="search" id="pg-price-search" value="${esc(priceSearch)}" placeholder="Например: фиалка" aria-controls="pg-price-results">
 <div class="pg-price-picker-actions">${vb(priceBrowse?'Свернуть список':'Все напитки','priceBrowse','','ghost small')}<span id="pg-price-matches" aria-live="polite">${priceSearch?'Найдено: '+list.filter(d=>drinkSearchMatch(d,priceSearch)).length:list.length+' в списке'}</span></div>
 <details class="pg-price-filterbox" ${priceServing!=='all'||priceStrength!=='all'?'open':''}><summary>Фильтры</summary><div class="pg-price-filter-grid"><label>Подача<select id="pg-price-serving">${vo({all:'Любая',...V.SERVINGS},priceServing)}</select></label><label>Крепость<select id="pg-price-strength">${vo({all:'Любая',...V.STRENGTHS},priceStrength)}</select></label></div></details>
 <div class="pg-admin-search-matches" id="pg-price-results">${priceMatches(list.filter(d=>drinkSearchMatch(d,priceSearch)))}</div></div>`:scope!=='global'?`<label>${scope==='serving'?'Подача':'Крепость'}<select id="priceTarget">${vo(scope==='serving'?V.SERVINGS:V.STRENGTHS,t.key)}</select></label>`:'';
 return `<section id="pg-orders" class="pg-admin-orders"><header><h2>Цены напитков</h2><p>Базовое правило действует на весь бар, пока у напитка или его группы нет своего.</p></header><nav class="v2-tabs" aria-label="Применить к">${[['global','Весь бар'],['serving','По подаче'],['strength','По крепости'],['drink','Один напиток']].map(([k,n])=>vb(n,'scope',k,k===scope?'primary small':'ghost small')).join('')}</nav>
 <div class="pg-admin-price-columns"><section class="settings-panel"><h3>${specific?'Выбор напитка':'К чему применяется'}</h3>${priceSelect||'<p>К напиткам без более конкретного правила.</p>'}${specific?pricesDrinkInfo(sample):''}</section>
 ${specific&&!list.length?'<section class="settings-panel"><p>По этим фильтрам напитков нет.</p></section>':`<form class="settings-panel pg-admin-rule" data-v2-submit="price" data-scope="${t.scope}" data-key="${esc(t.key)}" data-sample="${esc(sample?.id||'')}"><h3>${scope==='global'?'Базовое правило':t.custom?'Своё правило':'Новое правило'}</h3>${priceNum('base','Цена в начале смены, ₽',t.rule.base)}
 <details><summary>Повышение после покупок</summary><p>По всему бару: ${t.rule.globalEvery&&t.rule.globalStep?'+'+rub(t.rule.globalStep)+' каждые '+t.rule.globalEvery:'выключено'} · по напитку: ${t.rule.drinkEvery&&t.rule.drinkStep?'+'+rub(t.rule.drinkStep)+' каждые '+t.rule.drinkEvery:'выключено'}</p><fieldset><legend>После заказов по всему бару</legend>${priceNum('globalEvery','Каждые N заказов',t.rule.globalEvery,10000)}${priceNum('globalStep','Прибавить, ₽',t.rule.globalStep)}</fieldset><fieldset><legend>После покупок этого напитка</legend>${priceNum('drinkEvery','Каждые N покупок напитка',t.rule.drinkEvery,10000)}${priceNum('drinkStep','Прибавить, ₽',t.rule.drinkStep)}</fieldset><small>Порог 0 отключает соответствующее повышение.</small></details>
 ${sample?`<p class="pg-admin-preview">${specific?'После сохранения':'Пример: '+esc(sample.name)} · без скидки <strong data-price-preview>${rub(V.price(s,sample.id,menu,V.defaultServing(sample)))}</strong></p>`:''}
 <div class="toolbar"><button class="primary">Сохранить цены</button>${t.custom?vb('Убрать своё правило','reset',t.scope+'|'+t.key,'ghost'):''}</div></form>`}</div></section>`;
}
function nickname(a){pending=a;showModal('Ник зрителя',s?.myNickname&&!s?.canRename?`<h2>${esc(s.myNickname)}</h2><p>Ник закреплён за этой сессией браузера.</p>`:`<h2>Как тебя называть?</h2><form data-v2-submit="nickname"><label>Ник<input name="nickname" minlength="2" maxlength="24" value="${esc(s?.myNickname||'')}" required autocomplete="nickname"></label><button class="primary full">Сохранить</button></form>`,'nickname');}
function voteBlocked(action,key){if(busy||!online||!s?.voting||s.paused||wait()>0)return true;if(action==='cancel')return !s.myVote||(Boolean(key)&&s.myVote!==key);if(action==='vote'){const v=V.parseVariant(menu,key);return !v||missing(v.drink).length>0;}return false;}
async function choice(a){if(!s?.myNickname){nickname(a);return false;}return act({...a,round:s.round},'Выбор обновлён');}
function recipe(key){if(typeof key==='object')key=vk(key.id);const v=V.parseVariant(menu,key);if(!v)return;if(window.PandemoniumTavern){const control=host?vb('В очередь','enqueue',key,'primary',busy||s?.paused||missing(v.drink).length):vb(s?.myVote===key?'Отменить голос':'Голосовать',s?.myVote===key?'cancel':'vote',key,'primary',voteBlocked(s?.myVote===key?'cancel':'vote',key));showModal(v.drink.name,window.PandemoniumTavern.recipeMarkup(v.drink,v.serving,V.SERVINGS[v.serving]+' · '+strength(v.drinkId)+' · '+turnLabel(V.plannedTurns(vstate(),menu,v)),V.recipeForServing(menu,v.drinkId,v.serving),'Из коктейльной карты',control),'recipe');return;}showModal(v.drink.name,`<div class="modal-art">${vGlass(v.drink,v.serving)}</div><h2>${esc(v.drink.name)}</h2><p>${V.SERVINGS[v.serving]} · ${strength(v.drinkId)} · ${turnLabel(V.plannedTurns(vstate(),menu,v))}</p><div class="ingredient-chips">${v.drink.parts.map(p=>`<span>${esc(ingredient(p.id).name)}</span>`).join('')}</div><details><summary>Точная рецептура</summary><div class="recipe-parts">${V.recipeForServing(menu,v.drinkId,v.serving).map(p=>`<div><span>${esc(ingredient(p.id).name)}</span><b>${(p.unit||ingredient(p.id).unit)==='наличие'?'по уровню':fmt(p.amount)+' '+(p.unit||ingredient(p.id).unit)}</b></div>`).join('')}</div><p>${esc(v.drink.method)}</p></details><div class="toolbar">${host?vb('В очередь','enqueue',key,'primary'):vb('Выбрать','vote',key,'primary',wait()>0)}</div>`,'recipe');}
function donatexPage(){
 const config=window.PANDEMONIUM_CONFIG,preview=['127.0.0.1','localhost','[::1]'].includes(location.hostname)&&config?.supabaseUrl==='https://pgst-preview.invalid';
 try{const u=new URL(String(config?.donatexUrl||(preview?'https://donatex.gg/donate/sh4dy':'')));if(u.origin==='https://donatex.gg'&&u.pathname.startsWith('/donate/')&&!u.username&&!u.password)return u.href;}catch{}return '';
}
function setDonateFallback(message,text='',url=''){
 document.getElementById('pg-donatex-fallback')?.remove();
 if(!message)return;
 const box=document.createElement('section');box.id='pg-donatex-fallback';box.className='pg-donatex-fallback';box.setAttribute('aria-label','Данные заказа');
 box.innerHTML=`<strong>${esc(message)}</strong>${text?`<button type="button" class="pg-donatex-text" aria-label="Скопировать текст заказа" data-pg-donatex-text>${esc(text)}</button>`:''}${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Открыть DonateX</a>`:''}`;
 document.body.append(box);
 const field=box.querySelector('[data-pg-donatex-text]');
 field?.addEventListener('click',async()=>{if(await copyDonationText(field))toast('Текст для доната скопирован');else toast('Не удалось скопировать. Выдели текст и скопируй вручную.');});
 box.addEventListener('keydown',e=>{if(e.key==='Escape'){box.remove();e.stopPropagation();}});
}
let openingDonation=false;
async function viewerDonation(key,kind,title){
 const url=donatexPage();if(!url){toast('Ссылка на DonateX не настроена.');return;}
 if(openingDonation)return;openingDonation=true;
 let popup=null,provideClipboardText;
 // Start the clipboard write and open the tab while the click still grants activation.
 const result=new Promise(resolve=>{provideClipboardText=resolve;});
 let earlyCopy=Promise.resolve(false);
 try{if(typeof ClipboardItem==='function'&&navigator.clipboard?.write)earlyCopy=navigator.clipboard.write([new ClipboardItem({'text/plain':result.then(text=>{if(!text)throw new Error('No order');return new Blob([text],{type:'text/plain'});})})]).then(()=>true,()=>false);}catch{}
 try{popup=window.open('about:blank','_blank');if(popup){popup.opener=null;popup.document.title='Pandemonium → DonateX';popup.document.body.textContent='Готовим заявку для DonateX…';}}catch{}
 setDonateFallback('');
 try{
  const match=i=>i.kind===kind&&(kind==='roulette'||i.key===key)&&i.expiresAt>Date.now();
  let intent=(s?.myIntents||[]).find(match);
  if(!intent){
   if(!await act({type:'createIntent',kind,key:kind==='roulette'?undefined:key},'Заявка создана')){popup?.close();return;}
   intent=(s?.myIntents||[]).filter(match).at(-1);
  }
  if(!intent){popup?.close();toast('Не удалось получить заявку. Попробуй ещё раз.');return;}
  const tag=/^[1-9][0-9]{7}$/.test(intent.paymentCode||'')?'[Бар: '+intent.paymentCode+']':'[PGST:'+intent.id+']';
  const text=tag+' '+title;
  provideClipboardText(text);
  let copied=await Promise.race([earlyCopy,new Promise(resolve=>setTimeout(()=>resolve(false),700))]);
  if(popup&&!popup.closed){
   if(!copied){
    try{await popup.navigator.clipboard.writeText(text);copied=true;}catch{}
    if(!copied){const field=popup.document.createElement('input');field.value=text;popup.document.body.append(field);field.focus();field.select();try{copied=popup.document.execCommand('copy');}catch{}}
   }
   if(copied){popup.location.replace(url);setDonateFallback('Сумма доната: '+rub(intent.price),text);return;}
   popup.close();
  }
  setDonateFallback(copied?'Разреши открытие вкладок или открой DonateX по ссылке. Сумма: '+rub(intent.price):'Скопируй код и название перед переходом. Сумма: '+rub(intent.price),text,url);
 }catch{popup?.close();toast('Не удалось открыть DonateX. Попробуй ещё раз.');}
 finally{provideClipboardText('');openingDonation=false;}
}
function manualDonationDialog(){
 if(!host||!s?.admin||busy||s.paused)return;
 const variants=V.availableVariants(vstate(),menu).sort((a,b)=>drink(a.drinkId).name.localeCompare(drink(b.drinkId).name,'ru'));
 if(!variants.length){toast('Нет доступных напитков');return;}
 const heading='Добавить донатный напиток';
 const suggestion=(v,i)=>`<button id="pg-manual-option-${i}" type="button" class="pg-manual-option" role="option" aria-selected="false" tabindex="-1" data-index="${i}"><strong>${esc(v.name)}</strong><small>${esc(v.serving)}</small></button>`;
 const items=variants.map(v=>({key:v.key,name:drink(v.drinkId).name,serving:V.SERVINGS[v.serving]}));
 const normalize=value=>value.trim().toLocaleLowerCase('ru').replace(/ё/g,'е');
 showModal(heading,`<h2>${heading}</h2><p>Напиток попадёт в донатную очередь без записи о платеже.</p><form data-v2-submit="manualDonation"><label for="pg-manual-drink">Напиток</label><input id="pg-manual-drink" type="search" role="combobox" aria-controls="pg-manual-options" aria-expanded="false" aria-autocomplete="list" placeholder="Начни вводить название" autocomplete="off"><input type="hidden" name="key"><div id="pg-manual-options" class="pg-manual-options" role="listbox" aria-label="Подходящие напитки" hidden></div><p data-no-manual-options class="muted" role="status" hidden>Ничего не найдено</p><label>Ник донатера (необязательно)<input name="donor" maxlength="60"></label><button class="primary full" type="submit" disabled>Добавить в донатную очередь</button></form>`,'manualDonation');
 const form=document.querySelector('form[data-v2-submit="manualDonation"]');
 const input=form.querySelector('#pg-manual-drink'),list=form.querySelector('#pg-manual-options'),empty=form.querySelector('[data-no-manual-options]'),submit=form.querySelector('[type=submit]');
 let shown=[],cursor=-1;
 function reveal(open){
  list.hidden=!open||!shown.length;empty.hidden=!open||!!shown.length;
  input.setAttribute('aria-expanded',String(!list.hidden));
 }
 function highlight(index){
  cursor=index;
  for(const [i,option] of Array.from(list.children).entries())option.setAttribute('aria-selected',String(i===cursor));
  const option=list.children[cursor];
  if(option){input.setAttribute('aria-activedescendant',option.id);option.scrollIntoView({block:'nearest'});}
  else input.removeAttribute('aria-activedescendant');
 }
 function refresh(){
  const q=normalize(input.value);
  const words=q.split(/\s+/).filter(Boolean);
  shown=items.filter(v=>words.every(w=>normalize(v.name+' '+v.serving).includes(w)));
  list.innerHTML=shown.map(suggestion).join('');
  list.scrollTop=0;highlight(-1);reveal(true);
 }
 function choose(index){
  const item=shown[index];if(!item)return;
  form.elements.key.value=item.key;input.value=item.name+' · '+item.serving;submit.disabled=false;highlight(-1);reveal(false);
 }
 input.addEventListener('input',()=>{form.elements.key.value='';submit.disabled=true;refresh();});
 input.addEventListener('focus',()=>{if(!form.elements.key.value)refresh();});
 input.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   if(list.hidden)refresh();
   if(shown.length)highlight(cursor<0?(e.key==='ArrowDown'?0:shown.length-1):Math.max(0,Math.min(shown.length-1,cursor+(e.key==='ArrowDown'?1:-1))));
  }else if(e.key==='Enter'&&!form.elements.key.value){
   if(!list.hidden)choose(cursor>=0?cursor:shown.length===1?0:-1);
  }else if(e.key==='Escape'&&(!list.hidden||!empty.hidden)){highlight(-1);reveal(false);}
  else return;
  e.preventDefault();e.stopPropagation();
 });
 list.addEventListener('mousedown',e=>{if(e.target.closest('[role=option]'))e.preventDefault();});
 list.addEventListener('click',e=>{const option=e.target.closest('[data-index]');if(option)choose(Number(option.dataset.index));});
 input.focus();
}

document.addEventListener('submit',async e=>{
 const form=e.target;if(form.dataset.v2Submit!=='manualDonation')return;
 e.preventDefault();e.stopImmediatePropagation();
 if(!host||!s?.admin||busy||s.paused)return;
 const fields=new FormData(form),key=String(fields.get('key')||'');
 let v;try{v=V.parseVariant(menu,key);}catch{toast('Выбери напиток из списка');return;}
 if(await act({type:'queueManualDonation',drinkId:v.drinkId,serving:v.serving,donor:String(fields.get('donor')||'')},'Напиток добавлен в донатную очередь'))closeModal();
},true);
async function donation(key,random){
 const v=random?null:V.parseVariant(menu,key),kind=random?'roulette':'drink';
 if(!random&&!v){toast('Напиток недоступен.');return;}
 if(random&&!V.availableVariants(vstate(),menu).length){toast('Нет доступных напитков');return;}
 if(!host)return viewerDonation(key,kind,random?'Demon’s Choice':v.drink.name);
 const min=random?s?.roulettePrice??300:cost(v.drinkId,v.serving);
 showModal('Донатный выбор',`<h2>${random?'Оплаченный прокрут':esc(v.drink.name)}</h2><div class="big-price">${rub(min)}</div><form data-v2-submit="donation" data-key="${esc(key)}" data-random="${random?1:0}"><label>Ник донатера<input name="donor" maxlength="60"></label><label>Получено, ₽<input name="amount" type="number" min="${min}" max="100000000" step="0.01" value="${min}" required></label><button class="primary full">${random?'Подтвердить и крутить':'Подтвердить донат'}</button></form>`,'donation');
}
document.addEventListener('click',async e=>{const b=e.target.closest('button[data-action]');if(!b||!b.dataset.action.startsWith('v2-'))return;e.stopImmediatePropagation();if(b.disabled)return;const a=b.dataset.action.slice(3),id=b.dataset.id;
 if(a==='resolvePayment'){reviewDialog(id);}else if(a==='ignorePayment'){if(await act({type:'resolveDonation',donationId:id,resolution:'ignore'},'Платёж исключён'))closeModal();}else if(a==='clearIngredients'){selectedIngredients.clear();refreshMenuFilters();}else if(a==='nickname')nickname(null);else if(['vote','random','cancel'].includes(a)){if(voteBlocked(a,id))return;const modal=b.closest('.modal[data-mode=recipe]'),v=a==='vote'?V.parseVariant(menu,id):null;const action=a==='cancel'?{type:'cancelVote'}:a==='random'?{type:'spinVote'}:{type:'vote',drinkId:v.drinkId,serving:v.serving};if(await choice(action)&&modal?.isConnected)closeModal();}else if(a==='recipe')recipe(id);else if(a==='manualDonation')manualDonationDialog();else if(a==='donate')donation(id,false);else if(a==='spinDonate')donation('',true);else if(a==='round'){await act({type:'closeRound'},'Напиток выбран');}
 else if(a==='orderRecipe'){const q=[...(s.queue||[]),...(host&&s.admin?s.donationQueue||[]:[]),...[s.active,host&&s.admin?s.donationActive:null].filter(Boolean)].find(q=>q.id===id);if(q){const d=q.recipeSnapshot||drink(q.drinkId);if(window.PandemoniumTavern){const t=q.serving||V.defaultServing(d);showModal(d.name,window.PandemoniumTavern.recipeMarkup(d,t,V.SERVINGS[t]+' · '+strength(q.drinkId,d),d.parts,'Рецепт заказа',''),'recipe');return;}showModal(d.name,`<h2>${esc(d.name)}</h2><p>${V.SERVINGS[q.serving||V.defaultServing(d)]}</p><details open><summary>Рецептура этого заказа</summary>${d.parts.map(p=>`<p>${esc(ingredient(p.id).name)} — ${(p.unit||ingredient(p.id).unit)==='наличие'?'по уровню':fmt(p.amount)+' '+esc(p.unit||ingredient(p.id).unit)}</p>`).join('')}<p>${esc(d.method)}</p></details>`,'recipe');}}else if(a==='start')await act({type:'startOrder',orderId:id},'Напиток начат');else if(a==='turn')await act({type:'advanceTurn',orderId:id,expectedTurn:[s.active,s.donationActive].find(q=>q?.id===id)?.turnsDone},'Ход отмечен');else if(a==='stop'){if(confirm('Убрать начатый напиток? Уже отмеченные ходы останутся в учёте.'))await act({type:'cancelActive',orderId:id},'Напиток прерван');}else if(a==='enqueue'){const v=V.parseVariant(menu,id);await act({type:'enqueue',drinkId:v.drinkId,serving:v.serving});}else if(a==='voters')showModal('Кто выбрал',`<h2>Кто выбрал</h2>${(s.choices||[]).filter(p=>p.key===id).map(p=>`<p>${esc(p.nickname)} ${host&&p.participantId?vb(p.renameAllowed?'Отозвать смену ника':'Разрешить смену ника',p.renameAllowed?'revokeRename':'allowRename',p.participantId,'small ghost',busy):''}</p>`).join('')||'<p>Пока нет голосов.</p>'}`,'voters');
 else if(a==='resetSession'){showModal('Очистка сессии',`<h2>Сбросить сессию?</h2><p>Будут удалены история выпитого, текущий напиток, очередь, голоса и донатные счётчики. Цены вернутся к началу сессии по сохранённым правилам. Настройки, ники и наличие ингредиентов сохранятся. Отменить очистку нельзя.</p><div class="toolbar">${btn('Экспорт перед сбросом','export','','ghost')}</div><form data-v2-submit="resetSession" data-round="${s.round}"><label>Введи СБРОС<input name="confirmation" required autocomplete="off" pattern="СБРОС"></label><button class="primary full">Очистить сессию</button></form>`,'resetSession');}else if(a==='allowRename'||a==='revokeRename'){if(await act({type:'allowRename',participantId:id,allowed:a==='allowRename'},'Разрешение обновлено')){if(modalMode)closeModal();}}else if(a==='priceBrowse'){priceBrowse=!priceBrowse;const list=$('#pg-price-results');if(list)list.innerHTML=priceMatches(drinkPriceList().filter(d=>drinkSearchMatch(d,priceSearch)));b.textContent=priceBrowse?"\u0421\u0432\u0435\u0440\u043d\u0443\u0442\u044c \u0441\u043f\u0438\u0441\u043e\u043a".slice(1,-1):"\u0412\u0441\u0435 \u043d\u0430\u043f\u0438\u0442\u043a\u0438".slice(1,-1);}else if(a==='pricePick'){if(settingsDirty&&!confirm('Уйти без сохранения?'))return;settingsDirty=false;target=id;priceSearch='';priceBrowse=false;const y=window.scrollY;render();window.scrollTo({top:y,behavior:'instant'});}else if(a==='adminPanel'){if(settingsDirty&&!confirm('Уйти без сохранения?'))return;settingsDirty=false;adminPanel=id;view='prices';render();}else if(a==='scope'){if(settingsDirty&&!confirm('Уйти без сохранения?'))return;settingsDirty=false;scope=id;target='';priceSearch='';priceBrowse=false;render();}else if(a==='reset'){if(settingsDirty&&!confirm('Убрать своё правило и отбросить несохранённые правки?'))return;const [sc,key]=id.split('|');if(await act({type:'priceRule',scope:sc,key,rule:null},'Правило удалено')){settingsDirty=false;render();}}
},true);
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.ingredientFilter){if(t.checked)selectedIngredients.add(t.dataset.ingredientFilter);else selectedIngredients.delete(t.dataset.ingredientFilter);refreshMenuFilters();}else if(t.dataset.formChoice){forms[t.dataset.formChoice]=t.value;render();}else if(t.id==='vf'){vf=t.value;target='';refreshMenuFilters();}else if(t.id==='vs'){vs=t.value;target='';refreshMenuFilters();}else if(t.id==='pg-price-serving'||t.id==='pg-price-strength'){const old=t.id==='pg-price-serving'?priceServing:priceStrength;if(settingsDirty&&!confirm('Уйти без сохранения?')){t.value=old;return;}settingsDirty=false;if(t.id==='pg-price-serving')priceServing=t.value;else priceStrength=t.value;render();}else if(t.id==='pacing-drink'){if(settingsDirty&&!confirm('Уйти без сохранения?')){t.value=pacingTarget;return;}settingsDirty=false;pacingTarget=t.value;const y=window.scrollY;render();$('#pacing-drink')?.focus({preventScroll:true});window.scrollTo({top:y,behavior:'instant'});}else if(t.id==='priceTarget'){if(settingsDirty&&!confirm('Уйти без сохранения?')){t.value=target;return;}settingsDirty=false;target=t.value;render();}});
document.addEventListener('input',e=>{const t=e.target;
 if(t.id==='pg-price-search'){priceSearch=t.value;const matched=drinkPriceList().filter(d=>drinkSearchMatch(d,priceSearch));const n=$('#pg-price-matches');if(n)n.textContent=priceSearch?'Найдено: '+matched.length:matched.length+' в списке';const results=$('#pg-price-results');if(results)results.innerHTML=priceMatches(matched);return;}
 const form=t.closest('[data-v2-submit="price"],[data-v2-submit="roulettePrice"],[data-v2-submit="pacing"],[data-v2-submit="turnRule"],[data-v2-submit="security"]');
 if(!form||t.id==='pacing-drink')return;settingsDirty=true;if(form.dataset.v2Submit==='price')recalcPrice(form);});
document.addEventListener('submit',async e=>{const f=e.target;if(!['nickname','price','donation','pacing','turnRule'].includes(f.dataset.v2Submit))return;e.preventDefault();e.stopImmediatePropagation();const values=Object.fromEntries(new FormData(f)),kind=f.dataset.v2Submit;if(kind==='nickname'){const a=pending;if(await act({type:'setNickname',nickname:values.nickname},'Ник сохранён')){pending=null;closeModal();if(a)await choice(a);}}else if(kind==='price'){const rule=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)]));if(await act(f.dataset.scope==='global'?{type:'settings',settings:rule}:{type:'priceRule',scope:f.dataset.scope,key:f.dataset.key,rule})){settingsDirty=false;render();}}else if(kind==='pacing'||kind==='turnRule'){const action=kind==='pacing'?{type:kind,referenceAlcoholMl:Number(values.referenceAlcoholMl)}:{type:kind,drinkId:values.drinkId,turns:values.turns===''?null:Number(values.turns)};if(await act(action)){settingsDirty=false;render();}}else if(kind==='donation'){const random=f.dataset.random==='1',v=random?null:V.parseVariant(menu,f.dataset.key);if(await act({type:random?'spinDonate':'donate',...(v?{drinkId:v.drinkId,serving:v.serving}:{}),filters:{serving:vf,strength:vs},donor:values.donor,amount:Number(values.amount)},'Заказ принят')){closeModal();}}},true);

async function copyDonationText(field){
 if(!field)return false;
 const text=field.textContent;
 try{await navigator.clipboard.writeText(text);return true;}catch{}
 const range=document.createRange(),selection=window.getSelection();
 if(!selection)return false;
 range.selectNodeContents(field);selection.removeAllRanges();selection.addRange(range);
 try{if(document.execCommand('copy')){selection.removeAllRanges();return true;}}catch{}
 return false;
}

setInterval(()=>{if(!s)return;const n=wait();document.querySelectorAll('[data-countdown]').forEach(x=>{const message=n?'Повторный выбор через '+n+' с':'';if(x.textContent!==message)x.textContent=message;});document.querySelectorAll('button[data-action="v2-vote"],button[data-action="v2-random"],button[data-action="v2-cancel"]').forEach(b=>b.disabled=voteBlocked(b.dataset.action.slice(3),b.dataset.id));},250);

function vGlass(d,type){if(window.PandemoniumTavern)return window.PandemoniumTavern.glassArt(d,type);if(type!=='goblet')return glass({...d,volume:type==='shot'?30:type==='low'?140:180,glass:type==='low'?'Рокс':'Высокий'});return `<svg class="glass" viewBox="0 0 170 150" aria-hidden="true"><ellipse cx="85" cy="138" rx="40" ry="5" fill="${d.color}" opacity=".15"/><path d="M47 25H123L116 75Q110 97 85 98Q60 97 54 75Z" fill="${d.color}" fill-opacity=".4" stroke="#dac5dc" stroke-width="1.5"/><path d="M85 98V135M62 136H108" fill="none" stroke="#dac5dc" stroke-width="2"/><ellipse cx="85" cy="48" rx="34" ry="4" fill="${d.color}" opacity=".6"/></svg>`;}
manual=function(id=''){const d=visibleDrinks().find(x=>x.id===id)||visibleDrinks()[0];if(!d){toast('Сначала опубликуй хотя бы один напиток.');return;}id=d.id;showModal('Ручной учёт',`<h2>Добавить выпитое</h2><form data-v2-submit="manual"><label>Напиток<select name="drinkId" id="v2-manual-drink">${vo(Object.fromEntries(visibleDrinks().map(d=>[d.id,d.name])),id)}</select></label><label>Подача<select name="serving" id="v2-manual-serving">${vo(Object.fromEntries(V.allowedServings(d).map(t=>[t,V.SERVINGS[t]])),V.defaultServing(d))}</select></label><label>Порций<input name="quantity" type="number" min=".05" max="10" step=".05" value="1" required></label><button class="primary full">Отметить выпитым</button></form>`,'manual');};
document.addEventListener('change',e=>{if(e.target.id==='v2-manual-drink'){const d=drink(e.target.value);$('#v2-manual-serving').innerHTML=vo(Object.fromEntries(V.allowedServings(d).map(t=>[t,V.SERVINGS[t]])),V.defaultServing(d));}});
document.addEventListener('submit',async e=>{if(e.target.dataset.v2Submit!=='manual')return;e.preventDefault();e.stopImmediatePropagation();const f=Object.fromEntries(new FormData(e.target));if(await act({type:'consume',drinkId:f.drinkId,serving:f.serving,quantity:Number(f.quantity)},'Отмечено выпитым'))closeModal();},true);

queue=function(compact=false){const items=compact?s?.queue.slice(0,3):s?.queue;return activePanel()+`<div class="queue-list ${compact?'compact':''}">${items?.length?items.map((q,i)=>`<div class="queue-item ${q.source==='donation'?'priority':''}"><span class="position">${i+1}</span><div class="queue-info"><b>${esc(drink(q.drinkId).name)}</b><small>${V.SERVINGS[q.serving||V.defaultServing(drink(q.drinkId))]} · ${turnLabel(V.plannedTurns(vstate(),menu,q))}${q.roulette?' · Случай':''}</small><small>${esc(q.donor||q.chosenBy?.join(', ')||source(q.source))}</small>${missing(drink(q.drinkId)).length?`<small class="danger">Нет: ${esc(missing(drink(q.drinkId)).join(', '))}</small>`:''}<div class="inline-actions">${vb('Рецепт','orderRecipe',q.id,'small ghost')}${host?vb('Начать','start',q.id,'small primary',busy||!!s.active||i!==0||missing(drink(q.drinkId)).length)+btn('Убрать','cancel',q.id,'small ghost',busy):''}</div></div></div>`).join(''):'<div class="empty">Очередь пока пуста.</div>'}</div>`;};
const oldRenderV2=render;
render=function(){oldRenderV2();if(view==='overlay'||window.PandemoniumTavern)return;const actions=$('.top-actions');if(actions&&backendReady)actions.insertAdjacentHTML('afterbegin',vb(s?.canRename?'Сменить ник':s?.myNickname?esc(s.myNickname):'Ник зрителя','nickname','','mode',busy));};


let pacingTarget='1';
function pacingControls(){
 const d=visibleDrinks().find(x=>x.id===pacingTarget)||visibleDrinks()[0];if(!d)return '<section class="settings-panel" id="pg-pacing"><h2>Ходы напитка</h2><p>Настройки появятся после публикации первого рецепта.</p></section>';const limits=V.turnLimits(vstate(),menu,{drinkId:d.id}),turns=V.plannedTurns(vstate(),menu,{drinkId:d.id}),meetsMinimum=V.turnMinimumOk(vstate(),menu,{drinkId:d.id},turns),fixed=limits.min===limits.max;
 const value=fixed?limits.max:s.pacing?.overrides?.[d.id]??'';

 return `<section class="settings-panel pacing-panel" id="pg-pacing"><h2>Ходы напитка</h2><p>Крепкие шоты по умолчанию занимают два хода: шот целиком, затем отдых. У остальных шотов по умолчанию один ход. При ручной настройке дополнительных ходов шота это тоже отдых. ${V.DEFAULT_PURE_ALCOHOL_ML_PER_TURN} мл чистого алкоголя на ход — ориентир расчёта, ${V.MIN_PURE_ALCOHOL_ML_PER_TURN} мл — нижняя граница для ходов с алкоголем. Уже начатые планы и открытые заявки не пересчитываются.</p><form data-v2-submit="turnRule"><label>Напиток<select name="drinkId" id="pacing-drink">${drinkOptions(visibleDrinks(),d.id)}</select></label><p class="pg-editor-hint" data-pacing-profile>${esc(d.profile||d.category)}</p><label>Ходов<input name="turns" type="number" inputmode="numeric" min="${limits.min}" step="1" value="${value}" placeholder="Автоматически"${fixed?' readonly':''}></label><p>Пустое поле возвращает автоматический расчёт. Сейчас: ${turnLabel(turns)}.${meetsMinimum?'':` Не подтверждено ${V.MIN_PURE_ALCOHOL_ML_PER_TURN} мл чистого алкоголя на ход. Проверь рецепт и крепость основ.`}</p><button class="primary">Применить к напитку</button></form><details><summary>Как считается</summary><p>Чистый спирт в порции делится на ориентир и округляется. Для автоматического расчёта меньший ориентир обычно даёт больше ходов, но не больше трёх. Рецепты не меняются.</p><form data-v2-submit="pacing"><label>Ориентир, мл спирта на ход<input name="referenceAlcoholMl" type="number" min="1" max="30" step="any" value="${s.pacing?.referenceAlcoholMl||V.DEFAULT_PURE_ALCOHOL_ML_PER_TURN}" required></label><button class="ghost">Применить масштаб</button></form></details></section>`;
}
pricesPage=function(){
 const n=(s.donatexReceipts||[]).filter(r=>r.status==='review').length;
 const tabs=[['prices','Цены напитков'],['roulette','Донатная рулетка'],['turns','Ходы'],['payments','Платежи'+(n?' · '+n:'')],['security','Защита']];
 const selected={prices:renderPriceRules,roulette:roulettePriceControls,turns:pacingControls,payments:paymentReviews,security:securityControls}[adminPanel]||renderPriceRules;
 return heading('Панель ведущего','Цены и ходы','Выбери, что нужно изменить сейчас.')+`<nav class="pg-admin-tabs" aria-label="Разделы настроек">${tabs.map(([k,label])=>vb(label,'adminPanel',k,k===adminPanel?'primary':'ghost')).join('')}</nav>`+selected();
};
function securityControls(){const c=s.security||{requestsPerMinute:60,participantsPerIp:2};return `<section class="settings-panel pacing-panel" id="pg-protection"><h2>Защита голосования</h2><p>${s.ipStatus?.available?'IP от шлюза получен':'IP от шлюза не получен: перед включением голосования проверь настройку функции'}</p><form data-v2-submit="security"><label>Запросов с IP за минуту · 0 = выключено<input name="requestsPerMinute" type="number" min="0" max="600" step="1" value="${c.requestsPerMinute}" required></label><label>Участников с IP на раунд · 0 = выключено<input name="participantsPerIp" type="number" min="0" max="20" step="1" value="${c.participantsPerIp}" required></label><button class="primary">Применить лимиты</button></form><p>Отмена голоса не освобождает место для другого браузера в этом раунде. В новом раунде счёт участников начинается заново. Ведущий освобождён от IP-лимитов.</p><h2>Голосовавшие за сессию</h2>${(s.participants||s.choices||[]).map(p=>`<div class="history-row"><span>${esc(p.nickname)}</span>${vb(p.renameAllowed?'Отозвать смену ника':'Разрешить смену ника',p.renameAllowed?'revokeRename':'allowRename',p.participantId,'small ghost',busy)}</div>`).join('')||'<p>За сессию пока нет голосовавших.</p>'}</section>`;}
document.addEventListener('submit',async e=>{if(e.target.dataset.v2Submit!=='security')return;e.preventDefault();e.stopImmediatePropagation();const v=Object.fromEntries(new FormData(e.target));if(await act({type:'securitySettings',requestsPerMinute:Number(v.requestsPerMinute),participantsPerIp:Number(v.participantsPerIp)},'Лимиты обновлены')){settingsDirty=false;render();}},true);

document.addEventListener('submit',async e=>{const f=e.target;if(f.dataset.v2Submit!=='resetSession')return;e.preventDefault();e.stopImmediatePropagation();const confirmation=new FormData(f).get('confirmation');if(await act({type:'resetSession',confirmation,expectedRound:Number(f.dataset.round)},'Сессия очищена'))closeModal();},true);
document.addEventListener('toggle',e=>{if(e.target.id==='ingredient-filter')ingredientFilterOpen=e.target.open;},true);
// Updating only the results keeps the open filter controls and keyboard focus in place.
function preserveMenuFilterScroll(update){
 const anchor='#pg-catalog-filters > summary',before=$(anchor)?.getBoundingClientRect().top,y=window.scrollY;
 update();
 const after=$(anchor)?.getBoundingClientRect().top;
 const top=before==null||after==null?y:window.scrollY+after-before;
 if(Math.abs(window.scrollY-top)>0.5)window.scrollTo({top,behavior:'instant'});
}
function refreshMenuFilters(){
 preserveMenuFilterScroll(()=>{
  renderCards();
  window.PandemoniumTavern?.refreshMenuFilterCaption();
  const summary=$('#ingredient-filter > summary');
  if(summary)summary.textContent=ingredientFilterCaption();
  const clear=$('#ingredient-filter [data-action="v2-clearIngredients"]');
  if(clear)clear.disabled=!selectedIngredients.size;
  document.querySelectorAll('#ingredient-filter [data-ingredient-filter]').forEach(input=>{input.checked=selectedIngredients.has(input.dataset.ingredientFilter);});
 });
}
const renderCardsBeforeIngredients=renderCards;
renderCards=function(){renderCardsBeforeIngredients();const container=$('.v2-recommend-grid');if(container){if(window.PandemoniumTavern){const visible=$('#result-count');if(visible)visible.textContent=window.PandemoniumTavern.shownCount(filtered().length);container.innerHTML=window.PandemoniumTavern.recommendations();container.closest('.recommendation-section').hidden=!container.innerHTML;return;}const matching=new Set(filtered().map(d=>d.id));container.innerHTML=V.recommendations(vstate(),menu,menu.drinks.length).filter(x=>matching.has(x.drinkId)).slice(0,4).map(x=>card(drink(x.drinkId),x.serving)).join('');}};
function reviewDialog(id){const r=(s.donatexReceipts||[]).find(r=>r.id===id);if(!r)return;showModal('Разбор платежа',`<h2>${esc(r.donor)} · ${rub(r.amount)}</h2><p>${esc(r.reason||'')}</p><form data-v2-submit="resolvePayment" data-id="${esc(id)}"><label>Зачислить как<select name="kind"><option value="drink">Конкретный напиток</option><option value="roulette">Прокрут рулетки</option></select></label><label>Напиток для конкретного заказа<select name="key">${V.availableVariants(vstate(),menu).map(v=>`<option value="${esc(v.key)}">${esc(drink(v.drinkId).name)} · ${V.SERVINGS[v.serving]}</option>`).join('')}</select></label><p>Подтверждение зачислит один заказ за полученную сумму, даже если она меньше текущей цены.</p><button class="primary full">Подтвердить платёж</button></form>${vb('Не зачислять','ignorePayment',id,'ghost')}`,'paymentReview');}
function roulettePriceControls(){const r=s.rouletteSettings||{base:300,every:0,step:0};return '<section class="settings-panel pacing-panel" id="pg-roulette-price"><h2>Цена прокрута рулетки</h2><p>Отдельно от цен конкретных напитков.</p><form data-v2-submit="roulettePrice">'+[['base','Базовая цена, ₽',1000000],['every','Повышать каждые N прокрутов · 0 = выключено',10000],['step','Прибавка, ₽',1000000]].map(([k,label,max])=>'<label>'+label+'<input name="'+k+'" type="number" min="0" max="'+max+'" step="1" value="'+r[k]+'" required></label>').join('')+'<button class="primary">Применить</button></form><p>Сейчас: '+rub(s.roulettePrice??300)+'</p></section>';}
function paymentReviews(){return '<section class="settings-panel" id="pg-payments"><h2>Платежи DonateX</h2>'+((s.donatexReceipts||[]).map(r=>'<div class="history-row"><div><b>'+esc(r.donor)+' · '+rub(r.amount)+'</b><small>'+esc(({processed:'Зачислен',review:'Нужен разбор',ignored:'Без заказа',test:'Тест'})[r.status]||r.status)+' · '+esc(r.reason||'')+'</small>'+(r.preview?'<small>Тестовый результат: '+esc(r.preview.winner.recipe.name)+' · '+fmt(r.preview.winner.probability*100)+'%</small>':'')+'</div>'+(r.status==='review'?vb('Разобрать','resolvePayment',r.id,'small primary',busy):'')+'</div>').join('')||'<p>Поступлений пока нет.</p>')+'</section>';}
document.addEventListener('submit',async function(e){const f=e.target;if(!['roulettePrice','resolvePayment'].includes(f.dataset.v2Submit))return;e.preventDefault();e.stopImmediatePropagation();const v=Object.fromEntries(new FormData(f));if(f.dataset.v2Submit==='roulettePrice'){if(await act({type:'rouletteSettings',base:Number(v.base),every:Number(v.every),step:Number(v.step)},'Цена рулетки обновлена')){settingsDirty=false;render();}}else if(await act({type:'resolveDonation',donationId:f.dataset.id,resolution:'approve',kind:v.kind,key:v.key},'Платёж зачислен'))closeModal();},true);
window.BarUIReady=true;
if(menu)render();
