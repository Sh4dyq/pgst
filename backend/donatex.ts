type DonationReceipt={id:string;status:'processed'|'review'|'ignored'|'test';kind?:'drink'|'roulette';amount:number;donor:string;receivedAt:string;paidAt?:string;intentId?:string;reason?:string;orderId?:string;preview?:RouletteEvent};
export function prepareDonation(state:State,menu:Menu,data:any,now:string):{state:State;receipt:DonationReceipt}{
 const time=Date.parse(now),amount=typeof data.amountInRub==='number'?data.amountInRub:data.currency==='RUB'?data.amount:NaN;
 if(!Number.isFinite(amount)||amount<0||amount>100000000)throw Error('Invalid donation amount');
 const receipt:DonationReceipt={id:data.id,status:'review',amount:Math.round(amount*100)/100,donor:String(data.username||'Аноним').slice(0,60),receivedAt:now,paidAt:typeof data.timestamp==='string'?data.timestamp:undefined};
 const codes=[...String(data.message||'').matchAll(/\[(?:PGST:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})|бар:\s*([1-9][0-9]{7}))\]/giu)];
 const finish=(reason:string,status:DonationReceipt['status']=data.isTest===true?'test':'review')=>({state,receipt:{...receipt,status,reason}});
 if(!codes.length)return finish('Нет кода заявки',data.isTest===true?'test':'ignored');if(codes.length!==1)return finish('Несколько кодов заявки');
 const [,legacy,short]=codes[0];
 const matches=(state.intents||[]).filter(i=>short?i.paymentCode===short:i.id.toLowerCase()===legacy.toLowerCase());
 if(matches.length>1)return finish('Код совпал с несколькими заявками');
 const intent=matches[0];receipt.intentId=intent?.id??legacy?.toLowerCase();
 if(!intent||intent.generation!==state.generation)return finish('Заявка не найдена или сессия сброшена');receipt.kind=intent.kind;
 if(intent.used)return finish('Заявка уже использована');
 const paidAt=Date.parse(data.timestamp);if(!Number.isFinite(paidAt)||paidAt<intent.createdAt-30000||paidAt>intent.expiresAt||paidAt>time+60000)return finish('Заявка просрочена или время платежа некорректно');
 if(receipt.amount+1e-8<intent.price)return finish('Сумма меньше цены заявки');if(data.isTest!==false&&data.isTest!==true)return finish('Не указан тестовый статус платежа');
 try{const frozen=intent.recipeSnapshot;const action=intent.kind==='roulette'?{type:'spinDonate',amount:receipt.amount,donor:receipt.donor}:{type:'donate',...(frozen?{drinkId:frozen.id,serving:intent.key!.split('@')[1]}:parseVariant(menu,intent.key!)),amount:receipt.amount,donor:receipt.donor};
 const lockedTurns=intent.kind==='drink'&&state.menuCatalog?(intent.turnsTotal??(frozen?plannedTurns({...state,menuCatalog:undefined},menu,{drinkId:frozen.id,serving:action.serving as Serving,recipeSnapshot:frozen}):undefined)):undefined;
 const next=act(state,menu,action,{actor:'donatex',admin:true,id:'donatex:'+receipt.id,now,paidQuote:intent.price,lockedRecipe:frozen,lockedTurns});
 if(data.isTest===true){receipt.status='test';receipt.reason='Тест: очередь и счётчики не изменены';receipt.preview=next.rouletteEvents.find(e=>e.id==='donatex:'+receipt.id);return {state,receipt};}
 const found=next.intents.find(i=>i.id===intent.id);if(found)found.used=true;receipt.status='processed';receipt.orderId='donatex:'+receipt.id;return {state:next,receipt};
 }catch(error){return finish(error instanceof Error?error.message:'Требуется ручная проверка');}
}
type DonationDeps={url:string;secretKey:string;webhookSecret:string;fetch:typeof fetch;sleep?:(ms:number)=>Promise<void>;now?:()=>string};
export function createDonatexHandler(deps:DonationDeps){
 async function rpc(name:string,args:any,deadline:number){const budget=deadline-Date.now();if(budget<=0)throw Error('Webhook deadline exceeded');const headers:Record<string,string>={apikey:deps.secretKey,'Content-Type':'application/json'};if(deps.secretKey.startsWith('eyJ'))headers.Authorization='Bearer '+deps.secretKey;const r=await deps.fetch(deps.url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),signal:AbortSignal.timeout(Math.min(2000,budget))});if(!r.ok)throw Error('Database unavailable');return r.json();}
 return async(request:Request)=>{
 const deadline=Date.now()+8000;const reply=(body:any,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST')return reply({error:'POST required'},405);if(!deps.webhookSecret||!deps.secretKey)return reply({error:'Webhook not configured'},503);
 if(Number(request.headers.get('Content-Length')||0)>65536)return reply({error:'Too large'},413);
 try{const raw=await request.arrayBuffer();if(raw.byteLength>65536)return reply({error:'Too large'},413);const signature=request.headers.get('X-DonateX-Signature')||'';if(!/^[a-f0-9]{64}$/i.test(signature))return reply({error:'Invalid signature'},401);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(deps.webhookSecret),{name:'HMAC',hash:'SHA-256'},false,['verify']);const bytes=new Uint8Array(signature.match(/../g)!.map(x=>parseInt(x,16)));if(!await crypto.subtle.verify('HMAC',key,bytes,raw))return reply({error:'Invalid signature'},401);
 let event:any;try{event=JSON.parse(new TextDecoder().decode(raw));}catch{return reply({error:'Invalid JSON'},400);}
 if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.eventType!=='string')return reply({error:'Invalid event envelope'},400);
 if(request.headers.get('X-DonateX-Event')!==event.eventType)return reply({error:'Event mismatch'},400);if(event.eventType!=='DonationCreated')return reply({ignored:true});
 const data=event.data;if(!data||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(data.id||''))return reply({error:'Invalid donation ID'},400);data.id=data.id.toLowerCase();const now=(deps.now||(()=>new Date().toISOString()))();
 for(let attempt=0;attempt<5&&Date.now()<deadline;attempt++){const row=await rpc('bar_donatex_read',{p_id:data.id},deadline);if(row.receipt)return reply({duplicate:true,status:row.receipt.status});if(!row.body)return reply({error:'Bar not configured'},503);
 const current=activeCatalog(row.body,menu);let result;try{result=prepareDonation(normalizeState(row.body,current),current,data,now);}catch{return reply({error:'Invalid donation'},400);}
 const saved=await rpc('bar_donatex_commit',{p_expected:row.version,p_state:result.state,p_snapshot:viewerProjection(result.state,current),p_receipt:result.receipt,p_resolve:false},deadline);if(saved==='applied'||saved==='duplicate')return reply({status:result.receipt.status,duplicate:saved==='duplicate'});await (deps.sleep||((ms:number)=>new Promise(r=>setTimeout(r,ms))))(25+attempt*20);
 }return reply({error:'Try again'},503);
 }catch{return reply({error:'Webhook temporarily unavailable'},503);}
 };
}
