-- For an existing PGST schema. Updates only the public snapshot RPC and its grants.
begin;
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
commit;
