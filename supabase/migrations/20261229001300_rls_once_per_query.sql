-- Mesma regra de leitura, calculada uma vez por consulta em vez de uma vez por linha.
-- Reverter: recriar os SELECT com private.has_perm(organization_id, modulo, acao) [and private.can_access_farm(organization_id, farm_id)].
create or replace function private.perm_orgs(p_module text, p_action text) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.organization_id), '{}') from public.memberships m
  where m.user_id = (select auth.uid()) and m.status = 'active' and private.has_perm(m.organization_id, p_module, p_action)
$$;
create or replace function private.my_farm_ids() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(f.id), '{}') from public.memberships m join public.farms f on f.organization_id = m.organization_id
  where m.user_id = (select auth.uid()) and m.status = 'active'
    and (m.all_farms or exists (select 1 from public.membership_farms mf where mf.membership_id = m.id and mf.farm_id = f.id))
$$;
revoke all on function private.perm_orgs(text, text), private.my_farm_ids() from public, anon;
grant execute on function private.perm_orgs(text, text), private.my_farm_ids() to authenticated, service_role;
do $$
declare p record; novo text; n int := 0;
begin
  for p in select tablename, policyname, qual from pg_policies
    where schemaname = 'public' and cmd = 'SELECT' and tablename <> 'farms'
      and qual ~ '^\(?private\.has_perm\(organization_id, ''[a-z_]+''::text, ''[a-z]+''::text\)( AND private\.can_access_farm\(organization_id, farm_id\)\))?$' loop
    novo := format('organization_id = any ((select private.perm_orgs(%L, %L))::uuid[])',
      substring(p.qual from 'has_perm\(organization_id, ''([a-z_]+)'''), substring(p.qual from '''::text, ''([a-z]+)'''));
    if p.qual ~ 'can_access_farm' then novo := novo || ' and (farm_id is null or farm_id = any ((select private.my_farm_ids())::uuid[]))'; end if;
    execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, novo);
    n := n + 1;
  end loop;
  if n < 40 then raise exception 'Esperava mais políticas: %', n; end if;
end $$;
