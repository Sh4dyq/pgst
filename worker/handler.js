async function getRow(db) {
 await db.prepare('INSERT OR IGNORE INTO bar_state (id,body,version) VALUES (?,?,0)').bind('main',JSON.stringify(initialState(menu))).run();
 return db.prepare('SELECT body,version,owner FROM bar_state WHERE id=?').bind('main').first();
}
async function requestIdentity(req) {
 const user=req.headers.get('oai-authenticated-user-id'),cookie=req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('bar_visitor='))?.split('=')[1];
 const visitor=cookie&&/^[a-f0-9-]{36}$/.test(cookie)?cookie:crypto.randomUUID();
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user?'user:'+user:'guest:'+visitor));
 return {user,actor:Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''),visitor};
}
function jsonResponse(data,status=200,visitor,secure=true) {return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(visitor?{'Set-Cookie':`bar_visitor=${visitor}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure?'; Secure':''}`}:{})}});}
async function snapshot(req,db) {
 const [r,i]=await Promise.all([getRow(db),requestIdentity(req)]);
 return jsonResponse({...publicState(JSON.parse(r.body),menu,i.actor,!!r.owner&&i.user===r.owner),needsSetup:!r.owner,version:r.version},200,i.visitor,new URL(req.url).protocol==='https:');
}
async function api(req,env) {
 if(!env.DB)return jsonResponse({error:'Хранилище не подключено'},503);
 if(req.method==='GET')return snapshot(req,env.DB);
 if(req.method!=='POST')return jsonResponse({error:'Метод не поддерживается'},405);
 if(req.headers.get('origin')!==new URL(req.url).origin)return jsonResponse({error:'Недопустимый источник запроса'},403);
 if(!req.headers.get('content-type')?.startsWith('application/json'))return jsonResponse({error:'Ожидается JSON'},415);
 if(Number(req.headers.get('content-length')||0)>16000)return jsonResponse({error:'Слишком большой запрос'},413);
 let action;
 try {const raw=await req.text();if(raw.length>16000)return jsonResponse({error:'Слишком большой запрос'},413);action=JSON.parse(raw);}catch{return jsonResponse({error:'Не удалось прочитать запрос'},400);}
 if(!action||typeof action.requestId!=='string'||! /^[a-f0-9-]{36}$/.test(action.requestId))return jsonResponse({error:'Обнови страницу'},400);
 const i=await requestIdentity(req),now=new Date().toISOString();
 for(let attempt=0;attempt<8;attempt++) {
  const r=await getRow(env.DB);
  if(action.type==='claim') {
   if(!i.user)return jsonResponse({error:'Войди через ChatGPT, чтобы настроить панель'},401);
   if(r.owner&&r.owner!==i.user)return jsonResponse({error:'Панель уже закреплена за ведущим'},403);
   await env.DB.prepare('UPDATE bar_state SET owner=?,version=version+1 WHERE id=? AND owner IS NULL').bind(i.user,'main').run();
   if((await getRow(env.DB)).owner!==i.user)return jsonResponse({error:'Панель уже закреплена за ведущим'},403);
   return snapshot(req,env.DB);
  }
  if(!r.owner)return jsonResponse({error:'Ведущий ещё не настроил бар'},409);
  const admin=i.user===r.owner;
  if(action.type!=='vote'&&!admin)return jsonResponse({error:'Это действие доступно ведущему'},403);
  let next,before=JSON.parse(r.body);
  try {next=act(before,menu,action,{actor:i.actor,admin,id:action.requestId,now});}catch(e){return jsonResponse({error:e.message},400);}
  if(next===before)return snapshot(req,env.DB);
  const result=await env.DB.prepare('UPDATE bar_state SET body=?,version=version+1 WHERE id=? AND version=?').bind(JSON.stringify(next),'main',r.version).run();
  if(result.meta.changes)return snapshot(req,env.DB);
 }
 return jsonResponse({error:'Бар занят обновлением. Повтори действие.'},409);
}
export default {async fetch(req,env) {
 const path=new URL(req.url).pathname;
 try {
  if(path==='/api/bar')return await api(req,env);
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405});
  if(path==='/api/menu')return jsonResponse(menu);
  const asset=assets[path];if(!asset)return new Response('Страница не найдена',{status:404});
  return new Response(req.method==='HEAD'?null:asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"}});
 }catch(e){console.error('Bar request failed',e?.name);return jsonResponse({error:'Хранилище временно недоступно. Попробуй ещё раз.'},503);}
}};
