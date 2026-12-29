-- AgroCentral — Compras (1/2): permissões, política de aprovação, tabelas e RLS.
-- Só acrescenta estruturas; nenhum dado existente é alterado. Reversão em docs/EXPANSAO.md.
-- Toda mudança de etapa passa por RPC no servidor; as tabelas só têm política de leitura para o cliente.

insert into public.role_permissions (role, module, actions) values
  ('owner', 'purchases', '{view,create,edit,delete,export,admin}'),
  ('admin', 'purchases', '{view,create,edit,delete,export,admin}'),
  ('manager', 'purchases', '{view,create,edit,export}'),
  ('finance', 'purchases', '{view,create,edit,export}'),
  ('agronomist', 'purchases', '{view,create}'),
  ('operator', 'purchases', '{view,create}'),
  ('viewer', 'purchases', '{view}'),
  ('owner', 'fiscal', '{view,create,edit,delete,export,admin}'),
  ('admin', 'fiscal', '{view,create,edit,delete,export,admin}'),
  ('finance', 'fiscal', '{view,create,edit,delete,export}'),
  ('manager', 'fiscal', '{view,export}'),
  ('viewer', 'fiscal', '{view}')
on conflict (role, module) do update set actions = excluded.actions;

alter table public.organizations alter column enabled_modules set default
  '{dashboard,farms,fields,seasons,activities,tasks,team,finance,budget,purchases,fiscal,inventory,equipment,documents,weather,market,marketplace,calculators,reports,notifications}'::text[];
update public.organizations set enabled_modules = array_append(enabled_modules, 'purchases') where not 'purchases' = any (enabled_modules);
update public.organizations set enabled_modules = array_append(enabled_modules, 'fiscal') where not 'fiscal' = any (enabled_modules);

alter table public.notifications drop constraint notifications_category_check;
alter table public.notifications add constraint notifications_category_check
  check (category in ('clima','mercado','financeiro','estoque','maquinas','safras','tarefas','marketplace','documentos','sistema','compras','fiscal'));
alter table public.notification_preferences drop constraint notification_preferences_category_check;
alter table public.notification_preferences add constraint notification_preferences_category_check
  check (category in ('clima','mercado','financeiro','estoque','maquinas','safras','tarefas','marketplace','documentos','sistema','compras','fiscal'));

-- Política de aprovação da empresa (só o proprietário altera)
create table public.approval_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  purchase_approver_roles public.app_role[] not null default '{owner}' check (cardinality(purchase_approver_roles) between 1 and 4),
  -- gerente/financeiro/administrador podem aprovar sozinhos compras até este valor (0 = nunca)
  purchase_manager_limit numeric(14,2) not null default 0 check (purchase_manager_limit >= 0),
  payment_approver_roles public.app_role[] not null default '{owner}' check (cardinality(payment_approver_roles) between 1 and 4),
  -- despesas a partir deste valor só são baixadas por quem não é aprovador depois de aprovadas (0 = todas)
  payment_approval_min numeric(14,2) not null default 0 check (payment_approval_min >= 0),
  weekly_review_enabled boolean not null default true,
  weekly_review_dow smallint not null default 1 check (weekly_review_dow between 0 and 6),
  review_horizon_days smallint not null default 7 check (review_horizon_days between 1 and 60),
  highlight_days smallint not null default 2 check (highlight_days between 0 and 30),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.approval_settings (organization_id) select id from public.organizations;
alter table public.approval_settings enable row level security;
create policy approval_settings_select on public.approval_settings for select to authenticated using (private.is_org_member(organization_id));
create policy approval_settings_update on public.approval_settings for update to authenticated
  using (private.has_role(organization_id, '{owner}'::public.app_role[])) with check (private.has_role(organization_id, '{owner}'::public.app_role[]));
revoke all on public.approval_settings from anon;
revoke insert, delete, truncate on public.approval_settings from authenticated;

