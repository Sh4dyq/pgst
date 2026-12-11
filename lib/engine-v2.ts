export type Serving='low'|'highball'|'shot'|'goblet';
export type Strength='light'|'medium'|'strong'|'unknown';
export type Settings={base:number;globalEvery:number;globalStep:number;drinkEvery:number;drinkStep:number};
export type Stock={available:boolean;remaining:null};
export type Recipe={archived?:boolean;id:string;name:string;category:string;profile:string;volume:number;glass:string;parts:{id:string;amount:number;unit?:string}[];method:string;energy:boolean;color:string;preferredServing?:Serving;allowedServings?:Serving[]};
export type Menu={ingredients:{id:string;name:string;unit:string;group:string;abv?:number|null}[];drinks:Recipe[];retired?:Recipe[];retiredIngredients?:Menu['ingredients'];legacy?:{ingredients:Menu['ingredients'];drinks:Recipe[]};previousMenus?:Record<string,{ingredients:Menu['ingredients'];drinks:Recipe[]}>;version?:string;categories:string[]};
export type Order={manualDonation?:true;purchaseType?:'drink'|'roulette';spinId?:string;id:string;drinkId:string;serving?:Serving;source:'vote'|'manual'|'donation';donor?:string;amount?:number;chosenBy?:string[];roulette?:boolean;created:string;recipeSnapshot?:Recipe;turnsTotal?:number;turnsDone?:number};
export type Entry={id:string;drinkId:string;serving?:Serving;quantity:number;source:string;created:string;undone?:boolean;deductions?:unknown[];recipeSnapshot?:Recipe;turnOrder?:Order;turnStep?:number};
export type State={menuCatalog?:CatalogState;logicVersion:number;promotionState:PromotionState;generation:number;rouletteSettings:{base:number;every:number;step:number};rouletteEvents:RouletteEvent[];intents:PaymentIntent[];security:{requestsPerMinute:number;participantsPerIp:number};ipParticipants:Record<string,{round:number;actors:string[]}>;renameAllowed:Record<string,boolean>;schemaVersion:number;menuVersion?:string;active:Order|null;pacing:{referenceAlcoholMl:number;overrides:Record<string,number>};stocks:Record<string,Stock>;settings:Settings;pricing:Record<string,Record<string,Settings>>;alcoholStrengths:Record<string,number|null>;queue:Order[];donationQueue:Order[];donationActive:Order|null;history:Entry[];donations:(Order&{void?:boolean})[];votes:Record<string,string>;profiles:Record<string,{nickname:string}>;voteTimes:Record<string,number>;spins:Record<string,{key:string;at:number;mode:string}>;round:number;roundBase?:number;voting:boolean;paused:boolean;processed:string[]};
export const SERVINGS:Record<Serving,string>={low:'Рокс',highball:'Хайбол',shot:'Шот',goblet:'Бокал'};
export const STRENGTHS:Record<Strength,string>={light:'Лёгкие',medium:'Средние',strong:'Крепкие',unknown:'Не указана'};
export const VOTE_DELAY=5000;
export const BAR_LOGIC_VERSION=13;
export const RANDOM_WATER_PROBABILITY=0.0333;
const randomWaterIngredient={id:'pgst-plain-water',name:'вода',unit:'мл',group:'Прочее'};
const randomWater:Recipe={id:'pgst-water',name:'Water',category:'Off-menu',profile:'Обычная вода.',volume:250,glass:'Хайбол',parts:[{id:randomWaterIngredient.id,amount:250,unit:randomWaterIngredient.unit}],method:'Налить воду в хайбол.',energy:false,color:'#bbdded',preferredServing:'highball',allowedServings:['highball']};
const randomWaterKey='pgst-water@highball';
export const MIN_PURE_ALCOHOL_ML_PER_TURN=2;
export const DEFAULT_PURE_ALCOHOL_ML_PER_TURN=5;
const MIN_ABV_FOR_TWO_TURNS=8;

