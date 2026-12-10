-- AgroCentral — Manutenção preventiva por item (horas / km / tempo) e financiamentos
-- Reaproveita equipment, maintenance_records, transactions e financial_categories.
-- Tudo com RLS padrão (private.apply_std_policies) e RPCs SECURITY INVOKER.

-- ---------------------------------------------------------------------------
-- 1. Vínculos novos em transactions (custo por máquina e parcelas de financiamento)
-- ---------------------------------------------------------------------------
alter table public.transactions add column if not exists equipment_id uuid;
alter table public.transactions add column if not exists loan_id uuid;
alter table public.transactions
  add constraint transactions_equipment_fk foreign key (organization_id, equipment_id)
  references public.equipment(organization_id, id) on delete set null (equipment_id);
create index if not exists transactions_equipment_idx on public.transactions(equipment_id) where equipment_id is not null;
create index if not exists transactions_loan_idx on public.transactions(loan_id) where loan_id is not null;

alter table public.maintenance_records add column if not exists plan_id uuid;
alter table public.maintenance_records add column if not exists odometer_km numeric(12,1) check (odometer_km >= 0);
alter table public.maintenance_records add column if not exists transaction_id uuid;

-- ---------------------------------------------------------------------------
-- 2. Planos de manutenção: cada item tem seu intervalo (troca de óleo, filtros, revisão…)
-- ---------------------------------------------------------------------------
create table public.maintenance_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid,
  equipment_id uuid not null,
  item text not null check (char_length(btrim(item)) between 2 and 120),
  every_hours numeric(10,1) check (every_hours > 0),
  every_km numeric(12,1) check (every_km > 0),
  every_days int check (every_days > 0),
  last_done_date date,
  last_done_hours numeric(12,1) check (last_done_hours >= 0),
  last_done_km numeric(12,1) check (last_done_km >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  is_demo boolean not null default false,
  archived_at timestamptz,
  created_by uuid, updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check (every_hours is not null or every_km is not null or every_days is not null),
  foreign key (organization_id, equipment_id) references public.equipment(organization_id, id) on delete cascade
);
create index maintenance_plans_equipment_idx on public.maintenance_plans(equipment_id);
select private.apply_std_policies('maintenance_plans', 'equipment', true);
alter table public.maintenance_records
  add constraint maintenance_records_plan_fk foreign key (organization_id, plan_id)
  references public.maintenance_plans(organization_id, id) on delete set null (plan_id);

-- Situação calculada de cada item (a medida que vencer primeiro manda)
create view public.maintenance_plans_v with (security_invoker = true) as
with base as (
  select p.*, e.name as equipment_name, e.kind as equipment_kind, e.brand, e.model, e.status as equipment_status,
    e.hour_meter, e.odometer_km,
    case when p.every_hours is not null then coalesce(p.last_done_hours, 0) + p.every_hours end as next_hours,
    case when p.every_km is not null then coalesce(p.last_done_km, 0) + p.every_km end as next_km,
    case when p.every_days is not null then coalesce(p.last_done_date, p.created_at::date) + p.every_days end as next_date
  from public.maintenance_plans p
  join public.equipment e on e.id = p.equipment_id
  where p.archived_at is null and e.archived_at is null and e.status not in ('vendido','inativo')
)
select b.*,
  b.next_hours - b.hour_meter as remaining_hours,
  b.next_km - b.odometer_km as remaining_km,
  b.next_date - current_date as remaining_days,
  case
    when (b.next_hours is not null and b.hour_meter >= b.next_hours)
      or (b.next_km is not null and b.odometer_km >= b.next_km)
      or (b.next_date is not null and b.next_date < current_date) then 'atrasada'
    when (b.next_hours is not null and b.next_hours - b.hour_meter <= greatest(b.every_hours * 0.2, 10))
      or (b.next_km is not null and b.next_km - b.odometer_km <= greatest(b.every_km * 0.2, 500))
      or (b.next_date is not null and b.next_date - current_date <= 15) then 'proxima'
    else 'em_dia'
  end as situation
from base b;

-- Concluir uma manutenção: grava histórico, renova o intervalo, atualiza medidores e (opcional) lança a despesa
create or replace function public.complete_maintenance(
  p_plan uuid, p_date date, p_hours numeric default null, p_km numeric default null,
  p_parts numeric default 0, p_labor numeric default 0, p_provider text default null, p_notes text default null,
  p_expense boolean default true, p_paid boolean default true, p_account uuid default null)
