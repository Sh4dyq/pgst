export type Serving='low'|'highball'|'shot'|'goblet';
export type Strength='light'|'medium'|'strong'|'unknown';
export type Settings={base:number;globalEvery:number;globalStep:number;drinkEvery:number;drinkStep:number};
export type Stock={available:boolean;remaining:null};
export type Recipe={id:string;name:string;category:string;profile:string;volume:number;glass:string;parts:{id:string;amount:number;unit?:string}[];method:string;energy:boolean;color:string;preferredServing?:Serving;allowedServings?:Serving[]};
export type Menu={ingredients:{id:string;name:string;unit:string;group:string}[];drinks:Recipe[];retired?:Recipe[];legacy?:{ingredients:Menu['ingredients'];drinks:Recipe[]};previousMenus?:Record<string,{ingredients:Menu['ingredients'];drinks:Recipe[]}>;version?:string;categories:string[]};
export type Order={purchaseType?:'drink'|'roulette';spinId?:string;id:string;drinkId:string;serving?:Serving;source:'vote'|'manual'|'donation';donor?:string;amount?:number;chosenBy?:string[];roulette?:boolean;created:string;recipeSnapshot?:Recipe;turnsTotal?:number;turnsDone?:number};
export type Entry={id:string;drinkId:string;serving?:Serving;quantity:number;source:string;created:string;undone?:boolean;deductions?:unknown[];recipeSnapshot?:Recipe;turnOrder?:Order;turnStep?:number};
export type State={logicVersion:number;promotionState:PromotionState;generation:number;rouletteSettings:{base:number;every:number;step:number};rouletteEvents:RouletteEvent[];intents:PaymentIntent[];security:{requestsPerMinute:number;participantsPerIp:number};ipParticipants:Record<string,{round:number;actors:string[]}>;renameAllowed:Record<string,boolean>;schemaVersion:number;menuVersion?:string;active:Order|null;pacing:{referenceAlcoholMl:number;overrides:Record<string,number>};stocks:Record<string,Stock>;settings:Settings;pricing:Record<string,Record<string,Settings>>;alcoholStrengths:Record<string,number|null>;queue:Order[];history:Entry[];donations:(Order&{void?:boolean})[];votes:Record<string,string>;profiles:Record<string,{nickname:string}>;voteTimes:Record<string,number>;spins:Record<string,{key:string;at:number;mode:string}>;round:number;voting:boolean;paused:boolean;processed:string[]};
export const SERVINGS:Record<Serving,string>={low:'Низкий',highball:'Хайбол',shot:'Шот',goblet:'Бокал'};
export const STRENGTHS:Record<Strength,string>={light:'Лёгкие',medium:'Средние',strong:'Крепкие',unknown:'Не указана'};
export const VOTE_DELAY=5000;
export const BAR_LOGIC_VERSION=5;
export const PROMOTION_RULES={ordinaryBps:2500,devilishBps:6660,initialChanceBps:666,chanceStepBps:666,maxChanceBps:10000,resetChanceOnDevil:true} as const;
export type PromotionOffer={id:string;drinkId:string;kind:'ordinary'|'devilish';discountBps:number};
export type PromotionState={serial:number;chanceBps:number;offer:PromotionOffer|null};
const initialPromotion=():PromotionState=>({serial:0,chanceBps:PROMOTION_RULES.initialChanceBps,offer:null});
function promotionPool(s:State,menu:Menu){
 const summary=(s as any).summary||sessionSummary(s,menu);
 return menu.drinks.filter(d=>!missing(s,menu,d.id).length).map(d=>({id:d.id,weight:rarity(s,menu,d.id,summary)}));
}
export function promotionNeedsStart(s:State,menu:Menu){
 return !s.promotionState?.offer&&menu.drinks.some(d=>!missing(s,menu,d.id).length);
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
 return offer&&menu.drinks.some(d=>d.id===offer.drinkId)&&!missing(s,menu,offer.drinkId).length?offer:null;
}
function promotionalPrice(basePrice:number,offer:PromotionOffer|null){return offer?Math.round(Math.round(basePrice*100)*(10000-offer.discountBps)/10000)/100:basePrice;}
export function quoteDrink(s:State,menu:Menu,id:string,serving?:Serving){
 const basePrice=price(s,id,menu,serving),offer=orderablePromotion(s,menu),promotion=offer?.drinkId===id?offer:null;
 return {price:promotionalPrice(basePrice,promotion),basePrice,promotion};
}
export function publicPromotion(s:State,menu:Menu){
 const offer=orderablePromotion(s,menu);
 return offer?{...offer,prices:Object.fromEntries(allowedServings(drinkById(menu,offer.drinkId)).map(serving=>{
  const key=variantKey(offer.drinkId,serving),basePrice=price(s,offer.drinkId,menu,serving);
  return [key,{price:promotionalPrice(basePrice,offer),basePrice}];
 }))}:null;
}

