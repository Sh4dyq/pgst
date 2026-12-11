/* UI-only presentation. Round, queue, payment and storage operations stay in app/UI-v2. */
(() => {
  let stockQuery='', stockMissing=false, filtersOpen=false;
  const count=n=>String(n).padStart(2,'0');
  const knownType=t=>/^(shot|low|highball|goblet)$/.test(t||'')?t:'shot';
  const typeFor=o=>knownType(o?.serving||V.defaultServing(drink(o.drinkId)));
  const serve=o=>V.SERVINGS[typeFor(o)];
  const drinkName=o=>drink(o?.drinkId)?.name||'';
  function glassArt(d,type,classes='glass'){return catalogGlassArt(d,type,classes);}
  const catalogFill=d=>/^#[0-9a-f]{6}$/i.test(d?.color||"")?d.color:"#b983a2";
  function catalogGlassArt(d,type,classes="glass"){
    type=knownType(type);
    const fill=catalogFill(d);
    const base="./tavern/catalog-glass/"+type;
    return `<span class="${classes} pg-cel-glass" data-pg-glass-type="${type}" style="--pg-fill:${fill}" aria-hidden="true"><img src="${base}-art.webp" width="252" height="288" alt="" decoding="async" loading="lazy"></span>`;
  }
  function pageHeading(k,title,description){
    return `<header class="page-heading pg-view-heading">${k?`<span class="eyebrow">${esc(k)}</span>`:''}<h1>${esc(title)}</h1>${description?`<p>${esc(description)}</p>`:''}</header>`;
  }
  const tags={unconfigured:['Просмотр карты','open'],pending:['Подключение к бару…','pending'],offline:['Нет связи с баром','offline'],paused:['Бар на паузе','paused'],open:['Голосование открыто','open'],closed:['Голосование закрыто','closed']};
  function status(){
    if(!backendReady)return tags.unconfigured;
    if(!online)return loadError?tags.offline:tags.pending;
    return s?.paused?tags.paused:s?.voting?tags.open:tags.closed;
  }
  function myVote(){
    if(!s?.myVote)return 'Голос не отдан';
    if(s.myVote==='random')return 'Demon’s Choice';
    const variant=V.parseVariant(menu,s.myVote);
    return variant?`${variant.drink.name} · ${V.SERVINGS[variant.serving]}`:'Выбран напиток';
  }
  function scoreboard(inScene,mobileGauges=''){
    const votes=voteTotal();
    return `<section class="${inScene?'pgst-board':'round-panel'}" aria-label="Табло бара">
      ${inScene?'':'<h2>Табло бара</h2>'}
      <dl class="pgst-counts">
        <div class="pgst-count"><dt>Раунд</dt><dd><strong>${count((s?.roundNumber??s?.round??1))}</strong></dd></div>
        <div class="pgst-count"><dt>Голоса</dt><dd><strong>${count(votes)}</strong></dd></div>
      </dl>
      <div class="cx-nowrow cx-vote"><span class="cx-label">Мой голос</span><b>${esc(myVote())}</b></div>
      <div class="pgst-board-controls">
        ${s?.myVote?vb('Отменить голос','cancel',s.myVote,'cx-next-btn',busy||!online||s?.paused||!s?.voting||wait()>0):''}
      </div>${mobileGauges?'<span class="pg-board-mobile-gauges">'+mobileGauges+'</span>':''}
    </section>`;
  }

  const clampRate=n=>Math.min(1,Math.max(0,Number.isFinite(n)?n:0));
  function randomChance(){
    const n=voteTotal();
    return n?clampRate(1/6+5/6*(s?.tally?.random||0)/n):1;
  }
  let priorBoardLevels=[null,null];
  function boardGauges(current){
    const total=Math.max(0,Number(current?.turnsTotal)||0);
    const completed=total>0?Math.max(0,Math.min(total,Number(current?.turnsDone)||0)):0;
    const hasBallots=Boolean(s&&visibleDrinks().length&&voteTotal()>0);
    const levels=[hasBallots?randomChance():0,total?completed/total:0];
    const unknown='Нет данных о раунде';
    const before=priorBoardLevels;
    priorBoardLevels=levels;
    return [
      ['chance','Шанс случайного напитка',s?(hasBallots?fmt(levels[0]*100)+'%':"Голосов пока нет; без голосов напиток выбирается случайно"):unknown,levels[0]],
      ['progress','Прогресс напитка',s?(total?completed+' из '+total+' ходов':'На стойке нет напитка'):unknown,levels[1]],
    ].map(([kind,name,caption,level],i)=>{
      const empty=100-level*100, was=before[i]===null?empty:100-before[i]*100;
      return '<span class="pg-board-gauge pg-board-gauge--'+kind+'" role="meter" aria-label="'+name+
        '" aria-valuenow="'+Math.round(level*100)+'" aria-valuemin="0" aria-valuemax="100" aria-valuetext="'+esc(caption)+
        '" tabindex="0"'+tipAttrs(name,[caption])+' style="--pg-gauge-empty:'+empty+'%;--pg-gauge-previous:'+was+'%"></span>';
    }).join('');
  }
  const voteNames=list=>Array.isArray(list)?list.filter(n=>typeof n==='string'&&n.trim()).map(n=>n.trim()):[];
  function winnerVoters(winner,compact=false){
    const names=voteNames(winner?.voters);
    const shown=compact?names.slice(0,2):names;
    return esc(shown.join(', ')+(shown.length<names.length?' +'+(names.length-shown.length):''))||'Прямых голосов не было';
  }
  function hostResultVoters(){
    if(!host||!s?.admin)return '';
    const clock=window.PandemoniumRoulette?.getServerTime()??Date.now();
    const result=(s.rouletteEvents||[]).filter(e=>e.mode==='vote'&&Number.isFinite(e.revealAt)&&e.revealAt<=clock&&e.winner)
      .reduce((latest,e)=>!latest||e.revealAt>=latest.revealAt?e:latest,null);
    if(!result)return '';
    return `<p class="pg-host-result-voters"><b>Кто голосовал за ${esc(result.winner.recipe?.name||'победивший напиток')}:</b> ${winnerVoters(result.winner)}</p>`;
  }
  function stage(){
    const current=visibleCocktail(), gauges=boardGauges(current);
    const d=drink(current?.drinkId), ready=Boolean(d&&current), answer=ready?`${serve(current)}${typeFor(current)==='shot'&&current.turnsDone>0?' · Отдых':''} · Ходы: ${current.turnsDone||0} из ${current.turnsTotal||1} · ${strength(d.id,current.recipeSnapshot||d)}`:'Теперь можно выбрать напиток';
    return `<section class="pgst-stage" aria-label="Стойка PANDEMONIUM" data-bar-state="${status()[1]}">
      <img class="pgst-room-art" src="./tavern/famm-home-v19.png" alt="" width="2172" height="724" fetchpriority="high"><div class="pgst-stage-center">
        <div class="pgst-current" data-drink-ready="${ready?1:0}">
          <span class="cx-label">Сейчас в бокале</span>
          <h2 class="pgst-stage-name">${ready?esc(d.name):s?.active?.source==='vote'?'Идёт розыгрыш':'Стойка свободна'}</h2>
          <p>${esc(!ready&&s?.active?.source==='vote'?'Ждём результата':answer)}${ready&&current.roulette?' · Random':''}</p>${ready?strengthSlot(d.id,current.recipeSnapshot):''}
          ${ready?glassArt(d,typeFor(current),'pgst-drink'):''}
          ${ready&&current.source==='vote'?`<p class="pg-stage-voters"><b>Голосовали:</b> ${winnerVoters({voters:current.chosenBy},true)}</p>`:''}
        </div>
        <div class="pgst-live-slot" id="pgst-live-slot" hidden><p class="pg-live-stage-label" aria-live="polite"></p></div>
      </div>
      ${scoreboard(true,gauges)}${gauges}
    </section>`;
  }
  function casinoPrice(){
    const pending=host?null:(s?.myIntents||[]).find(i=>i.kind==='roulette'&&i.expiresAt>Date.now());
    const amount=pending?.price??s?.roulettePrice??300;
    const display=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(amount);
    return `<span class="pg-casino-price" id="pg-casino-price"><span class="pg-casino-amount">${esc(display)}</span><span class="pg-casino-ruble">₽</span></span>`;
  }
  function wheelBar(){
    if(!visibleDrinks().length)return '';
    const chance=randomChance();
    return `<section class="cx-roundbar pg-docket" aria-labelledby="roulette-heading" aria-describedby="pg-free-draw-help"><span id="pg-free-draw-help" class="pg-sr-only">Довериться Фамм — бесплатный голос за случайный напиток.</span>
      <img class="cx-wheel" src="./roulette-scene/drum-scalloped.webp" width="56" height="56" decoding="async" alt="">
      <div class="cx-spacer"><span class="pg-kicker">Особый заказ</span><h2 id="roulette-heading">Demon’s Choice</h2><small>${fmt(chance*100)}% на случайный</small></div>
      ${vb(s?.myVote==='random'?'Отменить случай':'Довериться Фамм',s?.myVote==='random'?'cancel':'random',s?.myVote==='random'?'random':'','primary cx-random',busy||!online||wait()>0||s?.paused||!s?.voting).replace('<button ','<button aria-describedby="pg-free-draw-help" ').replace('</button>','<span class="pg-famm-vfx" aria-hidden="true"><i hidden></i><i hidden></i><i hidden></i><i class="ember heart"></i><i class="ember bubble"></i><i class="ember bubble"></i><i class="ember heart"></i><i class="ember bubble"></i><i class="ember bubble"></i>'+pgFireEdge(16)+'</span></button>')}
      <div class="pg-paid-cluster">${vb('Донатная рулетка','spinDonate','','ghost cx-paid',busy||!online||s?.paused).replace('<button ','<button aria-describedby="pg-casino-price" ')}${casinoPrice()}</div>
      ${featuredDiscount()}
    </section>`;
  }
  function menuFilterCaption(){
    const n=Number(vf!=='all')+Number(vs!=='all')+selectedIngredients.size+Number(!only);
    return 'Фильтры'+(n?' · '+n:'');
  }
  function refreshMenuFilterCaption(){
    const summary=$('#pg-catalog-filters > summary');
    if(summary)summary.textContent=menuFilterCaption();
  }
  function menuSearch(){
    return `<div class="cx-search" role="search" aria-label="Поиск по карте">
      <label class="search"><span aria-hidden="true">⌕</span><input id="search" type="search" aria-label="Найти коктейль, вкус или ингредиент" value="${esc(query)}" placeholder="Название, вкус или ингредиент"></label>
      <details id="pg-catalog-filters" class="pg-catalog-filters"${filtersOpen?' open':''}>
        <summary>${menuFilterCaption()}</summary>
        <div class="pg-filter-body"><div class="pg-filter-core">
          <div class="v2-filters"><label>Подача<select id="vf">${vo({all:'Любая подача',...V.SERVINGS},vf)}</select></label><label>Крепость<select id="vs">${vo({all:'Любая крепость',...V.STRENGTHS},vs)}</select></label></div>
          <label class="check-filter"><input id="available" type="checkbox" ${only?'checked':''}>Только доступные</label>
          </div>
          ${ingredientFilters()}
          <div class="pg-filter-actions">${btn('Сбросить фильтры','clear-menu','','ghost small')}</div>
        </div>
      </details>
      <select class="mobile-category" id="category" aria-label="Категория">${vo(Object.fromEntries(['Все коктейли',...visibleCategories()].map(x=>[x,x])),category)}</select>
    </div>`;
  }
  let extremaCache=null;
  function extrema(){
    if(extremaCache?.menu===menu&&extremaCache?.state===s&&extremaCache?.only===only)return extremaCache;
    const state=vstate();
    let low=null,high=null;
    for(const d of visibleDrinks()){
      if(only&&missing(d).length)continue;
      const n=V.cocktailStrength(state,menu,d.id);
      if(!Number.isFinite(n))continue;
      if(!low||n<low.n)low={n,id:d.id};
      if(!high||n>high.n)high={n,id:d.id};
    }
    const meaningful=low&&high&&low.n<high.n;
    return extremaCache={menu,state:s,only,light:meaningful?low.id:null,strong:meaningful?high.id:null};
  }
  function strengthStamp(id,recipe){
    if(recipe&&V.cocktailStrength(vstate(),menu,id,recipe)!==V.cocktailStrength(vstate(),menu,id))return '';
    if(!id||host&&s?.admin)return '';
    const x=extrema();
    if(id===x.light)return '<span class="pg-extreme" data-extreme="light">Самый лёгкий</span>';
    if(id===x.strong)return '<span class="pg-extreme" data-extreme="strong">Самый крепкий</span>';
    return '';
  }
  const strengthSlot=(id,recipe)=>!id||host&&s?.admin?'':'<span class="pg-strength-slot"'+(recipe?'':' data-strength-drink="'+esc(id)+'"')+'>'+strengthStamp(id,recipe)+'</span>';
  function refreshStrengthSlots(){
    for(const el of document.querySelectorAll('.pgst-current [data-strength-drink]'))el.innerHTML=strengthStamp(el.dataset.strengthDrink);
  }


  function tipAttrs(heading,items){
    return ' data-pg-tip="'+esc(JSON.stringify({heading,items}))+'" aria-expanded="false" aria-controls="pg-ingredient-bubble"';
  }
  function voterBubble(label,key){
    const names=(s?.choices||[]).filter(p=>p.key===key).map(p=>p.nickname?.trim()).filter(Boolean);
    return names.length
      ? '<button type="button" class="text-button pg-vote-count pg-voters-trigger"'+tipAttrs('Кто голосовал',names)+'>'+esc(label)+'</button>'
      : '<span class="pg-vote-count">'+esc(label)+'</span>';
  }
  function ingredientBubble(d,type,key){
    const labels=[...new Set(V.recipeForServing(menu,d.id,type).map(p=>ingredient(p.id)?.name?.trim()).filter(n=>n&&!/^\u043b[\u0435\u0451]\u0434(?:$|\s|[,.;:])/iu.test(n)))];
    if(!labels.length)return '';
    return '<button type="button" class="text-button pg-ingredients-trigger" data-pg-ingredients="'+esc(JSON.stringify(labels))+'" aria-expanded="false" aria-controls="pg-ingredient-bubble" aria-label="'+esc('\u0421\u043e\u0441\u0442\u0430\u0432: '+labels.join(', '))+'">\u0421\u043e\u0441\u0442\u0430\u0432</button>';
  }
  let ingredientTip,ingredientOwner,ingredientPinned=false,ingredientClose;
  function hideIngredientBubble(){
    clearTimeout(ingredientClose);ingredientOwner?.setAttribute('aria-expanded','false');
    if(ingredientTip){if(ingredientTip.matches(':popover-open'))ingredientTip.hidePopover();else ingredientTip.hidden=true;}
    ingredientOwner=null;ingredientPinned=false;
  }
  function positionIngredientBubble(){
    if(!ingredientOwner?.isConnected){hideIngredientBubble();return;}
    const r=ingredientOwner.getBoundingClientRect(),t=ingredientTip;
    if(r.bottom<0||r.top>innerHeight){hideIngredientBubble();return;}
    const left=Math.round(Math.min(innerWidth-t.offsetWidth-10,Math.max(10,r.left+r.width/2-t.offsetWidth/2)));
    const below=r.top-t.offsetHeight-7<8;
    t.classList.toggle('is-below',below);t.style.left=left+'px';
    t.style.top=Math.round(below?r.bottom+7:r.top-t.offsetHeight-7)+'px';
    t.style.setProperty('--pg-tip-arrow',Math.max(12,Math.min(t.offsetWidth-25,r.left+r.width/2-left-7))+'px');
  }
  function showIngredientBubble(owner,pin=false){
    clearTimeout(ingredientClose);
    if(ingredientOwner===owner){ingredientPinned ||=pin;return;}
    hideIngredientBubble();
    if(!ingredientTip){
      ingredientTip=document.createElement('div');ingredientTip.id='pg-ingredient-bubble';ingredientTip.className='pg-ingredient-bubble';
      ingredientTip.setAttribute('role','tooltip');
      if(ingredientTip.showPopover)ingredientTip.setAttribute('popover','manual');
      ingredientTip.hidden=true;document.body.append(ingredientTip);
      ingredientTip.addEventListener('pointerenter',()=>clearTimeout(ingredientClose));
      ingredientTip.addEventListener('pointerleave',scheduleIngredientClose);
    }
    const {heading,items}=owner.dataset.pgTip?JSON.parse(owner.dataset.pgTip):{heading:'\u0412 \u0431\u043e\u043a\u0430\u043b\u0435',items:JSON.parse(owner.dataset.pgIngredients)};
    const head=document.createElement('strong');head.textContent=heading;
    const list=document.createElement('ul');for(const text of items){const li=document.createElement('li');li.textContent=text;list.append(li);}
    ingredientTip.replaceChildren(head,list);
    ingredientOwner=owner;ingredientPinned=pin;owner.setAttribute('aria-expanded','true');
    ingredientTip.hidden=false;if(ingredientTip.showPopover)ingredientTip.showPopover();
    positionIngredientBubble();
  }
  function scheduleIngredientClose(){if(!ingredientPinned){clearTimeout(ingredientClose);ingredientClose=setTimeout(hideIngredientBubble,180);}}
  const tipTrigger=e=>e.target.closest?.('[data-pg-ingredients],[data-pg-tip]');
  document.addEventListener('pointerover',e=>{const b=tipTrigger(e);if(b&&e.pointerType!=='touch'&&!b.contains(e.relatedTarget))showIngredientBubble(b);});
  document.addEventListener('pointerout',e=>{const b=tipTrigger(e);if(b&&e.pointerType!=='touch'&&!b.contains(e.relatedTarget))scheduleIngredientClose();});
  document.addEventListener('focusin',e=>{const b=tipTrigger(e);if(b?.matches(':focus-visible'))showIngredientBubble(b);});
  document.addEventListener('focusout',e=>{if(tipTrigger(e))scheduleIngredientClose();});
  document.addEventListener('click',e=>{
    const b=tipTrigger(e);
    if(b){if(ingredientOwner===b&&ingredientPinned)hideIngredientBubble();else showIngredientBubble(b,true);}
    else if(!ingredientTip?.contains(e.target))hideIngredientBubble();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ingredientOwner){e.stopImmediatePropagation();hideIngredientBubble();}else if((e.key==='Enter'||e.key===' ')&&tipTrigger(e)?.matches('[role=meter]')){e.preventDefault();const b=tipTrigger(e);if(ingredientOwner===b&&ingredientPinned)hideIngredientBubble();else showIngredientBubble(b,true);}},true);
  window.addEventListener('resize',()=>{if(ingredientOwner)positionIngredientBubble();},{passive:true});
  window.addEventListener('scroll',()=>{if(ingredientOwner)positionIngredientBubble();},{capture:true,passive:true});
  if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{if(ingredientOwner&&!ingredientOwner.isConnected)hideIngredientBubble();}).observe(document.getElementById('app'),{childList:true,subtree:true});

  function drinkListing(d,type,kind='catalog'){
    const servings=V.allowedServings(d);
    const preferred=forms[d.id]||((typeof type==='string')?type:vform(d));
    type=servings.includes(preferred)?preferred:servings[0];
    const servingLabel=servings.length===1
      ?'<span class="pg-serving-fixed">'+esc(V.SERVINGS[type])+'</span>'
      :`<select data-form-choice="${esc(d.id)}" aria-label="Подача: ${esc(d.name)}">${vo(Object.fromEntries(servings.map(t=>[t,V.SERVINGS[t]])),type)}</select>`;
    const key=vk(d.id,type), selected=s?.myVote===key, n=s?.tally?.[key]||0, absent=missing(d);
    const votes=n+(n%10===1&&n%100!==11?' голос':([2,3,4].includes(n%10)&&![12,13,14].includes(n%100)?' голоса':' голосов'));
    const unavailable=absent.length>0, offer=unavailable?null:menuPromotion(d.id,type);
    const description=host&&s?.admin?[turnLabel(V.plannedTurns(vstate(),menu,{drinkId:d.id,serving:type})),strength(d.id)].join(' · '):strength(d.id);
    const extreme=strengthStamp(d.id);
    return `<article class="drink-card pg-entry${selected?' voted':''}${unavailable?' unavailable':''}" data-furniture-kind="${kind}">
      <div class="card-art pg-entry-art">
         ${catalogGlassArt(d,type)}
      </div>
      <div class="pg-entry-story">
        <h2 class="pg-drink-tone" style="--pg-title-tone:${catalogFill(d)}">${esc(d.name)}</h2>
        <div class="pg-entry-strength">${extreme&&host?`<button type="button" class="pg-detail-trigger"${tipAttrs("Подача",[description])}>${extreme}</button>`:extreme||esc(description)}</div>
        <p>${esc(d.profile)}</p>
        ${unavailable?`<p class="pg-entry-missing">Нет: ${esc(absent.join(', '))}</p>`:''}
      </div>
      <div class="pg-entry-controls">
        ${servingLabel}
        <div class="pg-entry-meta">
          ${host?vb('Рецепт','recipe',key,'text-button recipe-link'):ingredientBubble(d,type,key)}
          ${voterBubble(votes,key)}
        </div>
        <div class="pg-entry-actions">
          ${vb(selected?'Отменить голос':'Голосовать',selected?'cancel':'vote',key,'vote-button',voteBlocked(selected?'cancel':'vote',key))}
          ${orderButton(d.id,type,'ghost pg-order',!online||unavailable,offer,true)}
        </div>
      </div>
    </article>`;
  }
  function recommendations(){
    const entries=V.recommendations(vstate(),menu,4);
    return entries.map(x=>drinkListing(drink(x.drinkId),x.serving,'special')).join('');
  }
  function shownCount(n){const total=category==='Все коктейли'?visibleDrinks().length:visibleDrinks().filter(x=>x.category===category).length;return n+' из '+total;}
  function emptyMenu(){
    if(!visibleDrinks().length)return '<div class="empty pg-no-results"><b>Меню пока пусто</b>'+(host&&s?.admin?'<span>Загрузи исходную карту или добавь свой первый напиток в конструкторе.</span>'+btn('Открыть конструктор','view','catalog-editor','primary'):'<span>Ведущий ещё не опубликовал коктейльную карту.</span>')+'</div>';
    return `<div class="empty pg-no-results"><b>Ничего не нашлось</b><span>Попробуй другое название, вкус или ингредиент.</span>${btn('Сбросить поиск и фильтры','clear-menu','','ghost pg-reset-menu')}</div>`;
  }
  const PG_OFFER_NOTES={"Femme Soule":["\u0421\u0430\u043a\u0443\u0440\u0430 \u0438 \u043b\u0438\u0447\u0438 \u0441 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u043e\u0439 \u0431\u043e\u0442\u0430\u043d\u0438\u043a\u043e\u0439 \u0434\u0436\u0438\u043d\u0430; \u0441\u043b\u0430\u0434\u043a\u0438\u0439 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u043b\u0438\u043c\u043e\u043d\u0430\u0434.","\u0421\u0430\u043a\u0443\u0440\u0430, \u043b\u0438\u0447\u0438 \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u0434\u0436\u0438\u043d"],"Violet Confession":["\u0424\u0438\u0430\u043b\u043a\u0430, \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u043e\u0442\u0447\u0451\u0442\u043b\u0438\u0432\u044b\u0435 \u0442\u0440\u0430\u0432\u044b Bianco.","\u0424\u0438\u0430\u043b\u043a\u0430, \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u0442\u0435\u0440\u043f\u043a\u0438\u0435 \u0442\u0440\u0430\u0432\u044b"],"Witch Mark":["\u0414\u0436\u0438\u043d, \u0442\u0440\u0430\u0432\u044b Bianco \u0438 \u0444\u0438\u0430\u043b\u043a\u0430 \u0432 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u043e\u043c \u043b\u0438\u043c\u043e\u043d\u0430\u0434\u0435.","\u0424\u0438\u0430\u043b\u043a\u0430 \u0438 \u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u044c\u043d\u0438\u043a, \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u044b\u0439 \u0444\u0438\u043d\u0438\u0448"],"Petal Bullet":["\u0421\u0430\u043a\u0443\u0440\u0430 \u0438 \u0441\u043b\u0438\u0432\u043e\u0432\u0430\u044f \u0433\u0430\u0437\u0438\u0440\u043e\u0432\u043a\u0430 \u043d\u0430 \u043f\u0440\u043e\u0437\u0440\u0430\u0447\u043d\u043e\u0439 \u043a\u0440\u0435\u043f\u043a\u043e\u0439 \u043e\u0441\u043d\u043e\u0432\u0435.","\u0421\u0430\u043a\u0443\u0440\u0430, \u0432\u0438\u0448\u043d\u044f \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430"],"Sakura Requiem":["\u0412\u044b\u0440\u0430\u0436\u0435\u043d\u043d\u044b\u0439 \u0434\u0436\u0438\u043d \u0438 Bianco, \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u0430\u0440\u043e\u043c\u0430\u0442\u043d\u044b\u0439 \u043b\u0438\u0447\u0438.","\u0412\u0438\u043d\u043e\u0433\u0440\u0430\u0434, \u043b\u0438\u0447\u0438 \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u0434\u0436\u0438\u043d"],"Petal Afterglow":["\u0411\u043e\u043b\u0435\u0435 \u0441\u0443\u0445\u043e\u0435 \u043e\u0442\u043d\u043e\u0441\u0438\u0442\u0435\u043b\u044c\u043d\u043e \u043e\u0441\u0442\u0430\u043b\u044c\u043d\u043e\u0439 \u043a\u0430\u0440\u0442\u044b \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u043e-\u0442\u0440\u0430\u0432\u044f\u043d\u043e\u0435 \u043d\u0430\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0438\u0435; \u0431\u0435\u0437 \u0434\u043e\u043f\u043e\u043b\u043d\u0438\u0442\u0435\u043b\u044c\u043d\u043e\u0433\u043e \u0441\u0438\u0440\u043e\u043f\u0430.","\u0421\u0443\u0445\u043e\u0439, \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u043e-\u0442\u0440\u0430\u0432\u044f\u043d\u043e\u0439, \u0441 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434\u043e\u043c"],"Last Call Contract":["\u0412\u044b\u0440\u0430\u0436\u0435\u043d\u043d\u044b\u0439 \u0434\u0436\u0438\u043d, \u0442\u0451\u043c\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u043b\u0438\u0447\u0438.","\u0427\u0451\u0440\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430, \u043b\u0438\u0447\u0438 \u0438 \u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u044c\u043d\u0438\u043a"],"Almond Vesper":["\u0411\u0435\u043b\u044b\u0439 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u043c\u0438\u043d\u0434\u0430\u043b\u044c \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 Bianco.","\u0411\u0435\u043b\u044b\u0439 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434, \u043c\u0438\u043d\u0434\u0430\u043b\u044c \u0438 \u043f\u0440\u044f\u043d\u044b\u0435 \u0442\u0440\u0430\u0432\u044b"],"Petal Testament":["\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d, \u0442\u0440\u0430\u0432\u044b Bianco \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u0430\u044f \u0441\u0430\u043a\u0443\u0440\u0430.","\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d, \u0441\u0430\u043a\u0443\u0440\u0430 \u0438 \u043f\u0440\u044f\u043d\u044b\u0435 \u0442\u0440\u0430\u0432\u044b"],"Lychee Familiar":["\u041b\u0438\u0447\u0438 \u0438 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u044b\u0439 \u043b\u0438\u043c\u043e\u043d\u0430\u0434 \u043d\u0430 \u0432\u043e\u0434\u043a\u0435 \u0438 Bianco \u0441 \u0444\u0440\u0443\u043a\u0442\u043e\u0432\u044b\u043c \u0431\u0435\u0433\u0435\u043c\u043e\u0442\u043e\u043c.","\u041b\u0438\u0447\u0438, \u0446\u0438\u0442\u0440\u0443\u0441 \u0438 \u0444\u0440\u0443\u043a\u0442\u043e\u0432\u044b\u0439 \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434"],"Yuzu Verdict":["\u042e\u0434\u0437\u0443 \u0438 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u043d\u0430 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u043e\u0439 \u0433\u0430\u0437\u0438\u0440\u043e\u0432\u043a\u0435 \u0441 \u0434\u0436\u0438\u043d\u043e\u043c.","\u042f\u0440\u043a\u0438\u0439 \u0446\u0438\u0442\u0440\u0443\u0441: \u044e\u0434\u0437\u0443 \u0438 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d"],"Blue Heresy":["\u0413\u043e\u043b\u0443\u0431\u043e\u0439 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u044b\u0439 \u043b\u0438\u043c\u043e\u043d\u0430\u0434 \u0441 \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u0410\u043f\u0435\u043b\u044c\u0441\u0438\u043d \u0438 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u0439 \u0446\u0438\u0442\u0440\u0443\u0441"],"Mandarin Eclipse":["\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d\u043e\u0432\u044b\u0439 \u0441\u043e\u043a \u0438 \u044e\u0434\u0437\u0443: \u043f\u043b\u043e\u0442\u043d\u044b\u0439 \u043d\u0435\u0433\u0430\u0437\u0438\u0440\u043e\u0432\u0430\u043d\u043d\u044b\u0439 \u0444\u0440\u0443\u043a\u0442\u043e\u0432\u044b\u0439 \u043a\u043e\u043a\u0442\u0435\u0439\u043b\u044c.","\u0421\u043e\u0447\u043d\u044b\u0439 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0441 \u043a\u0438\u0441\u043b\u0438\u043d\u043a\u043e\u0439 \u044e\u0434\u0437\u0443"],"Sunset Sentence":["\u0410\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u0439 \u043b\u0438\u043c\u043e\u043d\u0430\u0434 \u0441 \u0433\u0440\u0430\u043d\u0430\u0442\u043e\u0432\u044b\u043c \u0448\u043b\u0435\u0439\u0444\u043e\u043c \u0438 \u0441\u043e\u0447\u043d\u044b\u043c \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d\u043e\u043c.","\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d, \u0433\u0440\u0430\u043d\u0430\u0442\u043e\u0432\u044b\u0439 \u0448\u043b\u0435\u0439\u0444"],"Anise Flare":["\u0410\u043d\u0438\u0441 \u0438 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d\u043e\u0432\u044b\u0439 \u0441\u043e\u043a: \u043f\u0440\u044f\u043d\u044b\u0439 \u0444\u0440\u0443\u043a\u0442\u043e\u0432\u044b\u0439 \u043a\u043e\u043a\u0442\u0435\u0439\u043b\u044c.","\u0421\u043e\u0447\u043d\u044b\u0439 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0441 \u044f\u0440\u043a\u0438\u043c \u0430\u043d\u0438\u0441\u043e\u043c"],"Neon Fang":["\u0414\u0436\u0438\u043d \u0438 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0441 \u043a\u0438\u0441\u043b\u044b\u043c \u043a\u043e\u043d\u0444\u0435\u0442\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u0434\u0436\u0438\u043d, \u043a\u043e\u043d\u0444\u0435\u0442\u043d\u0430\u044f \u043a\u0438\u0441\u043b\u0438\u043d\u043a\u0430"],"Amber Omen":["\u0410\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u0430\u044f \u0433\u0430\u0437\u0438\u0440\u043e\u0432\u043a\u0430 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 \u0431\u044c\u044f\u043d\u043a\u043e \u0438 \u043b\u0451\u0433\u043a\u0438\u043c \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c \u0441\u0430\u043a\u0443\u0440\u044b.","\u0410\u043f\u0435\u043b\u044c\u0441\u0438\u043d \u0438 \u0442\u0440\u0430\u0432\u044b, \u043b\u0451\u0433\u043a\u0438\u0439 \u0430\u0440\u043e\u043c\u0430\u0442 \u0441\u0430\u043a\u0443\u0440\u044b"],"Amber Doll":["\u041c\u0438\u043d\u0434\u0430\u043b\u044c \u0438 \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d \u0441 \u043f\u0435\u0440\u0441\u0438\u043a\u043e\u0432\u043e-\u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u043e\u0439 \u0437\u0432\u0451\u0437\u0434\u043e\u0447\u043a\u043e\u0439.","\u041c\u0438\u043d\u0434\u0430\u043b\u044c, \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d \u0438 \u043f\u0435\u0440\u0441\u0438\u043a\u043e\u0432\u044b\u0439 \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434"],"Crimson Pact":["\u0412\u0438\u0448\u043d\u044f, \u044f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430 \u0438 \u0442\u0440\u0430\u0432\u044f\u043d\u043e\u0439 Bianco.","\u0412\u0438\u0448\u043d\u044f \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430 \u0441 \u0442\u0440\u0430\u0432\u044f\u043d\u044b\u043c \u0444\u0438\u043d\u0438\u0448\u0435\u043c"],"Cherry Cathedral":["\u0412\u0438\u0448\u043d\u0451\u0432\u043e-\u043c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u044b\u0439 \u0434\u0435\u0441\u0435\u0440\u0442 \u0441 \u044f\u0431\u043b\u043e\u0447\u043d\u044b\u043c \u0444\u043e\u043d\u043e\u043c.","\u0412\u0438\u0448\u043d\u044f \u0438 \u043c\u0438\u043d\u0434\u0430\u043b\u044c, \u043b\u0451\u0433\u043a\u0430\u044f \u044f\u0431\u043b\u043e\u0447\u043d\u0430\u044f \u043a\u0438\u0441\u043b\u0438\u043d\u043a\u0430"],"Rouge Mirage":["\u0422\u0440\u0430\u0432\u044f\u043d\u043e\u0439 Bianco, \u044f\u0431\u043b\u043e\u0447\u043d\u043e-\u0432\u0438\u0448\u043d\u0451\u0432\u044b\u0439 \u0441\u043e\u043a \u0438 \u043b\u0451\u0433\u043a\u0438\u0435 \u043f\u0443\u0437\u044b\u0440\u044c\u043a\u0438; \u0432\u0438\u0448\u043d\u0451\u0432\u044b\u0439 \u0441\u0438\u0440\u043e\u043f \u043f\u043e\u0434\u0447\u0451\u0440\u043a\u0438\u0432\u0430\u0435\u0442 \u0444\u0438\u043d\u0438\u0448.","\u0412\u0438\u0448\u043d\u044f \u0438 \u044f\u0431\u043b\u043e\u043a\u043e, \u0442\u0440\u0430\u0432\u044f\u043d\u043e\u0435 \u043f\u043e\u0441\u043b\u0435\u0432\u043a\u0443\u0441\u0438\u0435"],"Soul Seal":["\u0412\u0438\u0448\u043d\u044f \u0441 \u043f\u043b\u043e\u043c\u0431\u0438\u0440\u043d\u043e\u0439 \u0441\u043b\u0430\u0434\u043e\u0441\u0442\u044c\u044e \u043c\u0430\u0440\u0448\u043c\u0435\u043b\u043b\u043e\u0443.","\u0412\u0438\u0448\u043d\u044f \u0438 \u043f\u043b\u043e\u043c\u0431\u0438\u0440\u043d\u044b\u0439 \u043c\u0430\u0440\u0448\u043c\u0435\u043b\u043b\u043e\u0443"],"Ruby Sigil":["\u0412\u0438\u0448\u043d\u044f \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430 \u0441 \u043c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u0412\u0438\u0448\u043d\u044f \u0438 \u0441\u043b\u0438\u0432\u0430 \u0441 \u043c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u044b\u043c \u043f\u043e\u0441\u043b\u0435\u0432\u043a\u0443\u0441\u0438\u0435\u043c"],"Scarlet Masquerade":["\u0412\u0438\u0448\u043d\u044f, \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u0441\u0430\u043a\u0443\u0440\u0430.","\u0412\u0438\u0448\u043d\u044f \u0438 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d, \u0430\u0440\u043e\u043c\u0430\u0442 \u0441\u0430\u043a\u0443\u0440\u044b"],"Anise Kiss":["\u0410\u043d\u0438\u0441, \u043b\u0438\u0447\u0438 \u0438 \u0432\u0438\u0448\u043d\u044f \u0441 \u0442\u0440\u0430\u0432\u044f\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c Bianco.","\u041f\u0440\u044f\u043d\u044b\u0439 \u0430\u043d\u0438\u0441, \u043b\u0438\u0447\u0438 \u0438 \u0441\u043e\u0447\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f"],"Plum Pact":["\u0412\u0438\u0448\u043d\u044f \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430, \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u0434\u0436\u0438\u043d; \u044e\u0434\u0437\u0443 \u0434\u0430\u0451\u0442 \u0430\u0440\u043e\u043c\u0430\u0442 \u0432 \u043a\u043e\u043d\u0446\u0435.","\u0412\u0438\u0448\u043d\u044f \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430, \u0430\u0440\u043e\u043c\u0430\u0442 \u044e\u0434\u0437\u0443"],"Plum Confession":["\u042f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 Bianco \u0438 \u0442\u043e\u043d\u043a\u0438\u043c \u0444\u0438\u0430\u043b\u043a\u043e\u0432\u044b\u043c \u0430\u0440\u043e\u043c\u0430\u0442\u043e\u043c.","\u042f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430, \u0442\u0440\u0430\u0432\u044b \u0438 \u043b\u0451\u0433\u043a\u0430\u044f \u0444\u0438\u0430\u043b\u043a\u0430"],"Plum Fang":["\u042f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430, \u0432\u0438\u0448\u043d\u044f \u0438 \u0430\u043d\u0438\u0441\u043e\u0432\u044b\u0439 \u0443\u043a\u0443\u0441.","\u042f\u043f\u043e\u043d\u0441\u043a\u0430\u044f \u0441\u043b\u0438\u0432\u0430 \u0438 \u0432\u0438\u0448\u043d\u044f \u0441 \u044f\u0440\u043a\u0438\u043c \u0430\u043d\u0438\u0441\u043e\u043c"],"Mind Pact":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043d\u0430\u0441\u0442\u043e\u0439\u043a\u0430 \u0438 \u044f\u0431\u043b\u043e\u0447\u043d\u043e-\u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434\u043d\u044b\u0439 \u0441\u043e\u043a, \u0444\u0440\u0443\u043a\u0442\u043e\u0432\u043e-\u0441\u043b\u0438\u0432\u043e\u0447\u043d\u044b\u0439 \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434 \u043e\u0442\u0434\u0435\u043b\u044c\u043d\u043e \u043e\u0449\u0443\u0449\u0430\u0435\u0442\u0441\u044f \u0432 \u0433\u043b\u043e\u0442\u043a\u0435.","\u0412\u0438\u0448\u043d\u044f \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434, \u0441\u043b\u0438\u0432\u043e\u0447\u043d\u044b\u0439 \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434"],"Scarlet Static":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u043e-\u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u043e\u0432\u044b\u043c \u0434\u0436\u0438\u043d\u043e\u043c.","\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u044c\u043d\u0438\u043a"],"Black Chapel":["\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u043e\u0442\u0447\u0451\u0442\u043b\u0438\u0432\u043e\u0439 \u0430\u043d\u0438\u0441\u043e\u0432\u043e\u0439 \u043d\u043e\u0442\u043e\u0439.","\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u044f\u0440\u043a\u0438\u043c \u0430\u043d\u0438\u0441\u043e\u043c"],"Pit Boss":["\u041a\u043e\u043b\u0430 \u0441 \u0432\u0438\u0448\u043d\u0451\u0432\u043e\u0439 \u043d\u0430\u0441\u0442\u043e\u0439\u043a\u043e\u0439; \u0442\u0451\u043c\u043d\u044b\u0439 \u043f\u0440\u044f\u043d\u043e-\u044f\u0433\u043e\u0434\u043d\u044b\u0439 \u043f\u0440\u043e\u0444\u0438\u043b\u044c.","\u0412\u0438\u0448\u043d\u044f \u0438 \u043f\u0440\u044f\u043d\u0430\u044f \u043a\u0430\u0440\u0430\u043c\u0435\u043b\u044c \u043a\u043e\u043b\u044b"],"Twin Fangs":["\u0410\u043d\u0438\u0441\u043e\u0432\u044b\u0439 \u0448\u043e\u0442 \u0441 \u043f\u0440\u044f\u043d\u043e\u0439 \u043a\u043e\u043b\u043e\u0439, \u0447\u0451\u0440\u043d\u043e\u0439 \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u043e\u0439 \u0438 \u043a\u043e\u0440\u043e\u0442\u043a\u043e\u0439 \u0432\u0438\u0448\u043d\u0451\u0432\u043e\u0439 \u043d\u043e\u0442\u043e\u0439.","\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430, \u0447\u0451\u0440\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u0430\u043d\u0438\u0441"],"Black Trigger":["\u041c\u0438\u043d\u0434\u0430\u043b\u044c, \u0430\u043d\u0438\u0441 \u0438 \u043a\u0430\u0440\u0430\u043c\u0435\u043b\u044c\u043d\u0430\u044f \u043a\u043e\u043b\u0430.","\u041c\u0438\u043d\u0434\u0430\u043b\u044c \u0438 \u0430\u043d\u0438\u0441 \u0441 \u043a\u0430\u0440\u0430\u043c\u0435\u043b\u044c\u043d\u043e\u0439 \u043a\u043e\u043b\u043e\u0439"],"Cola Rosary":["\u041e\u0431\u044b\u0447\u043d\u0430\u044f \u043a\u043e\u043b\u0430, \u0431\u043e\u0442\u0430\u043d\u0438\u043a\u0430 \u0434\u0436\u0438\u043d\u0430 \u0438 \u043c\u044f\u0433\u043a\u0438\u0439 \u0442\u0440\u0430\u0432\u044f\u043d\u043e\u0439 \u0431\u044c\u044f\u043d\u043a\u043e.","\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430, \u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u044c\u043d\u0438\u043a \u0438 \u043c\u044f\u0433\u043a\u0438\u0435 \u0442\u0440\u0430\u0432\u044b"],"Garnet Dealer":["\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0433\u0440\u0430\u043d\u0430\u0442\u043e\u0432\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u041a\u0430\u0440\u0430\u043c\u0435\u043b\u044c\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0433\u0440\u0430\u043d\u0430\u0442\u043e\u0432\u043e\u0439 \u043d\u043e\u0442\u043e\u0439"],"Black Cartridge":["\u041a\u043b\u0430\u0441\u0441\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043a\u043e\u043b\u0430 \u043d\u0430 \u043d\u0435\u0439\u0442\u0440\u0430\u043b\u044c\u043d\u043e\u0439 \u0430\u043b\u043a\u043e\u0433\u043e\u043b\u044c\u043d\u043e\u0439 \u043e\u0441\u043d\u043e\u0432\u0435.","\u041a\u043b\u0430\u0441\u0441\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043a\u0430\u0440\u0430\u043c\u0435\u043b\u044c\u043d\u043e-\u043f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430"],"Herbal Debt":["\u041c\u044f\u0433\u043a\u0430\u044f \u0442\u0440\u0430\u0432\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u043d\u0430 Bianco.","\u041c\u044f\u0433\u043a\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0442\u0440\u0430\u0432\u044f\u043d\u044b\u043c \u043f\u043e\u0441\u043b\u0435\u0432\u043a\u0443\u0441\u0438\u0435\u043c"],"Cherry Halo":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0430\u0440\u043e\u043c\u0430\u0442\u043d\u044b\u043c \u043b\u0438\u0447\u0438.","\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0438 \u0441\u043e\u0447\u043d\u044b\u0439 \u043b\u0438\u0447\u0438"],"Minted Chamber":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 Bianco, \u043b\u0438\u0447\u0438 \u0438 \u043c\u044f\u0442\u043e\u0439.","\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430, \u043b\u0438\u0447\u0438 \u0438 \u0441\u0432\u0435\u0436\u0430\u044f \u043c\u044f\u0442\u0430"],"Crimson Ledger":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043d\u0430\u0441\u0442\u043e\u0439\u043a\u0430 \u0438 \u0432\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 Bianco.","\u041d\u0430\u0441\u044b\u0449\u0435\u043d\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438"],"Anise Revolver":["\u0412\u044b\u0440\u0430\u0436\u0435\u043d\u043d\u044b\u0439 \u0430\u043d\u0438\u0441, \u0432\u0438\u0448\u043d\u044f \u0438 \u043f\u0440\u044f\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430.","\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430 \u0438 \u0432\u044b\u0440\u0430\u0436\u0435\u043d\u043d\u044b\u0439 \u0430\u043d\u0438\u0441"],"Neon Crossfire":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430, \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u0434\u0436\u0438\u043d.","\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043a\u043e\u043b\u0430, \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u0434\u0436\u0438\u043d"],"Black Blossom":["\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u043c \u0434\u0436\u0438\u043d\u043e\u043c, \u0430\u043d\u0438\u0441\u043e\u043c \u0438 \u0442\u0435\u0440\u043f\u043a\u043e\u0439 \u0447\u0451\u0440\u043d\u043e\u0439 \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u043e\u0439.","\u041a\u043e\u043b\u0430, \u0430\u043d\u0438\u0441 \u0438 \u0442\u0435\u0440\u043f\u043a\u0430\u044f \u0447\u0451\u0440\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430"],"Herbal Testament":["\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430, \u0430\u043d\u0438\u0441 \u0438 \u0442\u0440\u0430\u0432\u044b Bianco.","\u041f\u0440\u044f\u043d\u0430\u044f \u043a\u043e\u043b\u0430, \u0430\u043d\u0438\u0441 \u0438 \u0430\u0440\u043e\u043c\u0430\u0442\u043d\u044b\u0435 \u0442\u0440\u0430\u0432\u044b"],"Plombir Pact":["\u041c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u043f\u043b\u043e\u043c\u0431\u0438\u0440\u043d\u044b\u043c \u043c\u0438\u043d\u0438-\u043c\u0430\u0440\u0448\u043c\u0435\u043b\u043b\u043e\u0443.","\u041c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0438 \u0441\u043b\u0438\u0432\u043e\u0447\u043d\u044b\u0439 \u043f\u043b\u043e\u043c\u0431\u0438\u0440"],"Blood Moon Bloom":["\u0422\u0451\u043c\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f \u0438 \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0441 \u0444\u0438\u0430\u043b\u043a\u043e\u0432\u044b\u043c \u0430\u0440\u043e\u043c\u0430\u0442\u043e\u043c.","\u0422\u0451\u043c\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f \u0438 \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430, \u0430\u0440\u043e\u043c\u0430\u0442 \u0444\u0438\u0430\u043b\u043a\u0438"],"Forbidden Orchard":["\u042f\u0431\u043b\u043e\u043a\u043e \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434, \u0431\u043e\u0442\u0430\u043d\u0438\u043a\u0430 \u0434\u0436\u0438\u043d\u0430 \u0438 \u0430\u0440\u043e\u043c\u0430\u0442 \u044e\u0434\u0437\u0443.","\u0421\u043e\u0447\u043d\u044b\u0435 \u044f\u0431\u043b\u043e\u043a\u043e \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434, \u0430\u0440\u043e\u043c\u0430\u0442 \u044e\u0434\u0437\u0443"],"Currant Coven":["\u0427\u0451\u0440\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u044f\u0431\u043b\u043e\u043a\u043e, \u0441 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u043e\u0439 \u043c\u044f\u0442\u043e\u0439 \u0432 \u043a\u043e\u043d\u0446\u0435.","\u0422\u0435\u0440\u043f\u043a\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430, \u044f\u0431\u043b\u043e\u043a\u043e \u0438 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u0430\u044f \u043c\u044f\u0442\u0430"],"Velvet Harvest":["\u041f\u043b\u043e\u0442\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u0433\u0440\u0430\u043d\u0430\u0442 \u0431\u0435\u0437 \u0430\u043d\u0438\u0441\u0430 \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0445 \u0441\u0438\u0440\u043e\u043f\u043e\u0432.","\u041f\u043b\u043e\u0442\u043d\u0430\u044f \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u0442\u0435\u0440\u043f\u043a\u0438\u0439 \u0433\u0440\u0430\u043d\u0430\u0442"],"Ruby Reliquary":["\u0412\u0438\u0448\u043d\u044f, \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u0442\u0440\u0430\u0432\u044b Bianco \u0431\u0435\u0437 \u0441\u0438\u0440\u043e\u043f\u0430.","\u0422\u0451\u043c\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f, \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u043f\u0440\u044f\u043d\u044b\u0435 \u0442\u0440\u0430\u0432\u044b"],"Almond Veil":["\u041c\u0438\u043d\u0434\u0430\u043b\u044c \u0438 \u0441\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0441 \u043a\u043b\u0443\u0431\u043d\u0438\u0447\u043d\u043e-\u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434\u043d\u044b\u043c \u0441\u043b\u0438\u0432\u043e\u0447\u043d\u044b\u043c \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434\u043e\u043c.","\u0421\u043c\u043e\u0440\u043e\u0434\u0438\u043d\u0430 \u0438 \u043c\u0438\u043d\u0434\u0430\u043b\u044c, \u0441\u043b\u0438\u0432\u043e\u0447\u043d\u044b\u0439 \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434"],"Green Temptation":["\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f, \u043b\u0430\u0439\u043c, \u043b\u0438\u043c\u043e\u043d \u0438 \u043c\u044f\u0442\u043d\u0430\u044f \u0441\u0432\u0435\u0436\u0435\u0441\u0442\u044c.","\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f, \u043b\u0430\u0439\u043c \u0438 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u0430\u044f \u043c\u044f\u0442\u0430"],"Minted Sin":["\u0414\u044b\u043d\u044f, \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u0434\u0436\u0438\u043d \u0441 \u043c\u044f\u0442\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u0414\u044b\u043d\u044f, \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u0441\u0432\u0435\u0436\u0430\u044f \u043c\u044f\u0442\u0430"],"Jade Apparition":["\u0422\u0440\u0430\u0432\u044b Bianco \u0438 \u0437\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f \u043d\u0430 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u043e\u0439 \u043e\u0441\u043d\u043e\u0432\u0435.","\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f, \u043b\u0430\u0439\u043c \u0438 \u043f\u0440\u044f\u043d\u044b\u0435 \u0442\u0440\u0430\u0432\u044b"],"Frostbite Kiss":["\u041b\u0438\u0447\u0438 \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0441 \u043c\u044f\u0433\u043a\u043e\u0439 \u043c\u044f\u0442\u043e\u0439.","\u041b\u0438\u0447\u0438 \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434, \u043c\u044f\u0433\u043a\u0438\u0439 \u043c\u044f\u0442\u043d\u044b\u0439 \u0444\u0438\u043d\u0438\u0448"],"Green Hex":["\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f \u0438 \u0430\u043d\u0438\u0441, \u0441 \u044f\u0431\u043b\u043e\u0447\u043d\u043e-\u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434\u043d\u044b\u043c \u0444\u043e\u043d\u043e\u043c.","\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f, \u0430\u043d\u0438\u0441 \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434"],"Minted Verdict":["\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d, \u043b\u0438\u0447\u0438 \u0438 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u0430\u044f \u043e\u0441\u043d\u043e\u0432\u0430.","\u041c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u043b\u0438\u0447\u0438, \u043b\u0430\u0439\u043c\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u044b\u0439 \u0444\u0438\u043d\u0438\u0448"],"Cold Verdict":["\u041b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430 \u0441 \u0434\u0436\u0438\u043d\u043e\u043c, \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u0439 \u0430\u043a\u0446\u0435\u043d\u0442 \u0431\u043b\u044e \u043a\u044e\u0440\u0430\u0441\u0430\u043e.","\u041b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430, \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u0439 \u0430\u043a\u0446\u0435\u043d\u0442"],"Crimson Breeze":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043d\u0430\u0441\u0442\u043e\u0439\u043a\u0430 \u0438 \u0441\u0438\u0440\u043e\u043f \u0441 \u0442\u0451\u043c\u043d\u043e\u0439 \u044f\u0433\u043e\u0434\u043d\u043e\u0439 \u0441\u0435\u0440\u0435\u0434\u0438\u043d\u043e\u0439 \u0438 \u0441\u0432\u0435\u0436\u0438\u043c \u043b\u0430\u0439\u043c\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u044b\u043c \u0444\u0438\u043d\u0438\u0448\u0435\u043c.","\u0422\u0451\u043c\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f \u0441 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u043c \u043b\u0430\u0439\u043c\u043e\u043c \u0438 \u043c\u044f\u0442\u043e\u0439"],"Green Oracle":["\u0410\u043d\u0438\u0441, \u0434\u0436\u0438\u043d \u0438 \u0441\u0432\u0435\u0436\u0438\u0439 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u044b\u0439 \u043b\u0438\u043c\u043e\u043d\u0430\u0434.","\u041f\u0440\u044f\u043d\u044b\u0439 \u0430\u043d\u0438\u0441, \u043b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430"],"Bubble Trouble":["\u0411\u0430\u0431\u043b-\u0433\u0430\u043c \u043d\u0430 \u043d\u0435\u0439\u0442\u0440\u0430\u043b\u044c\u043d\u043e\u0439 \u043e\u0441\u043d\u043e\u0432\u0435 \u0441 \u043b\u0430\u0439\u043c\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u044b\u043c \u0444\u0438\u043d\u0438\u0448\u0435\u043c.","\u0411\u0430\u0431\u043b-\u0433\u0430\u043c \u0441 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u043c \u043b\u0430\u0439\u043c\u043e\u043c \u0438 \u043c\u044f\u0442\u043e\u0439"],"Porcelain Sin":["\u041c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u043e\u0435 \u0434\u0440\u0430\u0436\u0435 \u0438 \u0431\u0430\u0431\u043b-\u0433\u0430\u043c.","\u0411\u0430\u0431\u043b-\u0433\u0430\u043c \u0438 \u0441\u043b\u0430\u0434\u043a\u043e\u0435 \u043c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u043e\u0435 \u0434\u0440\u0430\u0436\u0435"],"Violet Vice":["\u0424\u0438\u0430\u043b\u043a\u043e\u0432\u0430\u044f \u043a\u043e\u043d\u0444\u0435\u0442\u0430 \u0438 \u0431\u0430\u0431\u043b-\u0433\u0430\u043c.","\u0411\u0430\u0431\u043b-\u0433\u0430\u043c \u0438 \u0430\u0440\u043e\u043c\u0430\u0442 \u0444\u0438\u0430\u043b\u043a\u043e\u0432\u043e\u0439 \u043a\u043e\u043d\u0444\u0435\u0442\u044b"],"Candy Kiss":["\u0411\u0430\u0431\u043b-\u0433\u0430\u043c \u0441 \u0430\u043d\u0438\u0441\u043e\u043c \u0438 \u043d\u0435\u0431\u043e\u043b\u044c\u0448\u0438\u043c \u043c\u0438\u043d\u0434\u0430\u043b\u044c\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u0411\u0430\u0431\u043b-\u0433\u0430\u043c, \u043f\u0440\u044f\u043d\u044b\u0439 \u0430\u043d\u0438\u0441 \u0438 \u043c\u044f\u0433\u043a\u0438\u0439 \u043c\u0438\u043d\u0434\u0430\u043b\u044c"],"Cherry Chew":["\u0412\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043d\u0430\u0441\u0442\u043e\u0439\u043a\u0430 \u0438 \u0431\u0430\u0431\u043b-\u0433\u0430\u043c.","\u0411\u0430\u0431\u043b-\u0433\u0430\u043c \u0438 \u043d\u0430\u0441\u044b\u0449\u0435\u043d\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f"],"Mojito Glitch":["\u041c\u043e\u0445\u0438\u0442\u043e \u0438 \u0434\u0436\u0438\u043d \u0441 \u0430\u0440\u043e\u043c\u0430\u0442\u043e\u043c \u044e\u0434\u0437\u0443.","\u041b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430 \u0441 \u044f\u0440\u043a\u0438\u043c \u0430\u0440\u043e\u043c\u0430\u0442\u043e\u043c \u044e\u0434\u0437\u0443"],"Pomelo Phantom":["\u041f\u043e\u043c\u0435\u043b\u043e \u0438 \u043c\u044f\u0442\u0430 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 Bianco \u0438 \u043b\u0451\u0433\u043a\u043e\u0439 \u0441\u0430\u043a\u0443\u0440\u043e\u0439.","\u041f\u043e\u043c\u0435\u043b\u043e \u0438 \u043c\u044f\u0442\u0430 \u0441 \u043b\u0451\u0433\u043a\u043e\u0439 \u0441\u0430\u043a\u0443\u0440\u043e\u0439"],"Jade Overdrive":["\u0414\u044b\u043d\u044f, \u043b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430 \u0441 \u0441\u043e\u0447\u043d\u044b\u043c \u043b\u0438\u0447\u0438.","\u0421\u043e\u0447\u043d\u0430\u044f \u0434\u044b\u043d\u044f \u0438 \u043b\u0438\u0447\u0438, \u0441\u0432\u0435\u0436\u0438\u0439 \u043b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430"],"Pink Circuit":["\u041b\u0438\u0447\u0438, \u0434\u0436\u0438\u043d \u0438 \u0434\u0435\u043b\u0438\u043a\u0430\u0442\u043d\u0430\u044f \u0444\u0438\u0430\u043b\u043a\u0430.","\u041b\u0438\u0447\u0438, \u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u044c\u043d\u0438\u043a \u0438 \u043b\u0451\u0433\u043a\u0430\u044f \u0444\u0438\u0430\u043b\u043a\u0430"],"Tropical Rapture":["\u0422\u0440\u043e\u043f\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u0444\u0440\u0443\u043a\u0442\u044b \u0441 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u044b\u043c \u0430\u0440\u043e\u043c\u0430\u0442\u043e\u043c \u044e\u0434\u0437\u0443.","\u0422\u0440\u043e\u043f\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u0444\u0440\u0443\u043a\u0442\u044b \u0441 \u043a\u0438\u0441\u043b\u0438\u043d\u043a\u043e\u0439 \u044e\u0434\u0437\u0443"],"Candy Possession":["\u042f\u0433\u043e\u0434\u043d\u043e\u0435 \u0434\u0440\u0430\u0436\u0435 \u0441 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u043e\u0439 \u0441\u0430\u043a\u0443\u0440\u043e\u0439.","\u042f\u0433\u043e\u0434\u043d\u043e\u0435 \u0434\u0440\u0430\u0436\u0435 \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u0430\u044f \u0441\u0430\u043a\u0443\u0440\u0430"],"Cherry Voltage":["\u0412\u0438\u0448\u043d\u0451\u0432\u044b\u0439 Burn \u0438 \u0430\u0440\u043e\u043c\u0430\u0442\u043d\u044b\u0439 \u043b\u0438\u0447\u0438.","\u042f\u0440\u043a\u0430\u044f \u0432\u0438\u0448\u043d\u044f \u0438 \u0430\u0440\u043e\u043c\u0430\u0442\u043d\u044b\u0439 \u043b\u0438\u0447\u0438"],"Peach Poltergeist":["\u041f\u0435\u0440\u0441\u0438\u043a, \u0433\u043e\u043b\u0443\u0431\u0438\u043a\u0430 \u0438 \u043b\u0438\u0447\u0438 \u0441 \u0442\u0440\u0430\u0432\u044f\u043d\u044b\u043c Bianco.","\u041f\u0435\u0440\u0441\u0438\u043a, \u0433\u043e\u043b\u0443\u0431\u0438\u043a\u0430 \u0438 \u0441\u043e\u0447\u043d\u044b\u0439 \u043b\u0438\u0447\u0438"],"Blue Aftershock":["\u0413\u043e\u043b\u0443\u0431\u0430\u044f \u043c\u0430\u043b\u0438\u043d\u0430 \u0438 \u0437\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f \u0441 \u0434\u0436\u0438\u043d\u043e\u043c.","\u0413\u043e\u043b\u0443\u0431\u0430\u044f \u043c\u0430\u043b\u0438\u043d\u0430 \u0438 \u0437\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f"],"Berry Blackout":["\u0422\u0451\u043c\u043d\u044b\u0435 \u044f\u0433\u043e\u0434\u044b \u0438 \u0432\u0438\u0448\u043d\u0451\u0432\u0430\u044f \u043d\u0430\u0441\u0442\u043e\u0439\u043a\u0430 \u0441 \u0444\u0438\u0430\u043b\u043a\u043e\u0439.","\u0422\u0451\u043c\u043d\u044b\u0435 \u044f\u0433\u043e\u0434\u044b, \u0432\u0438\u0448\u043d\u044f \u0438 \u0430\u0440\u043e\u043c\u0430\u0442 \u0444\u0438\u0430\u043b\u043a\u0438"],"Mojito Covenant":["\u0422\u0440\u0430\u0432\u044f\u043d\u043e\u0439 Bianco \u0441 \u043b\u0438\u0447\u0438 \u0438 \u043d\u0435\u0431\u043e\u043b\u044c\u0448\u0438\u043c \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u043e-\u043c\u044f\u0442\u043d\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u041b\u0438\u0447\u0438 \u0438 \u0442\u0440\u0430\u0432\u044b, \u0441\u0432\u0435\u0436\u0438\u0439 \u043b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430"],"Pomelo Fang":["\u041f\u043e\u043c\u0435\u043b\u043e, \u043c\u044f\u0442\u0430 \u0438 \u044e\u0434\u0437\u0443 \u0441 \u0434\u0436\u0438\u043d\u043e\u043c.","\u041f\u043e\u043c\u0435\u043b\u043e, \u043c\u044f\u0442\u0430 \u0438 \u043a\u0438\u0441\u043b\u0438\u043d\u043a\u0430 \u044e\u0434\u0437\u0443"],"Jade Oracle":["\u0422\u0440\u0430\u0432\u044b \u0431\u044c\u044f\u043d\u043a\u043e \u0438 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u0430\u044f \u0441\u0430\u043a\u0443\u0440\u0430 \u043d\u0430 \u0433\u0430\u0437\u0438\u0440\u043e\u0432\u043a\u0435 \u0441 \u0434\u044b\u043d\u0435\u0439, \u043b\u0430\u0439\u043c\u043e\u043c \u0438 \u043c\u044f\u0442\u043e\u0439.","\u0414\u044b\u043d\u044f \u0438 \u0441\u0430\u043a\u0443\u0440\u0430, \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u0439 \u043b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430"],"Pink Reliquary":["\u041b\u0438\u0447\u0438 \u0438 \u044e\u0434\u0437\u0443 \u0441 \u0442\u0440\u0430\u0432\u0430\u043c\u0438 Bianco.","\u0421\u043e\u0447\u043d\u044b\u0439 \u043b\u0438\u0447\u0438, \u044e\u0434\u0437\u0443 \u0438 \u0430\u0440\u043e\u043c\u0430\u0442\u043d\u044b\u0435 \u0442\u0440\u0430\u0432\u044b"],"Tropical Omen":["\u0422\u0440\u043e\u043f\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u0444\u0440\u0443\u043a\u0442\u044b \u0438 \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u0439 \u0430\u043a\u0446\u0435\u043d\u0442 \u0441 \u0434\u0436\u0438\u043d\u043e\u043c.","\u0422\u0440\u043e\u043f\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u0444\u0440\u0443\u043a\u0442\u044b \u0438 \u044f\u0440\u043a\u0438\u0439 \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d"],"Candy Familiar":["\u042f\u0433\u043e\u0434\u043d\u043e\u0435 \u0434\u0440\u0430\u0436\u0435, \u0430\u043d\u0438\u0441 \u0438 \u0430\u0440\u043e\u043c\u0430\u0442 \u044e\u0434\u0437\u0443.","\u042f\u0433\u043e\u0434\u043d\u043e\u0435 \u0434\u0440\u0430\u0436\u0435, \u043f\u0440\u044f\u043d\u044b\u0439 \u0430\u043d\u0438\u0441 \u0438 \u044e\u0434\u0437\u0443"],"Cherry Feedback":["\u0412\u0438\u0448\u043d\u0451\u0432\u044b\u0439 \u044d\u043d\u0435\u0440\u0433\u0435\u0442\u0438\u043a \u0441 \u0430\u043d\u0438\u0441\u043e\u043c \u0438 \u0433\u0440\u0430\u043d\u0430\u0442\u043e\u0432\u043e-\u0432\u0438\u0448\u043d\u0451\u0432\u044b\u043c \u0430\u043a\u0446\u0435\u043d\u0442\u043e\u043c.","\u041d\u0430\u0441\u044b\u0449\u0435\u043d\u043d\u0430\u044f \u0432\u0438\u0448\u043d\u044f, \u0430\u043d\u0438\u0441 \u0438 \u0442\u0435\u0440\u043f\u043a\u0438\u0439 \u0433\u0440\u0430\u043d\u0430\u0442"],"Peach S\u00e9ance":["\u041f\u0435\u0440\u0441\u0438\u043a \u0438 \u0433\u043e\u043b\u0443\u0431\u0438\u043a\u0430 \u0441 \u0434\u0436\u0438\u043d\u043e\u043c \u0438 \u043f\u0435\u0440\u0441\u0438\u043a\u043e\u0432\u043e-\u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u043c \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434\u043e\u043c.","\u041f\u0435\u0440\u0441\u0438\u043a, \u0433\u043e\u043b\u0443\u0431\u0438\u043a\u0430 \u0438 \u0446\u0438\u0442\u0440\u0443\u0441\u043e\u0432\u044b\u0439 \u043c\u0430\u0440\u043c\u0435\u043b\u0430\u0434"],"Blue Static":["\u0412\u0438\u0448\u043d\u044f \u0438 \u0433\u043e\u043b\u0443\u0431\u0430\u044f \u043c\u0430\u043b\u0438\u043d\u0430 \u0441 \u043a\u0438\u0441\u043b\u044b\u043c Skittles.","\u0412\u0438\u0448\u043d\u044f \u0438 \u0433\u043e\u043b\u0443\u0431\u0430\u044f \u043c\u0430\u043b\u0438\u043d\u0430, \u043a\u043e\u043d\u0444\u0435\u0442\u043d\u0430\u044f \u043a\u0438\u0441\u043b\u0438\u043d\u043a\u0430"],"Berry Familiar":["\u042f\u0433\u043e\u0434\u044b, \u0434\u0436\u0438\u043d \u0438 \u0442\u0440\u0430\u0432\u044b Bianco.","\u0422\u0451\u043c\u043d\u044b\u0435 \u044f\u0433\u043e\u0434\u044b \u0441 \u043c\u043e\u0436\u0436\u0435\u0432\u0435\u043b\u044c\u043d\u0438\u043a\u043e\u043c \u0438 \u0442\u0440\u0430\u0432\u0430\u043c\u0438"],"Blue Covenant":["\u0412\u0438\u043d\u043e\u0433\u0440\u0430\u0434\u043d\u044b\u0439 \u0434\u0436\u0438\u043d \u0441 \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u044b\u043c \u043e\u0442\u0442\u0435\u043d\u043a\u043e\u043c Blue Cura\u00e7ao.","\u0412\u0438\u043d\u043e\u0433\u0440\u0430\u0434 \u0438 \u0434\u0436\u0438\u043d, \u0430\u043f\u0435\u043b\u044c\u0441\u0438\u043d\u043e\u0432\u0430\u044f \u043d\u043e\u0442\u0430"],"Velvet Bargain":["\u041a\u043e\u043b\u0430 \u0441 \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d\u043e\u043c \u0438 \u043c\u0438\u043d\u0434\u0430\u043b\u0451\u043c, \u044e\u0434\u0437\u0443 \u0432 \u0430\u0440\u043e\u043c\u0430\u0442\u0435.","\u041a\u043e\u043b\u0430, \u043c\u0430\u043d\u0434\u0430\u0440\u0438\u043d \u0438 \u043c\u0438\u043d\u0434\u0430\u043b\u044c, \u0430\u0440\u043e\u043c\u0430\u0442 \u044e\u0434\u0437\u0443"],"Sakura After Dark":["\u0422\u0451\u043c\u043d\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u043c \u0434\u0436\u0438\u043d\u043e\u043c \u0438 \u044f\u0431\u043b\u043e\u0447\u043d\u043e-\u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434\u043d\u044b\u043c \u0441\u043e\u043a\u043e\u043c.","\u0422\u0451\u043c\u043d\u0430\u044f \u043a\u043e\u043b\u0430, \u0446\u0432\u0435\u0442\u043e\u0447\u043d\u044b\u0439 \u0434\u0436\u0438\u043d \u0438 \u0432\u0438\u043d\u043e\u0433\u0440\u0430\u0434"],"Debt Before Dawn":["\u041a\u043e\u043b\u0430 \u0438 \u0434\u0436\u0438\u043d \u0441\u0430\u043a\u0443\u0440\u0430, \u043b\u0430\u0439\u043c \u0438 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u0430\u044f \u043c\u044f\u0442\u0430 \u0432 \u043a\u043e\u043d\u0446\u0435.","\u041a\u043e\u043b\u0430 \u0438 \u0441\u0430\u043a\u0443\u0440\u0430, \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u0439 \u043b\u0430\u0439\u043c \u0438 \u043c\u044f\u0442\u0430"],"Plum Pledge":["\u041c\u044f\u0433\u043a\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0431\u044c\u044f\u043d\u043a\u043e, \u0432\u0438\u0448\u043d\u0435\u0439 \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u043e\u0439 \u0441\u043b\u0438\u0432\u043e\u0439.","\u041c\u044f\u0433\u043a\u0430\u044f \u043a\u043e\u043b\u0430 \u0441 \u0432\u0438\u0448\u043d\u0435\u0439 \u0438 \u044f\u043f\u043e\u043d\u0441\u043a\u043e\u0439 \u0441\u043b\u0438\u0432\u043e\u0439"],"Jade Temptation":["\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f, \u044f\u0431\u043b\u043e\u043a\u043e \u0438 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u0439 \u043b\u0430\u0439\u043c\u043e\u0432\u044b\u0439 \u0444\u0438\u043d\u0438\u0448.","\u0417\u0435\u043b\u0451\u043d\u0430\u044f \u0434\u044b\u043d\u044f, \u044f\u0431\u043b\u043e\u043a\u043e \u0438 \u043f\u0440\u043e\u0445\u043b\u0430\u0434\u043d\u044b\u0439 \u043b\u0430\u0439\u043c"]};
  function featuredDiscount(){
    const id=s?.promotion?.drinkId, d=id?drink(id):null;
    if(!d||d.archived||missing(d).length)return '';
    const servings=V.allowedServings(d), preferred=V.defaultServing(d);
    const match=[preferred,...servings.filter(t=>t!==preferred)].map(t=>[t,menuPromotion(id,t)]).find(([,offer])=>offer);
    if(!match)return '';
    const [type,offer]=match, title=offer.kind==='devilish'?'Дьявольская скидка':'Скидка сейчас';

    const fullProfile=String(d.profile||'').trim();
    const known=PG_OFFER_NOTES[d.name];
    const line=known?.[0]===fullProfile?known[1]:fullProfile.split(/[.;]/,1)[0].trim();
    const profile=line.length>64?line.slice(0,63).replace(/\s+\S*$/,'')+'\u2026':line;
    return `<aside class="pg-featured-deal is-${offer.kind}" aria-label="${title}">

      <span class="pg-kicker">${title}</span>
      <div class="pg-deal-name">${catalogGlassArt(d,type,'pg-deal-glass')}<strong>${esc(d.name)}</strong></div>
      <div class="pg-deal-prices">${promotionStamp(offer,true)}${promotionPriceMarkup(offer)}</div>
      ${profile?`<p class="pg-deal-description">${profile===line?esc(profile):`<button type="button" class="pg-detail-trigger"${tipAttrs("Описание напитка",[line])}>${esc(profile)}</button>`}</p>`:''}
      ${orderButton(id,type,'pg-deal-order',busy||!online||s?.paused,offer)}
    </aside>`;
  }
  function menuScreen(){
    const matches=filtered(), rec=recommendations(), [label,flag]=status();
    return `${stage()}
      <section class="pg-catalog" aria-labelledby="pg-menu-heading">
        <header class="pg-ledger-heading"><div><span class="pg-kicker">Pandemonium · Меню бара</span><h1 class="cx-catalog-title" id="pg-menu-heading">Коктейльная карта</h1></div><img class="pg-ledger-ornament" src="./tavern/pgst-menu-frieze.webp" width="520" height="120" alt=""></header>
        ${flag==='paused'||flag==='offline'||flag==='closed'?`<p class="pg-action-note">${label} · карту по-прежнему можно смотреть</p>`:''}
        ${wheelBar()}
        <section class="recommendation-section"${rec?'':' hidden'}><header class="pg-shelf-heading"><div><span class="pg-kicker">С полки Фамм</span><h2>${host?'Подборка для раунда':'Рекомендации'}</h2></div><a class="pg-to-ledger" href="#pg-catalogue-list">К списку ↓</a></header><div class="v2-recommend-grid">${rec}</div></section>
        <div class="section-heading" id="pg-catalogue-list"><h2>${esc(category)}</h2></div>
        <div class="pg-catalog-tools">${menuSearch()}</div>
        <p class="pg-catalog-results"><span>Показано</span> <span class="count-label" id="result-count" role="status" aria-label="Показано с учётом фильтров">${shownCount(matches.length)}</span></p>
        <div class="cards" id="cards">${matches.length?matches.map(card).join(''):emptyMenu()}</div>
      </section>`;
  }
  function activeOrder(o, privateOrder=false){
    if(!o)return '';
    const done=o.turnsDone||0,total=o.turnsTotal||1;
    return `<section class="active-panel pg-queue-active" aria-label="Сейчас в бокале">
      ${glassArt(drink(o.drinkId),typeFor(o),'pg-queue-art')}
      <span class="eyebrow">${privateOrder?'Донатный напиток · приватно':'Сейчас в бокале'}</span><h2>${esc(drinkName(o))}</h2>
      <p>${esc(serve(o))} · ${esc(strength(o.drinkId,o.recipeSnapshot||drink(o.drinkId)))} · ходов ${done} / ${total}</p>${strengthSlot(o.drinkId,o.recipeSnapshot)}
      <progress value="${done}" max="${total}" aria-label="Выпито ходов"></progress>
      <div class="toolbar">${vb('Рецепт','orderRecipe',o.id,'small ghost')}
      ${host?vb(turnActionLabel(o,typeFor(o)),'turn',o.id,'primary',busy||s.paused)+vb('Прервать','stop',o.id,'ghost',busy):''}</div>
    </section>`;
  }
  function queueScreen(){
    if(!host||!s?.admin)return '';
    const orders=s.queue||[], paid=s.donationQueue||[];
    const list=(items,privateOrder)=>{
      const first=privateOrder?items[0]:items.find(o=>o.source==='vote')||items[0];
      return items.length?' <ol class="queue-list">'+items.map(o=>{
        const d=o.recipeSnapshot||drink(o.drinkId),unavailable=missing(d),active=privateOrder?s.donationActive:s.active;
        return '<li class="queue-item pg-order-row">'+glassArt(d,typeFor(o),'pg-queue-art')+
          '<div class="queue-info"><b>'+esc(d.name)+'</b><small>'+esc(serve(o))+' · '+turnLabel(V.plannedTurns(vstate(),menu,o))+'</small>'+
          (privateOrder&&o.manualDonation?'<small>Добавлен вручную</small>':'')+(privateOrder&&o.donor?'<small>'+esc(o.donor)+'</small>':'')+(unavailable.length?'<small class="danger">Нет: '+esc(unavailable.join(', '))+'</small>':'')+'</div>'+
          '<div class="inline-actions">'+vb('Рецепт','orderRecipe',o.id,'small ghost')+vb('Начать','start',o.id,'small primary',busy||s.paused||!!active||o!==first||unavailable.length)+btn('Убрать','cancel',o.id,'small ghost',busy)+'</div></li>';
      }).join('')+'</ol>':'<p class="muted">Список пуст.</p>';
    };
    return pageHeading('За стойкой','Подача напитков','Донатные напитки не меняют текущий раунд и не попадают в публичную очередь сайта.')+
      activeOrder(visibleCocktail('side'))+'<section class="pg-host-orders"><div class="inline-actions pg-host-orders-heading"><h2 class="pg-queue-label">Донатные заказы</h2>'+vb("Добавить вручную",'manualDonation','','ghost',busy||s.paused||!online)+'</div>'+activeOrder(s.donationActive,true)+list(paid,true)+'</section>'+
      (orders.length?'<section class="pg-host-orders"><h2 class="pg-queue-label">Ручные и ранее сохранённые заказы</h2>'+list(orders,false)+'</section>':'');
  }
  const groupNames=['Алкоголь','Сиропы','Основы','Энергетики','Сладости','Прочее'];
  const normalize=x=>String(x||'').toLowerCase().replace(/ё/g,'е').trim();
  const stockMatch=i=>normalize(i.name).includes(normalize(stockQuery))&&(!stockMissing||!s.stocks[i.id].available);
  function stocks(){
    const n=menu.ingredients.filter(stockMatch).length;
    return pageHeading('За стойкой','Ингредиенты','Найди ингредиент или проверь, что закончилось. Нажатие меняет наличие.')+
      `<div class="pg-stock-filter"><input type="search" id="pg-stock-search" placeholder="Найти ингредиент" aria-label="Найти ингредиент" value="${esc(stockQuery)}"><label><input type="checkbox" id="pg-stock-missing" ${stockMissing?'checked':''}> Только закончившиеся</label><output id="pg-stock-count" aria-live="polite">${n?'Найдено: '+n:'Нет совпадений'}</output></div>
      ${groupNames.map(group=>{
        const items=menu.ingredients.filter(i=>i.group===group);
        return `<section class="stock-group"${items.some(stockMatch)?'':' hidden'}><h2>${group}</h2><div class="v2-stock-grid">${items.map(i=>{
          const available=s.stocks[i.id].available;
          return `<button class="v2-stock ${available?'present':'ended'}" data-action="stockToggle" data-id="${esc(i.id)}" aria-pressed="${available}"${stockMatch(i)?'':' hidden'}><b>${esc(i.name)}</b><small>${available?'Есть':'Закончилось'} · ${fmt(s.summary?.ingredientUsage?.[i.id]||0)} раз</small></button>`;
        }).join('')}</div></section>`;
      }).join('')}`;
  }
  function filterStocks(){
    let n=0;
    for(const group of document.querySelectorAll('.stock-group')){
      let found=0;
      for(const b of group.querySelectorAll('[data-action="stockToggle"]')){
        const o=ingredient(b.dataset.id), visible=o&&stockMatch(o);
        b.hidden=!visible;if(visible)found++;
      }
      group.hidden=!found;n+=found;
    }
    const output=$('#pg-stock-count');if(output)output.value=n?'Найдено: '+n:'Нет совпадений';
  }
  function hostControls(){
    if(!host||!s?.admin)return '';
    const now=visibleCocktail('side'),drawing=s.active&&!now,paid=(s.donationQueue||[]).length+(s.donationActive?1:0), receipts=(s.donatexReceipts||[]).filter(x=>x.status==='review').length;
    const cell=(tag,title,note)=>`<div class="pg-pulse-cell"><span class="eyebrow">${tag}</span><b>${esc(title)}</b><small>${esc(note)}</small></div>`;
    const turn=now?(view==='queue'?'':vb(turnActionLabel(now,typeFor(now)),'turn',now.id,'primary',busy||s.paused)):
      '';
    return `<section class="pg-pulse" aria-label="Управление сменой">
      ${cell('Сейчас в бокале',drinkName(now)||(drawing?'Идёт розыгрыш':'')||'Стойка свободна',now?`${serve(now)}${now.roulette?' · Random':''} · Ходы: ${now.turnsDone||0} из ${now.turnsTotal||1}`:'Нет начатого напитка')}
      ${cell('Донатные заказы',String(paid),'Только ведущему')}
      <div class="pg-pulse-actions">
        ${turn}${btn(s.paused?'Открыть бар':'Пауза заказов','pause','','ghost small',busy)}
        ${!s.active?vb('Запустить первый розыгрыш','round','','ghost small',busy||s.paused||s.queue?.some(o=>o.source==='vote')):''}${view!=='queue'?btn('Подача','view','queue','ghost small'):''}
        ${btn('Отметить выпитое','manual','','ghost small')}
        ${now&&view!=='queue'?vb('Прервать','stop',now.id,'ghost small',busy):''}
        ${view==='prices'?'':btn('Платежи'+(receipts?' · '+receipts:''),'v2-adminPanel','payments','ghost small pg-h-pending')}
      </div>
      ${hostResultVoters()}
    </section>`;
  }
  function navItem(label,id,cls,extra=''){
    return `<button type="button" data-action="view" data-id="${id}" class="${cls}"${view===id?' aria-current="page"':''}>${label}${extra}</button>`;
  }
  function shell(){
    const admin=host&&s?.admin, [label,flag]=status(), q=(s?.donationQueue?.length||0)+(s?.donationActive?1:0);
    const ops=[['catalog-editor','Конструктор меню','Меню'],['stock','Ингредиенты','Склад'],['history','Журнал и учёт','Учёт'],['prices','Цены и ходы','Цены']];
    const nav=(label,id,extra)=>navItem(label,id,'nav '+(view===id?'active':''),extra);
    const statusText=(flag==='open'&&backendReady)?`Раунд ${(s?.roundNumber??s?.round??1)} · ${label}`:label;
    return `<div class="shell pgst-whole">
      <a class="pg-skip" href="#pg-main">Перейти к содержимому</a>
      <aside class="sidebar"><a href="./" class="brand"><span class="brand-mark">P</span><strong>PANDEMONIUM</strong></a>
        <nav aria-label="Разделы бара">${nav('Коктейльная карта','menu',' <span class="counter">'+visibleDrinks().length+'</span>')}${admin?nav('Подача напитков','queue',' <span class="counter">'+q+'</span>'):''}</nav>
        ${admin?`<nav class="pg-host-nav" aria-label="Ведущий"><span class="pg-kicker">Ведущий</span>${ops.map(([id,name])=>nav(name,id)).join('')}</nav>`:''}
        <nav class="category-nav" aria-label="Категории напитков">${['Все коктейли',...visibleCategories()].map((c,i)=>{
          const selected=view==='menu'&&category===c, total=i?visibleDrinks().filter(d=>d.category===c).length:visibleDrinks().length;
          return `<button type="button" class="category${selected?' selected':''}" data-action="category" data-id="${esc(c)}" aria-pressed="${selected}"><span class="category-symbol" aria-hidden="true">${['✦','❀','☼','♥','♣','❦','◇','✧','ϟ'][i]||'·'}</span><span class="pg-category-label">${esc(c)}</span><small>${total}</small></button>`;
        }).join('')}</nav>
        <div class="sidebar-bottom"><img class="pg-sidebar-crest" src="./tavern/famm-bar-crest.webp" alt="" width="344" height="422" decoding="async">${btn('<span class="pg-help-emblem" aria-hidden="true"></span><span>Как устроен бар</span>','help','','pg-help-link')}</div>
      </aside>
      <div class="main-wrap">
        <header class="topbar"><div class="connection"><span class="status-dot ${online?'':'offline'}" aria-hidden="true"></span><span class="cx-phase" data-status="${flag}">${esc(statusText)}</span></div>
        <div class="top-actions">
          <button type="button" class="mode pg-live-open" data-live-open hidden></button>
          ${backendReady?vb(s?.canRename?'Сменить ник':s?.myNickname?esc(s.myNickname):'Ник зрителя','nickname','','mode',busy):''}
          ${s?.admin?btn(host?'Режим зрителя':'Панель ведущего','mode','','mode',busy)+btn('Выйти','logout','','mode',busy):backendReady?btn('Вход ведущего','login','','mode',busy):''}
        </div></header>
        <nav class="mobile-tabs" aria-label="Разделы бара">${[['menu','Карта'],...(admin?[['queue','Донаты '+q],...ops.map(([id,,short])=>[id,short])]:[])].map(([id,title])=>navItem(title,id,'ghost')).join('')}</nav>
        <div class="content-wrap${view==='menu'?' pg-home':''}">
          <main class="main-content" id="pg-main" data-pg-view="${view}" tabindex="-1">
            ${connection.configError?`<div class="notice danger">${esc(connection.configError)}</div>`:''}
            ${backendReady&&!online&&loadError?`<div class="notice danger">Не удалось обновить бар. ${btn('Повторить','reload','','small ghost')}</div>`:''}
            ${hostControls()}
            ${view==='menu'?menuScreen():view==='queue'?queueScreen():view==='stock'?stocks():view==='prices'?pricesPage():view==='catalog-editor'&&admin?window.PGSTCatalogEditor.screen():historyPage()}
            <footer class="footer"><p class="pg-fan-credit">Pandemonium &#8212; неофициальный фанатский проект по мотивам PUKEY GODDESS SHOT TRICK.</p>${btn('О карте и учёте','help','','text-button')}</footer>
          </main>
          ${view==='menu'?'':`<aside class="right-rail">${scoreboard(false)}<p class="pg-action-note pg-cooldown" data-countdown>${wait()?'Повторный выбор через '+wait()+' с':''}</p></aside>`}
        </div>
      </div>
    </div>`;
  }
  function recipeMarkup(d,type,meta,parts,title,controls){
    const offer=missing(d).length?null:menuPromotion(d.id,type);
    const table=parts.filter(p=>p.amount>0||(p.unit||ingredient(p.id)?.unit)==='наличие').map(p=>{const i=ingredient(p.id),unit=p.unit||i?.unit;return `<div><span>${esc(i?.name||p.id)}</span><b>${unit==='наличие'?'по необходимости':esc(fmt(p.amount)+' '+(unit||''))}</b></div>`;}).join('');
    return `<header class="pg-modal-recipe">${catalogGlassArt(d,type,'pg-recipe-sprite')}<div><span class="pg-kicker">${title}</span><h2>${esc(d.name)}</h2><p>${esc(meta)}</p>${strengthSlot(d.id,d)}${promotionStamp(offer)}</div></header>
      <details open><summary>Рецептура</summary><div class="recipe-parts">${table}</div>${d.method?`<p class="method">${esc(d.method)}</p>`:''}</details>${controls?`<div class="toolbar">${controls}${offer?orderButton(d.id,type,'ghost pg-order',!online,offer):''}</div>`:''}`;
  }
  document.addEventListener('toggle',e=>{if(e.target.id==='pg-catalog-filters')filtersOpen=e.target.open;},true);
  document.addEventListener('input',e=>{if(e.target.id==='pg-stock-search'){stockQuery=e.target.value;filterStocks();}});
  document.addEventListener('change',e=>{if(e.target.id==='pg-stock-missing'){stockMissing=e.target.checked;filterStocks();}else if(e.target.id==='available'){
    queueMicrotask(refreshStrengthSlots);

  }});
  document.addEventListener('click',e=>{
    const b=e.target.closest('button[data-action="clear-menu"]');if(!b)return;
    query='';category='Все коктейли';only=true;vf='all';vs='all';selectedIngredients.clear();preserveMenuFilterScroll(()=>{render();$('#search')?.focus({preventScroll:true});});
  });
  window.PandemoniumTavern=Object.freeze({shell,glassArt,emptyMenu,recipeMarkup,pageHeading,recommendations,drinkListing,shownCount,refreshMenuFilterCaption});
})();
