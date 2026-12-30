-- AgroCentral — Leitura consolidada para a IA: compras, pagamentos, duplicidades, estoque, contratos, safras e oferta mundial.
-- SECURITY INVOKER: cada tabela passa pelo RLS de quem pergunta. Sem permissão no módulo, a parte vem vazia.
-- Reversão: drop function public.ai_farm_facts(uuid, uuid, date);
create or replace function public.ai_farm_facts(p_org uuid, p_farm uuid default null, p_today date default current_date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'purchases', (select jsonb_build_object(
        'waiting_approval', count(*) filter (where r.status = 'aguardando_aprovacao'),
        'waiting_quotes', count(*) filter (where r.status in ('solicitada', 'em_cotacao')),
        'approved_not_ordered', count(*) filter (where r.status = 'aprovada'),
        'open_orders', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(o.total), 0), 'late', count(*) filter (where o.expected_date < p_today)) from public.purchase_orders o where o.organization_id = p_org and o.status in ('aberta', 'parcial') and (p_farm is null or o.farm_id = p_farm)))
      from public.purchase_requests r where r.organization_id = p_org and (p_farm is null or r.farm_id = p_farm)),
    'payments_waiting', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(amount), 0)) from public.payment_orders x where x.organization_id = p_org and x.status = 'aguardando_autorizacao' and (p_farm is null or x.farm_id = p_farm)),
    'suppliers', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from (select supplier_name, orders, total_bought, delivered, on_time, avg_delivery_days, late_open from public.supplier_performance where organization_id = p_org and orders > 0 order by total_bought desc limit 6) s),
    'possible_duplicates', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from (
        select a.description, a.amount, c.name as contact, a.due_date as due_1, b.due_date as due_2, a.status as status_1, b.status as status_2
        from public.transactions a join public.transactions b on b.organization_id = a.organization_id and b.kind = a.kind and b.amount = a.amount and b.contact_id = a.contact_id and b.id > a.id and abs(b.due_date - a.due_date) <= 5
          and (a.installment_group is null or b.installment_group is distinct from a.installment_group)
        left join public.contacts c on c.id = a.contact_id
        where a.organization_id = p_org and a.kind = 'despesa' and a.status <> 'cancelado' and b.status <> 'cancelado' and a.archived_at is null and b.archived_at is null and a.amount >= 10
          and a.due_date between p_today - 90 and p_today + 90 and (p_farm is null or a.farm_id = p_farm) order by a.amount desc limit 8) d),
    'stock', (select jsonb_build_object('value', coalesce(round(sum(i.stock_value), 2), 0), 'items', count(*), 'low_count', count(*) filter (where i.is_low), 'divergent_count', count(*) filter (where i.is_divergent), 'idle_value', coalesce(round(sum(i.stock_value) filter (where i.is_idle), 2), 0),
        'low', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from (select name, unit, current_quantity, available, min_quantity from public.inventory_items_v where organization_id = p_org and archived_at is null and is_low and (p_farm is null or farm_id = p_farm or farm_id is null) order by stock_value desc limit 10) l),
        'expiring', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from (select name, unit, expired_quantity, expiring_quantity, next_expiry from public.inventory_items_v where organization_id = p_org and archived_at is null and (expired_quantity > 0 or expiring_quantity > 0) and (p_farm is null or farm_id = p_farm or farm_id is null) order by next_expiry limit 8) l),
        'harvest', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from (select name, unit, current_quantity from public.inventory_items_v where organization_id = p_org and archived_at is null and category = 'produto_colhido' and current_quantity > 0 and (p_farm is null or farm_id = p_farm or farm_id is null) order by current_quantity desc limit 6) l))
      from public.inventory_items_v i where i.organization_id = p_org and i.archived_at is null and (p_farm is null or i.farm_id = p_farm or i.farm_id is null)),
    'contracts', (select coalesce(jsonb_agg(to_jsonb(k)), '[]') from (select contact_name, crop_name, number, quantity, delivered, remaining, unit, price, total_value, delivery_until, payment_due, situation from public.sales_contracts_v where organization_id = p_org and archived_at is null and status = 'aberto' and (p_farm is null or farm_id = p_farm) order by delivery_until nulls last limit 10) k),
    'seasons', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from (select season_name, status, crop_name, area_ha, expected_yield, yield_per_ha, round(harvested_kg / 1000, 1) as harvested_t, total_cost, budget_cost, inputs_cost, labor_cost, machine_cost, other_cost, cost_per_ha, cost_per_sack, revenue, result from public.season_results(p_org, p_farm, null) limit 8) s),
    'world', (select coalesce(jsonb_agg(to_jsonb(w)), '[]') from (
        select b.commodity, b.market_year, b.data_kind, b.release, b.source, max(b.value) filter (where metric = 'producao') as production, max(b.value) filter (where metric = 'consumo') as consumption, max(b.value) filter (where metric = 'estoque_final') as ending_stock, max(b.unit) filter (where metric = 'producao') as unit,
          round(100 * max(b.value) filter (where metric = 'estoque_final') / nullif(max(b.value) filter (where metric = 'consumo'), 0), 1) as stock_to_use_pct
        from public.commodity_balances b where b.country_code = '00' and b.market_year >= extract(year from p_today)::int - 2 group by 1, 2, 3, 4, 5 order by 1, 2 desc limit 18) w),
    'exports', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
        select commodity, year, max(partial_until) as partial_until, max(source) as source, round(sum(kg) / 1e9, 2) as million_t, round(sum(fob_usd) / nullif(sum(kg) / 1000, 0), 0) as usd_per_t, (array_agg(country order by kg desc))[1:3] as top_buyers, round(100 * max(kg) / nullif(sum(kg), 0), 0) as top_share_pct
        from public.trade_flows where flow = 'exportacao' and month = 0 and year >= extract(year from p_today)::int - 1 group by 1, 2 order by 1, 2 desc limit 12) t)
  )
$$;
revoke all on function public.ai_farm_facts(uuid, uuid, date) from public, anon;
grant execute on function public.ai_farm_facts(uuid, uuid, date) to authenticated;
