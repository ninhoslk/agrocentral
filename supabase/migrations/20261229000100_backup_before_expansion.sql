-- Cópia de segurança antes da expansão (esquema sem acesso pela API). Pode ser removida quando a expansão estiver validada.
create schema if not exists backup_20261229;
revoke all on schema backup_20261229 from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['organizations','role_permissions','memberships','contacts','transactions','financial_accounts','inventory_items','inventory_locations','stock_movements','stock_lots','harvest_records','equipment','equipment_usage','activities','activity_inputs','documents','farms','fields','seasons','season_fields','loans','maintenance_plans','notifications','notification_preferences'] loop
    execute format('create table if not exists backup_20261229.%I as table public.%I', t, t);
    execute format('alter table backup_20261229.%I enable row level security', t);
  end loop;
end $$;
