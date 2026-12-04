/* UI-only presentation. Round, queue, payment and storage operations stay in app/UI-v2. */
(() => {
  let stockQuery='', stockMissing=false, filtersOpen=false;
  const count=n=>String(n).padStart(2,'0');
  const knownType=t=>/^(shot|low|highball|goblet)$/.test(t||'')?t:'shot';
  const typeFor=o=>knownType(o?.serving||V.defaultServing(drink(o.drinkId)));
  const serve=o=>V.SERVINGS[typeFor(o)];
  const drinkName=o=>drink(o?.drinkId)?.name||'';
  const colorCss=(color,type)=>{
    const m=String(color).match(/^#([0-9a-f]{6})$/i);
    if(!m)return '';
    const n=parseInt(m[1],16), r=n>>16,g=(n>>8)&255,b=n&255, hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
    if(d<20)return '';
    const h=hi===r?60*((g-b)/d):hi===g?60*(2+(b-r)/d):60*(4+(r-g)/d);
    return ((h-({shot:321,low:328,highball:337,goblet:324}[type]??330)+540)%360-180)+'deg';
  };
  function glassArt(d,type,classes='glass'){
    type=knownType(type);const shift=colorCss(d?.color,type);
    return `<img class="${classes}" src="./roulette-scene/sprites/${type}.webp" width="140" height="160" alt="" decoding="async"${shift?` style="--glass-shift:${shift}"`:''}>`;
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
  function scoreboard(inScene){
    const next=s?.queue?.[0], votes=voteTotal();
    return `<section class="${inScene?'pgst-board':'round-panel'}" aria-label="Табло бара">
      ${inScene?'':'<h2>Табло бара</h2>'}
      <dl class="pgst-counts">
        <div class="pgst-count"><dt>Раунд</dt><dd><strong>${count(s?.round||1)}</strong></dd></div>
        <div class="pgst-count"><dt>Голоса</dt><dd><strong>${count(votes)}</strong></dd></div>
      </dl>
      ${inScene||view!=='queue'&&!host?`<div class="cx-nowrow"><span class="cx-label">Следующий</span><b>${next?esc(drinkName(next)):'Очередь пуста'}</b>${next?`<small>${esc(serve(next))}</small>`:''}</div>`:''}
      <div class="cx-nowrow cx-vote"><span class="cx-label">Мой голос</span><b>${esc(myVote())}</b></div>
      <div class="pgst-board-controls">
        ${view==='queue'?'':btn('Очередь · '+(s?.queue?.length||0)+' →','view','queue',inScene?'cx-next-btn':'ghost small')}
        ${s?.myVote?vb('Отменить голос','cancel',s.myVote,'cx-next-btn',busy||!online||s?.paused||!s?.voting||wait()>0):''}
      </div>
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
    const levels=[randomChance(),total?completed/total:0];
    const before=priorBoardLevels;
    priorBoardLevels=levels;
    return [
      ['chance','Шанс случайного напитка',fmt(levels[0]*100)+'%',levels[0]],
      ['progress','Прогресс напитка',total?completed+' из '+total+' ходов':'На стойке нет напитка',levels[1]],
    ].map(([kind,name,caption,level],i)=>{
      const empty=100-level*100, was=before[i]===null?empty:100-before[i]*100;
      return '<span class="pg-board-gauge pg-board-gauge--'+kind+'" role="meter" aria-label="'+name+
        '" aria-valuenow="'+Math.round(level*100)+'" aria-valuemin="0" aria-valuemax="100" aria-valuetext="'+esc(caption)+
        '" title="'+name+': '+esc(caption)+'" style="--pg-gauge-empty:'+empty+'%;--pg-gauge-previous:'+was+'%"></span>';
    }).join('');
  }
  function stage(){
    const current=s?.active;
    const d=drink(current?.drinkId), ready=Boolean(d&&current), answer=ready?`${serve(current)} · Ходы: ${current.turnsDone||0} из ${current.turnsTotal||1} · ${strength(d.id,current.recipeSnapshot||d)}`:'Теперь можно выбрать напиток';
    return `<section class="pgst-stage" aria-label="Стойка PANDEMONIUM" data-bar-state="${status()[1]}">
      <img class="pgst-room-art" src="./tavern/idle.webp" alt="" width="2172" height="724" fetchpriority="high"><div class="pgst-stage-center">
        <div class="pgst-current">
          <span class="cx-label">Сейчас в бокале</span>
          <h2 class="pgst-stage-name">${ready?esc(d.name):'Стойка свободна'}</h2>
          <p>${esc(answer)}</p>${ready?strengthSlot(d.id,current.recipeSnapshot):''}
          ${ready?glassArt(d,typeFor(current),'pgst-drink'):''}
        </div>
        <div class="pgst-live-slot" id="pgst-live-slot" hidden><p class="pg-live-stage-label" aria-live="polite"></p></div>
      </div>
      ${scoreboard(true)}${boardGauges(current)}
    </section>`;
  }
  function casinoPrice(){
    const pending=host?null:(s?.myIntents||[]).find(i=>i.kind==='roulette'&&i.expiresAt>Date.now());
    const amount=pending?.price??s?.roulettePrice??300;
    const display=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(amount);
    return `<span class="pg-casino-price" id="pg-casino-price"><span class="pg-casino-amount">${esc(display)}</span><span class="pg-casino-ruble">₽</span></span>`;
  }
  function wheelBar(){
    const chance=randomChance();
    return `<section class="cx-roundbar pg-docket" aria-labelledby="roulette-heading" aria-describedby="pg-free-draw-help"><span id="pg-free-draw-help" class="pg-sr-only">Довериться Фамм — бесплатный голос за случайный напиток.</span>
      <img class="cx-wheel" src="./roulette-scene/drum-face.webp" width="50" height="50" decoding="async" alt="">
      <div class="cx-spacer"><span class="pg-kicker">Особый заказ</span><h2 id="roulette-heading">Demon’s Choice</h2><small>${fmt(chance*100)}% на случай</small></div>
      ${vb(s?.myVote==='random'?'Отменить случай':'Довериться Фамм',s?.myVote==='random'?'cancel':'random',s?.myVote==='random'?'random':'','primary cx-random',busy||!online||wait()>0||s?.paused||!s?.voting).replace('<button ','<button aria-describedby="pg-free-draw-help" ').replace('</button>','<span class="pg-famm-vfx" aria-hidden="true"><i class="flame"></i><i class="flame"></i><i class="flame"></i><i class="ember heart"></i><i class="ember bubble"></i><i class="ember bubble"></i><i class="ember heart"></i><i class="ember bubble"></i><i class="ember bubble"></i></span></button>')}
      <div class="pg-paid-cluster">${vb('Донатная рулетка','spinDonate','','ghost cx-paid',busy||!online||s?.paused).replace('<button ','<button aria-describedby="pg-casino-price" ')}${casinoPrice()}</div>
    </section>`;
  }
  function menuSearch(){
    const filterN=Number(vf!=='all')+Number(vs!=='all')+selectedIngredients.size+Number(!only);
    return `<div class="cx-search" role="search" aria-label="Поиск по карте">
      <label class="search"><span aria-hidden="true">⌕</span><input id="search" type="search" aria-label="Найти коктейль, вкус или ингредиент" value="${esc(query)}" placeholder="Название, вкус или ингредиент"></label>
      <details id="pg-catalog-filters" class="pg-catalog-filters"${filtersOpen?' open':''}>
        <summary>Фильтры${filterN?' · '+filterN:''}</summary>
        <div class="pg-filter-body"><div class="pg-filter-core">
          <div class="v2-filters"><label>Подача<select id="vf">${vo({all:'Любая подача',...V.SERVINGS},vf)}</select></label><label>Крепость<select id="vs">${vo({all:'Любая крепость',...V.STRENGTHS},vs)}</select></label></div>
          <label class="check-filter"><input id="available" type="checkbox" ${only?'checked':''}>Только доступные</label>
          </div>
          ${ingredientFilters()}
          <div class="pg-filter-actions">${btn('Сбросить фильтры','clear-menu','','ghost small')}</div>
        </div>
      </details>
      <select class="mobile-category" id="category" aria-label="Категория">${vo(Object.fromEntries(['Все коктейли',...menu.categories].map(x=>[x,x])),category)}</select>
    </div>`;
  }
  let extremaCache=null;
  function extrema(){
    if(extremaCache?.menu===menu&&extremaCache?.state===s&&extremaCache?.only===only)return extremaCache;
    const state=vstate();
    let low=null,high=null;
    for(const d of menu.drinks){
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
         ${glassArt(d,type)}
      </div>
      <div class="pg-entry-story">
        <h2>${esc(d.name)}</h2>
        <div class="pg-entry-strength"${extreme?` title="${esc(description)}"`:''}>${extreme||esc(description)}</div>
        <p>${esc(d.profile)}</p>
        ${unavailable?`<p class="pg-entry-missing">Нет: ${esc(absent.join(', '))}</p>`:''}
      </div>
      <div class="pg-entry-controls">
        ${servingLabel}
        <div class="pg-entry-meta">
          ${vb('Рецепт','recipe',key,'text-button recipe-link')}
          ${vb(votes,'voters',key,'text-button')}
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
  function shownCount(n){const total=category==='Все коктейли'?menu.drinks.length:menu.drinks.filter(x=>x.category===category).length;return n+' из '+total;}
  function emptyMenu(){
    return `<div class="empty pg-no-results"><b>Ничего не нашлось</b><span>Попробуй другое название, вкус или ингредиент.</span>${btn('Сбросить поиск и фильтры','clear-menu','','ghost pg-reset-menu')}</div>`;
  }
  function menuScreen(){
    const matches=filtered(), rec=recommendations(), [label,flag]=status();
    return `${stage()}
      <section class="pg-catalog" aria-labelledby="pg-menu-heading">
        <header class="pg-ledger-heading"><div><span class="pg-kicker">Pandemonium · Меню бара</span><h1 class="cx-catalog-title" id="pg-menu-heading">Коктейльная карта</h1></div><img class="pg-ledger-ornament" src="./tavern/pgst-menu-frieze.webp" width="520" height="120" alt=""></header>
        ${flag==='paused'||flag==='offline'||flag==='closed'?`<p class="pg-action-note">${label} · карту по-прежнему можно смотреть</p>`:''}
        <p class="pg-action-note pg-cooldown" data-countdown>${wait()?'Повторный выбор через '+wait()+' с':''}</p>
        ${wheelBar()}
        <section class="recommendation-section"${rec?'':' hidden'}><header class="pg-shelf-heading"><div><span class="pg-kicker">С полки Фамм</span><h2>${host?'Подборка для раунда':'Рекомендации'}</h2></div><a class="pg-to-ledger" href="#pg-catalogue-list">К списку ↓</a></header><div class="v2-recommend-grid">${rec}</div></section>
        <div class="section-heading" id="pg-catalogue-list"><h2>${esc(category)}</h2></div>
        <div class="pg-catalog-tools">${menuSearch()}</div>
        <p class="pg-catalog-results"><span>Показано</span> <span class="count-label" id="result-count" role="status" title="Показано с учётом фильтров">${shownCount(matches.length)}</span></p>
        <div class="cards" id="cards">${matches.length?matches.map(card).join(''):emptyMenu()}</div>
      </section>`;
  }
  function activeOrder(o){
    if(!o)return '';
    const done=o.turnsDone||0,total=o.turnsTotal||1;
    return `<section class="active-panel pg-queue-active" aria-label="Сейчас в бокале">
      ${glassArt(drink(o.drinkId),typeFor(o),'pg-queue-art')}
      <span class="eyebrow">Сейчас в бокале</span><h2>${esc(drinkName(o))}</h2>
      <p>${esc(serve(o))} · ${esc(strength(o.drinkId,o.recipeSnapshot||drink(o.drinkId)))} · ходов ${done} / ${total}</p>${strengthSlot(o.drinkId,o.recipeSnapshot)}
      <progress value="${done}" max="${total}" aria-label="Выпито ходов"></progress>
      <div class="toolbar">${vb('Рецепт','orderRecipe',o.id,'small ghost')}
      ${host?vb(done+1===total?'Завершить · 1 ход':'Отметить 1 ход','turn',o.id,'primary',busy||s.paused)+vb('Прервать','stop',o.id,'ghost',busy):''}</div>
    </section>`;
  }
  function queueScreen(){
    const orders=s?.queue||[];
    return pageHeading('Порядок подачи','Очередь бара','Сначала заказы за донаты, затем выбор чата. Начатый напиток остаётся первым.')+
      activeOrder(s?.active)+`<h2 class="pg-queue-label">Следующие напитки</h2>
      ${orders.length?`<ol class="queue-list">${orders.map((o,i)=>{
        const d=drink(o.drinkId), unavailable=missing(d);
        return `<li class="queue-item${o.source==='donation'?' priority':''}">
         <span class="position" aria-hidden="true">${i+1}</span>${glassArt(d,typeFor(o),'pg-queue-art')}
         <div class="queue-info"><b>${esc(d.name)}</b><small>${esc(serve(o))} · ${turnLabel(V.plannedTurns(vstate(),menu,o))} · ${esc(strength(o.drinkId,o.recipeSnapshot||d))}</small>${strengthSlot(o.drinkId,o.recipeSnapshot)}
         <small>${esc(o.donor||o.chosenBy?.join(', ')||'')}</small>
         ${unavailable.length?`<small class="danger">Нет: ${esc(unavailable.join(', '))}</small>`:''}
         <span class="pg-queue-source">${o.source==='donation'?'Приоритет · Донат':o.roulette?'Случай':esc(source(o.source))}</span></div>
         <div class="inline-actions">${vb('Рецепт','orderRecipe',o.id,'small ghost')}${host?vb('Начать','start',o.id,'small primary',busy||!!s.active||i!==0||unavailable.length)+btn('Убрать','cancel',o.id,'small ghost',busy):''}</div>
        </li>`;
      }).join('')}</ol>`:`<div class="empty pg-empty-queue"><img src="./tavern/pgst-empty-glass.webp" width="76" height="76" alt=""><b>Очередь пока пуста</b><span>Когда чат выберет напиток, он появится здесь.</span>${btn('Открыть карту','view','menu','primary')}</div>`}`;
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
    const now=s.active,next=s.queue?.[0], receipts=(s.donatexReceipts||[]).filter(x=>x.status==='review').length;
    const cell=(tag,title,note)=>`<div class="pg-pulse-cell"><span class="eyebrow">${tag}</span><b>${esc(title)}</b><small>${esc(note)}</small></div>`;
    const turn=now?(view==='queue'?'':vb(now.turnsDone+1===now.turnsTotal?'Завершить · 1 ход':'Отметить 1 ход','turn',now.id,'primary',busy||s.paused)):
      next&&view!=='queue'?vb('Начать','start',next.id,'primary',busy||s.paused||missing(drink(next.drinkId)).length):'';
    return `<section class="pg-pulse" aria-label="Управление сменой">
      ${cell('Сейчас в бокале',drinkName(now)||'Стойка свободна',now?`${serve(now)} · Ходы: ${now.turnsDone||0} из ${now.turnsTotal||1}`:'Нет начатого напитка')}
      ${cell('Следующий',drinkName(next)||'Очередь пуста',next?serve(next):'Нет заказов')}
      <div class="pg-pulse-actions">
        ${turn}${btn(s.paused?'Открыть бар':'Пауза заказов','pause','','ghost small',busy)}
        ${vb('Завершить раунд','round','','ghost small',busy||s.paused)}
        ${btn('Отметить выпитое','manual','','ghost small')}
        ${now&&view!=='queue'?vb('Прервать','stop',now.id,'ghost small',busy):''}
        ${view==='prices'?'':btn('Платежи'+(receipts?' · '+receipts:''),'view','prices','ghost small pg-h-pending')}
      </div>
    </section>`;
  }
  function navItem(label,id,cls,extra=''){
    return `<button type="button" data-action="view" data-id="${id}" class="${cls}"${view===id?' aria-current="page"':''}>${label}${extra}</button>`;
  }
  function shell(){
    const admin=host&&s?.admin, [label,flag]=status(), q=s?.queue?.length||0;
    const ops=[['stock','Ингредиенты','Склад'],['history','Журнал и учёт','Учёт'],['prices','Цены и ходы','Цены']];
    const nav=(label,id,extra)=>navItem(label,id,'nav '+(view===id?'active':''),extra);
    const statusText=(flag==='open'&&backendReady)?`Раунд ${s?.round||1} · ${label}`:label;
    return `<div class="shell pgst-whole">
      <a class="pg-skip" href="#pg-main">Перейти к содержимому</a>
      <aside class="sidebar"><a href="./" class="brand"><span class="brand-mark">P</span><strong>PANDEMONIUM</strong></a>
        <nav aria-label="Разделы бара">${nav('Коктейльная карта','menu',' <span class="counter">'+menu.drinks.length+'</span>')}${nav('Очередь бара','queue',' <span class="counter">'+q+'</span>')}</nav>
        ${admin?`<nav class="pg-host-nav" aria-label="Ведущий"><span class="pg-kicker">Ведущий</span>${ops.map(([id,name])=>nav(name,id)).join('')}</nav>`:''}
        <nav class="category-nav" aria-label="Категории напитков">${['Все коктейли',...menu.categories].map((c,i)=>{
          const selected=view==='menu'&&category===c, total=i?menu.drinks.filter(d=>d.category===c).length:menu.drinks.length;
          return `<button type="button" class="category${selected?' selected':''}" data-action="category" data-id="${esc(c)}" aria-pressed="${selected}"><span class="category-symbol" aria-hidden="true">${['✦','❀','☼','♥','♣','❦','◇','✧','ϟ'][i]||'·'}</span>${esc(c)}<small>${total}</small></button>`;
        }).join('')}</nav>
        <div class="sidebar-bottom">${btn('<span class="pg-help-emblem" aria-hidden="true"></span><span>Как устроен бар</span>','help','','pg-help-link')}</div>
      </aside>
      <div class="main-wrap">
        <header class="topbar"><div class="connection"><span class="status-dot ${online?'':'offline'}" aria-hidden="true"></span><span class="cx-phase" data-status="${flag}">${esc(statusText)}</span></div>
        <div class="top-actions">
          <button type="button" class="mode pg-live-open" data-live-open hidden></button>
          ${backendReady?vb(s?.canRename?'Сменить ник':s?.myNickname?esc(s.myNickname):'Ник зрителя','nickname','','mode',busy):''}
          ${s?.admin?btn(host?'Режим зрителя':'Панель ведущего','mode','','mode',busy)+btn('Выйти','logout','','mode',busy):backendReady?btn('Вход ведущего','login','','mode',busy):''}
        </div></header>
        <nav class="mobile-tabs" aria-label="Разделы бара">${[['menu','Карта'],['queue','Очередь '+q],...(admin?ops.map(([id,,short])=>[id,short]):[])].map(([id,title])=>navItem(title,id,'ghost')).join('')}</nav>
        <div class="content-wrap${view==='menu'?' pg-home':''}">
          <main class="main-content" id="pg-main" data-pg-view="${view}" tabindex="-1">
            ${connection.configError?`<div class="notice danger">${esc(connection.configError)}</div>`:''}
            ${backendReady&&!online&&loadError?`<div class="notice danger">Не удалось обновить бар. ${btn('Повторить','reload','','small ghost')}</div>`:''}
            ${hostControls()}
            ${view==='menu'?menuScreen():view==='queue'?queueScreen():view==='stock'?stocks():view==='prices'?pricesPage():historyPage()}
            <footer class="footer">${btn('О карте и учёте','help','','text-button')}</footer>
          </main>
          ${view==='menu'?'':`<aside class="right-rail">${scoreboard(false)}<p class="pg-action-note pg-cooldown" data-countdown>${wait()?'Повторный выбор через '+wait()+' с':''}</p></aside>`}
        </div>
      </div>
    </div>`;
  }
  function recipeMarkup(d,type,meta,parts,title,controls){
    const offer=missing(d).length?null:menuPromotion(d.id,type);
    const table=parts.map(p=>{const i=ingredient(p.id),unit=p.unit||i?.unit;return `<div><span>${esc(i?.name||p.id)}</span><b>${unit==='наличие'?'по уровню':esc(fmt(p.amount)+' '+(unit||''))}</b></div>`;}).join('');
    return `<header class="pg-modal-recipe">${glassArt(d,type,'pg-recipe-sprite')}<div><span class="pg-kicker">${title}</span><h2>${esc(d.name)}</h2><p>${esc(meta)}</p>${strengthSlot(d.id,d)}${promotionStamp(offer)}</div></header>
      <details open><summary>Рецептура</summary><div class="recipe-parts">${table}</div>${d.method?`<p class="method">${esc(d.method)}</p>`:''}</details>${controls?`<div class="toolbar">${controls}${offer?orderButton(d.id,type,'ghost pg-order',!online,offer):''}</div>`:''}`;
  }
  document.addEventListener('toggle',e=>{if(e.target.id==='pg-catalog-filters')filtersOpen=e.target.open;},true);
  document.addEventListener('input',e=>{if(e.target.id==='pg-stock-search'){stockQuery=e.target.value;filterStocks();}});
  document.addEventListener('change',e=>{if(e.target.id==='pg-stock-missing'){stockMissing=e.target.checked;filterStocks();}else if(e.target.id==='available'){
    queueMicrotask(refreshStrengthSlots);
    const f=$('#pg-catalog-filters summary');
    if(f){const n=Number(vf!=='all')+Number(vs!=='all')+selectedIngredients.size+Number(!e.target.checked);f.textContent='Фильтры'+(n?' · '+n:'');}
  }});
  document.addEventListener('click',e=>{
    const b=e.target.closest('button[data-action="clear-menu"]');if(!b)return;
    query='';category='Все коктейли';only=true;vf='all';vs='all';selectedIngredients.clear();render();$('#search')?.focus();
  });
  window.PandemoniumTavern=Object.freeze({shell,glassArt,emptyMenu,recipeMarkup,pageHeading,recommendations,drinkListing,shownCount});
})();
