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
    else s.snapshot end) || jsonb_build_object(
      'version',s.version,
      'serverNow',floor(extract(epoch from now())*1000),
      'myIntents',coalesce((select jsonb_agg(i-'actor') from jsonb_array_elements(coalesce(s.body->'intents','[]'::jsonb)) i where i->>'actor'=(select auth.uid())::text and coalesce((i->>'used')::boolean,false)=false and (i->>'expiresAt')::numeric>extract(epoch from now())*1000),'[]'::jsonb),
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
insert into bar_private.state(id,body,snapshot) values (1,'{"logicVersion":5,"generation":1,"promotionState":{"serial":1,"chanceBps":666,"offer":{"id":"promotion:initial:1","drinkId":"16","kind":"ordinary","discountBps":2500}},"rouletteSettings":{"base":300,"every":0,"step":0},"rouletteEvents":[],"intents":[],"security":{"requestsPerMinute":60,"participantsPerIp":2},"ipParticipants":{},"renameAllowed":{},"schemaVersion":2,"menuVersion":"pandemonium-menu-13","active":null,"pacing":{"referenceAlcoholMl":8,"overrides":{}},"stocks":{"i1":{"available":true,"remaining":null},"i2":{"available":true,"remaining":null},"i3":{"available":true,"remaining":null},"i4":{"available":true,"remaining":null},"i5":{"available":true,"remaining":null},"i6":{"available":true,"remaining":null},"i7":{"available":true,"remaining":null},"i8":{"available":true,"remaining":null},"i9":{"available":true,"remaining":null},"i10":{"available":true,"remaining":null},"i11":{"available":true,"remaining":null},"i12":{"available":true,"remaining":null},"i13":{"available":true,"remaining":null},"i14":{"available":true,"remaining":null},"i15":{"available":true,"remaining":null},"i16":{"available":true,"remaining":null},"i17":{"available":true,"remaining":null},"i18":{"available":true,"remaining":null},"i19":{"available":true,"remaining":null},"i20":{"available":true,"remaining":null},"i21":{"available":true,"remaining":null},"i22":{"available":true,"remaining":null},"i23":{"available":true,"remaining":null},"i24":{"available":true,"remaining":null},"i25":{"available":true,"remaining":null},"i26":{"available":true,"remaining":null},"i27":{"available":true,"remaining":null},"i28":{"available":true,"remaining":null},"i29":{"available":true,"remaining":null},"i30":{"available":true,"remaining":null},"i31":{"available":true,"remaining":null},"i32":{"available":true,"remaining":null},"i33":{"available":true,"remaining":null},"i34":{"available":true,"remaining":null},"i35":{"available":true,"remaining":null},"i36":{"available":true,"remaining":null},"i37":{"available":true,"remaining":null},"i38":{"available":true,"remaining":null},"c1":{"available":true,"remaining":null},"c2":{"available":true,"remaining":null},"c3":{"available":true,"remaining":null},"c4":{"available":true,"remaining":null},"c5":{"available":true,"remaining":null}},"settings":{"base":300,"globalEvery":5,"globalStep":100,"drinkEvery":2,"drinkStep":150},"pricing":{"serving":{},"strength":{},"drink":{},"variant":{}},"alcoholStrengths":{"i1":40,"i7":18.5,"i10":40,"i12":22,"i17":40,"i18":19},"queue":[],"history":[],"donations":[],"votes":{},"profiles":{},"voteTimes":{},"spins":{},"round":1,"voting":true,"paused":false,"processed":[]}'::jsonb,'{"logicVersion":5,"promotion":{"id":"promotion:initial:1","drinkId":"16","kind":"ordinary","discountBps":2500,"prices":{"16@highball":{"price":225,"basePrice":300}}},"rouletteSettings":{"base":300,"every":0,"step":0},"roulettePrice":300,"rouletteEvents":[],"myIntents":[],"canRename":false,"schemaVersion":2,"stocks":{"i1":{"available":true,"remaining":null},"i2":{"available":true,"remaining":null},"i3":{"available":true,"remaining":null},"i4":{"available":true,"remaining":null},"i5":{"available":true,"remaining":null},"i6":{"available":true,"remaining":null},"i7":{"available":true,"remaining":null},"i8":{"available":true,"remaining":null},"i9":{"available":true,"remaining":null},"i10":{"available":true,"remaining":null},"i11":{"available":true,"remaining":null},"i12":{"available":true,"remaining":null},"i13":{"available":true,"remaining":null},"i14":{"available":true,"remaining":null},"i15":{"available":true,"remaining":null},"i16":{"available":true,"remaining":null},"i17":{"available":true,"remaining":null},"i18":{"available":true,"remaining":null},"i19":{"available":true,"remaining":null},"i20":{"available":true,"remaining":null},"i21":{"available":true,"remaining":null},"i22":{"available":true,"remaining":null},"i23":{"available":true,"remaining":null},"i24":{"available":true,"remaining":null},"i25":{"available":true,"remaining":null},"i26":{"available":true,"remaining":null},"i27":{"available":true,"remaining":null},"i28":{"available":true,"remaining":null},"i29":{"available":true,"remaining":null},"i30":{"available":true,"remaining":null},"i31":{"available":true,"remaining":null},"i32":{"available":true,"remaining":null},"i33":{"available":true,"remaining":null},"i34":{"available":true,"remaining":null},"i35":{"available":true,"remaining":null},"i36":{"available":true,"remaining":null},"i37":{"available":true,"remaining":null},"i38":{"available":true,"remaining":null},"c1":{"available":true,"remaining":null},"c2":{"available":true,"remaining":null},"c3":{"available":true,"remaining":null},"c4":{"available":true,"remaining":null},"c5":{"available":true,"remaining":null}},"settings":{"base":300,"globalEvery":5,"globalStep":100,"drinkEvery":2,"drinkStep":150},"alcoholStrengths":{"i1":40,"i7":18.5,"i10":40,"i12":22,"i17":40,"i18":19},"menuVersion":"pandemonium-menu-13","active":null,"pacing":{"referenceAlcoholMl":8,"overrides":{}},"queue":[],"history":[],"donations":[],"round":1,"voting":true,"paused":false,"tally":{},"choices":[],"myVote":null,"myNickname":null,"nextVoteAt":5000,"lastSpin":null,"prices":{"1":300,"2":300,"4":300,"7":300,"8":300,"9":300,"10":300,"11":300,"13":300,"14":300,"16":300,"17":300,"18":300,"19":300,"23":300,"25":300,"26":300,"27":300,"31":300,"32":300,"33":300,"35":300,"37":300,"38":300,"39":300,"40":300,"41":300,"42":300,"43":300,"44":300,"45":300,"46":300,"47":300,"48":300,"49":300,"50":300,"51":300,"52":300,"54":300,"55":300,"59":300,"60":300,"61":300,"62":300,"63":300,"66":300,"68":300,"70":300,"71":300,"73":300,"74":300,"75":300,"76":300,"77":300,"81":300,"82":300,"83":300,"85":300,"86":300,"87":300,"88":300,"89":300,"90":300,"91":300,"92":300,"93":300,"94":300,"95":300,"96":300,"97":300,"98":300,"99":300,"100":300,"101":300,"102":300,"104":300,"105":300,"108":300,"109":300,"110":300,"112":300,"113":300,"115":300,"116":300,"117":300,"118":300,"119":300},"variantPrices":{"1@highball":300,"2@goblet":300,"4@highball":300,"39@highball":300,"41@shot":300,"54@goblet":300,"59@low":300,"61@low":300,"115@goblet":300,"116@goblet":300,"117@shot":300,"7@highball":300,"8@highball":300,"9@low":300,"10@highball":300,"11@low":300,"68@shot":300,"102@goblet":300,"113@shot":300,"13@goblet":300,"14@low":300,"17@highball":300,"37@shot":300,"40@shot":300,"66@goblet":300,"82@shot":300,"85@low":300,"108@goblet":300,"109@shot":300,"118@shot":300,"16@highball":300,"19@highball":300,"23@low":300,"38@shot":300,"55@shot":300,"62@low":300,"63@low":300,"70@highball":300,"71@low":300,"73@low":300,"74@highball":300,"75@low":300,"76@low":300,"77@low":300,"104@highball":300,"105@low":300,"119@shot":300,"18@goblet":300,"25@low":300,"26@highball":300,"27@low":300,"60@goblet":300,"81@shot":300,"31@highball":300,"32@highball":300,"33@goblet":300,"35@highball":300,"42@shot":300,"83@shot":300,"101@highball":300,"110@low":300,"112@low":300,"86@highball":300,"87@low":300,"88@low":300,"89@shot":300,"90@low":300,"43@highball":300,"44@highball":300,"45@highball":300,"46@highball":300,"47@highball":300,"48@highball":300,"49@highball":300,"50@highball":300,"51@highball":300,"52@highball":300,"91@shot":300,"92@low":300,"93@highball":300,"94@goblet":300,"95@low":300,"96@shot":300,"97@highball":300,"98@shot":300,"99@shot":300,"100@shot":300},"summary":{"portions":0,"byServing":{"low":0,"highball":0,"shot":0,"goblet":0},"byStrength":{"light":0,"medium":0,"strong":0,"unknown":0},"ingredientUsage":{},"byDrink":{}},"admin":false}'::jsonb) on conflict (id) do nothing;
commit;
