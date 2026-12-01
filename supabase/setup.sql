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
      'admin',exists(select 1 from bar_private.hosts h where h.user_id=(select auth.uid())
        and coalesce((select auth.jwt())->>'is_anonymous','true')='false'),
      'needsSetup',false)
  from bar_private.state s where s.id=1;
$$;
revoke all on function public.bar_snapshot(bigint) from public;
grant execute on function public.bar_snapshot(bigint) to anon,authenticated;
insert into bar_private.state(id,body,snapshot) values (1,'{"stocks":{"i1":{"remaining":null,"available":true},"i2":{"remaining":null,"available":true},"i3":{"remaining":null,"available":true},"i4":{"remaining":null,"available":true},"i5":{"remaining":null,"available":true},"i6":{"remaining":null,"available":true},"i7":{"remaining":null,"available":true},"i8":{"remaining":null,"available":true},"i9":{"remaining":null,"available":true},"i10":{"remaining":null,"available":true},"i11":{"remaining":null,"available":true},"i12":{"remaining":null,"available":true},"i13":{"remaining":null,"available":true},"i14":{"remaining":null,"available":true},"i15":{"remaining":null,"available":true},"i16":{"remaining":null,"available":true},"i17":{"remaining":null,"available":true},"i18":{"remaining":null,"available":true},"i19":{"remaining":null,"available":true},"i20":{"remaining":null,"available":true},"i21":{"remaining":null,"available":true},"i22":{"remaining":null,"available":true},"i23":{"remaining":null,"available":true},"i24":{"remaining":null,"available":true},"i25":{"remaining":null,"available":true},"i26":{"remaining":null,"available":true},"i27":{"remaining":null,"available":true},"i28":{"remaining":null,"available":true},"i29":{"remaining":null,"available":true},"i30":{"remaining":null,"available":true},"i31":{"remaining":null,"available":true},"i32":{"remaining":null,"available":true},"i33":{"remaining":null,"available":true},"i34":{"remaining":null,"available":true},"i35":{"remaining":null,"available":true}},"settings":{"base":300,"globalEvery":5,"globalStep":100,"drinkEvery":2,"drinkStep":150},"queue":[],"history":[],"donations":[],"votes":{},"round":1,"voting":true,"paused":false,"processed":[]}'::jsonb,'{"stocks":{"i1":{"remaining":null,"available":true},"i2":{"remaining":null,"available":true},"i3":{"remaining":null,"available":true},"i4":{"remaining":null,"available":true},"i5":{"remaining":null,"available":true},"i6":{"remaining":null,"available":true},"i7":{"remaining":null,"available":true},"i8":{"remaining":null,"available":true},"i9":{"remaining":null,"available":true},"i10":{"remaining":null,"available":true},"i11":{"remaining":null,"available":true},"i12":{"remaining":null,"available":true},"i13":{"remaining":null,"available":true},"i14":{"remaining":null,"available":true},"i15":{"remaining":null,"available":true},"i16":{"remaining":null,"available":true},"i17":{"remaining":null,"available":true},"i18":{"remaining":null,"available":true},"i19":{"remaining":null,"available":true},"i20":{"remaining":null,"available":true},"i21":{"remaining":null,"available":true},"i22":{"remaining":null,"available":true},"i23":{"remaining":null,"available":true},"i24":{"remaining":null,"available":true},"i25":{"remaining":null,"available":true},"i26":{"remaining":null,"available":true},"i27":{"remaining":null,"available":true},"i28":{"remaining":null,"available":true},"i29":{"remaining":null,"available":true},"i30":{"remaining":null,"available":true},"i31":{"remaining":null,"available":true},"i32":{"remaining":null,"available":true},"i33":{"remaining":null,"available":true},"i34":{"remaining":null,"available":true},"i35":{"remaining":null,"available":true}},"settings":{"base":300,"globalEvery":5,"globalStep":100,"drinkEvery":2,"drinkStep":150},"queue":[],"history":[],"donations":[],"round":1,"voting":true,"paused":false,"tally":{},"myVote":null,"prices":{"1":300,"2":300,"3":300,"4":300,"5":300,"6":300,"7":300,"8":300,"9":300,"10":300,"11":300,"12":300,"13":300,"14":300,"15":300,"16":300,"17":300,"18":300,"19":300,"20":300,"21":300,"22":300,"23":300,"24":300,"25":300,"26":300,"27":300,"28":300,"29":300,"30":300,"31":300,"32":300,"33":300,"34":300,"35":300,"36":300,"37":300,"38":300,"39":300,"40":300,"41":300,"42":300,"43":300,"44":300,"45":300,"46":300,"47":300,"48":300,"49":300,"50":300,"51":300,"52":300},"admin":false,"summary":{"portions":0,"volume":0}}'::jsonb) on conflict (id) do nothing;
commit;