returns uuid language plpgsql security invoker
set search_path = ''
as $$
declare
  p record; rec uuid; tx uuid := null; total numeric := coalesce(p_parts, 0) + coalesce(p_labor, 0); cat uuid;
begin
  select mp.*, e.name as equipment_name, e.hour_meter, e.odometer_km into p
  from public.maintenance_plans mp join public.equipment e on e.id = mp.equipment_id where mp.id = p_plan;
  if p is null then raise exception 'Item de manutenção não encontrado' using errcode = 'P0002'; end if;
  if p_date is null or p_date > current_date + 1 then raise exception 'Informe a data em que a manutenção foi feita' using errcode = '22023'; end if;

  if p_expense and total > 0 then
    if not private.has_perm(p.organization_id, 'finance', 'create') then
      raise exception 'Seu papel não pode lançar despesas no Financeiro. Desmarque "lançar despesa".' using errcode = '42501';
    end if;
    select id into cat from public.financial_categories where organization_id is null and slug = 'manutencao';
    insert into public.transactions (organization_id, farm_id, category_id, account_id, equipment_id, kind, description, amount,
      issue_date, due_date, paid_date, status, notes, is_demo)
    values (p.organization_id, p.farm_id, cat, p_account, p.equipment_id, 'despesa',
      left(format('Manutenção: %s — %s', p.item, p.equipment_name), 240), total,
      p_date, p_date, case when p_paid then p_date end, case when p_paid then 'pago' else 'pendente' end, p_provider, p.is_demo)
    returning id into tx;
  end if;

  insert into public.maintenance_records (organization_id, farm_id, equipment_id, plan_id, kind, status, performed_date,
    hour_meter, odometer_km, description, parts_cost, labor_cost, provider, notes, transaction_id, is_demo)
  values (p.organization_id, p.farm_id, p.equipment_id, p.id, 'preventiva', 'concluida', p_date,
    coalesce(p_hours, p.hour_meter), coalesce(p_km, p.odometer_km), p.item, coalesce(p_parts, 0), coalesce(p_labor, 0), p_provider, p_notes, tx, p.is_demo)
  returning id into rec;

  update public.maintenance_plans set last_done_date = p_date,
    last_done_hours = coalesce(p_hours, (select hour_meter from public.equipment where id = p.equipment_id)),
    last_done_km = coalesce(p_km, (select odometer_km from public.equipment where id = p.equipment_id))
  where id = p.id;

  update public.equipment set
    hour_meter = greatest(hour_meter, coalesce(p_hours, 0)),
    odometer_km = greatest(odometer_km, coalesce(p_km, 0)),
    last_maintenance_date = greatest(coalesce(last_maintenance_date, p_date), p_date),
    last_maintenance_hours = greatest(coalesce(last_maintenance_hours, 0), coalesce(p_hours, hour_meter))
  where id = p.equipment_id;
  return rec;
end $$;
revoke all on function public.complete_maintenance(uuid, date, numeric, numeric, numeric, numeric, text, text, boolean, boolean, uuid) from public, anon;
grant execute on function public.complete_maintenance(uuid, date, numeric, numeric, numeric, numeric, text, text, boolean, boolean, uuid) to authenticated;

-- Atualizar horímetro/hodômetro rapidamente (o que mais move os alertas)
create or replace function public.update_equipment_meters(p_equipment uuid, p_hours numeric default null, p_km numeric default null)
returns void language sql security invoker
set search_path = ''
as $$
  update public.equipment set hour_meter = greatest(hour_meter, coalesce(p_hours, hour_meter)),
    odometer_km = greatest(odometer_km, coalesce(p_km, odometer_km))
  where id = p_equipment;
$$;
revoke all on function public.update_equipment_meters(uuid, numeric, numeric) from public, anon;
grant execute on function public.update_equipment_meters(uuid, numeric, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Financiamentos e empréstimos (as parcelas viram contas a pagar no Financeiro)
-- ---------------------------------------------------------------------------
create table public.loans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid,
  lender text not null check (char_length(btrim(lender)) between 2 and 120),
  kind text not null default 'custeio' check (kind in ('custeio','investimento','maquinas','comercializacao','pessoal','outro')),
  principal numeric(14,2) not null check (principal > 0),
  rate_month_pct numeric(7,4) not null default 0 check (rate_month_pct >= 0 and rate_month_pct <= 20),
  installments int not null check (installments between 1 and 360),
  amortization text not null default 'price' check (amortization in ('price','sac','unica')),
  contract_date date not null default current_date,
  first_due date not null,
  account_id uuid,
  notes text check (notes is null or char_length(notes) <= 1000),
  is_demo boolean not null default false,
  archived_at timestamptz,
  created_by uuid, updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, farm_id) references public.farms(organization_id, id) on delete set null (farm_id)
);
select private.apply_std_policies('loans', 'finance', true);
alter table public.transactions
  add constraint transactions_loan_fk foreign key (organization_id, loan_id)
  references public.loans(organization_id, id) on delete set null (loan_id);

