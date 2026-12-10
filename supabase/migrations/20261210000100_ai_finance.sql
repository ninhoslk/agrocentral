-- AgroCentral IA — camada de dados para a inteligência financeira
--
-- Nada é duplicado: a função lê o Financeiro (realizado) e o Orçamento (planejado) e devolve
-- apenas AGREGADOS (sem dados pessoais nem a base inteira). É SECURITY INVOKER: as políticas RLS
-- do usuário que pergunta valem para cada tabela lida, e o papel precisa de "finance:view".
-- Os cálculos de disponibilidade, projeções e alertas são feitos sobre esses números por funções
-- determinísticas (supabase/functions/_shared/finance-core.ts). A IA só interpreta.

create or replace function public.ai_finance_facts(p_org uuid, p_farm uuid default null, p_today date default null)
returns jsonb language plpgsql stable security invoker
set search_path = ''
as $$
declare
  d date := coalesce(p_today, (now() at time zone 'America/Sao_Paulo')::date);
  m0 date := date_trunc('month', coalesce(p_today, (now() at time zone 'America/Sao_Paulo')::date))::date;
  budget_ok boolean;
  out jsonb;
  bud jsonb := null;
begin
  if not private.has_perm(p_org, 'finance', 'view') then
    raise exception 'Seu papel não tem acesso ao Financeiro' using errcode = '42501';
  end if;
  budget_ok := private.has_perm(p_org, 'budget', 'view');

  with tx as (
    select t.kind, t.amount, t.status, t.due_date, t.paid_date, t.issue_date, t.category_id, c.name as cat, t.description, t.account_id
    from public.transactions t
    join public.financial_categories c on c.id = t.category_id
    where t.organization_id = p_org and t.archived_at is null and t.status <> 'cancelado'
      and (p_farm is null or t.farm_id = p_farm)
  ),
  months as (
    select generate_series(m0 - interval '23 months', m0 + interval '12 months', interval '1 month')::date as m
  )
  select jsonb_build_object(
    'today', d,
    'farm_filtered', p_farm is not null,
    -- últimos 60 dias: caixa (pago/recebido pela data de pagamento) e lançado (pela emissão)
    'daily', (
      select coalesce(jsonb_agg(x order by x.day), '[]'::jsonb) from (
        select g::date as day,
          coalesce(sum(tx.amount) filter (where tx.kind = 'receita' and tx.status = 'pago' and tx.paid_date = g::date), 0) as rec_paid,
          coalesce(sum(tx.amount) filter (where tx.kind = 'despesa' and tx.status = 'pago' and tx.paid_date = g::date), 0) as exp_paid,
          coalesce(sum(tx.amount) filter (where tx.kind = 'receita' and tx.issue_date = g::date), 0) as rec_issued,
          coalesce(sum(tx.amount) filter (where tx.kind = 'despesa' and tx.issue_date = g::date), 0) as exp_issued
        from generate_series(d - 60, d - 1, interval '1 day') g
        left join tx on tx.paid_date = g::date or tx.issue_date = g::date
        group by g
      ) x
    ),
    -- 24 meses para trás e 12 para frente: realizado (caixa) e em aberto (pelo vencimento)
    'monthly', (
      select coalesce(jsonb_agg(x order by x.month), '[]'::jsonb) from (
        select to_char(mo.m, 'YYYY-MM') as month,
          coalesce(sum(tx.amount) filter (where tx.kind = 'receita' and tx.status = 'pago' and date_trunc('month', tx.paid_date) = mo.m), 0) as rec_paid,
          coalesce(sum(tx.amount) filter (where tx.kind = 'despesa' and tx.status = 'pago' and date_trunc('month', tx.paid_date) = mo.m), 0) as exp_paid,
          coalesce(sum(tx.amount) filter (where tx.kind = 'receita' and tx.status = 'pendente' and date_trunc('month', tx.due_date) = mo.m), 0) as rec_open,
          coalesce(sum(tx.amount) filter (where tx.kind = 'despesa' and tx.status = 'pendente' and date_trunc('month', tx.due_date) = mo.m), 0) as exp_open,
          coalesce(sum(tx.amount) filter (where tx.kind = 'receita' and date_trunc('month', tx.due_date) = mo.m), 0) as rec_accrual,
          coalesce(sum(tx.amount) filter (where tx.kind = 'despesa' and date_trunc('month', tx.due_date) = mo.m), 0) as exp_accrual
        from months mo
        left join tx on date_trunc('month', coalesce(tx.paid_date, tx.due_date)) = mo.m or date_trunc('month', tx.due_date) = mo.m
        group by mo.m
      ) x
    ),
    'open', jsonb_build_object(
      'payable', (select coalesce(sum(amount), 0) from tx where kind = 'despesa' and status = 'pendente'),
      'payable_overdue', (select coalesce(sum(amount), 0) from tx where kind = 'despesa' and status = 'pendente' and due_date < d),
      'payable_7', (select coalesce(sum(amount), 0) from tx where kind = 'despesa' and status = 'pendente' and due_date between d and d + 7),
      'payable_30', (select coalesce(sum(amount), 0) from tx where kind = 'despesa' and status = 'pendente' and due_date between d and d + 30),
      'receivable', (select coalesce(sum(amount), 0) from tx where kind = 'receita' and status = 'pendente'),
      'receivable_overdue', (select coalesce(sum(amount), 0) from tx where kind = 'receita' and status = 'pendente' and due_date < d),
      'receivable_30', (select coalesce(sum(amount), 0) from tx where kind = 'receita' and status = 'pendente' and due_date between d and d + 30),
      'payable_count', (select count(*) from tx where kind = 'despesa' and status = 'pendente'),
      'receivable_count', (select count(*) from tx where kind = 'receita' and status = 'pendente')
    ),
    -- Despesas do mês por categoria × média dos 3 meses anteriores (pelo vencimento)
    'categories', (
      select coalesce(jsonb_agg(x order by x.month_total desc), '[]'::jsonb) from (
        select cat as name,
          coalesce(sum(amount) filter (where due_date >= m0 and due_date < (m0 + interval '1 month')::date), 0) as month_total,
          coalesce(sum(amount) filter (where due_date >= (m0 - interval '3 months')::date and due_date < m0), 0) / 3.0 as avg_prev3
        from tx where kind = 'despesa' and due_date >= (m0 - interval '3 months')::date and due_date < (m0 + interval '1 month')::date
        group by cat
      ) x where x.month_total > 0 or x.avg_prev3 > 0
    ),
    -- Maiores despesas do mês (apenas descrição, categoria e valor)
    'top_expenses', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select description, cat as category, amount, status, due_date
        from tx where kind = 'despesa' and due_date >= m0 and due_date < (m0 + interval '1 month')::date
        order by amount desc limit 8
      ) x
    )
  ) into out;

  -- Caixa: contas financeiras da organização (saldo inicial + recebido − pago com conta informada)
  out := out || jsonb_build_object('cash', (
    select jsonb_build_object(
      'accounts', count(*),
      'balance', coalesce(sum(a.initial_balance), 0) + coalesce((
        select sum(case when t.kind = 'receita' then t.amount else -t.amount end)
        from public.transactions t
        where t.organization_id = p_org and t.status = 'pago' and t.archived_at is null
          and t.account_id in (select id from public.financial_accounts where organization_id = p_org and archived_at is null)), 0),
      'paid_without_account', coalesce((
        select count(*) from public.transactions t
        where t.organization_id = p_org and t.status = 'pago' and t.archived_at is null and t.account_id is null), 0)
    )
    from public.financial_accounts a where a.organization_id = p_org and a.archived_at is null
  ));

  if budget_ok then
    with bl as (
      select b.* from public.budget_lines_v b
      where b.organization_id = p_org and b.archived_at is null and b.status <> 'cancelado'
        and (p_farm is null or b.farm_id = p_farm)
    ),
    rng as (select min(planned_date) as f, max(planned_date) as t from bl),
    cat_real as (
      select t.category_id, sum(t.amount) as realized
      from public.transactions t, rng
      where t.organization_id = p_org and t.archived_at is null and t.status <> 'cancelado' and t.kind = 'despesa'
        and (p_farm is null or t.farm_id = p_farm) and coalesce(t.paid_date, t.due_date) between rng.f and greatest(rng.t, d)
      group by t.category_id
    )
    select jsonb_build_object(
      'lines', (select count(*) from bl),
      'planned_expense', (select coalesce(sum(total_amount), 0) from bl where kind = 'despesa'),
      'planned_revenue', (select coalesce(sum(total_amount), 0) from bl where kind = 'receita'),
      'planned_investment', (select coalesce(sum(total_amount), 0) from bl where kind = 'despesa' and expense_type = 'investimento'),
      'realized_linked', (select coalesce(sum(realized_amount), 0) from bl where kind = 'despesa'),
      'pending_investment', (select coalesce(sum(greatest(total_amount - realized_amount, 0)), 0) from bl
                             where kind = 'despesa' and expense_type = 'investimento' and status in ('previsto','aprovado')),
      -- orçado ainda não executado, por mês (linhas atrasadas entram no mês atual)
      'pending_by_month', (
        select coalesce(jsonb_object_agg(mm, v), '{}'::jsonb) from (
          select to_char(greatest(date_trunc('month', planned_date)::date, m0), 'YYYY-MM') as mm,
                 sum(greatest(total_amount - realized_amount, 0)) as v
          from bl where kind = 'despesa' and status in ('previsto','aprovado')
          group by 1
        ) x
      ),
      'revenue_pending_by_month', (
        select coalesce(jsonb_object_agg(mm, v), '{}'::jsonb) from (
          select to_char(greatest(date_trunc('month', planned_date)::date, m0), 'YYYY-MM') as mm,
                 sum(greatest(total_amount - realized_amount, 0)) as v
          from bl where kind = 'receita' and status in ('previsto','aprovado')
          group by 1
        ) x
      ),
      'categories', (
        select coalesce(jsonb_agg(x order by x.planned desc), '[]'::jsonb) from (
          select bl.category_name as name, sum(bl.total_amount) as planned, coalesce(max(cr.realized), 0) as realized
          from bl left join cat_real cr on cr.category_id = bl.category_id
          where bl.kind = 'despesa'
          group by bl.category_name
        ) x
      ),
      'crops', (
        select coalesce(jsonb_agg(x order by x.planned desc), '[]'::jsonb) from (
          select coalesce(c.name, 'Sem cultura') as name, sum(bl.total_amount) as planned
          from bl left join public.crops c on c.id = bl.crop_id
          where bl.kind = 'despesa' group by 1
        ) x
      )
    ) into bud;
  end if;

  return out || jsonb_build_object('budget', bud, 'budget_access', budget_ok);
