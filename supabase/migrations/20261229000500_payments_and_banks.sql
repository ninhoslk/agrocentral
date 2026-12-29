-- AgroCentral — Autorização de pagamentos, contas bancárias, extratos e conciliação.
-- Aprovação financeira (interna) e autorização bancária (no banco) são etapas distintas.

create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid,
  transaction_id uuid not null,
  charge_id uuid references public.invoice_charges(id) on delete set null,
  account_id uuid,
  method text not null check (method in ('pix','boleto','transferencia','dinheiro','cartao','cheque','outro')),
  amount numeric(16,2) not null check (amount > 0),
  due_date date not null,
  status text not null default 'aguardando_autorizacao' check (status in ('aguardando_autorizacao','autorizado','processando','concluido','recusado','cancelado','estornado')),
  bank_status text not null default 'nao_iniciada' check (bank_status in ('nao_iniciada','aguardando_banco','autorizada','recusada','confirmado_manualmente','confirmado_extrato')),
  environment text not null default 'manual' check (environment in ('manual','sandbox','producao')),
  requested_by uuid references auth.users(id) on delete set null, requested_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete set null, decided_at timestamptz, decision_note text check (char_length(decision_note) <= 1000),
  provider text, provider_request_id text, provider_payment_id text, provider_status text, payment_url text, error text check (char_length(error) <= 1000),
  idempotency_key uuid not null default gen_random_uuid() unique,
  paid_at date, proof_document_id uuid references public.documents(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, transaction_id) references public.transactions (organization_id, id) on delete cascade,
  foreign key (organization_id, account_id) references public.financial_accounts (organization_id, id),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id)
);
-- proteção contra pagamento duplicado: um lançamento só pode ter uma autorização ativa ou concluída
create unique index payment_orders_active_uq on public.payment_orders (transaction_id) where status in ('aguardando_autorizacao','autorizado','processando','concluido');
create unique index payment_orders_provider_uq on public.payment_orders (provider, provider_request_id) where provider_request_id is not null;
create index payment_orders_list on public.payment_orders (organization_id, status, due_date);
create index on public.payment_orders (organization_id, transaction_id);
create index on public.payment_orders (organization_id, account_id);
create index on public.payment_orders (organization_id, farm_id);
create index on public.payment_orders (charge_id);
create index on public.payment_orders (proof_document_id);

create table public.payment_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null, payment_id uuid not null,
  status text not null, note text check (char_length(note) <= 1000), origin text not null default 'usuario' check (origin in ('usuario','provedor','extrato')),
  actor uuid references auth.users(id) on delete set null, actor_role public.app_role, at timestamptz not null default now(),
  foreign key (organization_id, payment_id) references public.payment_orders (organization_id, id) on delete cascade
);
create index on public.payment_events (organization_id, payment_id, at);

create table public.bank_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null default 'pluggy', provider_item_id text not null,
  institution text not null, environment text not null default 'sandbox' check (environment in ('sandbox','producao')),
  status text not null default 'atualizando' check (status in ('conectado','atualizando','erro','login_necessario','revogado')),
  consent_expires_at timestamptz, last_sync_at timestamptz, error text,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (provider, provider_item_id)
);
create index on public.bank_connections (organization_id);

alter table public.financial_accounts
  add column connection_id uuid references public.bank_connections(id) on delete set null,
  add column provider_account_id text, add column agency text check (char_length(agency) <= 20), add column number_masked text check (char_length(number_masked) <= 30),
  add column bank_balance numeric(16,2), add column bank_balance_at timestamptz, add column bank_balance_source text check (bank_balance_source in ('open_finance','extrato'));
create unique index financial_accounts_provider_uq on public.financial_accounts (organization_id, provider_account_id) where provider_account_id is not null;
create index on public.financial_accounts (connection_id);
-- saldo bancário só vem do banco (Open Finance) ou do extrato importado
create or replace function private.guard_bank_balance() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op = 'INSERT' then
      new.connection_id := null; new.provider_account_id := null; new.bank_balance := null; new.bank_balance_at := null; new.bank_balance_source := null;
    elsif (new.connection_id, new.provider_account_id, new.bank_balance, new.bank_balance_at, new.bank_balance_source) is distinct from (old.connection_id, old.provider_account_id, old.bank_balance, old.bank_balance_at, old.bank_balance_source) then
      raise exception 'O saldo do banco só é atualizado pela conexão bancária ou pelo extrato' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger financial_accounts_bank_guard before insert or update on public.financial_accounts for each row execute function private.guard_bank_balance();

