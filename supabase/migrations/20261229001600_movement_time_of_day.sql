-- Movimento lançado hoje usa a hora atual; de outros dias, meio-dia. Assim a lista de movimentos segue a ordem real.
-- Reverter: trocar private.day_at(x) por (x + time '12:00') at time zone 'America/Sao_Paulo'.
create or replace function private.day_at(p date) returns timestamptz language sql stable set search_path = '' as $$
  select case when p = private.today() then now() else (p + time '12:00') at time zone 'America/Sao_Paulo' end $$;
revoke all on function private.day_at(date) from public;
grant execute on function private.day_at(date) to authenticated, service_role;
do $$
declare r record; n int := 0;
begin
  for r in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proname in ('purchase_receive','harvest_stock','contract_deliver','usage_links') loop
    execute regexp_replace(pg_get_functiondef(r.oid), '\(([a-z_.]+) \+ time ''12:00''\) at time zone ''America/Sao_Paulo''', 'private.day_at(\1)', 'g');
    n := n + 1;
  end loop;
  if n <> 4 or exists (select 1 from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace) and p.proname in ('purchase_receive','harvest_stock','contract_deliver','usage_links') and p.prosrc ~ '12:00') then raise exception 'Substituição incompleta'; end if;
end $$;
