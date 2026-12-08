/* Host-only editor. The public menu always comes from a successfully published snapshot. */
(()=>{
 const SERV={highball:'Хайбол',low:'Рокс',goblet:'Бокал',shot:'Шот'};
 const GROUPS=['Алкоголь','Сиропы','Основы','Прочее','Энергетики','Сладости'];
 const UNITS=['мл','г','шт.','наличие'];
 const cap=1536*1024;
 let model=null,revision=null,dirty=false,working=false,part='recipes',selected='',query='',notice='',group='',archived=false,importsOpen=false,pendingFile=null,scrollMemo=null,importRun=0;
 const tag='[data-catalog-editor]';
 const allowed=()=>host&&s?.admin;
 const clean=()=>{model=null;revision=null;dirty=false;working=false;part='recipes';selected='';query='';notice='';group='';archived=false;importsOpen=false;pendingFile=null;scrollMemo=null;importRun++;};
 const clone=x=>structuredClone(x);
 const stamp=()=>Date.now().toString(36)+crypto.randomUUID().replaceAll('-','').slice(0,8);
 function sync(){
  const cfg=s?.catalogEditor;
  if(!allowed()||!cfg)return null;
  if(!model||!dirty&&!working&&cfg.revision!==revision){model=clone(cfg.draft||s.catalog||menu);revision=cfg.revision;}
  return cfg;
 }
 function changed(){dirty=true;const save=document.querySelector('[data-cat-act=save]');if(save){save.disabled=false;save.classList.replace('ghost','primary');}const e=document.querySelector('[data-cat-unsaved]');if(e)e.textContent='Изменения не сохранены';const p=document.querySelector('[data-cat-act=publish]');if(p)p.disabled=true;}
 function actButton(label,action,style='ghost',disabled=false){return '<button type="button" class="'+style+'" data-cat-act="'+action+'"'+(disabled?' disabled':'')+'>'+label+'</button>';}
 function opt(values,selectedId){return values.map(([id,n])=>'<option value="'+esc(id)+'"'+(id===selectedId?' selected':'')+'>'+esc(n)+'</option>').join('');}
 function field(label,control){return '<label>'+label+control+'</label>';}
 function input(key,val,type='text',extra=''){return '<input type="'+type+'" data-cat-field="'+key+'" value="'+esc(val??'')+'" '+extra+'>';}
 const current=()=>part==='recipes'?model.drinks.find(x=>x.id===selected):model.ingredients.find(x=>x.id===selected);
 function selectedRow(collection){return collection.find(x=>x.id===selected);}
 function recipeView(d){
  if(!d)return '<div class="empty">Выбери рецепт в списке или добавь свой.</div>';
  const serving=d.preferredServing||d.allowedServings?.[0]||'highball';
  return `<article class="pg-editor-form">
   <h2>${esc(d.name||'Новый напиток')}</h2>
   <div class="pg-editor-fields">
    ${field('Название',input('name',d.name,'text','maxlength="100"'))}
    ${field('Категория','<select data-cat-field="category">'+opt(model.categories.map(x=>[x,x]),d.category)+'</select>')}
    ${field('Посуда','<select data-cat-field="preferredServing">'+opt(Object.entries(SERV),serving)+'</select>')}
    ${field('Цвет',input('color',d.color||'#aa7594','color'))}
    ${field('Объём, мл',input('volume',d.volume,'number','min="1" step="0.5"'))}
    <label class="pg-editor-check"><input type="checkbox" data-cat-field="energy" ${d.energy?'checked':''}> С энергетиком</label>
   </div>
   ${field('Вкусовой профиль','<textarea data-cat-field="profile" rows="2">'+esc(d.profile||'')+'</textarea>')}
   ${field('Приготовление','<textarea data-cat-field="method" rows="3">'+esc(d.method||'')+'</textarea>')}
   <h3>Состав</h3>
   <div class="pg-editor-parts">${d.parts.map((p,i)=>{
    const inst=model.ingredients.find(x=>x.id===p.id);
    return `<div class="pg-editor-part"><label>Ингредиент <select data-part-index="${i}" data-part-field="id">${opt(model.ingredients.map(x=>[x.id,x.name]),p.id)}</select></label><label>Количество${p.unit||inst?.unit?' ('+esc(p.unit||inst.unit)+')':''}<input type="number" step="0.1" min="0" data-part-index="${i}" data-part-field="amount" value="${esc(p.amount??0)}"></label><button type="button" class="ghost" data-cat-removepart="${i}">Убрать из состава</button></div>`;
   }).join('')}</div>
   <div class="toolbar">${actButton('Добавить ингредиент в состав','part-add','ghost',!model.ingredients.length)}${actButton('Дублировать рецепт','duplicate')}${actButton(d.archived?'Вернуть в активные':'Архивировать рецепт','archive')}</div>
   <p class="pg-editor-hint">Архивный рецепт не показывается в меню, но останется доступен в истории и старых заказах.</p>
  </article>`;
 }
 function ingredientView(x){
  if(!x)return '<div class="empty">Выбери ингредиент или создай новый.</div>';
  return `<article class="pg-editor-form"><h2>${esc(x.name||'Новый ингредиент')}</h2>
   <div class="pg-editor-fields">
    ${field('Название',input('name',x.name,'text','maxlength="100"'))}
    ${field('Единица','<select data-cat-field="unit">'+opt([...new Set([...UNITS,x.unit])].map(a=>[a,a]),x.unit)+'</select>')}
    ${field('Группа','<select data-cat-field="group">'+opt([...new Set([...GROUPS,x.group])].map(a=>[a,a]),x.group)+'</select>')}
    ${field('Крепость ингредиента по умолчанию, %',input('abv',x.abv,'number','min="0" max="100" step="0.1" placeholder="Не задана"'))}
   </div><p class="pg-editor-hint">Изменения становятся видны после публикации. Наличие и фактическую крепость бутылок меняй в разделе «Ингредиенты».</p>
  </article>`;
 }
 function categoriesView(){
  return `<div class="pg-editor-form"><h2>Категории меню</h2><form data-cat-form="category-add"><label>Новая категория<input name="name" required maxlength="80"></label><button class="primary">Добавить</button></form>
  ${model.categories.map(x=>`<form data-cat-form="category-rename" data-old="${esc(x)}"><label>Название<input name="name" value="${esc(x)}" required maxlength="80"></label><button class="ghost">Переименовать</button></form>`).join('')}
  <p class="pg-editor-hint">При переименовании ссылки на категорию обновляются у всех её рецептов.</p></div>`;
 }
 const list=()=> (part==='recipes'?sortByFlavor(model.drinks,model.categories):[...model.ingredients].sort((a,b)=>a.name.localeCompare(b.name,'ru'))).filter(x=>(part!=='recipes'||((archived||!x.archived)&&(!group||x.category===group)))&&((x.name||'')+' '+(x.category||'')).toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru')));
 function listRows(){return list().map(x=>'<button type="button" data-cat-select="'+esc(x.id)+'" aria-pressed="'+(x.id===selected)+'"><span>'+esc(x.name||'Без названия')+'</span><small>'+esc(x.archived?'Архив':part==='recipes'?x.category:x.unit)+'</small></button>').join('')||'<p class="pg-editor-hint">Ничего не найдено</p>';}
 function updateList(root,reset=false){const el=root.querySelector('.pg-editor-list'),y=reset?0:el.scrollTop;el.innerHTML=listRows();el.scrollTop=y;root.querySelector('[data-cat-count]').textContent=list().length;}

 const same=(a,b)=>a===b||a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
 const patchLinks=(drinks,ingredients,categories,sources)=>{
  const known=new Set(ingredients.map(i=>i.id));
  for(const d of drinks){
   if(!categories.includes(d.category))throw Error('Для «'+d.name+'» нужна категория «'+d.category+'».');
   const missing=d.parts.filter(p=>!known.has(p.id));
   if(missing.length)throw Error('Для «'+d.name+'» выбери замену или отметь нужные ингредиенты: '+missing.map(p=>sources.get(p.id)?.name||p.id).join(', ')+'.');
  }
 };
 function planImport(base,patch){
  if(!patch||!Array.isArray(patch.drinks)||!Array.isArray(patch.ingredients)||!Array.isArray(patch.categories))throw Error('Нужны списки drinks, ingredients и categories.');
  const overlap=(rows,others)=>rows.some(x=>x&&others.some(y=>y.id===x.id));
  if(overlap(patch.drinks,base.ingredients)||overlap(patch.ingredients,base.drinks))throw Error('ID рецепта не может совпадать с ID ингредиента.');
  const known=new Set(patch.ingredients.map(x=>x?.id));
  // Resolve unknown references after showing their mapping controls, not while reading the file.
  const ingredientIds=new Set([...known,...base.ingredients.map(x=>x.id)]);
  const unresolved=[...new Set(patch.drinks.flatMap(d=>Array.isArray(d?.parts)?d.parts.map(p=>p?.id):[]))].filter(id=>!ingredientIds.has(id));
  validate({drinks:patch.drinks,ingredients:[...base.ingredients.filter(x=>!known.has(x.id)),...patch.ingredients,...unresolved.map(id=>({id,name:String(id)}))],categories:[...new Set([...base.categories,...patch.categories])]});
  if(new Set(patch.categories).size!==patch.categories.length||patch.categories.some(n=>typeof n!=='string'||!n.trim()))throw Error('Категории в файле должны иметь разные непустые названия.');
  const diffs=[];
  for(const [kind,rows] of [['drinks',patch.drinks],['ingredients',patch.ingredients]]){
   const original=new Map(base[kind].map(row=>[row.id,row]));
   for(const after of rows){
    const before=original.get(after.id);
    // Canonicalize false/omitted archive markers, which do not mean a change.
    const normalized=x=>kind==='drinks'?{...x,archived:!!x.archived}:x;
    if(!before||!same(normalized(before),normalized(after)))diffs.push({kind,key:kind+':'+after.id,before,after});
   }
  }
  for(const after of patch.categories)if(!base.categories.includes(after))diffs.push({kind:'categories',key:'categories:'+after,after});
  return diffs;
 }
 function importSources(base,patch){
  const existing=new Set(base.ingredients.map(x=>x.id));
  const sources=new Map();
  for(const item of patch.ingredients)if(!existing.has(item.id))sources.set(item.id,{id:item.id,name:item.name,units:new Set(item.unit?[item.unit]:[]),canAdd:true});
  for(const d of patch.drinks)for(const p of d.parts)if(!existing.has(p.id)){
   if(!sources.has(p.id))sources.set(p.id,{id:p.id,name:p.id,units:new Set(),canAdd:false});
   if(p.unit)sources.get(p.id).units.add(p.unit);
  }
  return sources;
 }
 const canMap=(source,dest)=>!!dest&&[...source.units].every(unit=>unit===dest.unit);
 function mappedRecipe(drink,mappings){
  return mappings?.size?{...drink,parts:drink.parts.map(p=>mappings.has(p.id)?{...p,id:mappings.get(p.id)}:p)}:drink;
 }
 function applyImport(base,diffs,keys,mappings=new Map(),sources=new Map()){
  const approved=diffs.filter(d=>keys.has(d.key)&&!(d.kind==='ingredients'&&mappings.has(d.after.id))).map(d=>{
   if(d.kind!=='drinks'||!mappings.size||!d.after.parts.some(p=>mappings.has(p.id)))return d;
   for(const p of d.after.parts)if(mappings.has(p.id)){
    const dest=base.ingredients.find(x=>x.id===mappings.get(p.id)),source=sources.get(p.id)||{units:new Set(p.unit?[p.unit]:[])};
    if(!canMap(source,dest))throw Error('Для «'+d.after.name+'» выбери замену с той же единицей измерения.');
   }
   const after=mappedRecipe(d.after,mappings);
   if(new Set(after.parts.map(p=>p.id)).size!==after.parts.length)throw Error('После замены в «'+after.name+'» один ингредиент указан дважды. Выбери другую замену.');
   return {...d,after};
  });
  const next={...base};
  for(const k of ['drinks','ingredients']){
   const updates=new Map(approved.filter(d=>d.kind===k).map(({after})=>[after.id,after]));
   next[k]=base[k].map(row=>{if(!updates.has(row.id))return row;const after=updates.get(row.id);updates.delete(row.id);return clone(after);});
   next[k].push(...Array.from(updates.values(),clone));
  }
  next.categories=[...base.categories,...approved.filter(d=>d.kind==='categories').map(d=>d.after)];
  patchLinks(approved.filter(d=>d.kind==='drinks').map(d=>d.after),next.ingredients,next.categories,sources);
  if(new TextEncoder().encode(JSON.stringify(next)).byteLength>cap)throw Error('Размер карты превышает 1,5 МиБ.');
  return next;
 }
 const importLabels={name:'Название',category:'Категория',profile:'Вкусовой профиль',method:'Приготовление',preferredServing:'Подача',allowedServings:'Разрешённые подачи',glass:'Посуда',glassCapacityMl:'Вместимость посуды, мл',volume:'Объём, мл',color:'Цвет',energy:'С энергетиком',archived:'Статус',abv:'Крепость, %',unit:'Единица',group:'Группа',review:'Заметка о рецепте',tastingNote:'Заметка о дегустации',theoryAudit:'Данные проверки',recommendedTurns:'Число ходов',estimatedAbv:'Расчётная крепость',pureAlcoholMl:'Чистый алкоголь, мл',strength:'Категория крепости'};
 function diffValue(key,val){
  if(val===undefined||val===null||val==='')return '—';
  if(key==='archived')return val?'Архив':'Активный';
  if(key==='preferredServing')return SERV[val]||val;
  if(key==='allowedServings'&&Array.isArray(val))return val.map(x=>SERV[x]||x).join(', ');
  if(typeof val==='boolean')return val?'Да':'Нет';
  return typeof val==='object'?JSON.stringify(val):String(val);
 }
 function importLine(label,before,after){
  return '<li><span>'+esc(label)+'</span><div>'+(before===undefined?'':'<del>'+esc(before)+'</del>')+(after===undefined?'':'<ins>'+esc(after)+'</ins>')+'</div></li>';
 }
 function importDetails(d,local){
  if(d.kind==='categories')return importLine('Категория',undefined,d.after);
  const a=d.before||{},b=d.kind==='drinks'?mappedRecipe(d.after,local.mappings):d.after;let rows='';
  for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
   if(k==='id'||k==='parts'||k==='theoryAudit'||(k==='archived'?!!a[k]===!!b[k]:same(a[k],b[k])))continue;
   rows+=importLine(importLabels[k]||k,Object.hasOwn(a,k)?diffValue(k,a[k]):undefined,Object.hasOwn(b,k)?diffValue(k,b[k]):undefined);
  }
  if(d.kind==='drinks'){
   for(const p of d.after.parts)if(local.mappings?.has(p.id)){
    const dest=model.ingredients.find(x=>x.id===local.mappings.get(p.id));
    if(dest)rows+=importLine('Замена при импорте',local.sources?.get(p.id)?.name||p.id,dest.name);
   }
   const oldNames=new Map(model.ingredients.map(x=>[x.id,x]));
   const newNames=new Map([...local.data.ingredients,...model.ingredients].map(x=>[x.id,x]));
   const format=(p,names)=>{const a=names.get(p.id),unit=p.unit||a?.unit||'';return (a?.name||p.id)+' · '+(unit==='наличие'?unit:(p.amount+' '+unit).trim());};
   const oldParts=a.parts||[],newParts=b.parts||[];
   const prev=new Map(oldParts.map(p=>[p.id,p])),next=new Map(newParts.map(p=>[p.id,p]));
   for(const id of new Set([...prev.keys(),...next.keys()])){
    if(same(prev.get(id),next.get(id)))continue;
    rows+=importLine('Состав',prev.has(id)?format(prev.get(id),oldNames):undefined,next.has(id)?format(next.get(id),newNames):undefined);
   }
   if(oldParts.length===newParts.length&&prev.size===next.size&&[...prev.keys()].every(id=>next.has(id))&&[...prev.keys()].some((id,i)=>id!==[...next.keys()][i])){
    const names=(parts,map)=>parts.map(p=>map.get(p.id)?.name||p.id).join(' → ');
    rows+=importLine('Порядок состава',names(oldParts,oldNames),names(newParts,newNames));
   }
  }
  return rows;
 }
 function importReview(local){
  const count=local.selection.size;
  if(!local.diffs.length)return '<p><b>'+esc(local.name)+'</b>: отличий от текущего черновика нет.</p>';
  const labels={drinks:'Рецепты',ingredients:'Ингредиенты',categories:'Категории'};
  const sources=[...(local.sources?.values()||[])];
  const options=source=>opt([['',source.canAdd?'Без замены (добавление по галочке)':'Выбрать замену…'],...model.ingredients.filter(dest=>canMap(source,dest)).sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(x=>[x.id,x.name+' · '+x.unit])],local.mappings?.get(source.id)||'');
  const mappings=sources.length?'<fieldset class="pg-editor-import-map"><legend>Замена недостающих ингредиентов</legend><p>Выбери уже имеющийся ингредиент. Он подставится только в отмеченные рецепты, а новый ингредиент не добавится.</p>'+sources.map(source=>'<label><span>'+esc(source.name)+(source.units.size?' · '+esc([...source.units].join(', ')):'')+'</span><select data-cat-import-map="'+esc(source.id)+'">'+options(source)+'</select></label>').join('')+'</fieldset>':'';
  return '<section class="pg-editor-import-review" aria-label="Сравнение с черновиком"><p><b>'+esc(local.name)+'</b> · <span data-cat-import-count aria-live="polite">Выбрано '+count+' из '+selectableImport(local).length+'</span></p><p><del>Было</del> · <ins>Станет</ins>. Записи, которых нет в файле, не удаляются.</p>'+
   mappings+'<div class="toolbar">'+actButton('Отметить всё','import-all')+actButton('Снять отметки','import-none')+'</div>'+
   '<div class="pg-editor-import-rows">'+Object.entries(labels).map(([k,label])=>{
    const ds=local.diffs.filter(d=>d.kind===k&&!(k==='ingredients'&&local.mappings?.has(d.after.id)));if(!ds.length)return '';
    return '<fieldset><legend>'+label+' · '+ds.length+'</legend>'+ds.map(d=>'<article><label class="pg-editor-check"><input type="checkbox" data-cat-import-choice value="'+esc(d.key)+'"'+(local.selection.has(d.key)?' checked':'')+'> <b>'+esc(d.after.name||d.after)+'</b><small>'+(!d.before?'Новое':d.kind==='drinks'&&!!d.before.archived!==!!d.after.archived?(d.after.archived?'В архив':'Из архива'):'Изменение')+'</small></label><ul>'+importDetails(d,local)+'</ul></article>').join('')+'</fieldset>';
   }).join('')+'</div><div class="toolbar">'+actButton('Перенести отмеченное в черновик','merge','primary',working||!count)+actButton('Отменить импорт','import-cancel')+'</div><p>Затем нажми «Сохранить черновик». Публикация остаётся отдельным действием.</p></section>';
 }
 const selectableImport=local=>local.diffs.filter(d=>!(d.kind==='ingredients'&&local.mappings?.has(d.after.id)));
 function setImportControls(root){
  if(!pendingFile)return;
  for(const t of root.querySelectorAll('[data-cat-import-choice]'))t.checked=pendingFile.selection.has(t.value);
  const n=root.querySelector('[data-cat-import-count]'),b=root.querySelector('[data-cat-act=merge]');
  if(n)n.textContent='Выбрано '+pendingFile.selection.size+' из '+selectableImport(pendingFile).length;
  if(b)b.disabled=!pendingFile.selection.size||working;
 }
 function importPanel(cfg){
  const p=cfg.preset,local=pendingFile;
  return `<section class="pg-editor-import" aria-label="Импорт меню"><div class="pg-editor-import-head"><h2>Импорт меню</h2>${model.drinks.length?actButton('Закрыть','imports'):''}</div>
   <div class="pg-editor-import-options"><article><span class="eyebrow">ГОТОВАЯ КАРТА</span><h3>Пресет Pandemonium</h3><p>${p?.drinks?.length||0} рецептов · ${p?.ingredients?.length||0} ингредиентов · ${p?.categories?.length||0} категорий</p><p>Загрузится в сохранённый черновик. Зрители его пока не увидят.</p>${actButton('Импортировать пресет','preset','primary',working||!p)}</article>
   <article><span class="eyebrow">СВОЙ ФАЙЛ</span><h3>Из JSON</h3><p>Сравнивает файл с текущим черновиком. Выбери изменения, которые нужно перенести.</p><label class="pg-editor-upload">Выбрать файл…<input type="file" data-cat-import accept=".json,application/json"></label>
   ${actButton('Скачать черновик JSON','export')}</article></div>
   ${local?importReview(local):''}</section>`;
 }
 function screen(){
  if(!allowed())return '<p>Только для ведущего.</p>';
  const cfg=sync();
  if(!cfg)return '<h1>Конструктор меню</h1><p>Редактор недоступен до подключения новой версии сервера.</p>';
  const selectedTab=part, listPart=selectedTab!=='categories';
  return `<section data-catalog-editor>
   <header class="pg-editor-head"><div><span class="eyebrow">ПАНЕЛЬ ВЕДУЩЕГО</span><h1>Конструктор меню</h1><p>Собери карту бара. Только опубликованная версия видна зрителям.</p></div><div class="pg-editor-utilities">${actButton('Импорт меню','imports','ghost',working||!model.drinks.length)}${btn('Цены и ходы','view','prices','ghost')}</div></header>
   <div class="pg-editor-stages"><div><small>01 · РЕДАКТОР</small><b data-cat-unsaved>${dirty?'Есть несохранённые правки':cfg.draft?'Черновик сохранён':'Нет черновика'}</b><span>${model.drinks.filter(d=>!d.archived).length} активных рецептов в редакторе</span></div>
   <div><small>02 · ВИДЯТ ЗРИТЕЛИ</small><b>${(s.catalog?.drinks||[]).filter(d=>!d.archived).length} активных рецептов</b><span>${cfg.draft?'Черновик ещё не опубликован':'Опубликованная карта'}</span></div>
   <div class="pg-editor-save">${actButton('Сохранить черновик','save',dirty?'primary':'ghost',working||!dirty)}${actButton('Опубликовать','publish',cfg.draft&&!dirty?'primary':'ghost',working||dirty||!cfg.draft)}</div></div>
   <p class="pg-editor-notice" role="status">${esc(notice)}</p>
   ${importsOpen||!model.drinks.length?importPanel(cfg):''}
   <nav class="pg-editor-tabs" aria-label="Разделы редактора">${[['recipes','Рецепты'],['ingredients','Ингредиенты'],['categories','Категории']].map(([key,title])=>'<button type="button" class="ghost" data-cat-tab="'+key+'" aria-pressed="'+(part===key)+'">'+title+'</button>').join('')}</nav>
   ${listPart?`<div class="pg-editor-body"><aside><div class="pg-editor-directory"><span class="eyebrow">${selectedTab==='recipes'?'РЕЦЕПТЫ':'ИНГРЕДИЕНТЫ'}</span><b data-cat-count>${list().length}</b></div><label>Поиск<input type="search" data-cat-search value="${esc(query)}" placeholder="${selectedTab==='recipes'?'Название или категория':'Название ингредиента'}"></label>${selectedTab==='recipes'?`<select data-cat-category aria-label="Фильтр по категории">${opt([['','Все категории'],...model.categories.map(x=>[x,x])],group)}</select><label class="pg-editor-check"><input type="checkbox" data-cat-archived ${archived?'checked':''}> Показать архив</label>`:''}${actButton(selectedTab==='recipes'?'+ Новый рецепт':'+ Новый ингредиент','add','ghost',working)}<div class="pg-editor-list">${listRows()}</div></aside><div class="pg-editor-detail">${selectedTab==='recipes'?recipeView(current()):ingredientView(current())}</div></div>`:categoriesView()}
  </section>`;
 }

 function beforeRender(){const root=document.querySelector(tag);if(!root)return;const focused=document.activeElement;scrollMemo={top:root.querySelector('.pg-editor-list')?.scrollTop||0,y:window.scrollY,key:focused?.dataset?.catSelect,mapping:focused?.dataset?.catImportMap,reviewTop:root.querySelector('.pg-editor-import-rows')?.scrollTop||0};}
 function afterRender(){const root=document.querySelector(tag),m=scrollMemo;scrollMemo=null;if(!root||!m)return;const box=root.querySelector('.pg-editor-list');if(box){box.scrollTop=m.top;if(m.key)Array.from(box.querySelectorAll('[data-cat-select]')).find(el=>el.dataset.catSelect===m.key)?.focus({preventScroll:true});}const review=root.querySelector('.pg-editor-import-rows');if(review)review.scrollTop=m.reviewTop;if(m.mapping)Array.from(root.querySelectorAll('[data-cat-import-map]')).find(el=>el.dataset.catImportMap===m.mapping)?.focus({preventScroll:true});window.scrollTo({top:m.y,behavior:'instant'});}
 function redraw(){render();}
 function message(text){notice=text;redraw();}
 function validate(x){
  if(!x||!Array.isArray(x.drinks)||!Array.isArray(x.ingredients)||!Array.isArray(x.categories))throw Error('Нужны списки drinks, ingredients и categories.');
  if(new Set(x.categories).size!==x.categories.length||x.categories.some(n=>typeof n!=='string'||!n.trim()))throw Error('Категории должны иметь разные непустые названия.');
  const ids=new Set();
  for(const thing of [...x.ingredients,...x.drinks]){
   if(!thing||typeof thing.id!=='string'||!/^[a-z0-9_-]+$/i.test(thing.id)||['__proto__','constructor','prototype'].includes(thing.id)||ids.has(thing.id)||typeof thing.name!=='string'||!thing.name.trim())throw Error('У каждой записи должен быть уникальный ID и название.');
   ids.add(thing.id);
  }
  const known=new Map(x.ingredients.map(a=>[a.id,a]));
  for(const i of x.ingredients)if(i.abv!=null&&(!Number.isFinite(i.abv)||i.abv<0||i.abv>100))throw Error('Крепость ингредиента от 0 до 100%.');
  for(const d of x.drinks){
   if(!d.archived&&!x.categories.includes(d.category))throw Error('Укажите категорию: '+d.name);
   if(!d.archived&&(!Array.isArray(d.parts)||!d.parts.some(p=>p.amount>0)))throw Error('Добавь состав: '+d.name);
   if(!Array.isArray(d.parts)||d.parts.some(p=>!p||!known.has(p.id)||!Number.isFinite(p.amount)||p.amount<0))throw Error('Проверь ингредиенты и количество: '+d.name);
   if(!Number.isFinite(d.volume)||d.volume<=0||!/^#[0-9a-f]{6}$/i.test(d.color||''))throw Error('Проверь объём и цвет: '+d.name);
  }
  if(new TextEncoder().encode(JSON.stringify(x)).byteLength>cap)throw Error('Размер карты превышает 1,5 МиБ.');
 }
 async function submit(action){
  const cfg=sync();if(!cfg||working)return;
  if(cfg.revision!==revision){message('Черновик изменился в другой вкладке. Экспортируй свои правки и перезагрузи редактор.');return;}
  if(action==='preset'&&(dirty||cfg.draft)&&!confirm('Заменить текущий черновик пресетом? Опубликованная карта не изменится.'))return;
  if(action==='publish'&&(dirty||!cfg.draft||!confirm('Опубликовать сохранённый черновик для зрителей?')))return;
  if(action==='save')try{validate(model);}catch(e){message(e.message);return;}
  const type={preset:'restoreCatalogPreset',publish:'publishCatalog',save:'saveCatalogDraft'}[action];
  const msg={preset:'Исходная карта загружена в черновик. Для зрителей она ещё не видна.',save:'Черновик сохранён, но не опубликован.',publish:'Карта опубликована.'}[action];
  working=true;
  const ok=await act({type,expectedRevision:revision,...(action==='save'?{catalog:model}:{})},msg);
  working=false;
  if(!allowed()){clean();return;}
  if(ok){model=null;revision=null;dirty=false;notice=msg;sync();if(action==='preset'){importsOpen=false;pendingFile=null;part='recipes';query='';group='';selected=model.drinks.find(d=>!d.archived)?.id||'';}else if(!current())selected='';}
  else notice='Не удалось выполнить действие. Правки на этой странице сохранены до перезагрузки.';
  redraw();
 }
 function make(){
  if(part==='recipes'){
   if(!model.categories.length||!model.ingredients.length){part=!model.categories.length?'categories':'ingredients';selected='';message('Для нового рецепта сначала добавь категорию и ингредиент.');return;}
   const name='Новый напиток',id='d-'+stamp(),serv='highball',spec=(model.servingSpecs||s.catalogEditor.preset?.servingSpecs||{})[serv];
   model.drinks.push({id,name,category:model.categories[0],parts:[],profile:'',method:'',volume:spec?.liquidMl??250,glass:spec?.label||SERV[serv],glassCapacityMl:spec?.capacityMl??350,preferredServing:serv,allowedServings:[serv],color:'#a96a93',energy:false});
   selected=id;
  }else if(part==='ingredients'){
   selected='i-'+stamp();model.ingredients.push({id:selected,name:'Новый ингредиент',group:'Основы',unit:'мл',abv:null});
  }
  query='';changed();redraw();
 }
 function click(e){
  const b=e.target.closest('button'), root=b?.closest(tag);if(!root||!allowed()||working||b.disabled)return;
  const tab=b.dataset.catTab,id=b.dataset.catSelect,cmd=b.dataset.catAct,rem=b.dataset.catRemovepart;
  if(tab){part=tab;selected='';query='';group='';const listEl=root.querySelector('.pg-editor-list');if(listEl)listEl.scrollTop=0;redraw();return;}
  if(id){selected=id;for(const choice of root.querySelectorAll('[data-cat-select]'))choice.setAttribute('aria-pressed',String(choice===b));root.querySelector('.pg-editor-detail').innerHTML=part==='recipes'?recipeView(current()):ingredientView(current());return;}
  if(cmd==='imports'){importsOpen=!importsOpen;pendingFile=null;importRun++;redraw();return;}
  if(cmd==='import-cancel'){pendingFile=null;importRun++;message('Импорт отменён. Черновик не изменился.');return;}
  if((cmd==='import-all'||cmd==='import-none')&&pendingFile){pendingFile.selection=new Set(cmd==='import-all'?selectableImport(pendingFile).map(d=>d.key):[]);setImportControls(root);return;}
  if(cmd==='merge'&&pendingFile?.selection.size){
   const active=pendingFile,cfg=sync();
   if(!cfg)return;
   if(cfg.revision!==revision){message('Чужие правки или правки другой вкладки сохранены. Экспортируй свои правки и перезагрузи редактор.');return;}
   if(active.revision!==revision||!same(model,active.base)){try{active.diffs=planImport(model,active.data);active.base=clone(model);active.revision=revision;active.selection.clear();active.mappings.clear();active.sources=importSources(model,active.data);message('Черновик изменился. Сравнение обновлено, отметь изменения заново.');}catch(err){pendingFile=null;message('Импорт не выполнен. '+err.message);}return;}
   try{
    model=applyImport(model,active.diffs,active.selection,active.mappings,active.sources);pendingFile=null;
    const count=active.selection.size;changed();message('Перенесено изменений: '+count+'. Сохрани черновик, когда закончишь правки.');
   }catch(err){message('Не удалось перенести изменения. '+err.message);}
   return;
  }
  if(cmd==='save'||cmd==='publish'||cmd==='preset'){void submit(cmd);return;}
  if(cmd==='add'){make();return;}
  if(cmd==='export'){const href=URL.createObjectURL(new Blob([JSON.stringify(model,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=href;a.download='pgst-menu-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(href),2000);return;}
  const row=current();if(!row)return;
  if(cmd==='duplicate'){const next=clone(row);next.id='d-'+stamp();next.name+=' (копия)';next.archived=false;model.drinks.push(next);selected=next.id;query='';}
  else if(cmd==='archive'){row.archived=!row.archived;}
  else if(cmd==='part-add'){const next=model.ingredients.find(i=>!row.parts.some(p=>p.id===i.id));if(!next){message('Все ингредиенты уже в составе.');return;}row.parts.push({id:next.id,amount:next.unit==='наличие'?0:5});}
  else if(rem!=null){row.parts.splice(Number(rem),1);}
  else return;
  changed();redraw();
 }
 function edit(e){
  const t=e.target, root=t.closest(tag);if(!root||!allowed()||working)return;
  if(t.hasAttribute('data-cat-search')){query=t.value;updateList(root,true);return;}
  if(t.matches('[data-cat-category],[data-cat-archived]')){if(t.matches('[data-cat-category]'))group=t.value;else archived=t.checked;updateList(root,true);return;}
  if(t.matches('[data-cat-import-choice]')){if(!pendingFile)return;t.checked?pendingFile.selection.add(t.value):pendingFile.selection.delete(t.value);setImportControls(root);return;}
  const x=current();if(!x)return;
  const key=t.dataset.catField, partKey=t.dataset.partField;
  if(partKey){
   const line=x.parts?.[+t.dataset.partIndex];if(!line)return;
   if(partKey==='id'){if(x.parts.some(p=>p!==line&&p.id===t.value)){message('Ингредиент уже есть в составе.');return;}line.id=t.value;delete line.unit;changed();redraw();return;}
   line.amount=Number(t.value||0);
  }else if(key){
   if(key==='preferredServing'){
    const spec=(model.servingSpecs||s.catalogEditor.preset?.servingSpecs||{})[t.value];
    x.allowedServings=[t.value];x.glass=spec?.label||SERV[t.value];if(spec?.capacityMl)x.glassCapacityMl=spec.capacityMl;
   }
   x[key]=t.type==='checkbox'?t.checked:t.type==='number'?(t.value===''?null:Number(t.value)):t.value;
  }else return;
  if(key==='name')updateList(root);
  changed();
 }
 function submitForm(e){
  const form=e.target;if(!form.closest(tag)||!form.dataset.catForm||!allowed()||working)return;
  e.preventDefault();const name=String(new FormData(form).get('name')||'').trim(),old=form.dataset.old;
  if(!name||name===old)return;
  if(model.categories.includes(name)){message('Такая категория уже есть.');return;}
  if(old){model.categories=model.categories.map(x=>x===old?name:x);for(const d of model.drinks)if(d.category===old)d.category=name;}
  else model.categories.push(name);
  changed();redraw();
 }
 async function imported(e){
  const t=e.target;if(!t.matches('[data-cat-import]')||!allowed()||working)return;
  const file=t.files?.[0];if(!file)return;const run=++importRun;pendingFile=null;try{
   if(file.size>cap)throw Error('Файл превышает 1,5 МиБ.');
   const x=JSON.parse((await file.text()).replace(/^\uFEFF/,''));if(run!==importRun||!allowed()||!sync())return;
   pendingFile={name:file.name,data:x,diffs:planImport(model,x),selection:new Set(),mappings:new Map(),sources:importSources(model,x),base:clone(model),revision};importsOpen=true;
   message('Файл проверен. Отметь правки, которые нужно перенести.');
  }catch(err){if(run===importRun&&allowed())message('Импорт не выполнен. '+err.message);}
 }
 function changeMapping(e){
  const t=e.target, id=t.dataset?.catImportMap;
  if(!id||!t.closest(tag)||!allowed()||working||!pendingFile?.sources.has(id))return;
  if(t.value){
   if(!canMap(pendingFile.sources.get(id),model.ingredients.find(x=>x.id===t.value)))return;
   pendingFile.mappings.set(id,t.value);pendingFile.selection.delete('ingredients:'+id);
  }else pendingFile.mappings.delete(id);
  redraw();
 }
 document.addEventListener('change',e=>{changeMapping(e);return imported(e);});
 document.addEventListener('click',click);document.addEventListener('input',edit);document.addEventListener('submit',submitForm);
 window.addEventListener('beforeunload',e=>{if(allowed()&&dirty){e.preventDefault();e.returnValue='';}});
 window.PGSTCatalogEditor=Object.freeze({screen,clear:clean,beforeRender,afterRender});
})();