create table public.bank_statement_imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, account_id uuid not null,
  source text not null check (source in ('ofx','csv','xlsx','open_finance')), file_name text, file_hash text,
  period_start date, period_end date, total_rows int not null default 0, new_rows int not null default 0, duplicate_rows int not null default 0,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, account_id) references public.financial_accounts (organization_id, id) on delete cascade
);
create index on public.bank_statement_imports (organization_id, account_id, created_at desc);

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, account_id uuid not null, import_id uuid,
  posted_at date not null, amount numeric(16,2) not null check (amount <> 0),
  description text not null, document text, fingerprint text not null, provider_id text,
  possible_duplicate boolean not null default false,
  status text not null default 'pendente' check (status in ('pendente','conciliado','ignorado')),
  transaction_id uuid, note text check (char_length(note) <= 500),
  reconciled_by uuid references auth.users(id) on delete set null, reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, id), unique (account_id, fingerprint),
  foreign key (organization_id, account_id) references public.financial_accounts (organization_id, id) on delete cascade,
  foreign key (organization_id, import_id) references public.bank_statement_imports (organization_id, id) on delete set null (import_id),
  foreign key (organization_id, transaction_id) references public.transactions (organization_id, id) on delete set null (transaction_id),
  check ((status = 'conciliado') = (transaction_id is not null) or status = 'conciliado')
);
create unique index bank_transactions_tx_uq on public.bank_transactions (transaction_id) where transaction_id is not null;
create index bank_transactions_list on public.bank_transactions (organization_id, account_id, posted_at desc);
create index bank_transactions_pending on public.bank_transactions (organization_id, status, posted_at desc);
create index on public.bank_transactions (organization_id, import_id);
create index on public.bank_transactions (organization_id, transaction_id);

create table public.webhook_events (
  id bigint generated always as identity primary key,
  provider text not null, event_id text not null, type text, status text not null default 'recebido' check (status in ('recebido','processado','erro','ignorado')),
  error text, received_at timestamptz not null default now(), processed_at timestamptz,
  unique (provider, event_id)
);
alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['payment_orders','payment_events','bank_connections','bank_statement_imports','bank_transactions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;
create policy payment_orders_select on public.payment_orders for select to authenticated using (private.has_perm(organization_id, 'finance', 'view') and private.can_access_farm(organization_id, farm_id));
create policy payment_events_select on public.payment_events for select to authenticated using (exists (select 1 from public.payment_orders p where p.id = payment_id));
create policy bank_connections_select on public.bank_connections for select to authenticated using (private.has_perm(organization_id, 'finance', 'view'));
create policy bank_statement_imports_select on public.bank_statement_imports for select to authenticated using (private.has_perm(organization_id, 'finance', 'view'));
create policy bank_transactions_select on public.bank_transactions for select to authenticated using (private.has_perm(organization_id, 'finance', 'view'));
create trigger payment_orders_audit after insert or update or delete on public.payment_orders for each row execute function private.audit_row();
create trigger financial_accounts_audit after insert or update or delete on public.financial_accounts for each row execute function private.audit_row();
create trigger bank_connections_audit after insert or update or delete on public.bank_connections for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------
-- Regras
-- ---------------------------------------------------------------------------
create or replace function public.can_approve_payment(p_org uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.has_perm(p_org, 'finance', 'view') and private.my_role(p_org) = any (s.payment_approver_roles) from public.approval_settings s where s.organization_id = p_org), false);
$$;

create or replace function private.payment_log(p_org uuid, p_id uuid, p_status text, p_note text default null, p_origin text default 'usuario') returns void language sql security definer set search_path = '' as $$
  insert into public.payment_events (organization_id, payment_id, status, note, origin, actor, actor_role) values (p_org, p_id, p_status, nullif(btrim(left(p_note, 1000)), ''), p_origin, auth.uid(), private.my_role(p_org));
$$;

create or replace function private.charge_locked(p_charge uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payment_orders p where p.charge_id = p_charge and p.status in ('aguardando_autorizacao','autorizado','processando','concluido'));
$$;
create or replace function private.purchase_has_active_payment(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payment_orders p join public.transactions t on t.id = p.transaction_id where t.purchase_order_id = p_order and p.status in ('aguardando_autorizacao','autorizado','processando','concluido'));
$$;

