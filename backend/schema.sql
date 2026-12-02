-- Supabase SQL Editor. Initial data is appended by prepare-supabase.mjs.
-- Re-running setup preserves the session and existing hosts.
begin;
create schema if not exists bar_private;
revoke all on schema bar_private from public, anon, authenticated;
create table if not exists bar_private.state (
  id integer primary key check (id=1),
  body jsonb not null,
  snapshot jsonb not null,
  version bigint not null default 0 check (version>=0)
);
create table if not exists bar_private.hosts (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table bar_private.state enable row level security;
alter table bar_private.hosts enable row level security;
revoke all on all tables in schema bar_private from public, anon, authenticated;

create or replace function public.bar_service_read(p_user_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('body',s.body,'version',s.version,
    'admin',exists(select 1 from bar_private.hosts h where h.user_id=p_user_id))
  from bar_private.state s where s.id=1;
$$;
create or replace function public.bar_service_write(p_expected bigint,p_state jsonb,p_snapshot jsonb)
returns boolean language sql security definer set search_path = '' as $$
  with updated as (
    update bar_private.state set body=p_state,snapshot=p_snapshot,version=version+1
    where id=1 and version=p_expected returning id
  ) select exists(select 1 from updated);
$$;
revoke all on function public.bar_service_read(uuid) from public,anon,authenticated;
revoke all on function public.bar_service_write(bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.bar_service_read(uuid) to service_role;
grant execute on function public.bar_service_write(bigint,jsonb,jsonb) to service_role;

create or replace function public.bar_snapshot(p_known_version bigint default -1)
returns jsonb language sql stable security definer set search_path = '' as $$
  select (case when s.version=p_known_version then jsonb_build_object('unchanged',true)
    else s.snapshot end) || jsonb_build_object(
      'version',s.version,
      'myVote',s.body->'votes'->>(select auth.uid())::text,
      'schemaVersion',coalesce((s.body->>'schemaVersion')::integer,1),
      'canRename',coalesce((s.body->'renameAllowed'->>((select auth.uid())::text))::boolean,false),
      'myNickname',s.body->'profiles'->((select auth.uid())::text)->>'nickname',
      'nextVoteAt',coalesce((s.body->'voteTimes'->>((select auth.uid())::text))::bigint,0)+5000,
      'lastSpin',s.body->'spins'->((select auth.uid())::text),
      'admin',exists(select 1 from bar_private.hosts h where h.user_id=(select auth.uid())
        and coalesce((select auth.jwt())->>'is_anonymous','true')='false'),
      'needsSetup',false)
  from bar_private.state s where s.id=1;
$$;
revoke all on function public.bar_snapshot(bigint) from public;
grant execute on function public.bar_snapshot(bigint) to anon,authenticated;
-- IP request counters are private, short lived, and keyed by server HMAC.
create table if not exists bar_private.ip_requests (
 ip_key text not null, bucket bigint not null, requests integer not null,
 primary key(ip_key,bucket)
);
alter table bar_private.ip_requests enable row level security;
revoke all on bar_private.ip_requests from public,anon,authenticated;
create or replace function public.bar_ip_request(p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $ip_limit$
declare
 current_bucket bigint := floor(extract(epoch from clock_timestamp())/60);
 max_requests integer;
 used integer;
begin
 if p_ip_key is null or p_ip_key !~ '^[a-f0-9]{64}$' then
  raise exception 'Invalid IP key';
 end if;
 select coalesce((body->'security'->>'requestsPerMinute')::integer,60)
 into max_requests from bar_private.state where id=1;
 if max_requests=0 then
  return jsonb_build_object('allowed',true,'retryAfter',0);
 end if;
 delete from bar_private.ip_requests where bucket<current_bucket-1;
 insert into bar_private.ip_requests as r(ip_key,bucket,requests)
 values(p_ip_key,current_bucket,1)
 on conflict(ip_key,bucket) do update
 set requests=least(r.requests+1,max_requests+1)
 returning requests into used;
 return jsonb_build_object(
  'allowed',used<=max_requests,
  'retryAfter',60-mod(floor(extract(epoch from clock_timestamp()))::bigint,60)
 );
end;
$ip_limit$;
revoke all on function public.bar_ip_request(text) from public,anon,authenticated;
grant execute on function public.bar_ip_request(text) to service_role;
-- INITIAL_DATA
commit;
