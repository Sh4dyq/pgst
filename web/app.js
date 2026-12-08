var rail,stockPage,pricesPage,historyPage,recipe,donate,manual,help,queue;
let menu,staticMenu,s=null,online=false,busy=false,host=false,view=new URLSearchParams(location.search).get('view')==='overlay'?'overlay':'menu',category='Все коктейли',query='',only=true,modalDrink=null,modalMode='',settingsDirty=false,toastTimer,pendingRender=false;
const connection=new window.PandemoniumSupabase(window.PANDEMONIUM_CONFIG||{});
const backendReady=connection.configured;
let loading=false,loadError='',networkGeneration=0;
const dirtyStocks=new Set();
const $=q=>document.querySelector(q),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n),rub=n=>fmt(n)+' ₽';
function activeCatalog(data){menu=data?.catalog&&Array.isArray(data.catalog.drinks)&&Array.isArray(data.catalog.ingredients)&&Array.isArray(data.catalog.categories)?data.catalog:staticMenu;if(menu&&!visibleCategories().includes(category))category="Все коктейли"; if(!data?.admin)window.PGSTCatalogEditor?.clear();}
const sortByFlavor=(rows,categories)=>{const rank=new Map(categories.map((c,i)=>[c,i]));return [...rows].sort((a,b)=>(rank.get(a.category)??10000)-(rank.get(b.category)??10000)||a.name.localeCompare(b.name,'ru',{numeric:true,sensitivity:'base'}));};
const visibleDrinks=()=>sortByFlavor(menu.drinks.filter(d=>!d.archived),menu.categories);
const visibleCategories=()=>{const used=new Set(visibleDrinks().map(d=>d.category));return menu.categories.filter(c=>used.has(c));};
const drink=id=>[...menu.drinks,...(menu.retired||[])].find(d=>d.id===id),ingredient=id=>menu.ingredients.find(i=>i.id===id)||(menu.retiredIngredients||menu.legacyIngredients||[]).find(i=>i.id===id)||(staticMenu?.ingredients||[]).find(i=>i.id===id)||{id,name:id,unit:'' },source=x=>x==='donation'?'Донат':x==='vote'?'Выбор чата':'Вручную';
const disabled=value=>value?'disabled':'',btn=(label,action,id='',cls='ghost',off=false)=>`<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}" ${disabled(off)}>${label}</button>`;
const missing=(d,q=1)=>!s?[]:d.parts.filter(p=>!s.stocks?.[p.id]?.available||(s.stocks[p.id].remaining!==null&&s.stocks[p.id].remaining<p.amount*q)).map(p=>ingredient(p.id).name);
const logs=()=>s?.history.filter(x=>!x.undone)||[],portions=()=>s?.summary?.portions??logs().reduce((a,x)=>a+x.quantity,0),volume=()=>s?.summary?.volume??logs().reduce((a,x)=>a+drink(x.drinkId).volume*x.quantity,0),voteTotal=()=>Object.values(s?.tally||{}).reduce((a,b)=>a+b,0);
function glass(d,large=false){const shot=d.volume===30;return `<svg class="glass ${large?'large':''}" viewBox="0 0 170 150" aria-hidden="true"><defs><linearGradient id="g${d.id}${large?'l':''}" x2="1" y2="1"><stop stop-color="${d.color}"/><stop offset="1" stop-color="${d.color}" stop-opacity=".35"/></linearGradient></defs><ellipse cx="85" cy="136" rx="48" ry="6" fill="${d.color}" opacity=".1"/><g transform="${shot?'translate(22 43) scale(.74)':d.glass.startsWith('Низкий')?'translate(0 26) scale(1 .8)':''}"><path d="M51 31 L119 31 L110 130 Q85 140 60 130 Z" fill="white" fill-opacity=".025" stroke="#d7bedb" stroke-width="1.5"/><path d="M54 57 L116 57 L109 128 Q85 136 62 128 Z" fill="url(#g${d.id}${large?'l':''})"/><ellipse cx="85" cy="57" rx="31" ry="5" fill="${d.color}" opacity=".7"/>${shot?'':`<rect x="65" y="46" width="19" height="18" rx="4" transform="rotate(12 65 46)" fill="white" opacity=".18"/><rect x="91" y="55" width="18" height="18" rx="4" transform="rotate(-10 91 55)" fill="white" opacity=".14"/><path d="M103 60 L115 8" stroke="#d8c5c7" stroke-width="3"/>${d.parts.some(p=>ingredient(p.id).name==='лимон')?'<path d="M47 36 A21 21 0 0 1 77 17 L59 42 Z" fill="#d3d270" stroke="#e6dfaa" stroke-width="2"/>':''}`}<path d="M58 39 L65 119" stroke="white" opacity=".17" stroke-width="2"/></g></svg>`;}
function card(d){const miss=missing(d),selected=s?.myVote===d.id,count=s?.tally[d.id]||0;return `<article class="drink-card ${miss.length?'unavailable':''} ${selected?'voted':''}"><div class="card-art" style="--drink-color:${d.color}"><span class="drink-num">№ ${d.id.padStart(2,'0')}</span>${btn('+','recipe',d.id,'icon recipe-link')}${glass(d)}<span class="glass-label">${d.volume===30?'ШОТ':d.glass.startsWith('Низкий')?'КОРОТКИЙ':'ДЛИННЫЙ'} · ${d.volume} МЛ</span></div><div class="card-body"><span class="card-category">${esc(d.category.split(':')[0])}${d.energy?' · кофеин':''}</span>${btn(esc(d.name),'recipe',d.id,'drink-title')}<p>${esc(d.profile)}</p><div class="card-meta"><span>${count} голосов</span>${s?btn(rub(s.prices[d.id])+' ♛','donate',d.id,'price-button'):''}</div><div class="vote-track"><span style="width:${voteTotal()?count/voteTotal()*100:0}%"></span></div>${btn(miss.length?'Недоступен':s?.paused?'Бар на паузе':selected?'✓ Твой выбор':!backendReady?'Выбор недоступен':s?.voting?'Выбрать следующим':'Голосование закрыто','vote',d.id,'vote-button '+(selected?'chosen':''),busy||!online||miss.length||s?.paused||!s?.voting||s?.needsSetup)}${miss.length?`<small class="missing">Нет: ${esc(miss.join(', '))}</small>`:''}</div></article>`;}
function filtered(){return visibleDrinks().filter(d=>(category==='Все коктейли'||d.category===category)&&(!only||!missing(d).length)&&`${d.name} ${d.profile} ${d.parts.map(p=>ingredient(p.id).name).join(' ')}`.toLowerCase().includes(query.toLowerCase()));}
function renderCards(){const f=filtered();if($('#cards'))$('#cards').innerHTML=f.length?f.map(card).join(''):window.PandemoniumTavern?.emptyMenu()||'<div class="empty"><b>Ничего не нашлось</b><span>Попробуй другой вкус или выключи фильтр доступности.</span></div>';if($('#result-count'))$('#result-count').textContent=f.length+' позиций';}
const heading=(tag,title,description)=>window.PandemoniumTavern?.pageHeading(tag,title,description)||`<div class="page-heading"><span class="eyebrow">${tag}</span><h1>${title}</h1><p>${description}</p></div>`;
function menuPage(){return `<div class="section-heading"><div><h2>${esc(category)}</h2></div><span class="count-label" id="result-count">${filtered().length} позиций</span></div><div class="filters"><label class="search"><span>⌕</span><input id="search" aria-label="Найти коктейль или вкус" value="${esc(query)}" placeholder="Название, вкус или ингредиент"></label><select class="mobile-category" id="category" aria-label="Категория">${['Все коктейли',...menu.categories].map(c=>`<option ${category===c?'selected':''}>${esc(c)}</option>`).join('')}</select><label class="check-filter"><input id="available" type="checkbox" ${only?'checked':''}>Только доступные</label></div><div class="cards" id="cards">${filtered().map(card).join('')}</div>`;}
function render(){if(!menu||!window.BarUIReady)return;activeCatalog(s);if(view==='catalog-editor'&&!(host&&s?.admin))view='menu';const app=$('#app');if(view==='overlay'){app.innerHTML=`<main class="overlay"><div class="eyebrow">PANDEMONIUM · ОЧЕРЕДЬ БАРА</div><h1>${s?.paused?'Бар на паузе':'Следующий напиток'}</h1>${queue(true)}<div class="overlay-foot">Раунд ${(s?.roundNumber??s?.round??1)} · ${voteTotal()} голосов · ${online?'На связи':'Нет связи'}</div></main>`;window.markReviewCopy?.(app);return;}
 if(!s?.admin)host=false;if(!host&&!['menu','queue'].includes(view))view='menu';
 const tavern=window.PandemoniumTavern;
 if(tavern){document.body.classList.add('pgst-whole');if(view==='catalog-editor')window.PGSTCatalogEditor?.beforeRender();app.innerHTML=tavern.shell();if(view==='catalog-editor')window.PGSTCatalogEditor?.afterRender();window.markReviewCopy?.(app);window.dispatchEvent(new Event('pgst:bar-rendered'));return;}
 app.innerHTML=`<div class="shell"><aside class="sidebar"><a href="./" class="brand"><span class="brand-mark">P</span><strong>PANDEMONIUM</strong></a>${btn('▦ Коктейльная карта <span class="counter">'+menu.drinks.length+'</span>','view','menu','nav '+(view==='menu'?'active':''))}${btn('☷ Очередь бара <span class="counter">'+(s?.queue.length||0)+'</span>','view','queue','nav '+(view==='queue'?'active':''))}<div class="category-nav">${['Все коктейли',...menu.categories].map((c,i)=>btn(`<span class="category-symbol">${['✦','❀','☼','♥','♣','❦','◇','✧','ϟ'][i]}</span>${esc(c)}<small>${i===0?menu.drinks.length:menu.drinks.filter(d=>d.category===c).length}</small>`,'category',c,'category '+(view==='menu'&&category===c?'selected':''))).join('')}</div>${host&&s?.admin?`${[['stock','Ингредиенты'],['history','Журнал и учёт'],['prices','Цены и ходы']].map(([v,n])=>btn(n,'view',v,'nav '+(view===v?'active':''))).join('')}`:''}<div class="sidebar-bottom">${btn('ⓘ Как устроен бар','help','','text-button')}</div></aside><div class="main-wrap"><header class="topbar"><div class="connection"><span class="status-dot ${online?'':'offline'}"></span><span>${!backendReady?'Коктейльная карта':online?'Бар на связи':loadError?'Нет связи с баром':'Подключение…'}</span><span class="separator">/</span><span>${!backendReady?'':s?.paused?'Пауза':s?.voting?'Голосование открыто':'Голосование закрыто'}</span></div><div class="top-actions">${s?.admin?btn(host?'Панель ведущего':'Режим зрителя','mode','','mode '+(host?'host':''))+btn('Выйти','logout','','mode',busy):backendReady?btn('Вход ведущего','login','','mode',busy):''}<span class="avatar">${host?'P':'✦'}</span></div></header><div class="mobile-tabs">${[['menu','Карта'],['queue','Очередь '+(s?.queue.length||0)],...(host&&s?.admin?[['stock','Склад'],['history','Учёт'],['prices','Цены']]:[])].map(([v,n])=>btn(n,'view',v)).join('')}</div><div class="content-wrap"><main class="main-content">${connection.configError?`<div class="notice danger">${esc(connection.configError)}</div>`:''}${backendReady&&!online&&loadError?`<div class="notice danger">${esc(loadError||'Нет связи с хранилищем.')} ${btn('Повторить','reload','','small ghost')}</div>`:''}${host&&s?.admin?`<div class="host-controls">${btn(s.paused?'▷ Открыть бар':'Ⅱ Пауза заказов','pause','','small ghost',busy)}${btn('+ Отметить выпитое','manual','','small ghost')}</div>`:''}${view==='menu'?menuPage():view==='queue'?heading('СЛЕДУЮЩИЙ РАУНД','Очередь бара','Заказы за донаты идут перед обычной очередью. Между собой — по времени добавления.')+queue():view==='stock'?stockPage():view==='prices'?pricesPage():historyPage()}<footer class="footer">${btn('О карте и учёте','help','','text-button')}</footer></main><aside class="right-rail">${rail()}</aside></div></div></div>`;
 window.markReviewCopy?.(app);
}
function toast(message){$('#toast').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',5000);}
async function load(force=false){
 if(!backendReady||busy||loading)return;
 loading=true;const generation=networkGeneration;
 try{
  let d=await connection.snapshot(s?.version??-1);
  if(generation!==networkGeneration)return;
  if(d.unchanged&&s&&d.admin!==s.admin)d=await connection.snapshot(-1);
  if(generation!==networkGeneration)return;
  if(s&&d.version<s.version)return;
  pendingRender=pendingRender||!s||s.version!==d.version||s.admin!==d.admin||s.myVote!==d.myVote||!online;
  s=d.unchanged?{...s,serverNow:d.serverNow,receivedAt:Date.now(),myIntents:d.myIntents??s.myIntents,myVote:d.myVote,myNickname:d.myNickname,canRename:d.canRename,nextVoteAt:d.nextVoteAt,lastSpin:d.lastSpin,admin:d.admin}:{...d,receivedAt:Date.now()};online=true;loadError='';
  const editing=document.activeElement?.matches('input,select,textarea')||settingsDirty||dirtyStocks.size;
  if(force||pendingRender&&!editing&&!modalMode){render();pendingRender=false;}
  else if(modalMode==='donate'&&$('#live-price'))$('#live-price').textContent=rub(s.prices[modalDrink.id]);
 }catch(e){if(generation!==networkGeneration)return;online=false;loadError=e.message;if(!modalMode&&!document.activeElement?.matches('input,select')&&!settingsDirty&&!dirtyStocks.size)render();if(force)toast(e.message);}
 finally{loading=false;}
}
async function act(a,message='Сохранено'){
 if(!backendReady||busy)return false;busy=true;const generation=networkGeneration;
 const locked=[...document.querySelectorAll('button[data-action="vote"],button.primary,button.small')].map(b=>[b,b.disabled]);locked.forEach(([b])=>b.disabled=true);
 try{const d=await connection.mutate({...a,requestId:crypto.randomUUID()});if(generation!==networkGeneration)return false;s={...d,receivedAt:Date.now()};online=true;loadError='';toast(message);return true;}
 catch(e){toast(e.message);return false;}
 finally{busy=false;locked.forEach(([b,off])=>{if(b.isConnected)b.disabled=off;});if(!settingsDirty&&!dirtyStocks.size)render();}
}
function loginDialog(){showModal('Вход ведущего',`<h2>Вход ведущего</h2><form data-form="login"><label>Почта<input required name="email" type="email" autocomplete="username"></label><label>Пароль<input required name="password" type="password" autocomplete="current-password"></label><p class="danger" id="login-error" role="alert"></p><button class="primary full">Войти</button></form>`,'login');}
async function login(form){
 if(busy)return;busy=true;networkGeneration++;const button=form.querySelector('button');button.disabled=true;
 try{const values=new FormData(form);const data=await connection.login(String(values.get('email')),String(values.get('password')));s={...data,receivedAt:Date.now()};host=true;online=true;loadError='';form.reset();closeModal();toast('Вход выполнен');}
 catch(error){if($('#login-error'))$('#login-error').textContent=error.message;}
 finally{busy=false;if(button.isConnected)button.disabled=false;else render();}
}
async function logout(){
 if(busy)return;if((settingsDirty||dirtyStocks.size)&&!confirm('Выйти без сохранения изменений?'))return;
 busy=true;networkGeneration++;try{await connection.logout();}finally{busy=false;s=null;host=false;online=false;settingsDirty=false;dirtyStocks.clear();view='menu';if(modalMode)closeModal();render();await load(true);}
}
let previousFocus;
function closeModal(){const trigger=previousFocus?.dataset, action=trigger?.action,id=trigger?.id;modalMode='';modalDrink=null;$('#modal-root').innerHTML='';document.body.style.overflow='';render();if(previousFocus?.isConnected){previousFocus.focus();return;}const candidates=[...document.querySelectorAll('button[data-action]')];const replacement=candidates.find(b=>b.dataset.action===action&&b.dataset.id===id&&!b.disabled&&b.offsetWidth>0);(replacement||$('#pg-main'))?.focus({preventScroll:true});}
function showModal(title,content,mode){previousFocus=document.activeElement;modalMode=mode;$('#modal-root').innerHTML=`<div class="backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1" data-mode="${esc(mode)}"><button type="button" class="icon close" data-action="close" aria-label="Закрыть окно">×</button><div>${content}</div></section></div>`;document.body.style.overflow='hidden';window.markReviewCopy?.($('#modal-root'));$('#modal-root .close').focus();}
document.addEventListener('click',async e=>{if(e.target.classList.contains('backdrop'))return closeModal();const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;const a=b.dataset.action,id=b.dataset.id;
 if(a==='view'||a==='category'){
  if((settingsDirty||dirtyStocks.size)&&!confirm('Уйти без сохранения изменений?'))return;
  const choosingCategory=a==='category', alreadyInMenu=view==='menu', pageY=window.scrollY;
  const sidebarY=$('.sidebar')?.scrollTop||0;
  settingsDirty=false;dirtyStocks.clear();view=choosingCategory?'menu':id;
  if(choosingCategory)category=id;
  render();
  if(choosingCategory){
   const sidebar=$('.sidebar');
   if(sidebar)sidebar.scrollTop=sidebarY;
   [...(sidebar?.querySelectorAll('button[data-action="category"]')||[])]
    .find(button=>button.dataset.id===id)?.focus({preventScroll:true});
   if(alreadyInMenu)window.scrollTo({top:pageY,behavior:'instant'});
   else ($('#pg-catalogue-list')||$('.main-content .section-heading'))?.scrollIntoView({block:'start',behavior:'instant'});
  }else{
   $('#pg-main')?.focus({preventScroll:true});
   window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
 }
 else if(a==='mode'){if((settingsDirty||dirtyStocks.size)&&!confirm('Уйти без сохранения изменений?'))return;settingsDirty=false;dirtyStocks.clear();host=!host;view='menu';render();}
 else if(a==='recipe')recipe(drink(id));else if(a==='donate')donate(drink(id));else if(a==='manual')manual(id||'1');else if(a==='help')help();else if(a==='close')closeModal();else if(a==='reload')load(true);
 else if(a==='login')loginDialog();else if(a==='logout')await logout();
 else if(a==='vote')act({type:'vote',drinkId:id,round:s.round},'Голос учтён. Выбор можно изменить');
 else if(a==='enqueue')act({type:'enqueue',drinkId:id},'Добавлено в очередь');
 else if(a==='closeRound')act({type:'closeRound'},'Победитель в очереди. Начался новый раунд');
 else if(a==='pause')act({type:'pause',value:!s.paused},s.paused?'Бар открыт':'Бар на паузе');
 else if(a==='voting')act({type:'voting',value:!s.voting});
 else if(a==='consumeOrder')act({type:'startOrder',orderId:id},'Напиток начат');
 else if(a==='cancel')act({type:'cancel',orderId:id},'Убрано из очереди. Донатный счётчик сохранён');
 else if(a==='undo')act({type:'undo',entryId:id},'Запись отменена');
 else if(a==='voidDonation'){if(confirm('Исключить заказ из расчёта цены и убрать из очереди?'))act({type:'voidDonation',orderId:id},'Заказ исключён из расчёта');}
 else if(a==='stockToggle')act({type:'stockAvailability',ingredientId:id,available:!s.stocks[id].available},'Наличие обновлено');
 else if(a==='export'){const blob=new Blob([JSON.stringify({exported:new Date().toISOString(),...s,ingredients:menu.ingredients,drinks:menu.drinks},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='pandemonium-session.json';link.click();URL.revokeObjectURL(url);}
});
document.addEventListener('input',e=>{if(e.target.closest('[data-form="stock"]'))dirtyStocks.add(e.target.form.dataset.id);if(e.target.id==='search'){query=e.target.value;renderCards();}if(e.target.closest('[data-form="settings"]')){settingsDirty=true;const f=e.target.form,v=Object.fromEntries(new FormData(f).entries());$('#price-preview').textContent=`База ${rub(+v.base)} + ${+v.globalEvery?'каждые '+v.globalEvery+' заказов: '+rub(+v.globalStep):'общий порог отключён'} + ${+v.drinkEvery?'каждые '+v.drinkEvery+' заказов коктейля: '+rub(+v.drinkStep):'порог коктейля отключён'}`;}});
document.addEventListener('change',e=>{if(e.target.id==='category'){category=e.target.value;preserveMenuFilterScroll(()=>{render();$('#category')?.focus({preventScroll:true});});}if(e.target.id==='available'){only=e.target.checked;refreshMenuFilters();}});
document.addEventListener('submit',async e=>{const form=e.target;if(!form.dataset.form)return;e.preventDefault();const f=Object.fromEntries(new FormData(form).entries()),id=form.dataset.id;
 if(form.dataset.form==='login'){await login(form);return;}
 if(form.dataset.form==='stock'){if(await act({type:'stock',ingredientId:id,remaining:f.remaining===''?null:Number(f.remaining),available:s.stocks[id].available},'Запас обновлён')){dirtyStocks.delete(id);if(!dirtyStocks.size)render();}}
 else if(form.dataset.form==='settings'){const settings=Object.fromEntries(Object.entries(f).map(([k,v])=>[k,Number(v)]));if(await act({type:'settings',settings},'Новые цены применены')){settingsDirty=false;render();}}
 else if(form.dataset.form==='donation'){if(await act({type:'donate',drinkId:id,donor:f.donor,amount:Number(f.amount)},'Донатный заказ принят в приоритетную очередь'))closeModal();}
 else if(form.dataset.form==='manual'){if(await act({type:'consume',drinkId:f.drinkId,quantity:Number(f.quantity)},'Запись добавлена'))closeModal();}
});
document.addEventListener('keydown',e=>{if(!modalMode)return;if(e.key==='Escape'){e.preventDefault();closeModal();return;}if(e.key==='Tab'){const nodes=[...document.querySelectorAll('.modal button:not(:disabled),.modal input:not(:disabled),.modal select:not(:disabled),.modal a[href],.modal summary')].filter(n=>n.getClientRects().length),first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}});
window.addEventListener('beforeunload',e=>{if(settingsDirty||dirtyStocks.size){e.preventDefault();e.returnValue='';}});
async function start(){try{const r=await fetch('./menu.json',{cache:'no-cache'});if(!r.ok)throw Error('Не удалось загрузить карту');staticMenu=await r.json();activeCatalog(null);render();if(backendReady){await load(true);setInterval(()=>{if(!document.hidden)load();},connection.pollMs);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});}}catch(e){$('#app').innerHTML='<div class="loading">PANDEMONIUM<span>Не удалось загрузить карту. Обнови страницу.</span></div>';}}
window.addEventListener('storage',e=>{if(e.key!==connection.storageKey&&e.key!==null)return;connection.syncSession();networkGeneration++;s=null;host=false;online=false;settingsDirty=false;dirtyStocks.clear();view='menu';if(modalMode)closeModal();render();load(true);});
start();
