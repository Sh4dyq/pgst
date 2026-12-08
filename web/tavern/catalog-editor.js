/* Host-only editor. The public menu always comes from a successfully published snapshot. */
(()=>{
 const SERV={highball:'Хайбол',low:'Рокс',goblet:'Бокал',shot:'Шот'};
 const GROUPS=['Алкоголь','Сиропы','Основы','Прочее','Энергетики','Сладости'];
 const UNITS=['мл','г','шт.','наличие'];
 const cap=1536*1024;
 let model=null,revision=null,dirty=false,working=false,part='recipes',selected='',query='',notice='',group='',archived=false,importsOpen=false,pendingFile=null,scrollMemo=null;
 const tag='[data-catalog-editor]';
 const allowed=()=>host&&s?.admin;
 const clean=()=>{model=null;revision=null;dirty=false;working=false;part='recipes';selected='';query='';notice='';group='';archived=false;importsOpen=false;pendingFile=null;scrollMemo=null;};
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
 function importPanel(cfg){
  const p=cfg.preset,local=pendingFile;
  return `<section class="pg-editor-import" aria-label="Импорт меню"><div class="pg-editor-import-head"><h2>Импорт меню</h2>${model.drinks.length?actButton('Закрыть','imports'):''}</div>
   <div class="pg-editor-import-options"><article><span class="eyebrow">ГОТОВАЯ КАРТА</span><h3>Пресет Pandemonium</h3><p>${p?.drinks?.length||0} рецептов · ${p?.ingredients?.length||0} ингредиентов · ${p?.categories?.length||0} категорий</p><p>Загрузится в сохранённый черновик. Зрители его пока не увидят.</p>${actButton('Импортировать пресет','preset','primary',working||!p)}</article>
   <article><span class="eyebrow">СВОЙ ФАЙЛ</span><h3>Из JSON</h3><p>Добавляет записи. При совпадении ID обновляет их в черновике, не удаляя остальные.</p><label class="pg-editor-upload">Выбрать файл…<input type="file" data-cat-import accept=".json,application/json"></label>
   ${local?`<p><b>${esc(local.name)}</b> · ${local.data.drinks.length} рецептов · ${local.data.ingredients.length} ингредиентов.</p><p>Совпадений: ${local.overlap}. После добавления сохрани черновик.</p>${actButton('Добавить в черновик','merge','primary',working)}`:''}
   ${actButton('Скачать черновик JSON','export')}</article></div></section>`;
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

 function beforeRender(){const root=document.querySelector(tag);if(!root)return;const focused=document.activeElement;scrollMemo={top:root.querySelector('.pg-editor-list')?.scrollTop||0,y:window.scrollY,key:focused?.dataset?.catSelect};}
 function afterRender(){const root=document.querySelector(tag),m=scrollMemo;scrollMemo=null;if(!root||!m)return;const box=root.querySelector('.pg-editor-list');if(box){box.scrollTop=m.top;if(m.key)Array.from(box.querySelectorAll('[data-cat-select]')).find(el=>el.dataset.catSelect===m.key)?.focus({preventScroll:true});}window.scrollTo({top:m.y,behavior:'instant'});}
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
   if(!Array.isArray(d.parts)||d.parts.some(p=>!known.has(p.id)||!Number.isFinite(p.amount)||p.amount<0))throw Error('Проверь ингредиенты и количество: '+d.name);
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
  if(cmd==='imports'){importsOpen=!importsOpen;pendingFile=null;redraw();return;}
  if(cmd==='merge'&&pendingFile){const x=pendingFile.data,merge=(a,b)=>Array.from(new Map([...a,...b].map(row=>[row.id,row])).values());model={...model,...x,drinks:merge(model.drinks,x.drinks),ingredients:merge(model.ingredients,x.ingredients),categories:[...new Set([...model.categories,...x.categories])]};pendingFile=null;importsOpen=false;part='recipes';selected=model.drinks.find(d=>!d.archived)?.id||'';changed();message('Данные добавлены. Сохрани черновик, когда закончишь правки.');return;}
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
  const file=t.files?.[0];if(!file)return;try{
   if(file.size>cap)throw Error('Файл превышает 1,5 МиБ.');
   const x=JSON.parse(await file.text());if(!allowed()||!model)return;validate(x);
   const ids=new Set([...model.ingredients,...model.drinks].map(row=>row.id));
   pendingFile={name:file.name,data:x,overlap:[...x.ingredients,...x.drinks].filter(row=>ids.has(row.id)).length};importsOpen=true;
   message('Файл проверен. Посмотри сводку перед добавлением.');
  }catch(err){message('Импорт не выполнен. '+err.message);}
 }
 document.addEventListener('click',click);document.addEventListener('input',edit);document.addEventListener('change',imported);document.addEventListener('submit',submitForm);
 window.addEventListener('beforeunload',e=>{if(allowed()&&dirty){e.preventDefault();e.returnValue='';}});
 window.PGSTCatalogEditor=Object.freeze({screen,clear:clean,beforeRender,afterRender});
})();