-- Situação de cada financiamento a partir das próprias parcelas no Financeiro
create view public.loans_v with (security_invoker = true) as
select l.*,
  coalesce(s.total, 0) as total_installments,
  coalesce(s.paid, 0) as paid_amount,
  coalesce(s.open, 0) as open_amount,
  coalesce(s.open_count, 0) as open_count,
  s.next_due, s.next_amount,
  coalesce(s.total, 0) - l.principal as total_interest
from public.loans l
left join lateral (
  select sum(t.amount) as total,
    sum(t.amount) filter (where t.status = 'pago') as paid,
    sum(t.amount) filter (where t.status = 'pendente') as open,
    count(*) filter (where t.status = 'pendente') as open_count,
    min(t.due_date) filter (where t.status = 'pendente') as next_due,
    (array_agg(t.amount order by t.due_date) filter (where t.status = 'pendente'))[1] as next_amount
  from public.transactions t where t.loan_id = l.id and t.archived_at is null and t.status <> 'cancelado' and t.kind = 'despesa'
) s on true
where l.archived_at is null;

-- Cria o financiamento e gera as parcelas (Price, SAC ou parcela única) como despesas pendentes
create or replace function public.create_loan(p jsonb)
returns uuid language plpgsql security invoker
set search_path = ''
as $$
declare
  v_org uuid := (p->>'organization_id')::uuid;
  v_principal numeric := (p->>'principal')::numeric;
  v_rate numeric := coalesce((p->>'rate_month_pct')::numeric, 0) / 100;
  v_n int := (p->>'installments')::int;
  v_amort text := coalesce(p->>'amortization', 'price');
  v_first date := (p->>'first_due')::date;
  v_loan uuid; cat uuid; v_group uuid := gen_random_uuid();
  pmt numeric; bal numeric; amort numeric; interest numeric; amt numeric; i int;
  v_demo boolean := coalesce((p->>'is_demo')::boolean, false);
begin
  if v_n is null or v_n < 1 or v_n > 360 then raise exception 'Número de parcelas inválido' using errcode = '22023'; end if;
  insert into public.loans (organization_id, farm_id, lender, kind, principal, rate_month_pct, installments, amortization,
    contract_date, first_due, account_id, notes, is_demo)
  values (v_org, nullif(p->>'farm_id','')::uuid, p->>'lender', coalesce(p->>'kind','custeio'), v_principal, v_rate * 100, v_n, v_amort,
    coalesce((p->>'contract_date')::date, current_date), v_first, nullif(p->>'account_id','')::uuid, p->>'notes', v_demo)
  returning id into v_loan;

  select id into cat from public.financial_categories where organization_id is null and slug = 'financiamento';
  bal := v_principal;
  if v_amort = 'price' and v_rate > 0 then pmt := round(v_principal * v_rate / (1 - power(1 + v_rate, -v_n)), 2); end if;
  for i in 1..v_n loop
    interest := round(bal * v_rate, 2);
    if v_amort = 'unica' then
      amt := round(v_principal * power(1 + v_rate, v_n), 2); amort := bal;
    elsif v_amort = 'sac' or v_rate = 0 then
      amort := case when i = v_n then bal else round(v_principal / v_n, 2) end; amt := amort + interest;
    else
      amt := case when i = v_n then bal + interest else pmt end; amort := amt - interest;
    end if;
    bal := bal - amort;
    insert into public.transactions (organization_id, farm_id, category_id, account_id, loan_id, kind, description, amount,
      issue_date, due_date, status, installment_number, installment_count, installment_group, is_demo)
    values (v_org, nullif(p->>'farm_id','')::uuid, cat, nullif(p->>'account_id','')::uuid, v_loan, 'despesa',
      left(format('Financiamento %s — parcela %s/%s', p->>'lender', case when v_amort = 'unica' then 1 else i end, case when v_amort = 'unica' then 1 else v_n end), 240),
      amt, coalesce((p->>'contract_date')::date, current_date),
      (v_first + make_interval(months => case when v_amort = 'unica' then v_n - 1 else i - 1 end))::date,
      'pendente', case when v_amort = 'unica' then 1 else i end, case when v_amort = 'unica' then 1 else v_n end, v_group, v_demo);
    exit when v_amort = 'unica';
  end loop;

  -- entrada do dinheiro na conta (opcional)
  if coalesce((p->>'register_inflow')::boolean, false) then
    insert into public.transactions (organization_id, farm_id, category_id, account_id, loan_id, kind, description, amount,
      issue_date, due_date, paid_date, status, is_demo)
    values (v_org, nullif(p->>'farm_id','')::uuid,
      (select id from public.financial_categories where organization_id is null and slug = 'outras_receitas'),
      nullif(p->>'account_id','')::uuid, v_loan, 'receita', left(format('Recebimento do financiamento %s', p->>'lender'), 240),
      v_principal, coalesce((p->>'contract_date')::date, current_date), coalesce((p->>'contract_date')::date, current_date),
      coalesce((p->>'contract_date')::date, current_date), 'pago', v_demo);
  end if;
  return v_loan;