export type CatalogState={revision:number;published:Menu;draft:Menu|null};
export function catalogContents(menu:Menu):Menu{
 const {retired,retiredIngredients,legacy,previousMenus,...contents}=menu;return contents;
}
export function emptyCatalog():Menu{return {version:'catalog-0',categories:[],ingredients:[],drinks:[]};}
export function enableCatalog(state:State,preset:Menu):State{
 if(state.menuCatalog)return state;
 const prepared=structuredClone(state);
 for(const intent of prepared.intents||[]){if(intent.kind==='drink'&&intent.key){try{const v=parseVariant(preset,intent.key);intent.recipeSnapshot??=structuredClone(v.drink);intent.turnsTotal??=plannedTurns(prepared,preset,{...v,recipeSnapshot:intent.recipeSnapshot});}catch{}}}
 prepared.menuCatalog={revision:0,published:emptyCatalog(),draft:null};return prepared;
}
export function activeCatalog(state:State,preset:Menu):Menu{
 if(!state.menuCatalog)return preset;
 const active=state.menuCatalog.published;
 return {...active,retired:[randomWater,...(preset.drinks||[]),...(preset.retired||[])],retiredIngredients:[randomWaterIngredient,...preset.ingredients],legacy:preset.legacy,previousMenus:preset.previousMenus};
}
function catalogIngredient(menu:Menu,id:string){
 return menu.ingredients.find(i=>i.id===id)||menu.retiredIngredients?.find(i=>i.id===id)||menu.legacy?.ingredients.find(i=>i.id===id)||Object.values(menu.previousMenus||{}).reverse().flatMap(v=>v.ingredients).find(i=>i.id===id);
}
function catalogPublic(s:State,menu:Menu,admin:boolean):Menu|undefined{
 if(!s.menuCatalog)return undefined;
 const records=(admin?[s.active,s.donationActive,...s.queue,...(s.donationQueue||[]),...s.history,...s.donations]:[s.active?.source==='donation'?null:s.active]).filter(Boolean);
 const referenced=new Set(records.map(e=>e!.drinkId));
 const seen=new Set(menu.drinks.filter(d=>admin||!d.archived).map(d=>d.id));
 const retired=[...menu.drinks.filter(d=>d.archived),...(menu.retired||[])].filter(d=>referenced.has(d.id)&&!seen.has(d.id)&&seen.add(d.id));
 const kept=new Set(menu.ingredients.map(i=>i.id));
 const parts=[...retired,...records.flatMap(r=>r?.recipeSnapshot?[r.recipeSnapshot]:[])].flatMap(d=>d.parts);
 const ingredientIds=new Set(parts.map(p=>p.id).filter(id=>!kept.has(id)));
 const retiredIngredients=Array.from(ingredientIds,id=>catalogIngredient(menu,id)).filter((i):i is Menu['ingredients'][number]=>!!i);
 return {...catalogContents(menu),drinks:menu.drinks.filter(d=>admin||!d.archived),retired,retiredIngredients};
}
function checkedCatalog(raw:any,published:Menu):Menu{
 const bad=(field:string):never=>{throw Error('Invalid catalog: '+field);};
 const str=(v:any,min:number,max:number)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max&&!/[\u0000-\u001f]/.test(v);
 const id=(v:any)=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(v)&&!['constructor','prototype'].includes(v);
 const uniq=(a:string[])=>new Set(a).size===a.length;
 if(!raw||!Array.isArray(raw.categories)||raw.categories.length>100||!Array.isArray(raw.ingredients)||raw.ingredients.length>400||!Array.isArray(raw.drinks)||raw.drinks.length>500)bad('structure or size');
 if(!raw.categories.every((v:any)=>str(v,1,100))||!uniq(raw.categories))bad('categories');
 for(const i of raw.ingredients){
  if(!i||!id(i.id)||i.id===randomWaterIngredient.id||!str(i.name,1,150)||!str(i.unit,1,32)||!str(i.group,1,100))bad('ingredient');
  if(i.abv!==undefined&&i.abv!==null&&(!Number.isFinite(i.abv)||i.abv<0||i.abv>100))bad(i.id+' ABV');
 }
 const ingredients=new Map<string,Menu['ingredients'][number]>(raw.ingredients.map((i:any)=>[i.id,i]));
 if(ingredients.size!==raw.ingredients.length||published.ingredients.some(i=>!ingredients.has(i.id)))bad('duplicate or removed ingredient ID');
 for(const d of raw.drinks){
  if(!d||!id(d.id)||d.id===randomWater.id||!str(d.name,1,150)||!raw.categories.includes(d.category)||!str(d.profile,0,3500)||!str(d.glass,0,150)||!str(d.method,0,3500)||!Number.isFinite(d.volume)||d.volume<=0||d.volume>5000||typeof d.energy!=='boolean'||!/^#[a-f0-9]{6}$/i.test(d.color)||d.archived!==undefined&&typeof d.archived!=='boolean')bad(d?.id||'recipe');
  if(!Array.isArray(d.allowedServings)||!d.allowedServings.length||!uniq(d.allowedServings)||!d.allowedServings.every((k:any)=>typeof k==='string'&&Object.hasOwn(SERVINGS,k))||!d.allowedServings.includes(d.preferredServing))bad(d.id+' serving');
  if(!Array.isArray(d.parts)||!d.parts.length||d.parts.length>60||!d.parts.every((p:any)=>p&&ingredients.has(p.id)&&Number.isFinite(p.amount)&&p.amount>=0&&p.amount<=5000&&(p.unit===undefined||str(p.unit,1,32)))||!uniq(d.parts.map((p:any)=>p.id)))bad(d.id+' quantities');
 }
 const ids=raw.drinks.map((d:any)=>d.id);
 if(!uniq(ids)||published.drinks.some(d=>!ids.includes(d.id)))bad('duplicate or removed recipe ID; archive instead');
 return structuredClone(catalogContents(raw));
}
function presetDraft(preset:Menu,published:Menu):Menu{
 const fresh=catalogContents(preset),drinkIds=new Set(fresh.drinks.map(d=>d.id)),ingredientIds=new Set(fresh.ingredients.map(i=>i.id));
 const extra=published.drinks.filter(d=>!drinkIds.has(d.id)).map(d=>({...d,archived:true}));
 return {...fresh,categories:Array.from(new Set([...fresh.categories,...extra.map(d=>d.category)])),ingredients:[...fresh.ingredients,...published.ingredients.filter(i=>!ingredientIds.has(i.id))],drinks:[...fresh.drinks,...extra]};
}

export const PROMOTION_RULES={ordinaryBps:2500,devilishBps:6660,initialChanceBps:666,chanceStepBps:666,maxChanceBps:10000,resetChanceOnDevil:true} as const;
export type PromotionOffer={id:string;drinkId:string;kind:'ordinary'|'devilish';discountBps:number};
export type PromotionState={serial:number;chanceBps:number;offer:PromotionOffer|null};
const initialPromotion=():PromotionState=>({serial:0,chanceBps:PROMOTION_RULES.initialChanceBps,offer:null});
function promotionPool(s:State,menu:Menu){
 const summary=(s as any).summary||sessionSummary(s,menu);
 return menu.drinks.filter(d=>!d.archived&&supportsTurnMinimum(s,menu,d)&&!missing(s,menu,d.id).length).map(d=>({id:d.id,weight:rarity(s,menu,d.id,summary)}));
}
export function promotionNeedsStart(s:State,menu:Menu){
 return !s.promotionState?.offer&&menu.drinks.some(d=>!d.archived&&supportsTurnMinimum(s,menu,d)&&!missing(s,menu,d.id).length);
}
function initialPromotionRandom(s:State,menu:Menu){
 // Use a stable first selection on initial setup or startup races. Only an authoritative
 // persisted state is projected; a browser never manufactures a fallback offer.
 const key='pgst-promotion:'+String(menu.version??'')+':'+String(s.round??1);
 let seed=2166136261;
 for(let i=0;i<key.length;i++)seed=Math.imul(seed^key.charCodeAt(i),16777619)>>>0;
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
function pickPromotion(s:State,menu:Menu,state:PromotionState,random:()=>number):PromotionOffer|null{
 const pool=promotionPool(s,menu);
 if(!pool.length)return null;
 const devilish=Math.floor(random()*10000)<state.chanceBps;
 let target=random()*pool.reduce((total,drink)=>total+drink.weight,0),selected=pool[pool.length-1];
 for(const drink of pool){target-=drink.weight;if(target<0){selected=drink;break;}}
 const id=state.serial?'promotion:'+s.generation+':'+(state.serial+1):'promotion:initial:'+(s.round??1);
 return {id,drinkId:selected.id,kind:devilish?'devilish':'ordinary',discountBps:devilish?PROMOTION_RULES.devilishBps:PROMOTION_RULES.ordinaryBps};
}
function rollPromotion(s:State,menu:Menu,random=secureRandom){
 const state=s.promotionState;
 state.offer=pickPromotion(s,menu,state,random);
 if(state.offer)state.serial++;
}
export function ensurePromotion(s:State,menu:Menu,random=initialPromotionRandom(s,menu)){
 if(promotionNeedsStart(s,menu))rollPromotion(s,menu,random);
 return s;
}
function advancePromotion(s:State,menu:Menu,random=secureRandom){
 const state=s.promotionState;
 state.chanceBps=PROMOTION_RULES.resetChanceOnDevil&&state.offer?.kind==='devilish'
  ?PROMOTION_RULES.initialChanceBps:Math.min(PROMOTION_RULES.maxChanceBps,state.chanceBps+PROMOTION_RULES.chanceStepBps);
 rollPromotion(s,menu,random);
}
function orderablePromotion(s:State,menu:Menu):PromotionOffer|null{
 const offer=s.promotionState?.offer;
 return offer&&menu.drinks.some(d=>d.id===offer.drinkId&&!d.archived&&supportsTurnMinimum(s,menu,d))&&!missing(s,menu,offer.drinkId).length?offer:null;
}
// Calculate the checkout amount once, after all adjustments. Keep existing intent prices and receipts unchanged.
const kopecks=(rubles:number)=>Math.round(rubles*100);
function wholeRubles(subtotalKopecks:number,discountBps=0){return Math.floor(subtotalKopecks*(10000-discountBps)/1000000);}
export function quoteDrink(s:State,menu:Menu,id:string,serving?:Serving){
 const subtotal=priceSubtotal(s,id,menu,serving),offer=orderablePromotion(s,menu),promotion=offer?.drinkId===id?offer:null;
 return {price:wholeRubles(subtotal,promotion?.discountBps),basePrice:wholeRubles(subtotal),promotion};
}
export function publicPromotion(s:State,menu:Menu){
 const offer=orderablePromotion(s,menu);
 return offer?{...offer,prices:Object.fromEntries(allowedServings(drinkById(menu,offer.drinkId)).map(serving=>{
  const key=variantKey(offer.drinkId,serving),quote=quoteDrink(s,menu,offer.drinkId,serving);
  return [key,{price:quote.price,basePrice:quote.basePrice}];
 }))}:null;
}

const ABV:Record<string,number>={'джин сакура':40,'водка':40,'самбука':40,'амаретто':22,'вишнёвая настойка':19,'вермут бьянко':18.5};
export function drinkById(menu:Menu,id:string){const d=[...menu.drinks,...(menu.retired||[])].find(d=>d.id===id);if(!d)throw Error('Напиток не найден');return d;}
export function defaultServing(d:Menu['drinks'][number]):Serving{return d.preferredServing|| (d.volume===30?'shot':d.glass.startsWith('Низкий')?'low':'highball');}
export function allowedServings(d:Menu['drinks'][number]):Serving[]{return d.allowedServings?.length?d.allowedServings:d.volume===30?['shot']:['low','highball','goblet'];}
export function variantKey(id:string,type:Serving){return id+'@'+type;}
export function parseVariant(menu:Menu,key:string,allowArchived=false){const [id,type]=String(key).split('@');if(!menu.drinks.some(d=>d.id===id&&(allowArchived||!d.archived)))throw Error('Напиток снят с карты');const d=drinkById(menu,id),serving=(type||defaultServing(d)) as Serving;if(!allowedServings(d).includes(serving))throw Error('Такая подача недоступна');return {drink:d,drinkId:id,serving,key:variantKey(id,serving)};}
export function initialState(menu:Menu):State{return {logicVersion:BAR_LOGIC_VERSION,generation:1,promotionState:initialPromotion(),rouletteSettings:{base:300,every:0,step:0},rouletteEvents:[],intents:[],security:{requestsPerMinute:60,participantsPerIp:2},ipParticipants:{},renameAllowed:{},schemaVersion:2,menuVersion:menu.version,active:null,pacing:{referenceAlcoholMl:DEFAULT_PURE_ALCOHOL_ML_PER_TURN,overrides:{}},stocks:Object.fromEntries(menu.ingredients.map(i=>[i.id,{available:true,remaining:null}])),settings:{base:300,globalEvery:5,globalStep:100,drinkEvery:2,drinkStep:150},pricing:{serving:{},strength:{},drink:{},variant:{}},alcoholStrengths:Object.fromEntries(menu.ingredients.filter(i=>i.group==='Алкоголь').map(i=>[i.id,i.abv??ABV[i.name]??null])),queue:[],donationQueue:[],donationActive:null,history:[],donations:[],votes:{},profiles:{},voteTimes:{},spins:{},round:1,voting:true,paused:false,processed:[]};}
export function normalizeState(original:State,menu:Menu):State{
 const base=initialState(menu),s={...base,...structuredClone(original)};s.schemaVersion=2;s.logicVersion=BAR_LOGIC_VERSION;s.promotionState=s.promotionState??initialPromotion();if(s.promotionState.offer&&!menu.drinks.some(d=>d.id===s.promotionState.offer?.drinkId&&!d.archived))s.promotionState.offer=null;s.rouletteSettings={...base.rouletteSettings,...s.rouletteSettings};s.rouletteEvents=s.rouletteEvents||[];s.intents=s.intents||[];s.generation=s.generation||1;s.security={...base.security,...s.security};s.ipParticipants=s.ipParticipants||{};s.renameAllowed=s.renameAllowed||{};if(original.menuVersion!==menu.version){const preserve=(e:any)=>{if(!e.recipeSnapshot){const previous=original.menuVersion?menu.previousMenus?.[original.menuVersion]:undefined;const d=previous?.drinks.find(d=>d.id===e.drinkId)||menu.legacy?.drinks.find(d=>d.id===e.drinkId)||drinkById(menu,e.drinkId);const type=e.serving||defaultServing(d),target={low:140,highball:180,shot:30,goblet:100}[type as Serving],factor=d.allowedServings?1:target/d.volume;e.recipeSnapshot={...d,volume:d.allowedServings?d.volume:target,parts:d.parts.map(p=>{const unit=p.unit||menu.legacy?.ingredients.find(i=>i.id===p.id)?.unit||menu.ingredients.find(i=>i.id===p.id)?.unit;return {...p,unit,amount:unit==='мл'?Math.round(p.amount*factor*10)/10:p.amount};})};}return e;};s.history=s.history.map(preserve);s.queue=s.queue.map(preserve);s.donationQueue=s.donationQueue.map(preserve);s.donations=s.donations.map(preserve);if(s.active)s.active=preserve(s.active);if(s.donationActive)s.donationActive=preserve(s.donationActive);}s.menuVersion=menu.version;s.pacing={...base.pacing,...s.pacing,overrides:s.pacing?.overrides||{}};s.active=s.active||null;s.pricing={...base.pricing,...s.pricing};s.profiles=s.profiles||{};s.voteTimes=s.voteTimes||{};s.spins=s.spins||{};s.alcoholStrengths={...base.alcoholStrengths,...s.alcoholStrengths};
 if(s.menuCatalog){
  if(s.active?.source==='donation'){s.donationActive=s.active;s.active=null;}
  const existing=new Set(s.donationQueue.map(o=>o.id));s.donationQueue.push(...s.queue.filter(o=>o.source==='donation'&&!existing.has(o.id)));
  s.queue=s.queue.filter(o=>o.source!=='donation');
  if(!s.active&&s.queue.some(o=>o.source==='vote'))s.voting=false;
 }
 if(s.menuCatalog&&(original.logicVersion||0)<10){
  // Old quotes did not store their turn counts. Preserve the pre-floor plan at migration.
  for(const intent of s.intents)if(intent.kind==='drink'&&intent.key&&intent.turnsTotal===undefined){
   try{const [drinkId,serving]=intent.key.split('@');intent.turnsTotal=plannedTurns({...s,menuCatalog:undefined,pacing:{...s.pacing,referenceAlcoholMl:original.pacing?.referenceAlcoholMl||8}},menu,{drinkId,serving:serving as Serving,recipeSnapshot:intent.recipeSnapshot});}catch{}
  }
 }
 // Keep manual pacing and quoted/started plans; replace only the old default.
 if((original.logicVersion||0)<12&&s.pacing.referenceAlcoholMl===8)s.pacing.referenceAlcoholMl=DEFAULT_PURE_ALCOHOL_ML_PER_TURN;
 if(s.promotionState.offer&&!menu.drinks.some(d=>d.id===s.promotionState.offer?.drinkId&&supportsTurnMinimum(s,menu,d)))s.promotionState.offer=null;
 s.stocks={...original.stocks,...Object.fromEntries(menu.ingredients.map(i=>[i.id,{available:original.stocks?.[i.id]?.available!==false,remaining:null}]))};
 s.votes=Object.fromEntries(Object.entries(s.votes||{}).flatMap(([actor,key])=>{try{return [[actor,key==='random'?'random':parseVariant(menu,key).key]];}catch{return [];}}));return s;
}
export function missing(s:State,menu:Menu,id:string,_quantity=1){return drinkById(menu,id).parts.filter(p=>s.stocks[p.id]?.available===false).map(p=>catalogIngredient(menu,p.id)?.name||p.id);}
export function pureAlcohol(s:State,menu:Menu,id:string,recipe?:Recipe){const d=recipe||drinkById(menu,id);let pure=0;for(const p of d.parts){const i=catalogIngredient(menu,p.id);if(!i)return null;if(i.group!=='Алкоголь')continue;const n=s.alcoholStrengths?.[i.id];if(n===null||n===undefined)return null;pure+=p.amount*n/100;}return pure;}
export function cocktailStrength(s:State,menu:Menu,id:string,recipe?:Recipe){const pure=pureAlcohol(s,menu,id,recipe);return pure===null?null:Math.round((pure/(recipe||drinkById(menu,id)).volume*100+1e-9)*10)/10;}
const catalogTurnRules=(s:State)=>Boolean(s.menuCatalog||(s as State&{catalog?:Menu}).catalog);
function confirmedPureAlcohol(s:State,menu:Menu,d:Recipe){
 let pure=0;for(const p of d.parts){if(!(p.amount>0))continue;const i=catalogIngredient(menu,p.id);
 if(!i||i.group!=='Алкоголь'||!['мл','ml'].includes((p.unit||i.unit).toLowerCase().trim()))continue;
 const abv=s.alcoholStrengths?.[i.id];if(typeof abv==='number'&&Number.isFinite(abv)&&abv>=0&&abv<=100)pure+=p.amount*abv/100;
 }return pure;
}
export function turnMinimumOk(s:State,menu:Menu,order:{drinkId:string;serving?:Serving;recipeSnapshot?:Recipe},turns=plannedTurns(s,menu,order)){
 if(!catalogTurnRules(s))return true;
 const d=order.recipeSnapshot||drinkById(menu,order.drinkId);
 if(d.id===randomWater.id)return turns===1;
 const drinkingTurns=(order.serving||defaultServing(d))==='shot'?1:turns;
 return confirmedPureAlcohol(s,menu,d)+1e-9>=drinkingTurns*MIN_PURE_ALCOHOL_ML_PER_TURN;
}
function supportsTurnMinimum(s:State,menu:Menu,d:Recipe,serving?:Serving){
 return serving?turnMinimumOk(s,menu,{drinkId:d.id,serving,recipeSnapshot:d}):allowedServings(d).some(form=>turnMinimumOk(s,menu,{drinkId:d.id,serving:form,recipeSnapshot:d}));
}
function assertCatalogTurnMinimum(s:State,menu:Menu){
 const excluded=menu.drinks.filter(d=>!d.archived&&allowedServings(d).some(serving=>!supportsTurnMinimum(s,menu,d,serving)));
 if(excluded.length)throw Error('По выбранному числу игровых ходов не подтверждается ' + MIN_PURE_ALCOHOL_ML_PER_TURN + ' мл чистого алкоголя на ход. Проверьте рецепты и крепость основ: '+excluded.map(d=>d.name).join(', ')+'. Рецепты можно сохранить в черновике или архивировать.');
}
const turnAvailabilityError='Для выбранного числа игровых ходов не подтверждается ' + MIN_PURE_ALCOHOL_ML_PER_TURN + ' мл чистого алкоголя на ход. Проверьте рецепт и крепость основ';
export function turnLimits(s:State,menu:Menu,order:{drinkId:string;serving?:Serving;recipeSnapshot?:Recipe}){
 const d=order.recipeSnapshot||drinkById(menu,order.drinkId),form=order.serving||defaultServing(d),strength=cocktailStrength(s,menu,order.drinkId,d);
 if(d.id===randomWater.id)return {min:1,max:1};
 return {min:form==='shot'?1:form==='highball'||strength===null||strength>=MIN_ABV_FOR_TWO_TURNS?2:1,max:Number.MAX_SAFE_INTEGER};
}
export function plannedTurns(s:State,menu:Menu,order:{drinkId:string;serving?:Serving;recipeSnapshot?:Recipe;turnsTotal?:number}){
 if(Number.isSafeInteger(order.turnsTotal)&&order.turnsTotal!>=1)return order.turnsTotal!;
 const bounds=turnLimits(s,menu,order);if(bounds.max===1)return 1;
 const d=order.recipeSnapshot||drinkById(menu,order.drinkId),override=s.pacing?.overrides?.[order.drinkId];
 if(Number.isSafeInteger(override)&&override>0)return Math.max(bounds.min,override);
 if((order.serving||defaultServing(d))==='shot')return catalogTurnRules(s)&&strengthGroup(cocktailStrength(s,menu,d.id,d))==='strong'?2:1;
 const pure=pureAlcohol(s,menu,order.drinkId,d),turns=pure===null?2:Math.round(pure/(s.pacing?.referenceAlcoholMl||DEFAULT_PURE_ALCOHOL_ML_PER_TURN));
 return Math.max(bounds.min,Math.min(3,turns));
}
export function strengthGroup(n:number|null):Strength{return n===null?'unknown':n<7?'light':n<13?'medium':'strong';}
export function effectiveRule(s:State,menu:Menu,id:string,serving?:Serving):Settings{const d=drinkById(menu,id),type=serving||defaultServing(d),level=strengthGroup(cocktailStrength(s,menu,id)),p=s.pricing||{};return {...s.settings,...p.strength?.[level],...p.serving?.[type],...p.drink?.[id],...p.variant?.[variantKey(id,type)]};}
function priceSubtotal(s:State,id:string,menu?:Menu,serving?:Serving){const r=menu?effectiveRule(s,menu,id,serving):s.settings,all=s.donations.filter(x=>!x.void&&!x.roulette&&x.purchaseType!=='roulette'),own=all.filter(x=>x.drinkId===id).length;return kopecks(r.base)+(r.globalEvery?Math.floor(all.length/r.globalEvery)*kopecks(r.globalStep):0)+(r.drinkEvery?Math.floor(own/r.drinkEvery)*kopecks(r.drinkStep):0);}
export function price(s:State,id:string,menu?:Menu,serving?:Serving){return wholeRubles(priceSubtotal(s,id,menu,serving));}
export function tally(s:State,menu:Menu){const counts:Record<string,number>={};for(const value of Object.values(s.votes)){if(value==='random'){counts.random=(counts.random||0)+1;continue;}try{const v=parseVariant(menu,value);if(supportsTurnMinimum(s,menu,v.drink,v.serving)&&!missing(s,menu,v.drinkId).length)counts[v.key]=(counts[v.key]||0)+1;}catch{}}return counts;}
export function roundRandomChance(s:State,menu:Menu){const counts=tally(s,menu),total=Object.values(counts).reduce((a,b)=>a+b,0);return total?1/6+5/6*(counts.random||0)/total:1;}
export function sessionSummary(s:State,menu:Menu){const byServing:Record<string,number>={low:0,highball:0,shot:0,goblet:0},byStrength:Record<string,number>={light:0,medium:0,strong:0,unknown:0},ingredientUsage:Record<string,number>={},byDrink:Record<string,number>={};let portions=0;for(const e of s.history.filter(e=>!e.undone&&e.quantity>0)){const d=e.recipeSnapshot||drinkById(menu,e.drinkId),type=e.serving||defaultServing(d);portions+=e.quantity;byServing[type]+=e.quantity;byStrength[strengthGroup(cocktailStrength(s,menu,d.id,d))]+=e.quantity;byDrink[d.id]=(byDrink[d.id]||0)+e.quantity;for(const p of d.parts)ingredientUsage[p.id]=(ingredientUsage[p.id]||0)+e.quantity;}return {portions,byServing,byStrength,ingredientUsage,byDrink};}
export function recipeForServing(menu:Menu,id:string,serving:Serving){const d=drinkById(menu,id);parseVariant(menu,variantKey(id,serving));const factor=d.allowedServings?1:{low:140,highball:180,shot:30,goblet:100}[serving]/d.volume;return d.parts.map(p=>({...p,amount:catalogIngredient(menu,p.id)?.unit==='мл'?Math.round(p.amount*factor*10)/10:p.amount}));}
export function rarity(s:State,menu:Menu,id:string,summary=(s as any).summary||sessionSummary(s,menu)){const usage=summary.ingredientUsage||{},d=drinkById(menu,id),parts=d.parts.filter(p=>menu.ingredients.find(i=>i.id===p.id)?.group!=='Прочее');const average=parts.reduce((n,p)=>n+(usage[p.id]||0),0)/Math.max(1,parts.length);return 1/(1+(summary.byDrink?.[id]||0)+average);}
export function availableVariants(s:State,menu:Menu,filters:any={}){return menu.drinks.filter(d=>!d.archived&&supportsTurnMinimum(s,menu,d)&&!missing(s,menu,d.id).length&&(!filters.category||filters.category==='all'||d.category===filters.category)&&(!filters.strength||filters.strength==='all'||strengthGroup(cocktailStrength(s,menu,d.id))===filters.strength)).flatMap(d=>allowedServings(d).filter(type=>supportsTurnMinimum(s,menu,d,type)&&(!filters.serving||filters.serving==='all'||filters.serving===type)).map(serving=>({drinkId:d.id,serving,key:variantKey(d.id,serving)})));}
export function roulettePool(s:State,menu:Menu,filters:any={},budget=Infinity){const all=availableVariants(s,menu,filters).filter(v=>price(s,v.drinkId,menu,v.serving)<=budget);return all.map(v=>({...v,weight:rarity(s,menu,v.drinkId)/all.filter(x=>x.drinkId===v.drinkId).length}));}
export function weightedPick(pool:ReturnType<typeof roulettePool>,random?:()=>number){if(!pool.length)throw Error('Нет подходящих доступных напитков');const secure=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;let draw=(random||secure)()*pool.reduce((n,v)=>n+v.weight,0);for(const v of pool){draw-=v.weight;if(draw<0)return v;}return pool[pool.length-1];}
export function recommendations(s:State,menu:Menu,limit=4){const summary=(s as any).summary||sessionSummary(s,menu),stamp=JSON.stringify(summary.ingredientUsage)+JSON.stringify(summary.byDrink)+JSON.stringify(s.stocks);let seed=2166136261;for(let i=0;i<stamp.length;i++)seed=Math.imul(seed^stamp.charCodeAt(i),16777619)>>>0;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};return menu.drinks.filter(d=>supportsTurnMinimum(s,menu,d)&&!missing(s,menu,d.id).length).map(d=>({d,weight:rarity(s,menu,d.id),r:random()})).sort((a,b)=>b.weight-a.weight||a.r-b.r).slice(0,limit).map(({d})=>{const forms=allowedServings(d).filter(form=>supportsTurnMinimum(s,menu,d,form));return {drinkId:d.id,serving:forms[Math.floor(random()*forms.length)]};});}
export function publicState(s:State,menu:Menu,actor:string,admin:boolean){const variants=menu.drinks.flatMap(d=>allowedServings(d).map(serving=>({key:variantKey(d.id,serving),price:price(s,d.id,menu,serving)}))),counts=tally(s,menu),choices=Object.entries(s.votes).flatMap(([id,key])=>counts[key]?[{key,nickname:s.profiles?.[id]?.nickname||'Гость',...(admin?{participantId:id,renameAllowed:!!s.renameAllowed?.[id]}:{})}]:[]);return {catalog:catalogPublic(s,menu,admin),catalogEditor:admin&&s.menuCatalog?{revision:s.menuCatalog.revision,draft:s.menuCatalog.draft,preset:undefined}:undefined,logicVersion:s.logicVersion,promotion:publicPromotion(s,menu),rouletteSettings:s.rouletteSettings,roulettePrice:roulettePrice(s),rouletteEvents:(s.rouletteEvents||[]).filter(e=>e.mode==='vote'),myIntents:(s.intents||[]).filter(i=>i.actor===actor&&i.expiresAt>Date.now()&&!i.used).map(({actor,...i})=>i),participants:admin?Object.entries(s.profiles||{}).filter(([id])=>!!s.voteTimes?.[id]).map(([id,p])=>({participantId:id,nickname:p.nickname,renameAllowed:!!s.renameAllowed?.[id]})):undefined,security:admin?s.security:undefined,canRename:!!s.renameAllowed?.[actor],schemaVersion:2,stocks:s.stocks,settings:s.settings,pricing:admin?s.pricing:undefined,alcoholStrengths:s.alcoholStrengths,menuVersion:s.menuVersion,active:admin?s.active:s.active?.source==='donation'?null:s.active,pacing:s.pacing,queue:admin?s.queue:[],donationQueue:admin?(s.donationQueue||[]):undefined,donationActive:admin?s.donationActive:undefined,history:admin?s.history:[],donations:admin?s.donations:[],round:s.round,roundNumber:sessionRoundNumber(s),voting:s.voting,paused:s.paused,tally:counts,choices,myVote:s.votes[actor]||null,myNickname:s.profiles?.[actor]?.nickname||null,nextVoteAt:(s.voteTimes?.[actor]||0)+VOTE_DELAY,lastSpin:s.spins?.[actor]?.mode==='round'?s.spins[actor]:null,prices:Object.fromEntries(menu.drinks.map(d=>[d.id,price(s,d.id,menu)])),variantPrices:Object.fromEntries(variants.map(v=>[v.key,v.price])),summary:sessionSummary(admin?s:{...s,history:s.history.filter(e=>e.source!=='donation')},menu),admin};}
const number=(n:unknown,min:number,max:number,integer=false)=>{if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error('Проверь числовые значения');return n;};
function validRule(t:any):Settings{if(!t)throw Error('Проверь настройки цены');return {base:number(t.base,0,1000000,true),globalEvery:number(t.globalEvery,0,10000,true),globalStep:number(t.globalStep,0,1000000,true),drinkEvery:number(t.drinkEvery,0,10000,true),drinkStep:number(t.drinkStep,0,1000000,true)};}
function sessionRoundNumber(s:State){return Math.max(1,s.round-(s.roundBase??1)+1);}
function finishBallot(s:State,menu:Menu,id:string,actor:string,iso:string,now:number,random?:()=>number){
 const selected=drawVote(s,menu,random),winner=rouletteVariant(menu,selected.key),wasRandom=selected.origin==='random',event=makeRouletteEvent(s,menu,id,'vote',now,selected,random);
 s.rouletteEvents.push(event);const winning:Order={id,drinkId:winner.drinkId,serving:winner.serving,source:'vote',roulette:wasRandom,spinId:event.id,recipeSnapshot:structuredClone(winner.drink),chosenBy:event.winner.voters,created:iso};
 if(s.menuCatalog)s.active={...winning,turnsTotal:event.winner.turns,turnsDone:0};else s.queue.push(winning);
 s.spins[actor]={key:winner.key,at:now,mode:'round'};s.votes={};s.ipParticipants={};s.voteTimes={};s.round++;s.voting=true;
}
export function act(original:State,menu:Menu,action:any,ctx:{actor:string;admin:boolean;id:string;now:string;random?:()=>number;ipKey?:string;paidQuote?:number;lockedRecipe?:Recipe;lockedTurns?:number;promotionRandom?:()=>number}):State{
 if(original.processed?.includes(ctx.id))return original;
 const s=normalizeState(original,menu);if(!action||typeof action.type!=='string')throw Error('Неизвестное действие');const now=Date.parse(ctx.now);if(!Number.isFinite(now))throw Error('Некорректное время');const d=ctx.lockedRecipe||(action.drinkId?drinkById(menu,action.drinkId):null);
 if(action.type==='createIntent'||action.type==='donate')ensurePromotion(s,menu,ctx.promotionRandom);
 if(action.type==='setNickname'){const nickname=String(action.nickname||'').normalize('NFKC').trim().replace(/\s+/g,' ');if(!/^[\p{L}\p{N}_. -]{2,24}$/u.test(nickname))throw Error('Ник: 2–24 буквы, цифры, пробелы, _, точка или дефис');if(s.profiles[ctx.actor]&&s.profiles[ctx.actor].nickname!==nickname&&!s.renameAllowed[ctx.actor])throw Error('Ник уже закреплён за этим браузером');if(s.profiles[ctx.actor]?.nickname!==nickname)delete s.renameAllowed[ctx.actor];s.profiles[ctx.actor]={nickname};}
 else if(action.type==='createIntent'){if(s.paused)throw Error('Приём заказов приостановлен');s.intents=s.intents.filter(i=>i.expiresAt>now);if(s.intents.length>=500||s.intents.filter(i=>i.actor===ctx.actor&&!i.used).length>=3)throw Error('Слишком много неоплаченных заявок');const kind=action.kind;if(!['drink','roulette'].includes(kind))throw Error('Неизвестный тип заказа');const v=kind==='drink'?parseVariant(menu,String(action.key)):null;if(v&&!supportsTurnMinimum(s,menu,v.drink,v.serving))throw Error(turnAvailabilityError);if(v&&missing(s,menu,v.drinkId).length)throw Error('Напиток недоступен');if(!v&&!roulettePool(s,menu).length)throw Error('Нет доступных напитков');const quote=v?quoteDrink(s,menu,v.drinkId,v.serving):null;const paymentCode=allocatePaymentCode(s.intents);s.intents.push({id:ctx.id,paymentCode,actor:ctx.actor,kind,key:v?.key,price:quote?.price??roulettePrice(s),...(quote?.promotion?{promotion:quote.promotion,basePrice:quote.basePrice}:{}),createdAt:now,expiresAt:now+600000,generation:s.generation,...(v&&s.menuCatalog?{recipeSnapshot:structuredClone(v.drink),turnsTotal:plannedTurns(s,menu,v)}:{})});}
 else if(['vote','cancelVote','spinVote'].includes(action.type)){
  if(!s.voting||s.paused)throw Error('Голосование приостановлено');if(action.round!==s.round)throw Error('Уже начался новый раунд');if(!s.profiles[ctx.actor])throw Error('Сначала введи ник');const wait=(s.voteTimes[ctx.actor]||0)+VOTE_DELAY-now;if(wait>0)throw Error('Подожди ещё '+Math.ceil(wait/1000)+' с');
  let v=action.type==='vote'&&d?parseVariant(menu,variantKey(d.id,action.serving||defaultServing(d))):null;
  if(action.type==='spinVote'){if(s.votes[ctx.actor]==='random')delete s.votes[ctx.actor];else s.votes[ctx.actor]='random';}
  if(action.type==='vote'&&!v)throw Error('Напиток не найден');
  if(action.type==='spinVote'){}else if(action.type==='cancelVote'||(action.type==='vote'&&s.votes[ctx.actor]===v?.key))delete s.votes[ctx.actor];else{if(v&&!supportsTurnMinimum(s,menu,v.drink,v.serving))throw Error(turnAvailabilityError);if(!v||missing(s,menu,v.drinkId).length)throw Error('Напиток недоступен');s.votes[ctx.actor]=v.key;}
  if(ctx.ipKey&&s.security.participantsPerIp>0&&s.votes[ctx.actor]){const group=s.ipParticipants[ctx.ipKey]?.round===s.round?s.ipParticipants[ctx.ipKey]:{round:s.round,actors:[]};if(!group.actors.includes(ctx.actor)){if(group.actors.length>=s.security.participantsPerIp)throw Error('Достигнут лимит участников с одного IP в этом раунде');group.actors.push(ctx.actor);}s.ipParticipants[ctx.ipKey]=group;}s.voteTimes[ctx.actor]=now;
 }else{
  if(!ctx.admin)throw Error('Это действие доступно ведущему');
  if(action.type==='resetSession'){if(action.confirmation!=='СБРОС')throw Error('Для очистки введи СБРОС');if(action.expectedRound!==s.round)throw Error('Раунд уже изменился — открой подтверждение заново');s.generation++;s.promotionState=initialPromotion();s.rouletteEvents=[];s.intents=[];s.history=[];s.queue=[];s.donationQueue=[];s.donationActive=null;s.active=null;s.donations=[];s.votes={};s.voteTimes={};s.ipParticipants={};s.spins={};s.renameAllowed={};s.round++;s.roundBase=s.round;s.voting=true;ensurePromotion(s,menu,ctx.promotionRandom??secureRandom);}
  else if(action.type==='rouletteSettings'){s.rouletteSettings={base:number(action.base,0,1000000,true),every:number(action.every,0,10000,true),step:number(action.step,0,1000000,true)};}
  else if(action.type==='securitySettings'){s.security={requestsPerMinute:number(action.requestsPerMinute,0,600,true),participantsPerIp:number(action.participantsPerIp,0,20,true)};}
  else if(action.type==='allowRename'){const id=String(action.participantId||'');if(!s.profiles[id])throw Error('Зритель не найден');s.renameAllowed[id]=!!action.allowed;}
  else if(action.type==='pacing'){s.pacing.referenceAlcoholMl=number(action.referenceAlcoholMl,1,30);if(s.menuCatalog)assertCatalogTurnMinimum(s,menu);}
  else if(action.type==='turnRule'){const recipe=drinkById(menu,String(action.drinkId));if(!menu.drinks.some(d=>d.id===recipe.id))throw Error('Напиток снят с карты');const bounds=turnLimits(s,menu,{drinkId:recipe.id});if(action.turns!==null&&(typeof action.turns!=='number'||!Number.isSafeInteger(action.turns)||action.turns<bounds.min||action.turns>bounds.max))throw Error('Укажи целое число ходов: от '+bounds.min);if(action.turns===null)delete s.pacing.overrides[recipe.id];else s.pacing.overrides[recipe.id]=action.turns;if(s.menuCatalog&&allowedServings(recipe).some(form=>!supportsTurnMinimum(s,menu,recipe,form)))throw Error(turnAvailabilityError); }
  else if(action.type==='startOrder'){
   if(s.paused)throw Error('Бар на паузе');
   const isDonation=s.donationQueue[0]?.id===action.orderId, lane=isDonation?s.donationQueue:s.queue;
   const pending=s.menuCatalog&&!isDonation?lane.find(o=>o.source==='vote'):undefined,order=pending||lane[0];
   if(!order||order.id!==action.orderId)throw Error('Начать можно только первый напиток этого списка');
   if(isDonation?s.donationActive:s.active)throw Error('Сначала заверши начатый напиток');
   if(!isDonation&&s.menuCatalog&&s.rouletteEvents.some(e=>e.mode==='vote'&&e.id===order.spinId&&e.revealAt>now))throw Error('Дождись результата рулетки');
   if((order.recipeSnapshot||drinkById(menu,order.drinkId)).parts.some(p=>s.stocks[p.id]?.available===false))throw Error('Не хватает ингредиентов');
   const active={...order,recipeSnapshot:order.recipeSnapshot||structuredClone(drinkById(menu,order.drinkId)),turnsTotal:plannedTurns(s,menu,order),turnsDone:0};
   lane.splice(lane.indexOf(order),1);
   if(isDonation)s.donationActive=active;else {s.active=active;if(s.menuCatalog)s.voting=true;}
  }
  else if(action.type==='advanceTurn'){
   if(s.paused)throw Error('Бар на паузе');
   const isDonation=s.donationActive?.id===action.orderId,key=isDonation?'donationActive':'active',current=s[key];
   if(!current||current.id!==action.orderId||current.turnsDone!==action.expectedTurn)throw Error('Прогресс уже изменился — обнови страницу');
   if(s.menuCatalog&&!isDonation&&s.rouletteEvents.some(e=>e.mode==='vote'&&e.id===current.spinId&&e.revealAt>now))throw Error('Дождись результата рулетки');
   const total=current.turnsTotal!,done=current.turnsDone!;
   s.history.push({id:ctx.id,drinkId:current.drinkId,serving:current.serving,quantity:(current.serving||defaultServing(current.recipeSnapshot||drinkById(menu,current.drinkId)))==='shot'?(done===0?1:0):1/total,source:current.source,created:ctx.now,recipeSnapshot:current.recipeSnapshot,turnOrder:structuredClone(current),turnStep:done+1});current.turnsDone=done+1;
   if(current.turnsDone>=total){
    s[key]=null;
    if(s.menuCatalog&&!isDonation){
     if(s.queue.some(o=>o.source==='vote'))s.voting=false;
     else if(roulettePool(s,menu).length)finishBallot(s,menu,ctx.id+':vote',ctx.actor,ctx.now,now,ctx.random);
     else {s.voting=false;s.votes={};s.voteTimes={};s.ipParticipants={};}
    }
   }
  }
  else if(action.type==='cancelActive'){const key=s.donationActive?.id===action.orderId?'donationActive':'active';if(!s[key]||s[key]?.id!==action.orderId)throw Error('Напиток уже изменился');s[key]=null;}
  else if(action.type==='settings')s.settings=validRule(action.settings);
  else if(action.type==='priceRule'){const scope=String(action.scope),key=String(action.key);if(!['serving','strength','drink','variant'].includes(scope))throw Error('Неизвестное правило');if(scope==='serving'&&!Object.hasOwn(SERVINGS,key))throw Error('Неизвестная подача');if(scope==='strength'&&!Object.hasOwn(STRENGTHS,key))throw Error('Неизвестная крепость');if(scope==='drink')drinkById(menu,key);if(scope==='variant')parseVariant(menu,key);if(action.rule===null)delete s.pricing[scope][key];else s.pricing[scope][key]=validRule(action.rule);}
  else if(action.type==='alcoholStrength'){if(!menu.ingredients.some(i=>i.id===action.ingredientId&&i.group==='Алкоголь'))throw Error('Основа не найдена');s.alcoholStrengths[action.ingredientId]=action.value===null?null:number(action.value,0,100);if(s.menuCatalog)assertCatalogTurnMinimum(s,menu);}
  else if(action.type==='pause')s.paused=!!action.value;
  else if(action.type==='voting')s.voting=!!action.value&&(!s.menuCatalog||!s.queue.some(o=>o.source==='vote'));
  else if(action.type==='stockAvailability'||action.type==='stock'){if(!menu.ingredients.some(i=>i.id===action.ingredientId))throw Error('Ингредиент не найден');s.stocks[action.ingredientId]={available:!!action.available,remaining:null};ensurePromotion(s,menu,ctx.promotionRandom);}
  else if(action.type==='queueManualDonation'){
   if(s.paused)throw Error('Приём заказов приостановлен');
   if(s.donationQueue.length>=100)throw Error('Донатная очередь заполнена');
   const {drink,serving}=parseVariant(menu,variantKey(String(action.drinkId||''),action.serving));
   if(missing(s,menu,drink.id).length)throw Error('Не хватает ингредиентов');
   if(!supportsTurnMinimum(s,menu,drink,serving))throw Error(turnAvailabilityError);
   const donor=String(action.donor||'').trim().slice(0,60);
   s.donationQueue.push({id:ctx.id,drinkId:drink.id,serving,source:'donation',manualDonation:true,created:ctx.now,recipeSnapshot:structuredClone(drink),...(donor?{donor}:{})});
  }
  else if(['enqueue','donate','spinDonate'].includes(action.type)){
   if(s.paused)throw Error('Приём заказов приостановлен');if((s.menuCatalog&&action.type!=='enqueue'?s.donationQueue:s.queue).length>=100)throw Error('Очередь заполнена');let chosen=d,serving=action.serving|| (d?defaultServing(d):null),amount:number|undefined;
   if(action.type==='spinDonate'){amount=number(action.amount,0,100000000);const v=weightedPick(roulettePool(s,menu),ctx.random);chosen=drinkById(menu,v.drinkId);serving=v.serving;s.spins[ctx.actor]={key:v.key,at:now,mode:'donation'};}
   if(!chosen||(ctx.lockedRecipe?chosen.parts.some(p=>s.stocks[p.id]?.available===false):missing(s,menu,chosen.id).length))throw Error('Не хватает ингредиентов');if(!ctx.lockedRecipe){serving=parseVariant(menu,variantKey(chosen.id,serving)).serving;if(!supportsTurnMinimum(s,menu,chosen,serving))throw Error(turnAvailabilityError);}
   const paid=action.type!=='enqueue',order:Order={id:ctx.id,drinkId:chosen.id,serving,source:paid?'donation':'manual',created:ctx.now,recipeSnapshot:structuredClone(chosen),...(Number.isSafeInteger(ctx.lockedTurns)&&ctx.lockedTurns!>=1?{turnsTotal:ctx.lockedTurns}:{})};
   if(paid){order.amount=amount??number(action.amount,0,100000000);order.purchaseType=action.type==='spinDonate'?'roulette':'drink';if(order.amount<(ctx.paidQuote??(order.purchaseType==='roulette'?roulettePrice(s):quoteDrink(s,menu,chosen.id,serving).price)))throw Error('Цена уже изменилась: обнови сумму заказа');order.donor=String(action.donor||'Аноним').trim().slice(0,60)||'Аноним';if(action.type==='spinDonate'){order.roulette=true;const event=makeRouletteEvent(s,menu,ctx.id,'donation',now,{key:variantKey(chosen.id,serving),origin:'random'},ctx.random,order.donor,order.amount);order.spinId=event.id;s.rouletteEvents.push(event);}s.donations.push({...order});if(s.menuCatalog)s.donationQueue.push(order);else {const index=s.queue.findIndex(q=>q.source!=='donation');s.queue.splice(index<0?s.queue.length:index,0,order);}if(order.purchaseType==='drink')advancePromotion(s,menu,ctx.promotionRandom);}else s.queue.push(order);
  }else if(action.type==='closeRound'){
   if(s.paused)throw Error('Бар на паузе');
   if(s.menuCatalog&&(s.active||s.queue.some(o=>o.source==='vote')))throw Error('Раунд завершится с последним ходом напитка');
   if(s.queue.length>=100)throw Error('Очередь заполнена');
   finishBallot(s,menu,ctx.id,ctx.actor,ctx.now,now,ctx.random);
  }
  else if(action.type==='cancel'){
   const pending=s.queue.find(q=>q.id===action.orderId);
   s.queue=s.queue.filter(q=>q.id!==action.orderId);s.donationQueue=s.donationQueue.filter(q=>q.id!==action.orderId);
   if(s.menuCatalog&&pending?.source==='vote'&&!s.active&&!s.queue.some(q=>q.source==='vote'))s.voting=true;
  }
  else if(action.type==='voidDonation'){const order=s.donations.find(q=>q.id===action.orderId);if(!order||order.void)throw Error('Заказ не найден');order.void=true;s.queue=s.queue.filter(q=>q.id!==order.id);s.donationQueue=s.donationQueue.filter(q=>q.id!==order.id);}
  else if(action.type==='consume'){const order=action.orderId?s.queue.find(q=>q.id===action.orderId):null;if(action.orderId)throw Error('Используй начало напитка и учёт ходов');const selected=drinkById(menu,order?.drinkId||action.drinkId),q=number(action.quantity??1,0.05,10);if(Math.abs(q*20-Math.round(q*20))>1e-8)throw Error('Шаг порций — 0,05');if(missing(s,menu,selected.id).length)throw Error('Не хватает ингредиентов');const serving=parseVariant(menu,variantKey(selected.id,order?.serving||action.serving||defaultServing(selected))).serving;s.history.push({id:ctx.id,drinkId:selected.id,serving,quantity:q,created:ctx.now,source:order?.source||'manual',recipeSnapshot:structuredClone(selected)});if(order)s.queue=s.queue.filter(q=>q.id!==order.id);}
  else if(action.type==='undo'){const entry=s.history.find(e=>e.id===action.entryId);if(!entry||entry.undone)throw Error('Запись уже отменена');if(entry.turnOrder){const index=s.history.indexOf(entry);const paid=!!entry.turnOrder.manualDonation||!!s.menuCatalog&&entry.source==='donation',key=paid?'donationActive':'active';if(!paid&&s.menuCatalog&&s.rouletteEvents.some(e=>e.id===entry.id+':vote'))throw Error('Голосование по последнему ходу уже завершено');if((s[key]&&s[key]?.id!==entry.turnOrder.id)||s.history.slice(index+1).some(e=>!e.undone&&e.turnOrder&&((!!e.turnOrder.manualDonation||!!s.menuCatalog&&e.source==='donation')===paid)))throw Error('Сначала отмени более поздние ходы этого списка');s[key]=structuredClone(entry.turnOrder);}entry.undone=true;}
  else throw Error('Неизвестное действие');
 }
 s.rouletteEvents=s.rouletteEvents.filter(x=>x.endAt>now).concat(s.rouletteEvents.filter(x=>x.endAt<=now).slice(-10)).sort((a,b)=>a.startAt-b.startAt);s.processed=[...s.processed.slice(-999),ctx.id];return s;
}

function allocatePaymentCode(intents:PaymentIntent[]):string|undefined{
 const used=new Set(intents.map(i=>i.paymentCode));
 for(let attempt=0;attempt<8;attempt++){
  const raw=crypto.getRandomValues(new Uint32Array(1))[0];
  const code=String(10000000+(raw%90000000));
  if(!used.has(code))return code;
 }
 return undefined;
}
export type PaymentIntent={id:string;paymentCode?:string;actor:string;kind:'drink'|'roulette';key?:string;price:number;createdAt:number;expiresAt:number;generation:number;used?:boolean;promotion?:PromotionOffer;basePrice?:number;recipeSnapshot?:Recipe;turnsTotal?:number};
export type Odds={key:string;votes:number;directProbability:number;randomProbability:number;probability:number;voters:string[]};
export type Draw={key:string;origin:'votes'|'random'};
export type RouletteEvent={version:1;id:string;mode:'vote'|'donation';round:number;roundNumber?:number;createdAt:number;startAt:number;revealAt:number;endAt:number;timings:{openMs:number;loadEachMs:number;closeMs:number;spinMs:number;shotMs:number;revealMs:number;holdMs:number};randomChance:number;randomVoters:string[];candidates:Odds[];displaySlots:({key:string;name:string;color:string;serving:Serving;role:'popular'|'filler'}|null)[];winner:{key:string;origin:'votes'|'random';probability:number;directProbability:number;randomProbability:number;voters:string[];recipe:Recipe;strength:number|null;turns:number};donor?:string;amount?:number};
const secureRandom=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
export function roulettePrice(s:State){const r=s.rouletteSettings||{base:300,every:0,step:0},count=s.donations.filter(d=>!d.void&&(d.purchaseType==='roulette'||d.roulette)).length;return wholeRubles(kopecks(r.base)+(r.every?Math.floor(count/r.every)*kopecks(r.step):0));}
function rouletteVariant(menu:Menu,key:string){
 if(key===randomWaterKey)return {drink:randomWater,drinkId:randomWater.id,serving:'highball' as const,key};
 return parseVariant(menu,key);
}
function waterChance(s:State,mode:'vote'|'donation',pool:ReturnType<typeof roulettePool>){
 // Reserve this slice of the existing Random branch, never reweight it by ballots or rarity.
 return mode==='vote'&&(s.menuCatalog||(s as State&{catalog?:Menu}).catalog)&&pool.length?RANDOM_WATER_PROBABILITY:0;
}
export function rouletteOdds(s:State,menu:Menu,mode:'vote'|'donation'='vote'):Odds[]{const pool=roulettePool(s,menu),sum=pool.reduce((n,x)=>n+x.weight,0),counts=tally(s,menu),n=Object.values(counts).reduce((a,b)=>a+b,0),chance=mode==='donation'?1:roundRandomChance(s,menu),water=waterChance(s,mode,pool);const odds=pool.map(v=>{const direct=mode==='vote'&&n?5/6*(counts[v.key]||0)/n:0,random=(chance-water)*v.weight/sum;return {key:v.key,votes:mode==='vote'?counts[v.key]||0:0,directProbability:direct,randomProbability:random,probability:direct+random,voters:mode==='vote'?Object.entries(s.votes).filter(([,key])=>key===v.key).map(([id])=>s.profiles[id]?.nickname||'Гость'):[]};});if(water)odds.push({key:randomWaterKey,votes:0,directProbability:0,randomProbability:water,probability:water,voters:[]});return odds;}
export function drawVote(s:State,menu:Menu,random=secureRandom):Draw{const odds=rouletteOdds(s,menu);if(!odds.length)throw Error('Нет доступных напитков');const roll=random();if(roll<(odds.find(x=>x.key===randomWaterKey)?.randomProbability||0))return {key:randomWaterKey,origin:'random'};if(roll<roundRandomChance(s,menu))return {key:weightedPick(roulettePool(s,menu),random).key,origin:'random'};const pool=odds.filter(x=>x.directProbability>0).map(x=>({...parseVariant(menu,x.key),weight:x.directProbability}));return {key:weightedPick(pool,random).key,origin:'votes'};}
export function makeRouletteEvent(s:State,menu:Menu,id:string,mode:'vote'|'donation',now:number,draw:Draw,random=secureRandom,donor?:string,amount?:number):RouletteEvent{
 if((s.rouletteEvents||[]).filter(x=>x.mode===mode&&x.endAt>now).length>=50)throw Error('Очередь показов рулетки заполнена');
 const odds=rouletteOdds(s,menu,mode),winner=odds.find(x=>x.key===draw.key);if(!winner)throw Error('Результат недоступен');
 const popular=mode==='vote'?odds.filter(x=>x.votes>0).sort((a,b)=>b.votes-a.votes||a.key.localeCompare(b.key,undefined,{numeric:true})).slice(0,6):[];
 const keys=popular.map(x=>x.key),roles=keys.map(()=>'popular' as const);let remaining=roulettePool(s,menu).filter(x=>!keys.includes(x.key));while(keys.length<6&&remaining.length){const v=weightedPick(remaining,random);keys.push(v.key);(roles as string[]).push('filler');remaining=remaining.filter(x=>x.key!==v.key);}
 const slots:RouletteEvent['displaySlots']=keys.map((key,i)=>{const v=parseVariant(menu,key);return {key,name:v.drink.name,color:v.drink.color,serving:v.serving,role:roles[i]};});while(slots.length<6)slots.push(null);
 // Give the public 6-second snapshot poll time to announce the same start to viewers and OBS.
 const timings={openMs:850,loadEachMs:420,closeMs:650,spinMs:9000,shotMs:420,revealMs:1000,holdMs:4500},startAt=Math.max(now+7000,...(s.rouletteEvents||[]).filter(x=>x.mode===mode).map(x=>x.endAt)),revealAt=startAt+timings.openMs+timings.loadEachMs*6+timings.closeMs+timings.spinMs+timings.shotMs,v=rouletteVariant(menu,draw.key);
 return {version:1,id,mode,round:s.round,roundNumber:sessionRoundNumber(s),createdAt:now,startAt,revealAt,endAt:revealAt+timings.revealMs+timings.holdMs,timings,randomChance:mode==='donation'?1:roundRandomChance(s,menu),randomVoters:mode==='vote'?Object.entries(s.votes).filter(([,key])=>key==='random').map(([id])=>s.profiles[id]?.nickname||'Гость'):[],candidates:odds,displaySlots:slots,winner:{key:draw.key,origin:draw.origin,probability:winner.probability,directProbability:winner.directProbability,randomProbability:winner.randomProbability,voters:winner.voters,recipe:structuredClone(v.drink),strength:v.drinkId===randomWater.id?0:cocktailStrength(s,menu,v.drinkId),turns:v.drinkId===randomWater.id?1:plannedTurns(s,menu,v)},donor,amount};
}