create or replace function private.approval_settings_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.organization_id is distinct from old.organization_id then raise exception 'organization_id não pode ser alterado' using errcode = '42501'; end if;
  if not ('owner'::public.app_role = any (new.purchase_approver_roles) and 'owner'::public.app_role = any (new.payment_approver_roles)) then
    raise exception 'O proprietário precisa continuar entre os aprovadores' using errcode = '23514';
  end if;
  if (new.purchase_approver_roles || new.payment_approver_roles) && '{operator,viewer}'::public.app_role[] then
    raise exception 'Operador e visualizador não podem aprovar' using errcode = '23514';
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
create trigger approval_settings_guard before update on public.approval_settings for each row execute function private.approval_settings_guard();

create or replace function private.approval_settings_new_org() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.approval_settings (organization_id) values (new.id) on conflict do nothing;
  return null;
end $$;
create trigger organizations_approval_settings after insert on public.organizations for each row execute function private.approval_settings_new_org();

create table private.counters (organization_id uuid not null references public.organizations(id) on delete cascade, kind text not null, value int not null default 0, primary key (organization_id, kind));
create or replace function private.next_number(p_org uuid, p_kind text) returns int language sql security definer set search_path = '' as $$
  insert into private.counters as c (organization_id, kind, value) values (p_org, p_kind, 1)
  on conflict (organization_id, kind) do update set value = c.value + 1 returning value;
$$;

create or replace function private.my_role(p_org uuid) returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.memberships where organization_id = p_org and user_id = (select auth.uid()) and status = 'active' limit 1;
$$;

create or replace function private.notify_roles(p_org uuid, p_farm uuid, p_roles public.app_role[], p_category text, p_priority text, p_title text, p_body text, p_link text, p_dedup text)
returns int language plpgsql security definer set search_path = '' as $$
declare m record; n int := 0;
begin
  for m in select mb.user_id from public.memberships mb where mb.organization_id = p_org and mb.status = 'active' and mb.role = any (p_roles)
      and (mb.all_farms or p_farm is null or exists (select 1 from public.membership_farms mf where mf.membership_id = mb.id and mf.farm_id = p_farm)) loop
    if private.notify(m.user_id, p_org, p_category, p_priority, p_title, p_body, p_link, p_dedup, 'AgroCentral') then n := n + 1; end if;
  end loop;
  return n;
end $$;

create table public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number int not null,
  farm_id uuid, season_id uuid, field_id uuid,
  category text not null check (category in ('fertilizante','semente','defensivo','combustivel','peca','manutencao','escritorio','outro')),
  purpose text not null check (char_length(btrim(purpose)) between 2 and 500),
  urgency text not null default 'normal' check (urgency in ('baixa','normal','alta','urgente')),
  needed_by date,
  notes text check (char_length(notes) <= 2000),
  status text not null default 'solicitada' check (status in ('solicitada','em_cotacao','aguardando_aprovacao','ajuste_solicitado','aprovada','recusada','comprada','entregue_parcial','entregue','cancelada')),
  round int not null default 1,
  chosen_quote_id uuid,
  approved_amount numeric(14,2),
  requested_by uuid references auth.users(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  is_demo boolean not null default false,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, number),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id),
  foreign key (organization_id, season_id) references public.seasons (organization_id, id),
  foreign key (organization_id, field_id) references public.fields (organization_id, id)
);
create index purchase_requests_list on public.purchase_requests (organization_id, status, created_at desc);
create index on public.purchase_requests (organization_id, farm_id);
create index on public.purchase_requests (organization_id, season_id);
create index on public.purchase_requests (organization_id, field_id);

create table public.purchase_request_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  item_id uuid,
  description text not null check (char_length(btrim(description)) between 2 and 160),
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null check (unit in ('kg','t','g','L','mL','un','sc','cx','m','bag')),
  position int not null default 1,
  unique (organization_id, id),
  foreign key (organization_id, request_id) references public.purchase_requests (organization_id, id) on delete cascade,
  foreign key (organization_id, item_id) references public.inventory_items (organization_id, id)
);
create index on public.purchase_request_items (organization_id, request_id);
create index on public.purchase_request_items (organization_id, item_id);