end $$;
revoke all on function public.ai_finance_facts(uuid, uuid, date) from public, anon;
grant execute on function public.ai_finance_facts(uuid, uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Registro de uso da IA (auditoria + limite de consumo). Nunca guarda a base de dados,
-- apenas a pergunta, a resposta e metadados da chamada.
-- ---------------------------------------------------------------------------
create table public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id uuid,
  kind text not null check (kind in ('brief','chat','overview')),
  question text check (question is null or char_length(question) <= 2000),
  answer text check (answer is null or char_length(answer) <= 20000),
  provider text,
  model text,
  status text not null check (status in ('ok','error','rate_limited','not_configured')),
  error text check (error is null or char_length(error) <= 1000),
  input_chars int,
  output_chars int,
  duration_ms int,
  context_date date,
  created_at timestamptz not null default now()
);
create index ai_requests_org_idx on public.ai_requests(organization_id, created_at desc);
create index ai_requests_user_idx on public.ai_requests(user_id, created_at desc);
alter table public.ai_requests enable row level security;
-- cada usuário vê o próprio histórico; administradores veem o da organização
create policy ai_requests_select on public.ai_requests for select to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id)
         or private.has_perm(organization_id, 'settings', 'admin'));
create policy ai_requests_insert on public.ai_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_perm(organization_id, 'finance', 'view'));
-- sem update/delete: o registro é imutável
