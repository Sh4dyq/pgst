// Local, disposable PGST check. Uses real handlers without Supabase, DonateX, or production credentials.
import {readMenuPreset} from './menu-preset.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),dist=fileURLToPath(new URL('dist/',root));
const port=Number(process.env.PGST_PREVIEW_PORT||57569),base='http://127.0.0.1:'+port, local='https://pgst-preview.invalid';
const read=f=>readFile(new URL(f,root),'utf8');
const preset=await readMenuPreset();
const source='const menu='+JSON.stringify(preset)+';\n'+(await Promise.all(['lib/engine-v2.ts','backend/projection.ts','backend/bar.ts'].map(read))).join('\n');
const D=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const key='pgst-local-key',host=randomUUID(),guest=randomUUID();
let state=D.enableCatalog(D.initialState(process.env.PGST_PREVIEW_PUBLISH_PRESET==='1'?preset:D.emptyCatalog()),preset),revision=1;
if(process.env.PGST_PREVIEW_PUBLISH_PRESET==='1')state.menuCatalog={revision:1,published:D.catalogContents(preset),draft:null};
let snapshot=D.viewerProjection(state,D.activeCatalog(state,preset));
const reply=(body,status=200)=>Response.json(body,{status});
const who=auth=>auth==='Bearer local-host'?{id:host,is_anonymous:false}:auth==='Bearer local-guest'?{id:guest,is_anonymous:true}:null;
const db=async(url,options)=>{
 const u=new URL(String(url));if(u.origin!==local)throw Error('Network calls are disabled in preview');
 if(u.pathname==='/auth/v1/user'){const user=who(options.headers.Authorization);return user?reply(user):reply({},401);}
 const p=JSON.parse(options.body),path=u.pathname.split('/').at(-1);
 if(path==='bar_service_read')return reply({body:state,version:revision,admin:p.p_user_id===host,donatexReceipts:[]});
 if(path==='bar_service_write'){
  if(p.p_expected!==revision)return reply(false);
  state=structuredClone(p.p_state);snapshot=structuredClone(p.p_snapshot);revision++;return reply(true);
 }
 if(path==='bar_ip_request')return reply({allowed:true});
 return reply({},404);
};
const handler=D.createBarHandler({url:local,publicKey:'sb_publishable_preview',secretKey:key,origins:[base],fetch:db,catalogMode:true});
const config="window.PANDEMONIUM_CONFIG={supabaseUrl:'https://pgst-preview.invalid',publishableKey:'sb_publishable_preview',functionName:'bar'};const pgstFetch=window.fetch.bind(window);window.fetch=(input,init)=>pgstFetch(typeof input==='string'&&input.startsWith('https://pgst-preview.invalid/')?'/__preview'+new URL(input).pathname+new URL(input).search:input,init);";
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,base).pathname;
  if(path==='/config.js'){res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-store'});return res.end(config);}
  if(path.startsWith('/__preview/')){
   const route=path.slice(10),auth=req.headers.authorization;let result,total=0;const chunks=[];
   for await(const chunk of req){total+=chunk.length;if(total>1500000){res.writeHead(413);return res.end();}chunks.push(chunk);}
   const body=Buffer.concat(chunks).toString('utf8');
   if(route==='/auth/v1/token'||route==='/auth/v1/signup'){
    const a=route.endsWith('/token')?'local-host':'local-guest';
    result=reply({access_token:a,refresh_token:a,expires_in:3600,user:who('Bearer '+a)});
   }else if(route==='/auth/v1/logout')result=reply({});
   else if(route==='/rest/v1/rpc/bar_snapshot'){
    result=reply({...snapshot,admin:auth==='Bearer local-host',version:revision,serverNow:Date.now(),needsSetup:false});
   }else if(route==='/functions/v1/bar'){
    const headers=new Headers({'Origin':base,'Content-Type':'application/json','cf-connecting-ip':'192.0.2.1'});
    if(auth)headers.set('Authorization',auth);
    result=await handler(new Request(base+route,{method:req.method,headers,body:req.method==='POST'?body:undefined}));
   }else result=reply({error:'Preview route unavailable'},404);
   res.writeHead(result.status,Object.fromEntries(result.headers));return res.end(Buffer.from(await result.arrayBuffer()));
  }
  const rel=decodeURIComponent(path==='/'?'/index.html':path).slice(1),file=resolve(dist,rel);
  if(!file.startsWith(resolve(dist)+sep)){res.writeHead(403);return res.end();}
  const contents=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(contents);
 }catch{res.writeHead(404);res.end('Not found (run npm run build first)');}
});
server.listen(port,'127.0.0.1',()=>console.log('PGST constructor preview: '+base+' (loopback only, resets on restart)'));