create table public.purchase_quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  supplier_id uuid not null,
  items_total numeric(14,2) not null default 0,
  freight numeric(14,2) not null default 0 check (freight >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  total numeric(14,2) not null default 0 check (total >= 0),
  payment_terms text check (char_length(payment_terms) <= 200),
  payment_method text check (payment_method in ('dinheiro','pix','boleto','transferencia','cartao','cheque','permuta','outro')),
  installments int not null default 1 check (installments between 1 and 60),
  first_due_days int not null default 30 check (first_due_days between 0 and 720),
  delivery_days int check (delivery_days between 0 and 720),
  valid_until date,
  notes text check (char_length(notes) <= 2000),
  document_id uuid references public.documents(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (request_id, supplier_id),
  foreign key (organization_id, request_id) references public.purchase_requests (organization_id, id) on delete cascade,
  foreign key (organization_id, supplier_id) references public.contacts (organization_id, id)
);
create index on public.purchase_quotes (organization_id, request_id);
create index on public.purchase_quotes (organization_id, supplier_id);
create index on public.purchase_quotes (document_id);
alter table public.purchase_requests add constraint purchase_requests_chosen_quote_fk foreign key (chosen_quote_id) references public.purchase_quotes(id) on delete set null;
create index on public.purchase_requests (chosen_quote_id);

create table public.purchase_quote_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  quote_id uuid not null,
  request_item_id uuid not null,
  unit_price numeric(14,4) not null check (unit_price >= 0),
  brand text check (char_length(brand) <= 120),
  unique (quote_id, request_item_id),
  foreign key (organization_id, quote_id) references public.purchase_quotes (organization_id, id) on delete cascade,
  foreign key (organization_id, request_item_id) references public.purchase_request_items (organization_id, id) on delete cascade
);
create index on public.purchase_quote_items (organization_id, quote_id);
create index on public.purchase_quote_items (organization_id, request_item_id);

create table public.purchase_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  request_id uuid not null,
  action text not null check (action in ('solicitada','editada','cotacao','cotacao_removida','enviada','aprovada','recusada','ajuste_solicitado','pedido','recebimento','financeiro','nota','cancelada')),
  note text check (char_length(note) <= 1000),
  quote_id uuid,
  amount numeric(14,2),
  actor uuid references auth.users(id) on delete set null,
  actor_role public.app_role,
  at timestamptz not null default now(),
  foreign key (organization_id, request_id) references public.purchase_requests (organization_id, id) on delete cascade
);
create index on public.purchase_events (organization_id, request_id, at);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  number int not null,
  request_id uuid not null unique,
  quote_id uuid,
  supplier_id uuid not null,
  farm_id uuid, season_id uuid, field_id uuid,
  category text not null,
  ordered_at date not null default current_date,
  expected_date date,
  items_total numeric(14,2) not null, freight numeric(14,2) not null default 0, discount numeric(14,2) not null default 0, total numeric(14,2) not null,
  payment_terms text, payment_method text, installments int not null default 1, first_due_date date,
  status text not null default 'aberta' check (status in ('aberta','parcial','recebida','cancelada')),
  payables_at timestamptz,
  notes text check (char_length(notes) <= 2000),
  is_demo boolean not null default false,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, number),
  foreign key (organization_id, request_id) references public.purchase_requests (organization_id, id) on delete cascade,
  foreign key (organization_id, supplier_id) references public.contacts (organization_id, id),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id),
  foreign key (organization_id, season_id) references public.seasons (organization_id, id),
  foreign key (organization_id, field_id) references public.fields (organization_id, id)
);
create index on public.purchase_orders (organization_id, supplier_id);
create index on public.purchase_orders (organization_id, status, expected_date);
create index on public.purchase_orders (organization_id, farm_id);
create index on public.purchase_orders (organization_id, season_id);
create index on public.purchase_orders (organization_id, field_id);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  request_item_id uuid,
  item_id uuid,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  unit_price numeric(14,4) not null check (unit_price >= 0),
  received_quantity numeric(14,3) not null default 0 check (received_quantity >= 0 and received_quantity <= quantity),
  position int not null default 1,
  unique (organization_id, id),
  foreign key (organization_id, order_id) references public.purchase_orders (organization_id, id) on delete cascade,
  foreign key (organization_id, item_id) references public.inventory_items (organization_id, id)
);
create index on public.purchase_order_items (organization_id, order_id);
create index on public.purchase_order_items (organization_id, item_id);

