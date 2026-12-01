-- Replace the all-zero UUID with the ID from Authentication > Users.
do $$
declare host_id uuid := '00000000-0000-0000-0000-000000000000';
begin
  if host_id='00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'Replace host_id with the user UUID from Authentication > Users.';
  end if;
  if not exists(select 1 from auth.users where id=host_id and is_anonymous=false) then
    raise exception 'Create a permanent email/password user first. Anonymous users cannot host.';
  end if;
  insert into bar_private.hosts(user_id) values(host_id) on conflict do nothing;
end $$;
