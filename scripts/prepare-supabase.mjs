import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {pathToFileURL} from 'node:url';
const root=new URL('../',import.meta.url),read=p=>readFile(new URL(p,root),'utf8');
export async function prepareSupabase() {
 const menu=JSON.parse(await read('lib/menu.json')),engine=await read('lib/engine-v2.ts'),projection=await read('backend/projection.ts'),handler=await read('backend/bar.ts');
 const pure=`const menu=${JSON.stringify(menu)};\n${engine}\n${projection}`;
 const domain=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(pure)).toString('base64'));
 const state=domain.ensurePromotion(domain.initialState(menu),menu),snapshot=domain.viewerProjection(state,menu);
 const literal=value=>"'"+JSON.stringify(value).replace(/'/g,"''")+"'::jsonb";
 const seed=`insert into bar_private.state(id,body,snapshot) values (1,${literal(state)},${literal(snapshot)}) on conflict (id) do nothing;`;
 const sql=(await read('backend/schema.sql')).replace('-- INITIAL_DATA',()=>seed);
 const entry=`// GENERATED: npm run prepare:supabase. Paste this entire file into Edge Function bar.\n${pure}\n${handler}\nconst pickKey=(name:string,legacy:string)=>{try{return JSON.parse(Deno.env.get(name)||'{}').default||Deno.env.get(legacy)||'';}catch{return Deno.env.get(legacy)||'';}};\nDeno.serve(createBarHandler({url:(Deno.env.get('SUPABASE_URL')||'').replace(/\\/$/,''),publicKey:pickKey('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY'),secretKey:pickKey('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY'),origins:(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim()).filter(Boolean),fetch}));\n`;
 await mkdir(new URL('supabase/functions/bar/',root),{recursive:true});
 await writeFile(new URL('supabase/setup.sql',root),sql);
 await writeFile(new URL('supabase/reset-session.sql',root),'-- Run manually only after exporting any session you want to keep. Hosts are preserved.\nbegin;\n'+`update bar_private.state set body=${literal(state)},snapshot=${literal(snapshot)},version=version+1 where id=1;\ncommit;\n`);
 await writeFile(new URL('supabase/functions/bar/index.ts',root),entry);
 await mkdir(new URL('supabase/functions/donatex/',root),{recursive:true});
 const webhook=await read('backend/donatex.ts');
 await writeFile(new URL('supabase/functions/donatex/index.ts',root),pure+'\n'+webhook+'\n'+`const pick=(name:string,legacy:string)=>{try{return JSON.parse(Deno.env.get(name)||'{}').default||Deno.env.get(legacy)||'';}catch{return Deno.env.get(legacy)||'';}};Deno.serve(createDonatexHandler({url:(Deno.env.get('SUPABASE_URL')||'').replace(/\\/$/,''),secretKey:pick('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY'),webhookSecret:Deno.env.get('DONATEX_WEBHOOK_SECRET')||'',fetch}));`);
 await writeFile(new URL('supabase/upgrade-v5.sql',root),(await read('backend/schema.sql')).replace('-- INITIAL_DATA',''));
 await writeFile(new URL('web/domain.js',root),'(()=>{\n'+stripTypeScriptTypes(engine).replace(/export (?=function|const)/g,'').replace(/[ \t]+$/gm,'')+'\nwindow.BarDomain={SERVINGS,STRENGTHS,VOTE_DELAY,initialState,normalizeState,defaultServing,allowedServings,variantKey,parseVariant,missing,cocktailStrength,strengthGroup,effectiveRule,price,sessionSummary,recipeForServing,pureAlcohol,turnLimits,plannedTurns,rarity,availableVariants,roulettePool,recommendations,roundRandomChance,roulettePrice,rouletteOdds};\n})();\n');
 await writeFile(new URL('supabase/upgrade-v2.sql',root),(await read('backend/schema.sql')).replace('-- INITIAL_DATA','')); 
 await writeFile(new URL('supabase/upgrade-v3.sql',root),(await read('backend/schema.sql')).replace('-- INITIAL_DATA',''));
 await writeFile(new URL('supabase/upgrade-v4.sql',root),(await read('backend/schema.sql')).replace('-- INITIAL_DATA',''));
 console.log('Prepared Supabase setup.sql and single-file Edge Function bar.');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await prepareSupabase();
