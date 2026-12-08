import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function literalsClose(sql){for(let i=0;i<sql.length;){if(sql.slice(i,i+2)==='--'){const n=sql.indexOf('\n',i);i=n<0?sql.length:n+1;continue;}if(sql[i]==="'"){i++;let closed=false;while(i<sql.length){if(sql[i]==="'"){if(sql[i+1]==="'"){i+=2;continue;}i++;closed=true;break;}i++;}assert.ok(closed,'Unterminated single quote');continue;}if(sql[i]==='$'){const tag=/^\$(?:[a-zA-Z_][a-zA-Z0-9_]*)?\$/.exec(sql.slice(i));if(tag){const end=sql.indexOf(tag[0],i+tag[0].length);assert.ok(end>=0,'Unterminated dollar tag '+tag[0]);i=end+tag[0].length;continue;}}i++;}}
test('all generated SQL preserves quoted bodies and service-only payment transaction',()=>{for(const path of ['backend/schema.sql','supabase/setup.sql','supabase/upgrade-v5.sql']){const sql=read(path);literalsClose(sql);assert.match(sql,/select version into actual_version.*for update/);assert.match(sql,/revoke all on function public.bar_donatex_commit\(bigint,jsonb,jsonb,jsonb,boolean\) from public,anon,authenticated/);assert.match(sql,/grant execute on function public.bar_donatex_commit\(bigint,jsonb,jsonb,jsonb,boolean\) to service_role/);assert.ok(sql.indexOf('create table if not exists bar_private.donatex_receipts')<sql.indexOf('create or replace function public.bar_service_read'));assert.equal(sql.split('\ncommit;').length-1,1);}});

test('existing-install update only replaces the public snapshot RPC and its grants',()=>{
 const sql=read('supabase/upgrade-public-snapshot.sql');
 const definition=read('backend/schema.sql').split('create or replace function public.bar_snapshot(')[1].split('grant execute on function public.bar_snapshot(bigint) to anon,authenticated;')[0];
 assert.equal(sql.split('\nbegin;\n')[1],'create or replace function public.bar_snapshot('+definition+'grant execute on function public.bar_snapshot(bigint) to anon,authenticated;\ncommit;\n');
 assert.match(sql,/s\.snapshot - 'donations' - 'donationActive' - 'donationQueue'/);
 assert.match(sql,/'queue','\[\]'::jsonb/);
 assert.match(sql,/where e->>'mode'='vote'/);
 literalsClose(sql);
});