const ABV:Record<string,number>={'джин сакура':40,'водка':40,'самбука':40,'амаретто':22,'вишнёвая настойка':19,'вермут бьянко':18.5};
export function drinkById(menu:Menu,id:string){const d=[...menu.drinks,...(menu.retired||[])].find(d=>d.id===id);if(!d)throw Error('Напиток не найден');return d;}
export function defaultServing(d:Menu['drinks'][number]):Serving{return d.preferredServing|| (d.volume===30?'shot':d.glass.startsWith('Низкий')?'low':'highball');}
export function allowedServings(d:Menu['drinks'][number]):Serving[]{return d.allowedServings?.length?d.allowedServings:d.volume===30?['shot']:['low','highball','goblet'];}
export function variantKey(id:string,type:Serving){return id+'@'+type;}
export function parseVariant(menu:Menu,key:string){const [id,type]=String(key).split('@');if(!menu.drinks.some(d=>d.id===id))throw Error('Напиток снят с карты');const d=drinkById(menu,id),serving=(type||defaultServing(d)) as Serving;if(!allowedServings(d).includes(serving))throw Error('Такая подача недоступна');return {drink:d,drinkId:id,serving,key:variantKey(id,serving)};}
export function initialState(menu:Menu):State{return {logicVersion:BAR_LOGIC_VERSION,generation:1,promotionState:initialPromotion(),rouletteSettings:{base:300,every:0,step:0},rouletteEvents:[],intents:[],security:{requestsPerMinute:60,participantsPerIp:2},ipParticipants:{},renameAllowed:{},schemaVersion:2,menuVersion:menu.version,active:null,pacing:{referenceAlcoholMl:8,overrides:{}},stocks:Object.fromEntries(menu.ingredients.map(i=>[i.id,{available:true,remaining:null}])),settings:{base:300,globalEvery:5,globalStep:100,drinkEvery:2,drinkStep:150},pricing:{serving:{},strength:{},drink:{},variant:{}},alcoholStrengths:Object.fromEntries(menu.ingredients.filter(i=>i.group==='Алкоголь').map(i=>[i.id,ABV[i.name]??null])),queue:[],history:[],donations:[],votes:{},profiles:{},voteTimes:{},spins:{},round:1,voting:true,paused:false,processed:[]};}
export function normalizeState(original:State,menu:Menu):State{
 const base=initialState(menu),s={...base,...structuredClone(original)};s.schemaVersion=2;s.logicVersion=BAR_LOGIC_VERSION;s.promotionState=s.promotionState??initialPromotion();if(s.promotionState.offer&&!menu.drinks.some(d=>d.id===s.promotionState.offer?.drinkId))s.promotionState.offer=null;s.rouletteSettings={...base.rouletteSettings,...s.rouletteSettings};s.rouletteEvents=s.rouletteEvents||[];s.intents=s.intents||[];s.generation=s.generation||1;s.security={...base.security,...s.security};s.ipParticipants=s.ipParticipants||{};s.renameAllowed=s.renameAllowed||{};if(original.menuVersion!==menu.version){const preserve=(e:any)=>{if(!e.recipeSnapshot){const previous=original.menuVersion?menu.previousMenus?.[original.menuVersion]:undefined;const d=previous?.drinks.find(d=>d.id===e.drinkId)||menu.legacy?.drinks.find(d=>d.id===e.drinkId)||drinkById(menu,e.drinkId);const type=e.serving||defaultServing(d),target={low:140,highball:180,shot:30,goblet:100}[type as Serving],factor=d.allowedServings?1:target/d.volume;e.recipeSnapshot={...d,volume:d.allowedServings?d.volume:target,parts:d.parts.map(p=>{const unit=p.unit||menu.legacy?.ingredients.find(i=>i.id===p.id)?.unit||menu.ingredients.find(i=>i.id===p.id)?.unit;return {...p,unit,amount:unit==='мл'?Math.round(p.amount*factor*10)/10:p.amount};})};}return e;};s.history=s.history.map(preserve);s.queue=s.queue.map(preserve);s.donations=s.donations.map(preserve);if(s.active)s.active=preserve(s.active);}s.menuVersion=menu.version;s.pacing={...base.pacing,...s.pacing,overrides:s.pacing?.overrides||{}};s.active=s.active||null;s.pricing={...base.pricing,...s.pricing};s.profiles=s.profiles||{};s.voteTimes=s.voteTimes||{};s.spins=s.spins||{};s.alcoholStrengths={...base.alcoholStrengths,...s.alcoholStrengths};
 s.stocks=Object.fromEntries(menu.ingredients.map(i=>[i.id,{available:original.stocks?.[i.id]?.available!==false,remaining:null}]));
 s.votes=Object.fromEntries(Object.entries(s.votes||{}).flatMap(([actor,key])=>{try{return [[actor,key==='random'?'random':parseVariant(menu,key).key]];}catch{return [];}}));return s;
}
export function missing(s:State,menu:Menu,id:string,_quantity=1){return drinkById(menu,id).parts.filter(p=>s.stocks[p.id]?.available===false).map(p=>menu.ingredients.find(i=>i.id===p.id)!.name);}
export function pureAlcohol(s:State,menu:Menu,id:string,recipe?:Recipe){const d=recipe||drinkById(menu,id);let pure=0;for(const p of d.parts){const i=menu.ingredients.find(i=>i.id===p.id)!;if(i.group!=='Алкоголь')continue;const n=s.alcoholStrengths?.[i.id];if(n===null||n===undefined)return null;pure+=p.amount*n/100;}return pure;}
export function cocktailStrength(s:State,menu:Menu,id:string,recipe?:Recipe){const pure=pureAlcohol(s,menu,id,recipe);return pure===null?null:Math.round((pure/(recipe||drinkById(menu,id)).volume*100+1e-9)*10)/10;}
export function turnLimits(s:State,menu:Menu,order:{drinkId:string;serving?:Serving;recipeSnapshot?:Recipe}){
 const d=order.recipeSnapshot||drinkById(menu,order.drinkId),form=order.serving||defaultServing(d);
 if(form==='shot')return {min:1,max:1};
 const strength=cocktailStrength(s,menu,order.drinkId,d);
 return {min:form==='highball'||strength===null||strength>=8?2:1,max:3};
}
export function plannedTurns(s:State,menu:Menu,order:{drinkId:string;serving?:Serving;recipeSnapshot?:Recipe}){
 const bounds=turnLimits(s,menu,order);if(bounds.max===1)return 1;
 const d=order.recipeSnapshot||drinkById(menu,order.drinkId),pure=pureAlcohol(s,menu,order.drinkId,d),override=s.pacing?.overrides?.[order.drinkId];
 const turns=Number.isFinite(override)&&override>0?override:pure===null?2:Math.round(pure/(s.pacing?.referenceAlcoholMl||8));
 return Math.max(bounds.min,Math.min(bounds.max,Math.round(turns)));
}
export function strengthGroup(n:number|null):Strength{return n===null?'unknown':n<8?'light':n<15?'medium':'strong';}
export function effectiveRule(s:State,menu:Menu,id:string,serving?:Serving):Settings{const d=drinkById(menu,id),type=serving||defaultServing(d),level=strengthGroup(cocktailStrength(s,menu,id)),p=s.pricing||{};return {...s.settings,...p.strength?.[level],...p.serving?.[type],...p.drink?.[id],...p.variant?.[variantKey(id,type)]};}
export function price(s:State,id:string,menu?:Menu,serving?:Serving){const r=menu?effectiveRule(s,menu,id,serving):s.settings,all=s.donations.filter(x=>!x.void&&!x.roulette&&x.purchaseType!=='roulette'),own=all.filter(x=>x.drinkId===id).length;return r.base+(r.globalEvery?Math.floor(all.length/r.globalEvery)*r.globalStep:0)+(r.drinkEvery?Math.floor(own/r.drinkEvery)*r.drinkStep:0);}
export function tally(s:State,menu:Menu){const counts:Record<string,number>={};for(const value of Object.values(s.votes)){if(value==='random'){counts.random=(counts.random||0)+1;continue;}try{const v=parseVariant(menu,value);if(!missing(s,menu,v.drinkId).length)counts[v.key]=(counts[v.key]||0)+1;}catch{}}return counts;}
export function roundRandomChance(s:State,menu:Menu){const counts=tally(s,menu),total=Object.values(counts).reduce((a,b)=>a+b,0);return total?1/6+5/6*(counts.random||0)/total:1;}
export function sessionSummary(s:State,menu:Menu){const byServing:Record<string,number>={low:0,highball:0,shot:0,goblet:0},byStrength:Record<string,number>={light:0,medium:0,strong:0,unknown:0},ingredientUsage:Record<string,number>={},byDrink:Record<string,number>={};let portions=0;for(const e of s.history.filter(e=>!e.undone)){const d=e.recipeSnapshot||drinkById(menu,e.drinkId),type=e.serving||defaultServing(d);portions+=e.quantity;byServing[type]+=e.quantity;byStrength[strengthGroup(cocktailStrength(s,menu,d.id,d))]+=e.quantity;byDrink[d.id]=(byDrink[d.id]||0)+e.quantity;for(const p of d.parts)ingredientUsage[p.id]=(ingredientUsage[p.id]||0)+e.quantity;}return {portions,byServing,byStrength,ingredientUsage,byDrink};}
export function recipeForServing(menu:Menu,id:string,serving:Serving){const d=drinkById(menu,id);parseVariant(menu,variantKey(id,serving));const factor=d.allowedServings?1:{low:140,highball:180,shot:30,goblet:100}[serving]/d.volume;return d.parts.map(p=>({...p,amount:menu.ingredients.find(i=>i.id===p.id)?.unit==='мл'?Math.round(p.amount*factor*10)/10:p.amount}));}
export function rarity(s:State,menu:Menu,id:string,summary=(s as any).summary||sessionSummary(s,menu)){const usage=summary.ingredientUsage||{},d=drinkById(menu,id),parts=d.parts.filter(p=>menu.ingredients.find(i=>i.id===p.id)?.group!=='Прочее');const average=parts.reduce((n,p)=>n+(usage[p.id]||0),0)/Math.max(1,parts.length);return 1/(1+(summary.byDrink?.[id]||0)+average);}
export function availableVariants(s:State,menu:Menu,filters:any={}){return menu.drinks.filter(d=>!missing(s,menu,d.id).length&&(!filters.category||filters.category==='all'||d.category===filters.category)&&(!filters.strength||filters.strength==='all'||strengthGroup(cocktailStrength(s,menu,d.id))===filters.strength)).flatMap(d=>allowedServings(d).filter(type=>!filters.serving||filters.serving==='all'||filters.serving===type).map(serving=>({drinkId:d.id,serving,key:variantKey(d.id,serving)})));}
export function roulettePool(s:State,menu:Menu,filters:any={},budget=Infinity){const all=availableVariants(s,menu,filters).filter(v=>price(s,v.drinkId,menu,v.serving)<=budget);return all.map(v=>({...v,weight:rarity(s,menu,v.drinkId)/all.filter(x=>x.drinkId===v.drinkId).length}));}
export function weightedPick(pool:ReturnType<typeof roulettePool>,random?:()=>number){if(!pool.length)throw Error('Нет подходящих доступных напитков');const secure=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;let draw=(random||secure)()*pool.reduce((n,v)=>n+v.weight,0);for(const v of pool){draw-=v.weight;if(draw<0)return v;}return pool[pool.length-1];}
export function recommendations(s:State,menu:Menu,limit=4){const summary=(s as any).summary||sessionSummary(s,menu),stamp=JSON.stringify(summary.ingredientUsage)+JSON.stringify(summary.byDrink)+JSON.stringify(s.stocks);let seed=2166136261;for(let i=0;i<stamp.length;i++)seed=Math.imul(seed^stamp.charCodeAt(i),16777619)>>>0;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};return menu.drinks.filter(d=>!missing(s,menu,d.id).length).map(d=>({d,weight:rarity(s,menu,d.id),r:random()})).sort((a,b)=>b.weight-a.weight||a.r-b.r).slice(0,limit).map(({d})=>{const forms=allowedServings(d);return {drinkId:d.id,serving:forms[Math.floor(random()*forms.length)]};});}
export function publicState(s:State,menu:Menu,actor:string,admin:boolean){const variants=menu.drinks.flatMap(d=>allowedServings(d).map(serving=>({key:variantKey(d.id,serving),price:price(s,d.id,menu,serving)}))),counts=tally(s,menu),choices=Object.entries(s.votes).flatMap(([id,key])=>counts[key]?[{key,nickname:s.profiles?.[id]?.nickname||'Гость',...(admin?{participantId:id,renameAllowed:!!s.renameAllowed?.[id]}:{})}]:[]);return {logicVersion:s.logicVersion,promotion:publicPromotion(s,menu),rouletteSettings:s.rouletteSettings,roulettePrice:roulettePrice(s),rouletteEvents:s.rouletteEvents||[],myIntents:(s.intents||[]).filter(i=>i.actor===actor&&i.expiresAt>Date.now()&&!i.used).map(({actor,...i})=>i),participants:admin?Object.entries(s.profiles||{}).filter(([id])=>!!s.voteTimes?.[id]).map(([id,p])=>({participantId:id,nickname:p.nickname,renameAllowed:!!s.renameAllowed?.[id]})):undefined,security:admin?s.security:undefined,canRename:!!s.renameAllowed?.[actor],schemaVersion:2,stocks:s.stocks,settings:s.settings,pricing:admin?s.pricing:undefined,alcoholStrengths:s.alcoholStrengths,menuVersion:s.menuVersion,active:s.active,pacing:s.pacing,queue:s.queue,history:admin?s.history:[],donations:admin?s.donations:[],round:s.round,voting:s.voting,paused:s.paused,tally:counts,choices,myVote:s.votes[actor]||null,myNickname:s.profiles?.[actor]?.nickname||null,nextVoteAt:(s.voteTimes?.[actor]||0)+VOTE_DELAY,lastSpin:s.spins?.[actor]||null,prices:Object.fromEntries(menu.drinks.map(d=>[d.id,price(s,d.id,menu)])),variantPrices:Object.fromEntries(variants.map(v=>[v.key,v.price])),summary:sessionSummary(s,menu),admin};}
const number=(n:unknown,min:number,max:number,integer=false)=>{if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error('Проверь числовые значения');return n;};
function validRule(t:any):Settings{if(!t)throw Error('Проверь настройки цены');return {base:number(t.base,0,1000000,true),globalEvery:number(t.globalEvery,0,10000,true),globalStep:number(t.globalStep,0,1000000,true),drinkEvery:number(t.drinkEvery,0,10000,true),drinkStep:number(t.drinkStep,0,1000000,true)};}
export function act(original:State,menu:Menu,action:any,ctx:{actor:string;admin:boolean;id:string;now:string;random?:()=>number;ipKey?:string;paidQuote?:number;promotionRandom?:()=>number}):State{
 if(original.processed?.includes(ctx.id))return original;
 const s=normalizeState(original,menu);if(!action||typeof action.type!=='string')throw Error('Неизвестное действие');const now=Date.parse(ctx.now);if(!Number.isFinite(now))throw Error('Некорректное время');const d=action.drinkId?drinkById(menu,action.drinkId):null;
 if(action.type==='createIntent'||action.type==='donate')ensurePromotion(s,menu,ctx.promotionRandom);
 if(action.type==='setNickname'){const nickname=String(action.nickname||'').normalize('NFKC').trim().replace(/\s+/g,' ');if(!/^[\p{L}\p{N}_. -]{2,24}$/u.test(nickname))throw Error('Ник: 2–24 буквы, цифры, пробелы, _, точка или дефис');if(s.profiles[ctx.actor]&&s.profiles[ctx.actor].nickname!==nickname&&!s.renameAllowed[ctx.actor])throw Error('Ник уже закреплён за этим браузером');if(s.profiles[ctx.actor]?.nickname!==nickname)delete s.renameAllowed[ctx.actor];s.profiles[ctx.actor]={nickname};}
 else if(action.type==='createIntent'){if(s.paused)throw Error('Приём заказов приостановлен');s.intents=s.intents.filter(i=>i.expiresAt>now);if(s.intents.length>=500||s.intents.filter(i=>i.actor===ctx.actor&&!i.used).length>=3)throw Error('Слишком много неоплаченных заявок');const kind=action.kind;if(!['drink','roulette'].includes(kind))throw Error('Неизвестный тип заказа');const v=kind==='drink'?parseVariant(menu,String(action.key)):null;if(v&&missing(s,menu,v.drinkId).length)throw Error('Напиток недоступен');if(!v&&!roulettePool(s,menu).length)throw Error('Нет доступных напитков');const quote=v?quoteDrink(s,menu,v.drinkId,v.serving):null;s.intents.push({id:ctx.id,actor:ctx.actor,kind,key:v?.key,price:quote?.price??roulettePrice(s),...(quote?.promotion?{promotion:quote.promotion,basePrice:quote.basePrice}:{}),createdAt:now,expiresAt:now+600000,generation:s.generation});}
 else if(['vote','cancelVote','spinVote'].includes(action.type)){
  if(!s.voting||s.paused)throw Error('Голосование приостановлено');if(action.round!==s.round)throw Error('Уже начался новый раунд');if(!s.profiles[ctx.actor])throw Error('Сначала введи ник');const wait=(s.voteTimes[ctx.actor]||0)+VOTE_DELAY-now;if(wait>0)throw Error('Подожди ещё '+Math.ceil(wait/1000)+' с');
  let v=action.type==='vote'&&d?parseVariant(menu,variantKey(d.id,action.serving||defaultServing(d))):null;
  if(action.type==='spinVote'){if(s.votes[ctx.actor]==='random')delete s.votes[ctx.actor];else s.votes[ctx.actor]='random';}
  if(action.type==='vote'&&!v)throw Error('Напиток не найден');
  if(action.type==='spinVote'){}else if(action.type==='cancelVote'||(action.type==='vote'&&s.votes[ctx.actor]===v?.key))delete s.votes[ctx.actor];else{if(!v||missing(s,menu,v.drinkId).length)throw Error('Напиток недоступен');s.votes[ctx.actor]=v.key;}
  if(ctx.ipKey&&s.security.participantsPerIp>0&&s.votes[ctx.actor]){const group=s.ipParticipants[ctx.ipKey]?.round===s.round?s.ipParticipants[ctx.ipKey]:{round:s.round,actors:[]};if(!group.actors.includes(ctx.actor)){if(group.actors.length>=s.security.participantsPerIp)throw Error('Достигнут лимит участников с одного IP в этом раунде');group.actors.push(ctx.actor);}s.ipParticipants[ctx.ipKey]=group;}s.voteTimes[ctx.actor]=now;
 }else{
  if(!ctx.admin)throw Error('Это действие доступно ведущему');
  if(action.type==='resetSession'){if(action.confirmation!=='СБРОС')throw Error('Для очистки введи СБРОС');if(action.expectedRound!==s.round)throw Error('Раунд уже изменился — открой подтверждение заново');s.generation++;s.promotionState=initialPromotion();s.rouletteEvents=[];s.intents=[];s.history=[];s.queue=[];s.active=null;s.donations=[];s.votes={};s.voteTimes={};s.ipParticipants={};s.spins={};s.renameAllowed={};s.round++;s.voting=true;ensurePromotion(s,menu,ctx.promotionRandom??secureRandom);}
  else if(action.type==='rouletteSettings'){s.rouletteSettings={base:number(action.base,0,1000000,true),every:number(action.every,0,10000,true),step:number(action.step,0,1000000,true)};}
  else if(action.type==='securitySettings'){s.security={requestsPerMinute:number(action.requestsPerMinute,0,600,true),participantsPerIp:number(action.participantsPerIp,0,20,true)};}
  else if(action.type==='allowRename'){const id=String(action.participantId||'');if(!s.profiles[id])throw Error('Зритель не найден');s.renameAllowed[id]=!!action.allowed;}
  else if(action.type==='pacing'){s.pacing.referenceAlcoholMl=number(action.referenceAlcoholMl,1,30);}
  else if(action.type==='turnRule'){const recipe=drinkById(menu,String(action.drinkId));if(!menu.drinks.some(d=>d.id===recipe.id))throw Error('Напиток снят с карты');const bounds=turnLimits(s,menu,{drinkId:recipe.id});if(action.turns!==null&&(typeof action.turns!=='number'||!Number.isInteger(action.turns)||action.turns<bounds.min||action.turns>bounds.max))throw Error(bounds.max===1?'Шот всегда занимает один ход':bounds.min===2?'Для этой подачи допустимы только 2–3 хода':'Допустимо от 1 до 3 ходов');if(action.turns===null)delete s.pacing.overrides[recipe.id];else s.pacing.overrides[recipe.id]=action.turns;}
  else if(action.type==='startOrder'){if(s.paused)throw Error('Бар на паузе');if(s.active)throw Error('Сначала заверши начатый напиток');const order=s.queue[0];if(!order||order.id!==action.orderId)throw Error('Начать можно только первый напиток очереди');if((order.recipeSnapshot||drinkById(menu,order.drinkId)).parts.some(p=>s.stocks[p.id]?.available===false))throw Error('Не хватает ингредиентов');s.active={...order,recipeSnapshot:order.recipeSnapshot||structuredClone(drinkById(menu,order.drinkId)),turnsTotal:plannedTurns(s,menu,order),turnsDone:0};s.queue.shift();}
  else if(action.type==='advanceTurn'){if(s.paused)throw Error('Бар на паузе');const current=s.active;if(!current||current.id!==action.orderId||current.turnsDone!==action.expectedTurn)throw Error('Прогресс уже изменился — обнови страницу');const total=current.turnsTotal!,done=current.turnsDone!;s.history.push({id:ctx.id,drinkId:current.drinkId,serving:current.serving,quantity:1/total,source:current.source,created:ctx.now,recipeSnapshot:current.recipeSnapshot,turnOrder:structuredClone(current),turnStep:done+1});current.turnsDone=done+1;if(current.turnsDone>=total)s.active=null;}
  else if(action.type==='cancelActive'){if(!s.active||s.active.id!==action.orderId)throw Error('Напиток уже изменился');s.active=null;}
  else if(action.type==='settings')s.settings=validRule(action.settings);
  else if(action.type==='priceRule'){const scope=String(action.scope),key=String(action.key);if(!['serving','strength','drink','variant'].includes(scope))throw Error('Неизвестное правило');if(scope==='serving'&&!Object.hasOwn(SERVINGS,key))throw Error('Неизвестная подача');if(scope==='strength'&&!Object.hasOwn(STRENGTHS,key))throw Error('Неизвестная крепость');if(scope==='drink')drinkById(menu,key);if(scope==='variant')parseVariant(menu,key);if(action.rule===null)delete s.pricing[scope][key];else s.pricing[scope][key]=validRule(action.rule);}
  else if(action.type==='alcoholStrength'){if(!menu.ingredients.some(i=>i.id===action.ingredientId&&i.group==='Алкоголь'))throw Error('Основа не найдена');s.alcoholStrengths[action.ingredientId]=action.value===null?null:number(action.value,0,100);}
  else if(action.type==='pause')s.paused=!!action.value;
  else if(action.type==='voting')s.voting=!!action.value;
  else if(action.type==='stockAvailability'||action.type==='stock'){if(!menu.ingredients.some(i=>i.id===action.ingredientId))throw Error('Ингредиент не найден');s.stocks[action.ingredientId]={available:!!action.available,remaining:null};ensurePromotion(s,menu,ctx.promotionRandom);}
  else if(['enqueue','donate','spinDonate'].includes(action.type)){
   if(s.paused)throw Error('Приём заказов приостановлен');if(s.queue.length>=100)throw Error('Очередь заполнена');let chosen=d,serving=action.serving|| (d?defaultServing(d):null),amount:number|undefined;
   if(action.type==='spinDonate'){amount=number(action.amount,0,100000000);const v=weightedPick(roulettePool(s,menu),ctx.random);chosen=drinkById(menu,v.drinkId);serving=v.serving;s.spins[ctx.actor]={key:v.key,at:now,mode:'donation'};}
   if(!chosen||missing(s,menu,chosen.id).length)throw Error('Не хватает ингредиентов');serving=parseVariant(menu,variantKey(chosen.id,serving)).serving;
   const paid=action.type!=='enqueue',order:Order={id:ctx.id,drinkId:chosen.id,serving,source:paid?'donation':'manual',created:ctx.now,recipeSnapshot:structuredClone(chosen)};
   if(paid){order.amount=amount??number(action.amount,0,100000000);order.purchaseType=action.type==='spinDonate'?'roulette':'drink';if(order.amount<(ctx.paidQuote??(order.purchaseType==='roulette'?roulettePrice(s):quoteDrink(s,menu,chosen.id,serving).price)))throw Error('Цена уже изменилась: обнови сумму заказа');order.donor=String(action.donor||'Аноним').trim().slice(0,60)||'Аноним';if(action.type==='spinDonate'){order.roulette=true;const event=makeRouletteEvent(s,menu,ctx.id,'donation',now,{key:variantKey(chosen.id,serving),origin:'random'},ctx.random,order.donor,order.amount);order.spinId=event.id;s.rouletteEvents.push(event);}s.donations.push({...order});const index=s.queue.findIndex(q=>q.source!=='donation');s.queue.splice(index<0?s.queue.length:index,0,order);if(order.purchaseType==='drink')advancePromotion(s,menu,ctx.promotionRandom);}else s.queue.push(order);
  }else if(action.type==='closeRound'){if(s.paused)throw Error('Бар на паузе');if(s.queue.length>=100)throw Error('Очередь заполнена');const selected=drawVote(s,menu,ctx.random),winner=parseVariant(menu,selected.key),wasRandom=selected.origin==='random',event=makeRouletteEvent(s,menu,ctx.id,'vote',now,selected,ctx.random);s.rouletteEvents.push(event);s.queue.push({id:ctx.id,drinkId:winner.drinkId,serving:winner.serving,source:'vote',roulette:wasRandom,spinId:event.id,recipeSnapshot:structuredClone(winner.drink),chosenBy:event.winner.voters,created:ctx.now});s.spins[ctx.actor]={key:winner.key,at:now,mode:'round'};s.votes={};s.ipParticipants={};s.round++;s.voting=true;}
  else if(action.type==='cancel')s.queue=s.queue.filter(q=>q.id!==action.orderId);
  else if(action.type==='voidDonation'){const order=s.donations.find(q=>q.id===action.orderId);if(!order||order.void)throw Error('Заказ не найден');order.void=true;s.queue=s.queue.filter(q=>q.id!==order.id);}
  else if(action.type==='consume'){const order=action.orderId?s.queue.find(q=>q.id===action.orderId):null;if(action.orderId)throw Error('Используй начало напитка и учёт ходов');const selected=drinkById(menu,order?.drinkId||action.drinkId),q=number(action.quantity??1,0.05,10);if(Math.abs(q*20-Math.round(q*20))>1e-8)throw Error('Шаг порций — 0,05');if(missing(s,menu,selected.id).length)throw Error('Не хватает ингредиентов');const serving=parseVariant(menu,variantKey(selected.id,order?.serving||action.serving||defaultServing(selected))).serving;s.history.push({id:ctx.id,drinkId:selected.id,serving,quantity:q,created:ctx.now,source:order?.source||'manual',recipeSnapshot:structuredClone(selected)});if(order)s.queue=s.queue.filter(q=>q.id!==order.id);}
  else if(action.type==='undo'){const entry=s.history.find(e=>e.id===action.entryId);if(!entry||entry.undone)throw Error('Запись уже отменена');if(entry.turnOrder){const index=s.history.indexOf(entry);if((s.active&&s.active.id!==entry.turnOrder.id)||s.history.slice(index+1).some(e=>!e.undone&&e.turnOrder))throw Error('Сначала отмени более поздние игровые ходы');s.active=structuredClone(entry.turnOrder);}entry.undone=true;}
  else throw Error('Неизвестное действие');
 }
 s.rouletteEvents=s.rouletteEvents.filter(x=>x.endAt>now).concat(s.rouletteEvents.filter(x=>x.endAt<=now).slice(-10)).sort((a,b)=>a.startAt-b.startAt);s.processed=[...s.processed.slice(-999),ctx.id];return s;
}

