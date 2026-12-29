-- "Limpar demonstração" falhava quando um registro real usava um item demonstrativo.
-- Agora o que está em uso por registros reais é arquivado em vez de apagado.
create or replace function private.demo_delete(p_table text, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
declare i uuid; has_archive boolean;
begin
  begin
    execute format('delete from public.%I where organization_id = $1 and is_demo', p_table) using p_org;
    return;
  exception when foreign_key_violation or check_violation then null;
  end;
  select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_table and column_name = 'archived_at') into has_archive;
  for i in execute format('select id from public.%I where organization_id = $1 and is_demo', p_table) using p_org loop
    begin
      execute format('delete from public.%I where id = $1', p_table) using i;
    exception when foreign_key_violation or check_violation then
      if has_archive then execute format('update public.%I set archived_at = coalesce(archived_at, now()) where id = $1', p_table) using i; end if;
    end;
  end loop;
end $$;
create or replace function public.clear_demo_data(p_org uuid) returns void language plpgsql security definer set search_path to '' as $function$
declare t text;
begin
  if not private.has_role(p_org, array['owner','admin']::public.app_role[]) then
    raise exception 'Somente proprietário/administrador pode remover dados demonstrativos' using errcode = '42501';
  end if;
  foreach t in array array['payment_orders','sales_contracts','stock_reservations','purchase_requests','invoices','fiscal_emitters','transactions','market_quotes','weather_alert_rules','tasks','work_logs','equipment_usage','activities','harvest_records',
    'season_fields','seasons','maintenance_records','equipment','stock_movements','stock_lots','inventory_items','inventory_locations','teams','employees','contacts','varieties','financial_accounts','cost_centers','points_of_interest','fields','farms'] loop
    perform private.demo_delete(t, p_org);
  end loop;
end $function$;
drop function private.clear_demo_expansion(uuid);