end $$;
revoke all on function public.create_loan(jsonb) from public, anon;
grant execute on function public.create_loan(jsonb) to authenticated;

-- transactions_v passa a expor equipment_id e loan_id (t.*)
drop view if exists public.transactions_v;
create view public.transactions_v with (security_invoker = true) as
select t.*,
  case
    when t.status = 'pago' then 'pago'
    when t.status = 'cancelado' then 'cancelado'
    when t.due_date < current_date then 'vencido'
    when t.due_date <= current_date + 7 then 'vence_em_breve'
    else 'em_aberto'
  end as situation,
  c.name as category_name
from public.transactions t
join public.financial_categories c on c.id = t.category_id;

-- create_transactions passa a aceitar equipment_id (custo por máquina)
create or replace function public.create_transactions(p_rows jsonb)
returns int language plpgsql security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if jsonb_array_length(p_rows) > 120 then raise exception 'Máximo de 120 parcelas por lançamento' using errcode = '54000'; end if;
  insert into public.transactions (organization_id, farm_id, season_id, field_id, crop_id, cost_center_id, category_id, contact_id, account_id,
    kind, description, amount, quantity, quantity_unit, issue_date, due_date, paid_date, status, payment_method, document_number,
    installment_number, installment_count, installment_group, notes, activity_id, budget_line_id, equipment_id)
  select r.organization_id, r.farm_id, r.season_id, r.field_id, r.crop_id, r.cost_center_id, r.category_id, r.contact_id, r.account_id,
    r.kind, r.description, r.amount, r.quantity, r.quantity_unit, coalesce(r.issue_date, current_date), r.due_date, r.paid_date, coalesce(r.status, 'pendente'),
    r.payment_method, r.document_number, r.installment_number, r.installment_count, r.installment_group, r.notes, r.activity_id, r.budget_line_id, r.equipment_id
  from jsonb_populate_recordset(null::public.transactions, p_rows) r;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.create_transactions(jsonb) to authenticated;

-- Notificações no app para lembretes de manutenção (atrasada / próxima), 2x ao dia
create or replace function private.notify_maintenance_plans()
returns int language plpgsql security definer
set search_path = ''
as $$
declare r record; n int := 0;
begin
  for r in select * from public.maintenance_plans_v where situation <> 'em_dia' loop
    n := n + private.notify_members(r.organization_id, r.farm_id, 'equipment', 'maquinas',
      case when r.situation = 'atrasada' then 'alta' else 'media' end,
      format('%s: %s %s', r.equipment_name, lower(r.item), case when r.situation = 'atrasada' then 'atrasada' else 'próxima' end),
      concat_ws(' · ',
        case when r.remaining_hours is not null then case when r.remaining_hours <= 0 then format('passou %s h', round(abs(r.remaining_hours))) else format('faltam %s h', round(r.remaining_hours)) end end,
        case when r.remaining_km is not null then case when r.remaining_km <= 0 then format('passou %s km', round(abs(r.remaining_km))) else format('faltam %s km', round(r.remaining_km)) end end,
        case when r.remaining_days is not null then case when r.remaining_days < 0 then format('atrasada há %s dias', abs(r.remaining_days)) else format('prevista para %s', to_char(r.next_date, 'DD/MM/YYYY')) end end),
      '/maquinas/' || r.equipment_id,
      format('plan:%s:%s:%s', r.id, r.situation, coalesce(r.last_done_date::text, 'none')), 'AgroCentral');
  end loop;
  return n;
end $$;
revoke all on function private.notify_maintenance_plans() from public, anon, authenticated;
select cron.schedule('agro-maintenance-notifications', '5 9,17 * * *', $$select private.notify_maintenance_plans()$$);
