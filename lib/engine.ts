export type Stock = { remaining: number | null; available: boolean };
export type Settings = { base: number; globalEvery: number; globalStep: number; drinkEvery: number; drinkStep: number };
export type Order = { id: string; drinkId: string; source: 'vote'|'manual'|'donation'; donor?: string; amount?: number; created: string };
export type Entry = { id: string; drinkId: string; quantity: number; source: string; created: string; deductions: {id:string; amount:number}[]; undone?: boolean };
export type State = { stocks: Record<string,Stock>; settings: Settings; queue: Order[]; history: Entry[]; donations: (Order & {void?:boolean})[]; votes: Record<string,string>; round: number; voting: boolean; paused: boolean; processed: string[] };
export type Menu = { ingredients: {id:string;name:string;unit:string;group:string}[]; drinks: {id:string;name:string;category:string;profile:string;volume:number;glass:string;parts:{id:string;amount:number}[];method:string;energy:boolean;color:string}[]; categories:string[] };
export function initialState(menu:Menu):State {
  return {stocks:Object.fromEntries(menu.ingredients.map(i=>[i.id,{remaining:null,available:true}])),settings:{base:300,globalEvery:5,globalStep:100,drinkEvery:2,drinkStep:150},queue:[],history:[],donations:[],votes:{},round:1,voting:true,paused:false,processed:[]};
}
export function drinkById(menu:Menu,id:string) { const d=menu.drinks.find(x=>x.id===id); if(!d)throw Error('Напиток не найден');return d; }
export function missing(state:State,menu:Menu,id:string,quantity=1) {return drinkById(menu,id).parts.filter(p=>{const s=state.stocks[p.id];return !s?.available || (s.remaining!==null && s.remaining<p.amount*quantity);}).map(p=>menu.ingredients.find(i=>i.id===p.id)!.name);}
export function price(state:State,id:string) {
  const all=state.donations.filter(x=>!x.void), own=all.filter(x=>x.drinkId===id).length, s=state.settings;
  return s.base+(s.globalEvery?Math.floor(all.length/s.globalEvery)*s.globalStep:0)+(s.drinkEvery?Math.floor(own/s.drinkEvery)*s.drinkStep:0);
}
export function tally(s:State,menu:Menu) { const counts:Record<string,number>={};for(const id of Object.values(s.votes))if(!missing(s,menu,id).length)counts[id]=(counts[id]||0)+1;return counts; }
export function publicState(s:State,menu:Menu,actor:string,admin:boolean) { const {votes,processed,...rest}=s;return {...rest,votes:undefined,processed:undefined,history:admin?rest.history:rest.history.map(({deductions,...r})=>r),donations:admin?rest.donations:[],tally:tally(s,menu),myVote:votes[actor]||null,prices:Object.fromEntries(menu.drinks.map(d=>[d.id,price(s,d.id)])),admin}; }
const number=(n:unknown,min:number,max:number,integer=false)=>{if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error('Проверь числовые значения');return n;};
export function act(original:State,menu:Menu,action:any,ctx:{actor:string;admin:boolean;id:string;now:string}):State {
  const s:State=structuredClone(original);
  if(s.processed.includes(ctx.id))return original;
  if(!action||typeof action.type!=='string')throw Error('Неизвестное действие');
  const d=action.drinkId?drinkById(menu,action.drinkId):null;
  if(action.type==='vote') {
    if(!s.voting||s.paused)throw Error('Голосование приостановлено');
    if(action.round!==s.round)throw Error('Уже начался новый раунд');
    if(!d||missing(s,menu,d.id).length)throw Error('Напиток недоступен');
    s.votes[ctx.actor]=d.id;
  } else {
    if(!ctx.admin)throw Error('Это действие доступно ведущему');
    if(action.type==='settings') {
      const t=action.settings;s.settings={base:number(t.base,0,1000000,true),globalEvery:number(t.globalEvery,0,10000,true),globalStep:number(t.globalStep,0,1000000,true),drinkEvery:number(t.drinkEvery,0,10000,true),drinkStep:number(t.drinkStep,0,1000000,true)};
    }else if(action.type==='pause') {s.paused=!!action.value;
    }else if(action.type==='voting') {s.voting=!!action.value;
    }else if(action.type==='stockAvailability') {
      if(!s.stocks[action.ingredientId])throw Error('Ингредиент не найден');
      s.stocks[action.ingredientId].available=!!action.available;
    }else if(action.type==='stock') {
      if(!s.stocks[action.ingredientId])throw Error('Ингредиент не найден');
      const remaining=action.remaining===null?null:number(action.remaining,0,10000000);
      s.stocks[action.ingredientId]={remaining,available:!!action.available};
    }else if(action.type==='enqueue'||action.type==='donate') {
      if(!d||missing(s,menu,d.id).length)throw Error('Не хватает ингредиентов');
      if(s.paused)throw Error('Приём заказов приостановлен');
      if(s.queue.length>=100)throw Error('Очередь заполнена');
      const order:Order={id:ctx.id,drinkId:d.id,source:action.type==='donate'?'donation':'manual',created:ctx.now};
      if(action.type==='donate') {
        order.amount=number(action.amount,0,100000000,true);
        if(order.amount<price(s,d.id))throw Error('Цена уже изменилась: обнови сумму заказа');
        order.donor=String(action.donor||'Аноним').trim().slice(0,60)||'Аноним';
        s.donations.push({...order});
        const index=s.queue.findIndex(x=>x.source!=='donation');s.queue.splice(index<0?s.queue.length:index,0,order);
      }else s.queue.push(order);
    }else if(action.type==='closeRound') {
      if(s.paused)throw Error('Бар на паузе');
      const counts=tally(s,menu), ranked=menu.drinks.filter(x=>counts[x.id]).sort((a,b)=>counts[b.id]-counts[a.id]||Number(a.id)-Number(b.id));
      if(!ranked.length)throw Error('Нет голосов за доступные напитки');
      if(s.queue.length>=100)throw Error('Очередь заполнена');
      s.queue.push({id:ctx.id,drinkId:ranked[0].id,source:'vote',created:ctx.now});s.votes={};s.round++;s.voting=true;
    }else if(action.type==='cancel') {
      s.queue=s.queue.filter(q=>q.id!==action.orderId);
    }else if(action.type==='voidDonation') {
      const order=s.donations.find(x=>x.id===action.orderId);if(!order||order.void)throw Error('Заказ не найден');
      order.void=true;s.queue=s.queue.filter(q=>q.id!==order.id);
    }else if(action.type==='consume') {
      const order=action.orderId?s.queue.find(q=>q.id===action.orderId):null;
      if(action.orderId&&!order)throw Error('Заказ уже обработан');
      const selected=drinkById(menu,order?.drinkId||action.drinkId), q=number(action.quantity??1,0.05,10);
      if(Math.abs(q*20-Math.round(q*20))>1e-8)throw Error('Количество порций должно быть кратно 0,05');
      if(missing(s,menu,selected.id,q).length)throw Error('Не хватает ингредиентов');
      const deductions=selected.parts.filter(p=>s.stocks[p.id].remaining!==null).map(p=>({id:p.id,amount:p.amount*q}));
      for(const p of deductions)s.stocks[p.id].remaining=Math.max(0,Math.round((s.stocks[p.id].remaining!-p.amount)*100)/100);
      s.history.push({id:ctx.id,drinkId:selected.id,quantity:q,created:ctx.now,source:order?.source||'manual',deductions});
      if(order)s.queue=s.queue.filter(q=>q.id!==order.id);
    }else if(action.type==='undo') {
      const entry=s.history.find(x=>x.id===action.entryId);if(!entry||entry.undone)throw Error('Запись уже отменена');
      for(const p of entry.deductions)if(s.stocks[p.id].remaining!==null)s.stocks[p.id].remaining=Math.round((s.stocks[p.id].remaining!+p.amount)*100)/100;
      entry.undone=true;
    }else throw Error('Неизвестное действие');
  }
  s.processed=[...s.processed.slice(-999),ctx.id];return s;
}
