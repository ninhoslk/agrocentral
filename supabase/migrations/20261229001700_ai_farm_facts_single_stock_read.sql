-- A leitura da IA passa a consultar o estoque uma vez só, em vez de quatro. Resultado igual.
-- Reverter: recriar ai_farm_facts conforme 20261229001200_ai_screen_names.sql.
do $$
declare d text := pg_get_functiondef('public.ai_farm_facts'::regproc); n int;
begin
  d := replace(d, 'from public.inventory_items_v where organization_id = p_org and archived_at is null and ', 'from inv where ');
  d := replace(d, 'from public.inventory_items_v i where i.organization_id = p_org and i.archived_at is null and ', 'from inv i where ');
  n := (length(d) - length(replace(d, 'from inv ', ''))) / length('from inv ');
  if n <> 4 or d ~ 'public\.inventory_items_v' then raise exception 'Trechos esperados não encontrados (%)', n; end if;
  d := regexp_replace(d, 'select jsonb_build_object\(', 'with inv as materialized (select * from public.inventory_items_v v where v.organization_id = p_org and v.archived_at is null and (p_farm is null or v.farm_id = p_farm or v.farm_id is null))
  select jsonb_build_object(');
  create temp table antes on commit drop as select null::jsonb j;
  execute d;
end $$;