-- trava no próprio lançamento: vale para qualquer caminho (tela, API, importação)
create or replace function private.guard_transaction_payment() returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.approval_settings; active public.payment_orders;
begin
  if coalesce(current_setting('app.payment_flow', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' then
    select * into active from public.payment_orders p where p.transaction_id = old.id and p.status in ('aguardando_autorizacao','autorizado','processando','concluido') limit 1;
    if found then
      if (new.amount, new.contact_id, new.kind) is distinct from (old.amount, old.contact_id, old.kind) then
        raise exception 'Este lançamento está em autorização de pagamento. Cancele a autorização antes de mudar valor ou fornecedor' using errcode = '23514';
      end if;
      if new.status is distinct from old.status then
        raise exception 'A situação deste lançamento muda pela tela de Pagamentos' using errcode = '23514';
      end if;
      if new.archived_at is not null and old.archived_at is null then raise exception 'Cancele a autorização de pagamento antes de excluir' using errcode = '23514'; end if;
    end if;
  end if;
  if new.kind = 'despesa' and new.status = 'pago' and (tg_op = 'INSERT' or old.status <> 'pago') and auth.uid() is not null then
    if not public.can_approve_payment(new.organization_id) then
      select * into s from public.approval_settings where organization_id = new.organization_id;
      if new.amount >= coalesce(s.payment_approval_min, 0) then
        raise exception 'Esta despesa precisa da aprovação do responsável antes de ser marcada como paga. Lance como "a pagar" e envie para aprovação' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger transactions_payment_guard before insert or update on public.transactions for each row execute function private.guard_transaction_payment();
create or replace function private.guard_transaction_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.payment_orders p where p.transaction_id = old.id and p.status in ('autorizado','processando','concluido') and not old.is_demo) then
    raise exception 'O lançamento tem pagamento autorizado ou concluído e não pode ser excluído' using errcode = '23514';
  end if;
  return old;
end $$;
create trigger transactions_payment_delete before delete on public.transactions for each row execute function private.guard_transaction_delete();

create or replace function public.payment_request(p_org uuid, p_items jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare it jsonb; t public.transactions; c public.invoice_charges; id_ uuid; n int := 0; tot numeric := 0; s public.approval_settings;
begin
  if not private.has_perm(p_org, 'finance', 'edit') then raise exception 'Seu papel não permite solicitar pagamentos' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) not between 1 and 100 then raise exception 'Selecione de 1 a 100 contas' using errcode = '23514'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into t from public.transactions where id = (it->>'transaction_id')::uuid and organization_id = p_org for update;
    if not found or not private.can_access_farm(p_org, t.farm_id) then raise exception 'Lançamento não encontrado' using errcode = 'P0002'; end if;
    if t.kind <> 'despesa' or t.status <> 'pendente' or t.archived_at is not null then raise exception '"%" não é uma conta a pagar em aberto', t.description using errcode = '23514'; end if;
    if exists (select 1 from public.payment_orders p where p.transaction_id = t.id and p.status in ('aguardando_autorizacao','autorizado','processando','concluido')) then
      raise exception '"%" já está em autorização de pagamento', t.description using errcode = '23505';
    end if;
    c := null;
    select * into c from public.invoice_charges ch where ch.organization_id = p_org and (ch.id = nullif(it->>'charge_id', '')::uuid or (nullif(it->>'charge_id', '') is null and ch.transaction_id = t.id)) order by ch.kind limit 1;
    if c.id is not null and c.transaction_id is not null and c.transaction_id <> t.id then raise exception 'A cobrança pertence a outro lançamento' using errcode = '23514'; end if;
    if c.id is not null and c.amount is not null and c.amount <> t.amount then raise exception 'O valor da cobrança (R$ %) é diferente do lançamento "%" (R$ %)', c.amount, t.description, t.amount using errcode = '23514'; end if;
    insert into public.payment_orders (organization_id, farm_id, transaction_id, charge_id, account_id, method, amount, due_date, requested_by, is_demo)
    values (p_org, t.farm_id, t.id, c.id, coalesce(nullif(it->>'account_id', '')::uuid, t.account_id), coalesce(nullif(it->>'method', ''), c.kind, case when t.payment_method in ('pix','boleto','transferencia','dinheiro','cartao','cheque') then t.payment_method else 'outro' end), t.amount, t.due_date, auth.uid(), t.is_demo) returning id into id_;
    perform private.payment_log(p_org, id_, 'aguardando_autorizacao', it->>'note');
    n := n + 1; tot := tot + t.amount;
  end loop;
  select * into s from public.approval_settings where organization_id = p_org;
  if not public.can_approve_payment(p_org) then
    perform private.notify_roles(p_org, null, s.payment_approver_roles, 'financeiro', 'alta', case when n = 1 then 'Pagamento aguarda sua aprovação' else format('%s pagamentos aguardam sua aprovação', n) end,
      format('Total de R$ %s', to_char(tot, 'FM999G999G990D00')), '/financeiro?aba=aprovar', 'pay-request:' || id_);
  end if;
  return n;
end $$;

create or replace function private.payment_lock(p_id uuid) returns public.payment_orders language plpgsql security definer set search_path = '' as $$
declare p public.payment_orders;
begin
  select * into p from public.payment_orders where id = p_id for update;
  if not found or not private.has_perm(p.organization_id, 'finance', 'view') or not private.can_access_farm(p.organization_id, p.farm_id) then raise exception 'Pagamento não encontrado' using errcode = 'P0002'; end if;
  return p;
end $$;

create or replace function public.payment_decide(p_ids uuid[], p_action text, p_note text default null) returns int language plpgsql security definer set search_path = '' as $$
declare p public.payment_orders; i uuid; n int := 0; t public.transactions;
begin
  if p_action not in ('aprovar','recusar') then raise exception 'Ação inválida' using errcode = '22023'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 100 then raise exception 'Selecione de 1 a 100 pagamentos' using errcode = '23514'; end if;
  if p_action = 'recusar' and coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Escreva o motivo da recusa' using errcode = '23514'; end if;
  foreach i in array (select array_agg(distinct x order by x) from unnest(p_ids) x) loop
    p := private.payment_lock(i);
    if not public.can_approve_payment(p.organization_id) then raise exception 'Você não está autorizado a aprovar pagamentos' using errcode = '42501'; end if;
    if p.status <> 'aguardando_autorizacao' then raise exception 'Um dos pagamentos selecionados já foi decidido' using errcode = '23514'; end if;
    select * into t from public.transactions where id = p.transaction_id;
    if p_action = 'aprovar' and (t.status <> 'pendente' or t.amount <> p.amount) then raise exception '"%" mudou depois do envio; cancele e envie novamente', t.description using errcode = '23514'; end if;
    update public.payment_orders set status = case p_action when 'aprovar' then 'autorizado' else 'recusado' end, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), ''), updated_at = now() where id = p.id;
    perform private.payment_log(p.organization_id, p.id, case p_action when 'aprovar' then 'autorizado' else 'recusado' end, p_note);
    if p.requested_by is distinct from auth.uid() and p.requested_by is not null then
      perform private.notify(p.requested_by, p.organization_id, 'financeiro', 'media', format('Pagamento %s: %s', case p_action when 'aprovar' then 'aprovado' else 'recusado' end, t.description), p_note, '/financeiro?aba=aprovar', 'pay-decided:' || p.id, 'AgroCentral');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- baixa interna usada por todas as formas de confirmação
