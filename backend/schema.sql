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
-- INITIAL_DATA
commit;