create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  received_at date not null default current_date,
  document_number text check (char_length(document_number) <= 60),
  notes text check (char_length(notes) <= 1000),
  request_key uuid not null,
  received_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id), unique (order_id, request_key),
  foreign key (organization_id, order_id) references public.purchase_orders (organization_id, id) on delete cascade
);
create index on public.purchase_receipts (organization_id, order_id);

create table public.purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  receipt_id uuid not null,
  order_item_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  lot_code text, expires_at date,
  stock_movement_id uuid references public.stock_movements(id) on delete set null,
  foreign key (organization_id, receipt_id) references public.purchase_receipts (organization_id, id) on delete cascade,
  foreign key (organization_id, order_item_id) references public.purchase_order_items (organization_id, id) on delete cascade
);
create index on public.purchase_receipt_items (organization_id, receipt_id);
create index on public.purchase_receipt_items (organization_id, order_item_id);
create index on public.purchase_receipt_items (stock_movement_id);

alter table public.transactions add column purchase_order_id uuid references public.purchase_orders(id) on delete set null;
-- impede gerar duas vezes a mesma parcela do mesmo pedido
create unique index transactions_purchase_installment on public.transactions (purchase_order_id, installment_number)
  where purchase_order_id is not null and status <> 'cancelado';
create index transactions_purchase_order_idx on public.transactions (purchase_order_id);

do $$
declare t text;
begin
  foreach t in array array['purchase_requests','purchase_request_items','purchase_quotes','purchase_quote_items','purchase_events','purchase_orders','purchase_order_items','purchase_receipts','purchase_receipt_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;
create policy purchase_requests_select on public.purchase_requests for select to authenticated
  using (private.has_perm(organization_id, 'purchases', 'view') and private.can_access_farm(organization_id, farm_id));
create policy purchase_orders_select on public.purchase_orders for select to authenticated
  using (private.has_perm(organization_id, 'purchases', 'view') and private.can_access_farm(organization_id, farm_id));
-- filhos: visíveis quando o registro principal é visível (a política do pai é aplicada na subconsulta)
create policy purchase_request_items_select on public.purchase_request_items for select to authenticated using (exists (select 1 from public.purchase_requests r where r.id = request_id));
create policy purchase_quotes_select on public.purchase_quotes for select to authenticated using (exists (select 1 from public.purchase_requests r where r.id = request_id));
create policy purchase_quote_items_select on public.purchase_quote_items for select to authenticated using (exists (select 1 from public.purchase_quotes q where q.id = quote_id));
create policy purchase_events_select on public.purchase_events for select to authenticated using (exists (select 1 from public.purchase_requests r where r.id = request_id));
create policy purchase_order_items_select on public.purchase_order_items for select to authenticated using (exists (select 1 from public.purchase_orders o where o.id = order_id));
create policy purchase_receipts_select on public.purchase_receipts for select to authenticated using (exists (select 1 from public.purchase_orders o where o.id = order_id));
create policy purchase_receipt_items_select on public.purchase_receipt_items for select to authenticated using (exists (select 1 from public.purchase_receipts r where r.id = receipt_id));

create trigger purchase_requests_links before insert or update on public.purchase_requests for each row execute function private.check_farm_links();
create trigger purchase_requests_touch before insert or update on public.purchase_requests for each row execute function private.touch_row();
create trigger purchase_quotes_touch before insert or update on public.purchase_quotes for each row execute function private.touch_row();
create trigger purchase_orders_touch before insert or update on public.purchase_orders for each row execute function private.touch_row();
create trigger purchase_requests_audit after insert or update or delete on public.purchase_requests for each row execute function private.audit_row();
create trigger purchase_quotes_audit after insert or update or delete on public.purchase_quotes for each row execute function private.audit_row();
create trigger purchase_orders_audit after insert or update or delete on public.purchase_orders for each row execute function private.audit_row();
