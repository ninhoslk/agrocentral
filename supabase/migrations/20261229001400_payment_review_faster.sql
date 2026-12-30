-- Escolhe primeiro as contas da lista e só depois busca nota, cobrança e possível repetição de cada uma.
-- Reverter: recriar a função da migração payments_and_banks e remover o índice.
create index if not exists transactions_same_bill_idx on public.transactions (organization_id, contact_id, amount) where kind = 'despesa' and archived_at is null and status <> 'cancelado';
create or replace function public.payment_review(p_org uuid, p_farm uuid default null, p_horizon integer default null)
returns table(transaction_id uuid, description text, amount numeric, due_date date, days integer, highlight boolean, overdue boolean, farm_id uuid, contact_id uuid, contact_name text, category_name text, payment_method text, invoice_id uuid, invoice_number text, invoice_document_id uuid, charge_id uuid, charge_kind text, charge_document_id uuid, purchase_order_id uuid, purchase_request_id uuid, payment_id uuid, payment_status text, bank_status text, possible_duplicate boolean)
language sql stable set search_path = '' as $$
  with s as (select coalesce(p_horizon, review_horizon_days)::int h, highlight_days::int hl from public.approval_settings where organization_id = p_org),
  today as (select (now() at time zone 'America/Sao_Paulo')::date d),
  t as materialized (
    select x.id, x.organization_id, x.description, x.amount, x.due_date, x.farm_id, x.contact_id, x.category_id, x.payment_method, x.invoice_id, x.purchase_order_id, x.installment_group
    from public.transactions x
    where x.organization_id = p_org and x.kind = 'despesa' and x.status = 'pendente' and x.archived_at is null and (p_farm is null or x.farm_id = p_farm)
      and (x.due_date <= (select today.d + s.h from today, s) or x.id in (select y.transaction_id from public.payment_orders y where y.organization_id = p_org and y.status in ('aguardando_autorizacao','autorizado','processando')))
    order by x.due_date, x.amount desc limit 500)
  select t.id, t.description, t.amount, t.due_date, t.due_date - today.d, t.due_date <= today.d + s.hl, t.due_date < today.d, t.farm_id, t.contact_id, c.name, k.name, t.payment_method, t.invoice_id, i.number, coalesce(i.document_id, i.xml_document_id),
    ch.id, ch.kind, ch.document_id, t.purchase_order_id, po.request_id, p.id, p.status, p.bank_status,
    exists (select 1 from public.transactions d where d.organization_id = p_org and d.id <> t.id and d.kind = 'despesa' and d.status <> 'cancelado' and d.archived_at is null and d.amount = t.amount and d.contact_id = t.contact_id
      and d.due_date between t.due_date - 5 and t.due_date + 5 and (d.installment_group is null or d.installment_group is distinct from t.installment_group))
  from t cross join s cross join today
  left join public.contacts c on c.id = t.contact_id join public.financial_categories k on k.id = t.category_id left join public.invoices i on i.id = t.invoice_id left join public.purchase_orders po on po.id = t.purchase_order_id
  left join lateral (select x.id, x.kind, x.document_id from public.invoice_charges x where x.transaction_id = t.id order by x.kind limit 1) ch on true
  left join lateral (select y.id, y.status, y.bank_status from public.payment_orders y where y.transaction_id = t.id and y.status in ('aguardando_autorizacao','autorizado','processando') limit 1) p on true
  order by t.due_date, t.amount desc;
$$;