export type PaymentIntent={id:string;actor:string;kind:'drink'|'roulette';key?:string;price:number;createdAt:number;expiresAt:number;generation:number;used?:boolean;promotion?:PromotionOffer;basePrice?:number};
export type Odds={key:string;votes:number;directProbability:number;randomProbability:number;probability:number;voters:string[]};
export type Draw={key:string;origin:'votes'|'random'};
export type RouletteEvent={version:1;id:string;mode:'vote'|'donation';round:number;createdAt:number;startAt:number;revealAt:number;endAt:number;timings:{openMs:number;loadEachMs:number;closeMs:number;spinMs:number;shotMs:number;revealMs:number;holdMs:number};randomChance:number;randomVoters:string[];candidates:Odds[];displaySlots:({key:string;name:string;color:string;serving:Serving;role:'popular'|'filler'}|null)[];winner:{key:string;origin:'votes'|'random';probability:number;directProbability:number;randomProbability:number;voters:string[];recipe:Recipe;strength:number|null;turns:number};donor?:string;amount?:number};
const secureRandom=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
export function roulettePrice(s:State){const r=s.rouletteSettings||{base:300,every:0,step:0},count=s.donations.filter(d=>!d.void&&(d.purchaseType==='roulette'||d.roulette)).length;return r.base+(r.every?Math.floor(count/r.every)*r.step:0);}
export function rouletteOdds(s:State,menu:Menu,mode:'vote'|'donation'='vote'):Odds[]{const pool=roulettePool(s,menu),sum=pool.reduce((n,x)=>n+x.weight,0),counts=tally(s,menu),n=Object.values(counts).reduce((a,b)=>a+b,0),chance=mode==='donation'?1:roundRandomChance(s,menu);return pool.map(v=>{const direct=mode==='vote'&&n?5/6*(counts[v.key]||0)/n:0,random=chance*v.weight/sum;return {key:v.key,votes:mode==='vote'?counts[v.key]||0:0,directProbability:direct,randomProbability:random,probability:direct+random,voters:mode==='vote'?Object.entries(s.votes).filter(([,key])=>key===v.key).map(([id])=>s.profiles[id]?.nickname||'Гость'):[]};});}
export function drawVote(s:State,menu:Menu,random=secureRandom):Draw{const odds=rouletteOdds(s,menu);if(!odds.length)throw Error('Нет доступных напитков');if(random()<roundRandomChance(s,menu))return {key:weightedPick(roulettePool(s,menu),random).key,origin:'random'};const pool=odds.filter(x=>x.directProbability>0).map(x=>({...parseVariant(menu,x.key),weight:x.directProbability}));return {key:weightedPick(pool,random).key,origin:'votes'};}
export function makeRouletteEvent(s:State,menu:Menu,id:string,mode:'vote'|'donation',now:number,draw:Draw,random=secureRandom,donor?:string,amount?:number):RouletteEvent{
 if((s.rouletteEvents||[]).filter(x=>x.endAt>now).length>=50)throw Error('Очередь показов рулетки заполнена');
 const odds=rouletteOdds(s,menu,mode),winner=odds.find(x=>x.key===draw.key);if(!winner)throw Error('Результат недоступен');
 const popular=mode==='vote'?odds.filter(x=>x.votes>0).sort((a,b)=>b.votes-a.votes||a.key.localeCompare(b.key,undefined,{numeric:true})).slice(0,6):[];
 const keys=popular.map(x=>x.key),roles=keys.map(()=>'popular' as const);let remaining=roulettePool(s,menu).filter(x=>!keys.includes(x.key));while(keys.length<6&&remaining.length){const v=weightedPick(remaining,random);keys.push(v.key);(roles as string[]).push('filler');remaining=remaining.filter(x=>x.key!==v.key);}
 const slots:RouletteEvent['displaySlots']=keys.map((key,i)=>{const v=parseVariant(menu,key);return {key,name:v.drink.name,color:v.drink.color,serving:v.serving,role:roles[i]};});while(slots.length<6)slots.push(null);
 const timings={openMs:700,loadEachMs:220,closeMs:450,spinMs:9000,shotMs:180,revealMs:650,holdMs:4500},startAt=Math.max(now,...(s.rouletteEvents||[]).map(x=>x.endAt)),revealAt=startAt+timings.openMs+timings.loadEachMs*6+timings.closeMs+timings.spinMs+timings.shotMs,v=parseVariant(menu,draw.key);
 return {version:1,id,mode,round:s.round,createdAt:now,startAt,revealAt,endAt:revealAt+timings.revealMs+timings.holdMs,timings,randomChance:mode==='donation'?1:roundRandomChance(s,menu),randomVoters:mode==='vote'?Object.entries(s.votes).filter(([,key])=>key==='random').map(([id])=>s.profiles[id]?.nickname||'Гость'):[],candidates:odds,displaySlots:slots,winner:{key:draw.key,origin:draw.origin,probability:winner.probability,directProbability:winner.directProbability,randomProbability:winner.randomProbability,voters:winner.voters,recipe:structuredClone(v.drink),strength:cocktailStrength(s,menu,v.drinkId),turns:plannedTurns(s,menu,v)},donor,amount};
}
