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
create table if not exists bar_private.donatex_receipts (
 id uuid primary key,
 receipt jsonb not null,
 created_at timestamptz not null default now()
);
alter table bar_private.donatex_receipts enable row level security;
revoke all on bar_private.donatex_receipts from public,anon,authenticated;
alter table bar_private.state enable row level security;
alter table bar_private.hosts enable row level security;
revoke all on all tables in schema bar_private from public, anon, authenticated;

create or replace function public.bar_service_read(p_user_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('body',s.body,'version',s.version,
    'admin',exists(select 1 from bar_private.hosts h where h.user_id=p_user_id),
    'donatexReceipts',case when exists(select 1 from bar_private.hosts h where h.user_id=p_user_id) then coalesce((select jsonb_agg(r.receipt order by r.created_at desc) from (select receipt,created_at from bar_private.donatex_receipts order by created_at desc limit 50) r),'[]'::jsonb) else '[]'::jsonb end)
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
    else (s.snapshot - 'donations' - 'donationActive' - 'donationQueue') || jsonb_build_object(
      'queue','[]'::jsonb,
      'active',case when s.snapshot->'active'->>'source'='donation' then null else s.snapshot->'active' end,
      'rouletteEvents',coalesce((select jsonb_agg(e order by pos) from jsonb_array_elements(coalesce(s.snapshot->'rouletteEvents','[]'::jsonb)) with ordinality as x(e,pos) where e->>'mode'='vote'),'[]'::jsonb),
      'summary',case when coalesce((s.snapshot->>'logicVersion')::int,0)>=10 then s.snapshot->'summary' else '{}'::jsonb end
    ) end) || jsonb_build_object(
      'version',s.version,
      'serverNow',floor(extract(epoch from now())*1000),
      'myIntents',coalesce((select jsonb_agg(i-'actor') from jsonb_array_elements(coalesce(s.body->'intents','[]'::jsonb)) i where i->>'actor'=(select auth.uid())::text and coalesce((i->>'used')::boolean,false)=false and (i->>'expiresAt')::numeric>extract(epoch from now())*1000),'[]'::jsonb),
      'myVote',s.body->'votes'->>(select auth.uid())::text,
      'schemaVersion',coalesce((s.body->>'schemaVersion')::integer,1),
      'canRename',coalesce((s.body->'renameAllowed'->>((select auth.uid())::text))::boolean,false),
      'myNickname',s.body->'profiles'->((select auth.uid())::text)->>'nickname',
      'nextVoteAt',coalesce((s.body->'voteTimes'->>((select auth.uid())::text))::bigint,0)+5000,
      'lastSpin',case when s.body->'spins'->((select auth.uid())::text)->>'mode'='round' then s.body->'spins'->((select auth.uid())::text) else null end,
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
-- Service-only durable payment ingestion. Preserved by resetSession.
create or replace function public.bar_donatex_read(p_id text)
returns jsonb language sql security definer set search_path = '' as $payment_read$
 select jsonb_build_object('body',s.body,'version',s.version,'receipt',
 (select receipt from bar_private.donatex_receipts where id=p_id::uuid))
 from bar_private.state s where id=1;
$payment_read$;
create or replace function public.bar_donatex_commit(p_expected bigint,p_state jsonb,p_snapshot jsonb,p_receipt jsonb,p_resolve boolean default false)
returns text language plpgsql security definer set search_path = '' as $payment_commit$
declare actual_version bigint; existing jsonb; receipt_id uuid := (p_receipt->>'id')::uuid;
begin
 select version into actual_version from bar_private.state where id=1 for update;
 if actual_version is null then raise exception 'Missing bar state'; end if;
 select receipt into existing from bar_private.donatex_receipts where id=receipt_id;
 if existing is not null and (not p_resolve or existing->>'status'<>'review') then return 'duplicate'; end if;
 if p_expected is null or p_expected<>actual_version then return 'conflict'; end if;
 if p_resolve and existing is null then raise exception 'Unknown review'; end if;
 insert into bar_private.donatex_receipts(id,receipt) values(receipt_id,p_receipt)
 on conflict(id) do update set receipt=excluded.receipt;
 update bar_private.state set body=p_state,snapshot=p_snapshot,version=version+1 where id=1;
 return 'applied';
end;
$payment_commit$;
revoke all on function public.bar_donatex_read(text) from public,anon,authenticated;
revoke all on function public.bar_donatex_commit(bigint,jsonb,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.bar_donatex_read(text) to service_role;
grant execute on function public.bar_donatex_commit(bigint,jsonb,jsonb,jsonb,boolean) to service_role;
insert into bar_private.state(id,body,snapshot) values (1,'{"logicVersion":12,"generation":1,"promotionState":{"serial":0,"chanceBps":666,"offer":null},"rouletteSettings":{"base":300,"every":0,"step":0},"rouletteEvents":[],"intents":[],"security":{"requestsPerMinute":60,"participantsPerIp":2},"ipParticipants":{},"renameAllowed":{},"schemaVersion":2,"menuVersion":"catalog-0","active":null,"pacing":{"referenceAlcoholMl":5,"overrides":{}},"stocks":{},"settings":{"base":300,"globalEvery":5,"globalStep":100,"drinkEvery":2,"drinkStep":150},"pricing":{"serving":{},"strength":{},"drink":{},"variant":{}},"alcoholStrengths":{},"queue":[],"donationQueue":[],"donationActive":null,"history":[],"donations":[],"votes":{},"profiles":{},"voteTimes":{},"spins":{},"round":1,"voting":true,"paused":false,"processed":[],"menuCatalog":{"revision":0,"published":{"version":"catalog-0","categories":[],"ingredients":[],"drinks":[]},"draft":null}}'::jsonb,'{"catalog":{"version":"catalog-0","categories":[],"ingredients":[],"drinks":[],"retired":[],"retiredIngredients":[]},"logicVersion":12,"promotion":null,"rouletteSettings":{"base":300,"every":0,"step":0},"roulettePrice":300,"rouletteEvents":[],"myIntents":[],"canRename":false,"schemaVersion":2,"stocks":{},"settings":{"base":300,"globalEvery":5,"globalStep":100,"drinkEvery":2,"drinkStep":150},"alcoholStrengths":{},"menuVersion":"catalog-0","active":null,"pacing":{"referenceAlcoholMl":5,"overrides":{}},"queue":[],"history":[],"donations":[],"round":1,"roundNumber":1,"voting":true,"paused":false,"tally":{},"choices":[],"myVote":null,"myNickname":null,"nextVoteAt":5000,"lastSpin":null,"prices":{},"variantPrices":{},"summary":{"portions":0,"byServing":{"low":0,"highball":0,"shot":0,"goblet":0},"byStrength":{"light":0,"medium":0,"strong":0,"unknown":0},"ingredientUsage":{},"byDrink":{}},"admin":false}'::jsonb) on conflict (id) do nothing;
commit;
