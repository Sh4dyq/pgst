// The hosted gateway must supply/overwrite cf-connecting-ip. Never trust a browser-supplied IP field.
export function clientIp(request:Request){const raw=(request.headers.get('cf-connecting-ip')||'').trim();if(/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)){const octets=raw.split('.').map(Number);return octets.every(n=>n<=255)?octets.join('.'):null;}if(raw.includes(':')&&/^[a-f0-9: .]+$/i.test(raw)){try{const ip=new URL('http://['+raw+']/').hostname.slice(1,-1);const mapped=/^::ffff:([a-f0-9]+):([a-f0-9]+)$/i.exec(ip);if(mapped){const a=parseInt(mapped[1],16),b=parseInt(mapped[2],16);return [a>>8,a&255,b>>8,b&255].join('.');}return ip;}catch{}}return null;}
async function privateIpKey(ip:string,secret:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ip)));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
type Dependencies={url:string;publicKey:string;secretKey:string;origins:string[];fetch:typeof fetch;sleep?:(ms:number)=>Promise<void>};
export function createBarHandler(deps:Dependencies) {
  const origins=new Set(deps.origins.map(value=>value.replace(/\/$/,'')));
  async function rpc(name:string,args:Record<string,unknown>) {
    const headers:Record<string,string>={apikey:deps.secretKey,'Content-Type':'application/json'};
    if(deps.secretKey.startsWith('eyJ'))headers.Authorization='Bearer '+deps.secretKey;
    const response=await deps.fetch(deps.url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('DATABASE_UNAVAILABLE');
    return response.json();
  }
  return async function handle(request:Request) {
    const origin=request.headers.get('Origin')||'';
    const cors:Record<string,string>={'Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Max-Age':'600','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if(origins.has(origin))cors['Access-Control-Allow-Origin']=origin;
    const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
    if(!deps.url||!deps.publicKey||!deps.secretKey||!origins.size)return reply({error:'Не завершена настройка Supabase.'},503);
    if(!origins.has(origin))return reply({error:'Адрес сайта не разрешён.'},403);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    if(!['GET','POST'].includes(request.method))return reply({error:'Метод не поддерживается.'},405);
    const authorization=request.headers.get('Authorization')||'';
    if(!/^Bearer [^\s]+$/i.test(authorization))return reply({error:'Нужен вход в сессию.'},401);
    try {
      // The JWT is verified by Supabase Auth, never decoded and trusted locally.
      const verified=await deps.fetch(deps.url+'/auth/v1/user',{headers:{apikey:deps.publicKey,Authorization:authorization},signal:AbortSignal.timeout(10000)});
      if(verified.status===401||verified.status===403)return reply({error:'Сессия истекла. Войди снова.'},401);
      if(!verified.ok)return reply({error:'Вход временно недоступен.'},503);
      const user=await verified.json();
      if(!user?.id||! /^[a-f0-9-]{36}$/i.test(user.id))return reply({error:'Сессия не подтверждена.'},401);
      let action:any=null;
      if(request.method==='POST') {
        if(!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Ожидается JSON.'},415);
        if(Number(request.headers.get('Content-Length')||0)>16000)return reply({error:'Слишком большой запрос.'},413);
        const raw=await request.text();if(raw.length>16000)return reply({error:'Слишком большой запрос.'},413);
        try {action=JSON.parse(raw);}catch{return reply({error:'Не удалось прочитать запрос.'},400);}
        if(!action||! /^[a-f0-9-]{36}$/i.test(action.requestId||''))return reply({error:'Обнови страницу.'},400);
      }
      const now=new Date().toISOString();let ipKey:string|undefined,rateChecked=false;
      for(let attempt=0;attempt<12;attempt++) {
        const row=await rpc('bar_service_read',{p_user_id:user.id});
        if(!row?.body)return reply({error:'Сначала выполни setup.sql в Supabase.'},503);
        const admin=!!row.admin&&user.is_anonymous===false;
        const snapshot=(state:State,version:number)=>({...publicState(state,menu,user.id,admin),version,serverNow:Date.now(),needsSetup:false,donatexReceipts:admin?row.donatexReceipts||[]:undefined,...(admin?{ipStatus:{available:!!clientIp(request),header:'cf-connecting-ip'}}:{})});
        if(action&&!['vote','cancelVote','spinVote','setNickname','createIntent'].includes(action.type)&&!admin)return reply({error:'Это действие доступно ведущему.'},403);
        if(!admin&&!rateChecked){const settings=row.body.security??initialState(menu).security;if(settings.requestsPerMinute>0||settings.participantsPerIp>0){const ip=clientIp(request);if(!ip)return reply({error:'Не удалось определить IP через шлюз. Сообщи ведущему.'},503);ipKey=await privateIpKey(ip,deps.secretKey);if(settings.requestsPerMinute>0){const limit=await rpc('bar_ip_request',{p_ip_key:ipKey});if(!limit.allowed){cors['Retry-After']=String(limit.retryAfter);return reply({error:'Слишком много запросов с этого IP. Повтори через '+limit.retryAfter+' с.'},429);}}}rateChecked=true;}
        if(row.body.schemaVersion!==2||row.body.menuVersion!==menu.version||!row.body.pacing||!row.body.security||row.body.logicVersion!==BAR_LOGIC_VERSION||!row.body.promotionState||promotionNeedsStart(row.body,menu)){const upgraded=ensurePromotion(normalizeState(row.body,menu),menu);const saved=await rpc('bar_service_write',{p_expected:row.version,p_state:upgraded,p_snapshot:viewerProjection(upgraded,menu)});if(saved&& !action)return reply(snapshot(upgraded,row.version+1));continue;}
        if(!action)return reply(snapshot(row.body,row.version));
        
        if(action.type==='resolveDonation'){
          const payment=await rpc('bar_donatex_read',{p_id:String(action.donationId||'')});const receipt=payment.receipt;
          if(!receipt||receipt.status!=='review')return reply({error:'Платёж уже обработан или не найден'},400);
          if(action.resolution==='ignore'){
            const saved=await rpc('bar_donatex_commit',{p_expected:row.version,p_state:row.body,p_snapshot:viewerProjection(row.body,menu),p_receipt:{...receipt,status:'ignored',reason:'Отклонено ведущим'},p_resolve:true});if(saved==='conflict')continue;return reply(await snapshot(row.body,row.version+1));
          }
          if(action.resolution!=='approve')return reply({error:'Неизвестное решение'},400);
          if(!['drink','roulette'].includes(action.kind))return reply({error:'Выбери тип заказа'},400);
          try{const purchase=action.kind==='roulette'?{type:'spinDonate',amount:receipt.amount,donor:receipt.donor}:{type:'donate',...parseVariant(menu,String(action.key)),amount:receipt.amount,donor:receipt.donor};
            const next=act(row.body,menu,purchase,{actor:user.id,admin:true,id:'donatex:'+receipt.id,now,paidQuote:receipt.amount});
            const intent=next.intents.find(i=>i.id===receipt.intentId);if(intent)intent.used=true;
            const saved=await rpc('bar_donatex_commit',{p_expected:row.version,p_state:next,p_snapshot:viewerProjection(next,menu),p_receipt:{...receipt,status:'processed',kind:action.kind,orderId:'donatex:'+receipt.id,reason:'Подтверждено ведущим вручную'},p_resolve:true});if(saved==='conflict'||saved==='duplicate')continue;return reply(await snapshot(next,row.version+1));
          }catch(error){return reply({error:error instanceof Error?error.message:'Не удалось подтвердить'},400);}
        }
        let next:State;
        try {next=act(row.body,menu,action,{actor:user.id,admin,id:action.requestId,now,ipKey});}catch(error){return reply({error:error instanceof Error?error.message:'Не удалось выполнить действие.'},400);}
        if(next===row.body)return reply(snapshot(next,row.version));
        const saved=await rpc('bar_service_write',{p_expected:row.version,p_state:next,p_snapshot:viewerProjection(next,menu)});
        if(saved)return reply(snapshot(next,row.version+1));
        const sleep=deps.sleep||((ms:number)=>new Promise(resolve=>setTimeout(resolve,ms)));
        await sleep(20+attempt*15+Math.floor(Math.random()*35));
      }
      return reply({error:'Много одновременных голосов. Попробуй ещё раз.'},409);
    }catch(error) {
      // Do not return Auth/SQL details, tokens or service credentials to the browser.
      console.error('Bar backend unavailable:',error instanceof Error?error.name:'unknown');
      return reply({error:'Связь с баром временно недоступна.'},503);
    }
  };
}