create or replace function private.payment_settle(p public.payment_orders, p_date date, p_account uuid, p_bank_status text, p_origin text, p_note text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.payment_flow', 'on', true);
  update public.transactions set status = 'pago', paid_date = p_date, account_id = coalesce(p_account, account_id), payment_method = case when p.method = 'outro' then payment_method else p.method end where id = p.transaction_id and status = 'pendente';
  if not found then perform set_config('app.payment_flow', 'off', true); raise exception 'O lançamento não está mais em aberto' using errcode = '23514'; end if;
  perform set_config('app.payment_flow', 'off', true);
  update public.payment_orders set status = 'concluido', bank_status = p_bank_status, paid_at = p_date, account_id = coalesce(p_account, account_id), error = null, updated_at = now() where id = p.id;
  perform private.payment_log(p.organization_id, p.id, 'concluido', p_note, p_origin);
end $$;

-- pagamento feito no aplicativo do banco e confirmado pela pessoa (com comprovante opcional)
create or replace function public.payment_confirm(p_id uuid, p_date date, p_account uuid default null, p_document uuid default null, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare p public.payment_orders;
begin
  p := private.payment_lock(p_id);
  if not private.has_perm(p.organization_id, 'finance', 'edit') then raise exception 'Seu papel não permite confirmar pagamentos' using errcode = '42501'; end if;
  if p.status <> 'autorizado' then raise exception 'Só pagamentos autorizados podem ser confirmados' using errcode = '23514'; end if;
  if p_date is null or p_date > current_date + 1 then raise exception 'Informe a data em que o pagamento foi feito' using errcode = '23514'; end if;
  if p_document is not null and not exists (select 1 from public.documents where id = p_document and organization_id = p.organization_id) then raise exception 'Comprovante não encontrado' using errcode = 'P0002'; end if;
  if p_account is not null and not exists (select 1 from public.financial_accounts where id = p_account and organization_id = p.organization_id) then raise exception 'Conta não encontrada' using errcode = 'P0002'; end if;
  perform private.payment_settle(p, p_date, p_account, 'confirmado_manualmente', 'usuario', p_note);
  if p_document is not null then update public.payment_orders set proof_document_id = p_document where id = p.id; end if;
end $$;

create or replace function public.payment_cancel(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare p public.payment_orders;
begin
  p := private.payment_lock(p_id);
  if not private.has_perm(p.organization_id, 'finance', 'edit') then raise exception 'Seu papel não permite cancelar pagamentos' using errcode = '42501'; end if;
  if p.status not in ('aguardando_autorizacao','autorizado') then raise exception 'Este pagamento não pode mais ser cancelado aqui' using errcode = '23514'; end if;
  if coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Escreva o motivo' using errcode = '23514'; end if;
  update public.payment_orders set status = 'cancelado', updated_at = now() where id = p.id;
  perform private.payment_log(p.organization_id, p.id, 'cancelado', p_note);
end $$;

create or replace function public.payment_refund(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare p public.payment_orders;
begin
  p := private.payment_lock(p_id);
  if not public.can_approve_payment(p.organization_id) then raise exception 'Só quem aprova pagamentos pode registrar estorno' using errcode = '42501'; end if;
  if p.status <> 'concluido' then raise exception 'Só pagamentos concluídos podem ser estornados' using errcode = '23514'; end if;
  if coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Escreva o motivo do estorno' using errcode = '23514'; end if;
  perform set_config('app.payment_flow', 'on', true);
  update public.transactions set status = 'pendente', paid_date = null where id = p.transaction_id;
  perform set_config('app.payment_flow', 'off', true);
  update public.bank_transactions set status = 'pendente', transaction_id = null, reconciled_at = null, reconciled_by = null where transaction_id = p.transaction_id;
  update public.payment_orders set status = 'estornado', updated_at = now() where id = p.id;
  perform private.payment_log(p.organization_id, p.id, 'estornado', p_note);
end $$;

-- somente servidor (provedor bancário): inicia e atualiza; nunca conclui sem estado final do provedor
create or replace function public.payment_provider_update(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare o public.payment_orders; st text := p->>'status';
begin
  select * into o from public.payment_orders where id = p_id for update;
  if not found then raise exception 'Pagamento não encontrado' using errcode = 'P0002'; end if;
  if st = 'processando' then
    if o.status not in ('autorizado','processando') then raise exception 'Pagamento sem aprovação interna' using errcode = '23514'; end if;
    update public.payment_orders set status = 'processando', bank_status = 'aguardando_banco', provider = coalesce(p->>'provider', provider), provider_request_id = coalesce(p->>'provider_request_id', provider_request_id), provider_status = p->>'provider_status',
      payment_url = coalesce(p->>'payment_url', payment_url), environment = coalesce(p->>'environment', environment), error = null, updated_at = now() where id = o.id;
    if o.status <> 'processando' then perform private.payment_log(o.organization_id, o.id, 'processando', 'Enviado ao banco para autorização', 'provedor'); end if;
  elsif st = 'concluido' then
    if o.status = 'concluido' then return 'ja_concluido'; end if;
    if o.status <> 'processando' then raise exception 'Pagamento não está em processamento' using errcode = '23514'; end if;
    if o.environment = 'sandbox' then -- ambiente de testes nunca baixa conta real
      update public.payment_orders set status = 'autorizado', bank_status = 'nao_iniciada', provider_status = p->>'provider_status', error = 'Teste concluído no ambiente de testes do banco; a conta continua em aberto', updated_at = now(), provider_request_id = null where id = o.id;
      perform private.payment_log(o.organization_id, o.id, 'autorizado', 'Teste concluído no ambiente de testes (sandbox); nenhum valor foi movimentado', 'provedor');
      return 'sandbox';
    end if;
    update public.payment_orders set provider_payment_id = p->>'provider_payment_id', provider_status = p->>'provider_status' where id = o.id returning * into o;
    perform private.payment_settle(o, coalesce((p->>'paid_at')::date, current_date), null, 'autorizada', 'provedor', null);
  elsif st = 'falhou' then
    if o.status = 'concluido' then return 'ja_concluido'; end if;
    if o.status <> 'processando' then return 'ignorado'; end if;
    -- a aprovação interna continua valendo: pode tentar de novo
    update public.payment_orders set status = 'autorizado', bank_status = 'recusada', provider_status = p->>'provider_status', error = left(p->>'error', 1000), provider_request_id = null, idempotency_key = gen_random_uuid(), payment_url = null, updated_at = now() where id = o.id;
    perform private.payment_log(o.organization_id, o.id, 'autorizado', 'O banco não concluiu: ' || coalesce(p->>'error', p->>'provider_status', 'sem detalhe'), 'provedor');
  else raise exception 'Estado inválido' using errcode = '22023'; end if;
  return st;
end $$;

-- contas a pagar para revisão (semanal ou a qualquer momento)
create or replace function public.payment_review(p_org uuid, p_farm uuid default null, p_horizon int default null)
returns table (transaction_id uuid, description text, amount numeric, due_date date, days int, highlight boolean, overdue boolean, farm_id uuid, contact_id uuid, contact_name text, category_name text, payment_method text, invoice_id uuid, invoice_number text, invoice_document_id uuid,
  charge_id uuid, charge_kind text, charge_document_id uuid, purchase_order_id uuid, purchase_request_id uuid, payment_id uuid, payment_status text, bank_status text, possible_duplicate boolean)
language sql stable security invoker set search_path = '' as $$
  with s as (select coalesce(p_horizon, review_horizon_days)::int h, highlight_days::int hl from public.approval_settings where organization_id = p_org), today as (select (now() at time zone 'America/Sao_Paulo')::date d)
  select t.id, t.description, t.amount, t.due_date, t.due_date - today.d, t.due_date <= today.d + s.hl, t.due_date < today.d, t.farm_id, t.contact_id, c.name, k.name, t.payment_method, t.invoice_id, i.number, coalesce(i.document_id, i.xml_document_id),
    ch.id, ch.kind, ch.document_id, t.purchase_order_id, po.request_id, p.id, p.status, p.bank_status,
    exists (select 1 from public.transactions d where d.organization_id = t.organization_id and d.id <> t.id and d.kind = 'despesa' and d.status <> 'cancelado' and d.archived_at is null and d.amount = t.amount and d.contact_id = t.contact_id
      and d.due_date between t.due_date - 5 and t.due_date + 5 and (d.installment_group is null or d.installment_group is distinct from t.installment_group))
  from public.transactions t cross join s cross join today
  left join public.contacts c on c.id = t.contact_id join public.financial_categories k on k.id = t.category_id left join public.invoices i on i.id = t.invoice_id left join public.purchase_orders po on po.id = t.purchase_order_id
  left join lateral (select x.id, x.kind, x.document_id from public.invoice_charges x where x.transaction_id = t.id order by x.kind limit 1) ch on true
  left join lateral (select y.id, y.status, y.bank_status from public.payment_orders y where y.transaction_id = t.id and y.status in ('aguardando_autorizacao','autorizado','processando') limit 1) p on true
  where t.organization_id = p_org and t.kind = 'despesa' and t.status = 'pendente' and t.archived_at is null and (p_farm is null or t.farm_id = p_farm) and (t.due_date <= today.d + s.h or p.id is not null)
  order by t.due_date, t.amount desc limit 500;
$$;

-- aviso semanal ao(s) aprovador(es) e aviso imediato para contas incluídas fora da rotina
create or replace function private.notify_payment_review() returns int language plpgsql security definer set search_path = '' as $$
declare s record; r record; n int := 0; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for s in select a.* from public.approval_settings a join public.organizations o on o.id = a.organization_id where a.weekly_review_enabled and a.weekly_review_dow = extract(dow from today) loop
    select count(*) c, coalesce(sum(amount), 0) v, count(*) filter (where due_date <= today + s.highlight_days) u, coalesce(sum(amount) filter (where due_date <= today + s.highlight_days), 0) uv into r
    from public.transactions where organization_id = s.organization_id and kind = 'despesa' and status = 'pendente' and archived_at is null and not is_demo and due_date <= today + s.review_horizon_days;
    continue when r.c = 0;
    n := n + private.notify_roles(s.organization_id, null, s.payment_approver_roles, 'financeiro', case when r.u > 0 then 'alta' else 'media' end, format('Pagamentos da semana: %s conta(s), R$ %s', r.c, to_char(r.v, 'FM999G999G990D00')),
      case when r.u > 0 then format('%s vencida(s) ou vencendo em até %s dias: R$ %s', r.u, s.highlight_days, to_char(r.uv, 'FM999G999G990D00')) else 'Nenhuma com vencimento urgente' end, '/financeiro?aba=aprovar', format('pay-week:%s:%s', s.organization_id, today));
  end loop;
  return n;
end $$;
revoke all on function private.notify_payment_review() from public, anon, authenticated;
select cron.schedule('agro-payment-review', '0 10 * * *', 'select private.notify_payment_review()');

create or replace function private.notify_urgent_bills() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is null then return null; end if;
  for r in select n.organization_id, count(*) c, sum(n.amount) v, min(n.id::text) k, min(n.description) d, s.payment_approver_roles roles from new_rows n join public.approval_settings s on s.organization_id = n.organization_id
    where n.kind = 'despesa' and n.status = 'pendente' and not n.is_demo and n.due_date <= today + s.highlight_days group by n.organization_id, s.payment_approver_roles loop
    if not public.can_approve_payment(r.organization_id) then
      perform private.notify_roles(r.organization_id, null, r.roles, 'financeiro', 'alta', case when r.c = 1 then format('Conta urgente incluída: %s', r.d) else format('%s contas urgentes incluídas', r.c) end,
        format('R$ %s com vencimento nos próximos dias', to_char(r.v, 'FM999G999G990D00')), '/financeiro?aba=aprovar', 'pay-urgent:' || r.k);
    end if;
  end loop;
  return null;
end $$;
create trigger transactions_urgent after insert on public.transactions referencing new table as new_rows for each statement execute function private.notify_urgent_bills();

-- ---------------------------------------------------------------------------
-- Extratos e conciliação
-- ---------------------------------------------------------------------------
create or replace function private.import_bank_rows(p_org uuid, p_account uuid, p jsonb, p_user uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare imp uuid; tot int; ins int;
begin
  tot := jsonb_array_length(coalesce(p->'rows', '[]'));
  if tot not between 1 and 5000 then raise exception 'O extrato precisa ter de 1 a 5.000 movimentos por arquivo' using errcode = '54000'; end if;
  insert into public.bank_statement_imports (organization_id, account_id, source, file_name, file_hash, total_rows, created_by) values (p_org, p_account, p->>'source', left(p->>'file_name', 200), p->>'file_hash', tot, p_user) returning id into imp;
  with raw as (
    select (x->>'date')::date d, round((x->>'amount')::numeric, 2) a, left(coalesce(nullif(btrim(x->>'description'), ''), 'Sem descrição'), 300) ds, left(x->>'document', 60) doc, nullif(x->>'fitid', '') fid, ord from jsonb_array_elements(p->'rows') with ordinality e(x, ord)
  ), num as (select *, row_number() over (partition by d, a, lower(ds), coalesce(fid, '') order by ord) occ from raw where a <> 0 and d is not null)
  insert into public.bank_transactions (organization_id, account_id, import_id, posted_at, amount, description, document, fingerprint, provider_id, possible_duplicate)
  select p_org, p_account, imp, d, a, ds, doc, case when p->>'source' = 'open_finance' and fid is not null then 'of:' || fid else md5(concat_ws('|', d, a, lower(ds), fid, occ)) end, case when p->>'source' = 'open_finance' then fid end,
    exists (select 1 from public.bank_transactions b join public.bank_statement_imports bi on bi.id = b.import_id where b.account_id = p_account and b.posted_at = num.d and b.amount = num.a and bi.source <> p->>'source')
  from num on conflict (account_id, fingerprint) do nothing;
  get diagnostics ins = row_count;
  update public.bank_statement_imports set new_rows = ins, duplicate_rows = tot - ins, period_start = (select min((x->>'date')::date) from jsonb_array_elements(p->'rows') x), period_end = (select max((x->>'date')::date) from jsonb_array_elements(p->'rows') x) where id = imp;
  if p->>'balance' is not null and p->>'balance_at' is not null then
    update public.financial_accounts set bank_balance = (p->>'balance')::numeric, bank_balance_at = (p->>'balance_at')::timestamptz, bank_balance_source = case when p->>'source' = 'open_finance' then 'open_finance' else 'extrato' end
    where id = p_account and (bank_balance_at is null or bank_balance_at <= (p->>'balance_at')::timestamptz);
  end if;
  return jsonb_build_object('import_id', imp, 'total', tot, 'new', ins, 'duplicates', tot - ins);
end $$;

create or replace function public.bank_import_statement(p_account uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.financial_accounts;
begin
  select * into a from public.financial_accounts where id = p_account;
  if not found or not private.has_perm(a.organization_id, 'finance', 'create') then raise exception 'Conta não encontrada' using errcode = 'P0002'; end if;
  if p->>'source' not in ('ofx','csv','xlsx') then raise exception 'Formato de extrato inválido' using errcode = '22023'; end if;
  return private.import_bank_rows(a.organization_id, a.id, p, auth.uid());
end $$;
create or replace function public.bank_import_open_finance(p_account uuid, p jsonb) returns jsonb language sql security definer set search_path = '' as $$
  select private.import_bank_rows(a.organization_id, a.id, p || '{"source":"open_finance"}', null) from public.financial_accounts a where a.id = p_account;
$$;

create or replace function public.bank_suggestions(p_account uuid) returns table (bank_transaction_id uuid, transaction_id uuid, description text, amount numeric, ref_date date, status text, contact_name text, days int, score int)
language sql stable security invoker set search_path = '' as $$
  select b.id, m.id, m.description, m.amount, m.ref, m.status, m.name, m.days, m.score from public.bank_transactions b
  cross join lateral (
    select t.id, t.description, t.amount, coalesce(t.paid_date, t.due_date) ref, t.status, c.name, abs(coalesce(t.paid_date, t.due_date) - b.posted_at) days,
      greatest(0, 70 - 5 * abs(coalesce(t.paid_date, t.due_date) - b.posted_at)) + case when t.account_id = b.account_id then 10 else 0 end
      + case when c.name is not null and lower(b.description) like '%' || lower(split_part(c.name, ' ', 1)) || '%' and char_length(split_part(c.name, ' ', 1)) > 2 then 20 else 0 end as score
    from public.transactions t left join public.contacts c on c.id = t.contact_id
    where t.organization_id = b.organization_id and t.archived_at is null and t.status in ('pago','pendente') and t.kind = case when b.amount > 0 then 'receita' else 'despesa' end and t.amount = abs(b.amount)
      and coalesce(t.paid_date, t.due_date) between b.posted_at - 15 and b.posted_at + 15 and (t.status = 'pendente' or t.account_id is null or t.account_id = b.account_id)
      and not exists (select 1 from public.bank_transactions z where z.transaction_id = t.id)
    order by score desc, days limit 3) m
  where b.account_id = p_account and b.status = 'pendente' order by b.posted_at desc limit 1500;
$$;

create or replace function public.bank_reconcile(p_bank uuid, p_transaction uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bank_transactions; t public.transactions; o public.payment_orders; roles public.app_role[];
begin
  select * into b from public.bank_transactions where id = p_bank for update;
  if not found or not private.has_perm(b.organization_id, 'finance', 'view') then raise exception 'Movimento não encontrado' using errcode = 'P0002'; end if;
  if not private.has_perm(b.organization_id, 'finance', 'edit') then raise exception 'Seu papel não permite conciliar' using errcode = '42501'; end if;
  if b.status = 'conciliado' then raise exception 'Este movimento já foi conciliado' using errcode = '23514'; end if;
  select * into t from public.transactions where id = p_transaction and organization_id = b.organization_id for update;
  if not found or not private.can_access_farm(t.organization_id, t.farm_id) then raise exception 'Lançamento não encontrado' using errcode = 'P0002'; end if;
  if t.status = 'cancelado' or t.archived_at is not null then raise exception 'O lançamento está cancelado' using errcode = '23514'; end if;
  if (t.kind = 'receita') <> (b.amount > 0) then raise exception 'Entrada do banco só combina com receita, e saída com despesa' using errcode = '23514'; end if;
  if t.amount <> abs(b.amount) then raise exception 'Valores diferentes: banco R$ %, lançamento R$ %. Ajuste o lançamento antes de conciliar', abs(b.amount), t.amount using errcode = '23514'; end if;
  if exists (select 1 from public.bank_transactions where transaction_id = t.id) then raise exception 'O lançamento já está conciliado com outro movimento' using errcode = '23505'; end if;
  if t.status = 'pendente' then
    select * into o from public.payment_orders where transaction_id = t.id and status in ('aguardando_autorizacao','autorizado','processando') for update;
    if found and o.status <> 'aguardando_autorizacao' then
      perform private.payment_settle(o, b.posted_at, b.account_id, 'confirmado_extrato', 'extrato', 'Confirmado pelo extrato bancário');
    else
      -- o dinheiro já saiu do banco: registra o fato e avisa quem aprova
      perform set_config('app.payment_flow', 'on', true);
      update public.transactions set status = 'pago', paid_date = b.posted_at, account_id = b.account_id where id = t.id;
      perform set_config('app.payment_flow', 'off', true);
      if o.id is not null then
        update public.payment_orders set status = 'cancelado', updated_at = now() where id = o.id;
        perform private.payment_log(o.organization_id, o.id, 'cancelado', 'Pago no banco antes da aprovação (identificado no extrato)', 'extrato');
      end if;
      if t.kind = 'despesa' and not public.can_approve_payment(t.organization_id) then
        select payment_approver_roles into roles from public.approval_settings where organization_id = t.organization_id;
        perform private.notify_roles(t.organization_id, t.farm_id, roles, 'financeiro', 'alta', format('Saída no banco sem aprovação: %s', t.description), format('R$ %s em %s', to_char(t.amount, 'FM999G999G990D00'), to_char(b.posted_at, 'DD/MM/YYYY')), '/financeiro?aba=conciliacao', 'pay-noapproval:' || t.id);
      end if;
    end if;
  else
    update public.transactions set account_id = b.account_id where id = t.id and account_id is null;
  end if;
  update public.bank_transactions set status = 'conciliado', transaction_id = t.id, reconciled_by = auth.uid(), reconciled_at = now(), note = null where id = b.id;
end $$;

create or replace function public.bank_set_status(p_bank uuid, p_action text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bank_transactions;
begin
  select * into b from public.bank_transactions where id = p_bank for update;
  if not found or not private.has_perm(b.organization_id, 'finance', 'view') then raise exception 'Movimento não encontrado' using errcode = 'P0002'; end if;
  if not private.has_perm(b.organization_id, 'finance', 'edit') then raise exception 'Seu papel não permite conciliar' using errcode = '42501'; end if;
  if p_action = 'ignorar' and b.status = 'pendente' then
    if coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Escreva o motivo (ex.: transferência entre contas)' using errcode = '23514'; end if;
    update public.bank_transactions set status = 'ignorado', note = left(p_note, 500), reconciled_by = auth.uid(), reconciled_at = now() where id = b.id;
  elsif p_action = 'reabrir' and b.status in ('ignorado','conciliado') then -- o lançamento continua como está
    update public.bank_transactions set status = 'pendente', transaction_id = null, note = null, reconciled_by = null, reconciled_at = null where id = b.id;
  else raise exception 'Ação inválida para a situação atual' using errcode = '23514'; end if;
end $$;

create or replace function public.bank_create_entry(p_bank uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.bank_transactions; t uuid;
begin
  select * into b from public.bank_transactions where id = p_bank for update;
  if not found or not private.has_perm(b.organization_id, 'finance', 'view') then raise exception 'Movimento não encontrado' using errcode = 'P0002'; end if;
  if not private.has_perm(b.organization_id, 'finance', 'create') then raise exception 'Seu papel não permite lançar' using errcode = '42501'; end if;
  if b.status <> 'pendente' then raise exception 'Este movimento já foi tratado' using errcode = '23514'; end if;
  insert into public.transactions (organization_id, farm_id, season_id, category_id, contact_id, account_id, kind, description, amount, issue_date, due_date, status, document_number)
  values (b.organization_id, nullif(p->>'farm_id', '')::uuid, nullif(p->>'season_id', '')::uuid, (p->>'category_id')::uuid, nullif(p->>'contact_id', '')::uuid, b.account_id, case when b.amount > 0 then 'receita' else 'despesa' end,
    left(coalesce(nullif(btrim(p->>'description'), ''), b.description), 240), abs(b.amount), b.posted_at, b.posted_at, 'pendente', b.document) returning id into t;
  if not private.can_access_farm(b.organization_id, (select farm_id from public.transactions where id = t)) then raise exception 'Sem acesso à propriedade informada' using errcode = '42501'; end if;
  perform public.bank_reconcile(b.id, t);
  return t;
end $$;

-- saldos calculados no banco de dados (antes eram somados no navegador)
create or replace view public.account_balances with (security_invoker = true) as
select a.id, a.organization_id, a.name, a.kind, a.bank, a.agency, a.number_masked, a.initial_balance, a.is_demo, a.archived_at, a.bank_balance, a.bank_balance_at, a.bank_balance_source, a.connection_id,
  k.status as connection_status, k.institution, k.last_sync_at, k.environment,
  a.initial_balance + coalesce(t.net, 0) as balance, t.last_movement, coalesce(b.pending, 0)::int as to_reconcile, b.last_posted
from public.financial_accounts a left join public.bank_connections k on k.id = a.connection_id
left join lateral (select sum(case when x.kind = 'receita' then x.amount else -x.amount end) net, max(x.paid_date) last_movement from public.transactions x where x.account_id = a.id and x.status = 'pago' and x.archived_at is null) t on true
left join lateral (select count(*) filter (where y.status = 'pendente') pending, max(y.posted_at) last_posted from public.bank_transactions y where y.account_id = a.id) b on true;
revoke all on public.account_balances from anon, authenticated; grant select on public.account_balances to authenticated;

create or replace view public.transactions_v with (security_invoker = true) as
select t.id, t.organization_id, t.farm_id, t.season_id, t.field_id, t.crop_id, t.cost_center_id, t.category_id, t.contact_id, t.account_id, t.activity_id, t.kind, t.description, t.amount, t.quantity, t.quantity_unit, t.issue_date, t.due_date, t.paid_date, t.status,
  t.payment_method, t.document_number, t.installment_number, t.installment_count, t.installment_group, t.notes, t.is_demo, t.archived_at, t.created_by, t.updated_by, t.created_at, t.updated_at, t.budget_line_id, t.equipment_id, t.loan_id,
  case when t.status = 'pago' then 'pago' when t.status = 'cancelado' then 'cancelado' when t.due_date < current_date then 'vencido' when t.due_date <= current_date + 7 then 'vence_em_breve' else 'em_aberto' end as situation,
  c.name as category_name, t.purchase_order_id, t.invoice_id, t.rural_book, t.rural_doc_type, c.slug as category_slug, p.id as payment_id, p.status as payment_status
from public.transactions t join public.financial_categories c on c.id = t.category_id
left join public.payment_orders p on p.transaction_id = t.id and p.status in ('aguardando_autorizacao','autorizado','processando','concluido');

create index if not exists transactions_match_idx on public.transactions (organization_id, kind, amount);

do $$
declare f text;
begin
  foreach f in array array['can_approve_payment(uuid)','payment_request(uuid,jsonb)','payment_decide(uuid[],text,text)','payment_confirm(uuid,date,uuid,uuid,text)','payment_cancel(uuid,text)','payment_refund(uuid,text)','payment_review(uuid,uuid,int)',
    'bank_import_statement(uuid,jsonb)','bank_suggestions(uuid)','bank_reconcile(uuid,uuid)','bank_set_status(uuid,text,text)','bank_create_entry(uuid,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['payment_provider_update(uuid,jsonb)','bank_import_open_finance(uuid,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
