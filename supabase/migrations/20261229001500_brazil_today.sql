-- "Hoje" passa a ser o dia no Brasil. Antes, entre 21h e meia-noite, o banco já usava a data do dia seguinte
-- (recebimentos com data de amanhã e contas do dia marcadas como vencidas).
-- Reverter: trocar private.today() por current_date nos mesmos objetos.
create or replace function private.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
revoke all on function private.today() from public;
grant execute on function private.today() to authenticated, anon, service_role;
do $$
declare r record; d text; o text;
begin
  for r in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f' and p.proname <> 'today'
    and pg_get_functiondef(p.oid) ~* '\mcurrent_date\M' loop
    execute regexp_replace(pg_get_functiondef(r.oid), '\mcurrent_date\M', 'private.today()', 'gi');
  end loop;
  for r in select c.oid, c.relname, c.reloptions from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and pg_get_viewdef(c.oid) ~* '\mcurrent_date\M' loop
    if r.reloptions is null or not 'security_invoker=true' = any (r.reloptions) then raise exception 'Visão sem security_invoker: %', r.relname; end if;
    execute format('create or replace view public.%I with (security_invoker = true) as %s', r.relname, regexp_replace(pg_get_viewdef(r.oid), '\mcurrent_date\M', 'private.today()', 'gi'));
  end loop;
  for r in select table_name, column_name from information_schema.columns where table_schema = 'public' and column_default ~* 'current_date' loop
    execute format('alter table public.%I alter column %I set default private.today()', r.table_name, r.column_name);
  end loop;
end $$;
