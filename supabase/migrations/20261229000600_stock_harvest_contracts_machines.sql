-- AgroCentral — Estoque por depósito, reservas, colheita → estoque, contratos de venda, custo de máquinas e resultado por safra.

-- Reforço da trava de pagamento: também cobre troca de tipo e aumento de valor em despesa já paga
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
      if new.status is distinct from old.status then raise exception 'A situação deste lançamento muda pela tela de Pagamentos' using errcode = '23514'; end if;
      if new.archived_at is not null and old.archived_at is null then raise exception 'Cancele a autorização de pagamento antes de excluir' using errcode = '23514'; end if;
    end if;
  end if;
  if new.kind = 'despesa' and new.status = 'pago' and auth.uid() is not null and (tg_op = 'INSERT' or old.status <> 'pago' or old.kind <> 'despesa' or new.amount > old.amount or new.organization_id <> old.organization_id) then
    if not public.can_approve_payment(new.organization_id) then
      select * into s from public.approval_settings where organization_id = new.organization_id;
      if new.amount >= coalesce(s.payment_approval_min, 0) then
        raise exception 'Esta despesa precisa da aprovação do responsável antes de ser marcada como paga. Lance como "a pagar" e envie para aprovação' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Saldo por depósito
-- ---------------------------------------------------------------------------
create table public.stock_balances (
  organization_id uuid not null, farm_id uuid, item_id uuid not null, location_id uuid not null,
  quantity numeric(14,3) not null default 0 check (quantity >= 0), updated_at timestamptz not null default now(),
  primary key (item_id, location_id),
  foreign key (organization_id, item_id) references public.inventory_items (organization_id, id) on delete cascade,
  foreign key (organization_id, location_id) references public.inventory_locations (organization_id, id) on delete cascade
);
create index on public.stock_balances (organization_id, location_id);
create index on public.stock_balances (organization_id, item_id);
alter table public.stock_balances enable row level security;
revoke all on public.stock_balances from anon; revoke insert, update, delete, truncate on public.stock_balances from authenticated;
create policy stock_balances_select on public.stock_balances for select to authenticated using (private.has_perm(organization_id, 'inventory', 'view') and private.can_access_farm(organization_id, farm_id));
insert into public.stock_balances (organization_id, farm_id, item_id, location_id, quantity)
  select organization_id, farm_id, id, location_id, current_quantity from public.inventory_items where location_id is not null and current_quantity > 0;

alter table public.stock_movements add column reason text check (reason in ('compra','consumo','perda','vencimento','devolucao','venda','colheita','inventario','maquina','outro'));
alter table public.inventory_items add column crop_id uuid references public.crops(id) on delete set null;
create index on public.inventory_items (crop_id);

create or replace function private.move_location(p_org uuid, p_farm uuid, p_item uuid, p_loc uuid, p_delta numeric) returns void language sql security definer set search_path = '' as $$
  insert into public.stock_balances (organization_id, farm_id, item_id, location_id, quantity) values (p_org, p_farm, p_item, p_loc, greatest(0, p_delta))
  on conflict (item_id, location_id) do update set quantity = greatest(0, public.stock_balances.quantity + p_delta), updated_at = now();
$$;

create or replace function private.apply_stock_movement() returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  it record; delta numeric; new_qty numeric; lot record; remaining numeric; take numeric; avail numeric; unalloc numeric; bal record;
begin
  select * into it from public.inventory_items where id = new.item_id for update;
  if not found then raise exception 'Item de estoque não encontrado' using errcode = '23503'; end if;
  if it.archived_at is not null then raise exception 'Item arquivado não aceita movimentações' using errcode = '23514'; end if;
  if new.farm_id is null then new.farm_id := it.farm_id; end if;

  delta := case new.kind when 'entrada' then new.quantity when 'saida' then -new.quantity when 'ajuste' then new.quantity else 0 end;
  new_qty := it.current_quantity + delta;
  if new_qty < 0 then
    raise exception 'Saldo insuficiente de "%": disponível % %, solicitado % %', it.name, it.current_quantity, it.unit, abs(delta), it.unit using errcode = '23514';
  end if;

  -- depósitos
  select it.current_quantity - coalesce(sum(quantity), 0) into unalloc from public.stock_balances where item_id = it.id;
  if new.kind = 'transferencia' then
    new.location_from_id := coalesce(new.location_from_id, case when it.location_id is distinct from new.location_to_id then it.location_id end);
    if new.location_from_id is not distinct from new.location_to_id then raise exception 'Escolha um depósito de destino diferente da origem' using errcode = '23514'; end if;
    select quantity into avail from public.stock_balances where item_id = it.id and location_id = new.location_from_id;
    if new.location_from_id is null or (avail is null and unalloc >= new.quantity) then avail := unalloc; new.location_from_id := null; end if;
    if coalesce(avail, 0) < new.quantity then raise exception 'O depósito de origem tem só % % de "%"', coalesce(avail, 0), it.unit, it.name using errcode = '23514'; end if;
    if new.location_from_id is not null then perform private.move_location(it.organization_id, it.farm_id, it.id, new.location_from_id, -new.quantity); end if;
    perform private.move_location(it.organization_id, it.farm_id, it.id, new.location_to_id, new.quantity);
  elsif delta > 0 then
    new.location_to_id := coalesce(new.location_to_id, it.location_id);
    if new.location_to_id is not null then perform private.move_location(it.organization_id, it.farm_id, it.id, new.location_to_id, delta); end if;
  elsif delta < 0 then
    if new.location_from_id is not null then
      select quantity into avail from public.stock_balances where item_id = it.id and location_id = new.location_from_id;
      if coalesce(avail, 0) < -delta then raise exception 'O depósito escolhido tem só % % de "%"', coalesce(avail, 0), it.unit, it.name using errcode = '23514'; end if;
      perform private.move_location(it.organization_id, it.farm_id, it.id, new.location_from_id, delta);
    else -- sem depósito informado: usa primeiro o que não está em depósito, depois o principal e os demais
      remaining := greatest(0, -delta - greatest(0, unalloc));
      for bal in select * from public.stock_balances where item_id = it.id and quantity > 0 order by (location_id is not distinct from it.location_id) desc, quantity desc for update loop
        exit when remaining <= 0;
        take := least(bal.quantity, remaining);
        perform private.move_location(it.organization_id, it.farm_id, it.id, bal.location_id, -take);
        remaining := remaining - take;
      end loop;
    end if;
  end if;

  if new.lot_code is not null and new.lot_id is null then
    insert into public.stock_lots (organization_id, farm_id, item_id, lot_code, expires_at, is_demo)
    values (new.organization_id, new.farm_id, new.item_id, new.lot_code, new.lot_expires_at, new.is_demo)
    on conflict (item_id, lot_code) do update set expires_at = coalesce(excluded.expires_at, public.stock_lots.expires_at)
    returning id into new.lot_id;
  end if;
  if new.lot_id is not null and delta <> 0 then
    select * into lot from public.stock_lots where id = new.lot_id for update;
    if lot.item_id <> new.item_id then raise exception 'Lote não pertence ao item' using errcode = '23514'; end if;
    if lot.quantity + delta < 0 then raise exception 'Saldo insuficiente no lote % (disponível %)', lot.lot_code, lot.quantity using errcode = '23514'; end if;
    update public.stock_lots set quantity = quantity + delta where id = new.lot_id;
  elsif delta < 0 then
    remaining := -delta;
    for lot in select * from public.stock_lots where item_id = new.item_id and quantity > 0 order by expires_at nulls last, created_at for update loop
      exit when remaining <= 0;
      take := least(lot.quantity, remaining);
      update public.stock_lots set quantity = quantity - take where id = lot.id;
      remaining := remaining - take;
    end loop;
  end if;

  if new.kind = 'entrada' then
    if new.unit_cost is null then new.unit_cost := it.average_cost; end if;
  else
    new.unit_cost := it.average_cost;
  end if;
  new.total_cost := round(abs(delta) * coalesce(new.unit_cost, 0), 2);
  new.balance_after := new_qty;

  perform set_config('app.stock_trigger', 'on', true);
  update public.inventory_items set
    current_quantity = new_qty,
    average_cost = case when new.kind = 'entrada' and new_qty > 0 then round((it.current_quantity * it.average_cost + new.quantity * new.unit_cost) / new_qty, 4) else it.average_cost end,
    location_id = case when new.kind = 'transferencia' and (it.location_id is null or not exists (select 1 from public.stock_balances b where b.item_id = it.id and b.location_id = it.location_id and b.quantity > 0)) then new.location_to_id else coalesce(location_id, case when new.kind = 'entrada' then new.location_to_id end) end
  where id = new.item_id;
  perform set_config('app.stock_trigger', 'off', true);
  return new;
end $function$;

create or replace function private.revert_stock_movement() returns trigger language plpgsql security definer set search_path = '' as $function$
declare delta numeric; loc uuid;
begin
  delta := case old.kind when 'entrada' then -old.quantity when 'saida' then old.quantity when 'ajuste' then -old.quantity else 0 end;
  perform set_config('app.stock_trigger', 'on', true);
  update public.inventory_items set current_quantity = greatest(0, current_quantity + delta) where id = old.item_id;
  if old.lot_id is not null then update public.stock_lots set quantity = greatest(0, quantity + delta) where id = old.lot_id; end if;
  loc := case when old.kind = 'saida' or (old.kind = 'ajuste' and old.quantity < 0) then old.location_from_id else old.location_to_id end;
  if old.kind <> 'transferencia' and loc is not null then update public.stock_balances set quantity = greatest(0, quantity + delta) where item_id = old.item_id and location_id = loc; end if;
  if old.kind = 'transferencia' then
    update public.stock_balances set quantity = greatest(0, quantity - old.quantity) where item_id = old.item_id and location_id = old.location_to_id;
    if old.location_from_id is not null then update public.stock_balances set quantity = quantity + old.quantity where item_id = old.item_id and location_id = old.location_from_id; end if;
  end if;
  perform set_config('app.stock_trigger', 'off', true);
  return old;
end $function$;

-- ---------------------------------------------------------------------------
-- 2. Reservas por safra
-- ---------------------------------------------------------------------------
create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid, season_id uuid not null, field_id uuid, item_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0), consumed numeric(14,3) not null default 0 check (consumed >= 0),
  status text not null default 'ativa' check (status in ('ativa','consumida','cancelada')),
  notes text check (char_length(notes) <= 500), is_demo boolean not null default false, archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id),
  foreign key (organization_id, season_id) references public.seasons (organization_id, id) on delete cascade,
  foreign key (organization_id, field_id) references public.fields (organization_id, id),
  foreign key (organization_id, item_id) references public.inventory_items (organization_id, id) on delete cascade
);
create index on public.stock_reservations (organization_id, item_id, status);
create index on public.stock_reservations (organization_id, season_id);
create index on public.stock_reservations (organization_id, farm_id);
create index on public.stock_reservations (organization_id, field_id);
select private.apply_std_policies('stock_reservations', 'inventory', true);
create trigger stock_reservations_links before insert or update on public.stock_reservations for each row execute function private.check_farm_links();
create or replace function private.check_reservation() returns trigger language plpgsql security definer set search_path = '' as $$
declare it public.inventory_items; r numeric;
begin
  if tg_op = 'UPDATE' and new.item_id <> old.item_id then raise exception 'Cancele a reserva e crie outra para trocar o produto' using errcode = '23514'; end if;
  if new.status = 'ativa' and (tg_op = 'INSERT' or new.quantity > old.quantity or old.status <> 'ativa') then
    if tg_op = 'INSERT' then new.consumed := 0; end if;
    select * into it from public.inventory_items where id = new.item_id for update;
    select coalesce(sum(quantity - consumed), 0) into r from public.stock_reservations where item_id = new.item_id and status = 'ativa' and id <> new.id;
    if new.quantity - new.consumed > it.current_quantity - r then raise exception 'Só há % % livres de "%" para reservar', greatest(0, it.current_quantity - r), it.unit, it.name using errcode = '23514'; end if;
  end if;
  return new;
end $$;
create trigger stock_reservations_check before insert or update on public.stock_reservations for each row execute function private.check_reservation();
create or replace function private.consume_reservation() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; left_ numeric := new.quantity; take numeric;
begin
  if new.kind = 'saida' and new.season_id is not null then
    for r in select * from public.stock_reservations where item_id = new.item_id and season_id = new.season_id and status = 'ativa' order by (field_id is not distinct from new.field_id) desc, created_at for update loop
      exit when left_ <= 0;
      take := least(left_, r.quantity - r.consumed);
      update public.stock_reservations set consumed = consumed + take, status = case when consumed + take >= quantity then 'consumida' else 'ativa' end where id = r.id;
      left_ := left_ - take;
    end loop;
  end if;
  return null;
end $$;
create trigger stock_movements_reservation after insert on public.stock_movements for each row execute function private.consume_reservation();

create or replace view public.inventory_items_v with (security_invoker = true) as
select i.*, coalesce(r.reserved, 0) as reserved, i.current_quantity - coalesce(r.reserved, 0) as available, round(i.current_quantity * i.average_cost, 2) as stock_value,
  m.last_at as last_movement_at, coalesce(l.expired, 0) as expired_quantity, coalesce(l.expiring, 0) as expiring_quantity, l.next_expiry,
  (i.min_quantity is not null and i.current_quantity <= i.min_quantity) as is_low,
  (i.current_quantity > 0 and coalesce(m.last_at, i.created_at) < now() - interval '90 days') as is_idle,
  -- divergência: reservado além do saldo, ou lotes/depósitos somando mais que o saldo
  (coalesce(r.reserved, 0) > i.current_quantity or coalesce(l.total, 0) > i.current_quantity or coalesce(b.total, 0) > i.current_quantity) as is_divergent
from public.inventory_items i
left join lateral (select sum(quantity - consumed) reserved from public.stock_reservations x where x.item_id = i.id and x.status = 'ativa') r on true
left join lateral (select max(occurred_at) last_at from public.stock_movements x where x.item_id = i.id) m on true
left join lateral (select sum(quantity) total, sum(quantity) filter (where expires_at < current_date) expired, sum(quantity) filter (where expires_at between current_date and current_date + 60) expiring, min(expires_at) filter (where quantity > 0 and expires_at >= current_date) next_expiry from public.stock_lots x where x.item_id = i.id) l on true
left join lateral (select sum(quantity) total from public.stock_balances x where x.item_id = i.id) b on true;
revoke all on public.inventory_items_v from anon, authenticated; grant select on public.inventory_items_v to authenticated;

create or replace function private.notify_stock_checks() returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select * from public.inventory_items_v where archived_at is null and not is_demo and (is_idle or is_divergent) limit 500 loop
    n := n + private.notify_members(r.organization_id, r.farm_id, 'inventory', 'estoque', case when r.is_divergent then 'alta' else 'baixa' end,
      case when r.is_divergent then format('Diferença no estoque: %s', r.name) else format('Produto parado: %s', r.name) end,
      case when r.is_divergent then format('Saldo %s %s não bate com reservas, lotes ou depósitos. Confira e ajuste.', r.current_quantity, r.unit) else format('%s %s sem movimento há mais de 90 dias', r.current_quantity, r.unit) end,
      '/estoque?item=' || r.id, format('stock-%s:%s:%s', case when r.is_divergent then 'div' else 'idle' end, r.id, to_char(current_date, 'YYYY-MM')), 'AgroCentral');
  end loop;
  return n;
end $$;
revoke all on function private.notify_stock_checks() from public, anon, authenticated;
select cron.schedule('agro-stock-checks', '15 10 * * *', 'select private.notify_stock_checks()');

-- ---------------------------------------------------------------------------
-- 3. Colheita → estoque de produto colhido
-- ---------------------------------------------------------------------------
alter table public.harvest_records add column employee_id uuid, add column location_id uuid, add column to_stock boolean not null default false, add column stock_movement_id uuid references public.stock_movements(id) on delete set null, add column ticket text check (char_length(ticket) <= 60),
  add foreign key (organization_id, employee_id) references public.employees (organization_id, id), add foreign key (organization_id, location_id) references public.inventory_locations (organization_id, id);
create index on public.harvest_records (organization_id, employee_id);
create index on public.harvest_records (organization_id, location_id);
create index on public.harvest_records (stock_movement_id);

create or replace function private.crop_item(p_org uuid, p_farm uuid, p_crop uuid, p_demo boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; c record;
begin
  select id into i from public.inventory_items where organization_id = p_org and farm_id is not distinct from p_farm and crop_id = p_crop and category = 'produto_colhido' and archived_at is null order by created_at limit 1;
  if i is null then
    select * into c from public.crops where id = p_crop;
    insert into public.inventory_items (organization_id, farm_id, name, category, unit, crop_id, is_demo) values (p_org, p_farm, c.name || ' (colheita)', 'produto_colhido', case when c.sack_weight_kg is not null then 'sc' else 'kg' end, p_crop, p_demo) returning id into i;
  end if;
  return i;
end $$;
create or replace function private.kg_to_unit(p_kg numeric, p_unit text, p_crop uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select case p_unit when 'kg' then p_kg when 't' then p_kg / 1000 when '@' then p_kg / 15 when 'sc' then p_kg / nullif((select sack_weight_kg from public.crops where id = p_crop), 0) end;
$$;
create or replace function private.unit_to_kg(p_q numeric, p_unit text, p_crop uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select case p_unit when 'kg' then p_q when 't' then p_q * 1000 when '@' then p_q * 15 when 'sc' then p_q * (select sack_weight_kg from public.crops where id = p_crop) end;
$$;

create or replace function private.harvest_stock() returns trigger language plpgsql security definer set search_path = '' as $$
declare i uuid; u text; crop uuid; m uuid;
begin
  if tg_op = 'INSERT' then
    if new.to_stock then
      if new.quantity_kg is null then raise exception 'Informe a colheita em sc, kg, t ou @ para dar entrada no estoque' using errcode = '23514'; end if;
      select crop_id into crop from public.seasons where id = new.season_id;
      i := private.crop_item(new.organization_id, new.farm_id, crop, new.is_demo);
      select unit into u from public.inventory_items where id = i;
      insert into public.stock_movements (organization_id, farm_id, item_id, kind, reason, quantity, location_to_id, occurred_at, season_id, field_id, document_number, notes, is_demo)
      values (new.organization_id, new.farm_id, i, 'entrada', 'colheita', round(private.kg_to_unit(new.quantity_kg, u, crop), 3), new.location_id, (new.harvest_date + time '12:00') at time zone 'America/Sao_Paulo', new.season_id, new.field_id, new.ticket, 'Colheita', new.is_demo) returning id into m;
      update public.harvest_records set stock_movement_id = m where id = new.id;
    end if;
    return null;
  elsif tg_op = 'UPDATE' then
    if old.stock_movement_id is not null and new.stock_movement_id is not null and (new.quantity_kg, new.field_id, new.season_id, new.location_id, new.to_stock) is distinct from (old.quantity_kg, old.field_id, old.season_id, old.location_id, old.to_stock) then
      raise exception 'Esta colheita já entrou no estoque. Remova e registre novamente para corrigir' using errcode = '23514';
    end if;
    return new;
  else
    if old.stock_movement_id is not null then
      select item_id into i from public.stock_movements where id = old.stock_movement_id;
      if (select current_quantity from public.inventory_items where id = i) < (select quantity from public.stock_movements where id = old.stock_movement_id) then
        raise exception 'Parte desta colheita já saiu do estoque; ela não pode mais ser removida' using errcode = '23514';
      end if;
      delete from public.stock_movements where id = old.stock_movement_id;
    end if;
    return old;
  end if;
end $$;
create trigger harvest_stock_insert after insert on public.harvest_records for each row execute function private.harvest_stock();
create trigger harvest_stock_update before update on public.harvest_records for each row execute function private.harvest_stock();
create trigger harvest_stock_delete before delete on public.harvest_records for each row execute function private.harvest_stock();

-- ---------------------------------------------------------------------------
-- 4. Contratos de venda e entregas
-- ---------------------------------------------------------------------------
create table public.sales_contracts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid, season_id uuid, field_id uuid, crop_id uuid not null references public.crops(id), contact_id uuid not null,
  number text check (char_length(number) <= 60), kind text not null default 'preco_fixo' check (kind in ('preco_fixo','a_fixar','barter','a_vista')),
  quantity numeric(16,3) not null check (quantity > 0), unit text not null check (unit in ('sc','kg','t','@')), price numeric(14,4) check (price >= 0),
  signed_at date not null default current_date, delivery_until date, payment_due date,
  status text not null default 'aberto' check (status in ('aberto','concluido','cancelado')),
  document_id uuid references public.documents(id) on delete set null,
  notes text check (char_length(notes) <= 2000), is_demo boolean not null default false, archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (kind = 'a_fixar' or price is not null),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id), foreign key (organization_id, season_id) references public.seasons (organization_id, id),
  foreign key (organization_id, field_id) references public.fields (organization_id, id), foreign key (organization_id, contact_id) references public.contacts (organization_id, id)
);
create index on public.sales_contracts (organization_id, status, delivery_until);
create index on public.sales_contracts (organization_id, farm_id); create index on public.sales_contracts (organization_id, season_id); create index on public.sales_contracts (organization_id, field_id);
create index on public.sales_contracts (organization_id, contact_id); create index on public.sales_contracts (crop_id); create index on public.sales_contracts (document_id);
select private.apply_std_policies('sales_contracts', 'finance', true);
create trigger sales_contracts_links before insert or update on public.sales_contracts for each row execute function private.check_farm_links();
create trigger sales_contracts_audit after insert or update or delete on public.sales_contracts for each row execute function private.audit_row();

create table public.sales_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, contract_id uuid not null,
  delivered_at date not null default current_date, quantity numeric(16,3) not null check (quantity > 0), quantity_kg numeric(16,3), price numeric(14,4), amount numeric(16,2),
  ticket text check (char_length(ticket) <= 60), plate text check (char_length(plate) <= 12), notes text check (char_length(notes) <= 500),
  stock_movement_id uuid references public.stock_movements(id) on delete set null, transaction_id uuid references public.transactions(id) on delete set null,
  request_key uuid not null, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
  unique (contract_id, request_key),
  foreign key (organization_id, contract_id) references public.sales_contracts (organization_id, id) on delete cascade
);
create index on public.sales_deliveries (organization_id, contract_id); create index on public.sales_deliveries (stock_movement_id); create index on public.sales_deliveries (transaction_id);
alter table public.sales_deliveries enable row level security;
revoke all on public.sales_deliveries from anon; revoke insert, update, delete, truncate on public.sales_deliveries from authenticated;
create policy sales_deliveries_select on public.sales_deliveries for select to authenticated using (exists (select 1 from public.sales_contracts c where c.id = contract_id));

create or replace view public.sales_contracts_v with (security_invoker = true) as
select c.*, k.name as contact_name, cr.name as crop_name, coalesce(d.q, 0) as delivered, c.quantity - coalesce(d.q, 0) as remaining, coalesce(d.v, 0) as billed, round(c.quantity * c.price, 2) as total_value,
  case when c.status <> 'aberto' then c.status when coalesce(d.q, 0) = 0 and c.delivery_until < current_date then 'atrasado' when coalesce(d.q, 0) > 0 then 'em_entrega' else 'aberto' end as situation
from public.sales_contracts c join public.contacts k on k.id = c.contact_id join public.crops cr on cr.id = c.crop_id
left join lateral (select sum(quantity) q, sum(amount) v from public.sales_deliveries x where x.contract_id = c.id) d on true;
revoke all on public.sales_contracts_v from anon, authenticated; grant select on public.sales_contracts_v to authenticated;

create or replace function public.contract_deliver(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.sales_contracts; q numeric := (p->>'quantity')::numeric; v_price numeric; kg numeric; done numeric; v uuid; i uuid; u text; m uuid; t uuid; cat uuid; buyer text; v_key uuid := (p->>'request_key')::uuid; dt date := coalesce(nullif(p->>'delivered_at', '')::date, current_date);
begin
  select * into c from public.sales_contracts where id = (p->>'contract_id')::uuid for update;
  if not found or not private.has_perm(c.organization_id, 'finance', 'view') or not private.can_access_farm(c.organization_id, c.farm_id) then raise exception 'Contrato não encontrado' using errcode = 'P0002'; end if;
  if not private.has_perm(c.organization_id, 'finance', 'create') then raise exception 'Seu papel não permite registrar entregas' using errcode = '42501'; end if;
  if v_key is null then raise exception 'Chave da entrega ausente' using errcode = '22023'; end if;
  select id into v from public.sales_deliveries where contract_id = c.id and request_key = v_key;
  if found then return v; end if;
  if c.status <> 'aberto' then raise exception 'O contrato está %', c.status using errcode = '23514'; end if;
  if coalesce(q, 0) <= 0 then raise exception 'Informe a quantidade entregue' using errcode = '23514'; end if;
  select coalesce(sum(quantity), 0) into done from public.sales_deliveries where contract_id = c.id;
  if done + q > c.quantity * 1.05 then raise exception 'A entrega passa do contrato (faltam % %)', c.quantity - done, c.unit using errcode = '23514'; end if;
  v_price := coalesce(nullif(p->>'price', '')::numeric, c.price);
  if v_price is null then raise exception 'Contrato a fixar: informe o preço desta entrega' using errcode = '23514'; end if;
  kg := private.unit_to_kg(q, c.unit, c.crop_id);
  if coalesce((p->>'from_stock')::boolean, true) then
    select id, unit into i, u from public.inventory_items where organization_id = c.organization_id and farm_id is not distinct from c.farm_id and crop_id = c.crop_id and category = 'produto_colhido' and archived_at is null order by created_at limit 1;
    if i is null then raise exception 'Não há produto colhido desta cultura no estoque. Registre a colheita com entrada no estoque ou desmarque a baixa' using errcode = '23514'; end if;
    insert into public.stock_movements (organization_id, farm_id, item_id, kind, reason, quantity, location_from_id, occurred_at, season_id, contact_id, document_number, notes, is_demo)
    values (c.organization_id, c.farm_id, i, 'saida', 'venda', round(private.kg_to_unit(kg, u, c.crop_id), 3), nullif(p->>'location_id', '')::uuid, (dt + time '12:00') at time zone 'America/Sao_Paulo', null, c.contact_id, nullif(p->>'ticket', ''), format('Entrega do contrato %s', coalesce(c.number, '')), c.is_demo) returning id into m;
  end if;
  if c.kind <> 'barter' and v_price > 0 then
    select name into buyer from public.contacts where id = c.contact_id;
    select id into cat from public.financial_categories where organization_id is null and slug = case when (select slug from public.crops where id = c.crop_id) like 'cafe%' then 'venda_cafe' else 'venda_graos' end;
    insert into public.transactions (organization_id, farm_id, season_id, crop_id, category_id, contact_id, kind, description, amount, quantity, quantity_unit, issue_date, due_date, status, document_number, is_demo)
    values (c.organization_id, c.farm_id, c.season_id, c.crop_id, cat, c.contact_id, 'receita', left(format('Venda %s — %s', coalesce('contrato ' || c.number, ''), buyer), 240), round(q * v_price, 2), q, c.unit, dt, greatest(coalesce(nullif(p->>'payment_due', '')::date, c.payment_due, dt), dt), 'pendente', nullif(p->>'ticket', ''), c.is_demo) returning id into t;
  end if;
  insert into public.sales_deliveries (organization_id, contract_id, delivered_at, quantity, quantity_kg, price, amount, ticket, plate, notes, stock_movement_id, transaction_id, request_key, created_by)
  values (c.organization_id, c.id, dt, q, kg, v_price, round(q * v_price, 2), nullif(p->>'ticket', ''), nullif(p->>'plate', ''), nullif(p->>'notes', ''), m, t, v_key, auth.uid()) returning id into v;
  if done + q >= c.quantity then update public.sales_contracts set status = 'concluido' where id = c.id; end if;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Máquinas: depreciação, combustível do estoque e custo por hora
-- ---------------------------------------------------------------------------
alter table public.equipment add column residual_value numeric(14,2) check (residual_value >= 0), add column useful_life_hours numeric(10,1) check (useful_life_hours > 0), add column useful_life_years numeric(5,1) check (useful_life_years > 0);
alter table public.equipment_usage add column season_id uuid, add column fuel_item_id uuid, add column stock_movement_id uuid references public.stock_movements(id) on delete set null,
  add foreign key (organization_id, season_id) references public.seasons (organization_id, id), add foreign key (organization_id, fuel_item_id) references public.inventory_items (organization_id, id);
create index on public.equipment_usage (organization_id, season_id); create index on public.equipment_usage (organization_id, fuel_item_id); create index on public.equipment_usage (stock_movement_id);
update public.equipment_usage u set season_id = a.season_id from public.activities a where a.id = u.activity_id and u.season_id is null and a.season_id is not null;

create or replace function private.usage_links() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.stock_movements; it public.inventory_items;
begin
  if tg_op = 'DELETE' then
    if old.stock_movement_id is not null then delete from public.stock_movements where id = old.stock_movement_id; end if;
    return old;
  end if;
  if new.activity_id is not null and new.season_id is null then select season_id into new.season_id from public.activities where id = new.activity_id and organization_id = new.organization_id; end if;
  if tg_op = 'INSERT' and new.fuel_item_id is not null then
    if coalesce(new.fuel_liters, 0) <= 0 then raise exception 'Informe os litros para baixar do estoque' using errcode = '23514'; end if;
    select * into it from public.inventory_items where id = new.fuel_item_id and organization_id = new.organization_id;
    if it.id is null or it.unit <> 'L' then raise exception 'Escolha um combustível cadastrado em litros' using errcode = '23514'; end if;
    insert into public.stock_movements (organization_id, farm_id, item_id, kind, reason, quantity, occurred_at, activity_id, field_id, season_id, notes, is_demo)
    values (new.organization_id, it.farm_id, it.id, 'saida', 'maquina', new.fuel_liters, (new.usage_date + time '12:00') at time zone 'America/Sao_Paulo', new.activity_id, new.field_id, new.season_id, 'Abastecimento', new.is_demo) returning * into m;
    new.stock_movement_id := m.id; new.fuel_cost := m.total_cost;
  elsif tg_op = 'UPDATE' and old.stock_movement_id is not null and new.stock_movement_id is not null and (new.fuel_liters, new.fuel_item_id, new.fuel_cost) is distinct from (old.fuel_liters, old.fuel_item_id, old.fuel_cost) then
    raise exception 'O combustível já saiu do estoque. Remova o registro e lance de novo' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger equipment_usage_links before insert or update or delete on public.equipment_usage for each row execute function private.usage_links();

create or replace function private.hourly_depreciation(e public.equipment) returns numeric language sql immutable set search_path = '' as $$
  select case when e.acquisition_value is null then null when e.useful_life_hours is not null then round((e.acquisition_value - coalesce(e.residual_value, 0)) / e.useful_life_hours, 2) end;
$$;

create or replace function public.equipment_costs(p_org uuid, p_from date, p_to date, p_farm uuid default null)
returns table (equipment_id uuid, name text, kind text, farm_id uuid, hours numeric, km numeric, fuel_liters numeric, fuel_cost numeric, maintenance_cost numeric, other_cost numeric, depreciation numeric, total numeric, cost_per_hour numeric, liters_per_hour numeric, km_per_liter numeric, depreciation_missing boolean)
language sql stable security invoker set search_path = '' as $$
  select x.id, x.name, x.kind, x.farm_id, x.h, x.km, x.l, x.fc, x.mc, x.oc, x.dep, x.fc + x.mc + x.oc + coalesce(x.dep, 0), case when x.h > 0 then round((x.fc + x.mc + x.oc + coalesce(x.dep, 0)) / x.h, 2) end,
    case when x.h > 0 and x.l > 0 then round(x.l / x.h, 2) end, case when x.km > 0 and x.l > 0 then round(x.km / x.l, 2) end, x.dep is null
  from (
    select e.id, e.name, e.kind, e.farm_id, coalesce(u.h, 0) h, coalesce(u.km, 0) km, coalesce(u.l, 0) l, coalesce(u.fc, 0) fc, coalesce(m.c, 0) mc, coalesce(t.c, 0) oc,
      case when e.acquisition_value is null then null when e.useful_life_hours is not null then round((e.acquisition_value - coalesce(e.residual_value, 0)) / e.useful_life_hours * coalesce(u.h, 0), 2)
        when e.useful_life_years is not null then round(greatest(0, (e.acquisition_value - coalesce(e.residual_value, 0)) / e.useful_life_years / 365 * greatest(0, least(p_to, current_date) - greatest(p_from, coalesce(e.acquisition_date, p_from)) + 1)), 2) end dep
    from public.equipment e
    left join lateral (select sum(hours) h, sum(q.km) km, sum(q.fuel_liters) l, sum(q.fuel_cost) fc from public.equipment_usage q where q.equipment_id = e.id and q.usage_date between p_from and p_to) u on true
    left join lateral (select sum(coalesce(q.total_cost, q.parts_cost + q.labor_cost)) c from public.maintenance_records q where q.equipment_id = e.id and q.status = 'concluida' and q.performed_date between p_from and p_to) m on true
    left join lateral (select sum(q.amount) c from public.transactions q where q.equipment_id = e.id and q.kind = 'despesa' and q.status <> 'cancelado' and q.archived_at is null and q.issue_date between p_from and p_to and not exists (select 1 from public.maintenance_records r where r.transaction_id = q.id)) t on true
    where e.organization_id = p_org and e.archived_at is null and (p_farm is null or e.farm_id = p_farm)) x
  order by 12 desc;
$$;

-- ---------------------------------------------------------------------------
-- 6. Resultado por safra (sem contar o mesmo gasto duas vezes)
--    insumos entram pelo consumo do estoque; despesa que virou estoque (pedido ou nota com entrada) não é somada de novo
-- ---------------------------------------------------------------------------
create or replace function private.expense_went_to_stock(t public.transactions) returns boolean language sql stable security definer set search_path = '' as $$
  select (t.purchase_order_id is not null and exists (select 1 from public.purchase_receipts r join public.purchase_receipt_items i on i.receipt_id = r.id where r.order_id = t.purchase_order_id and i.stock_movement_id is not null))
      or (t.invoice_id is not null and exists (select 1 from public.invoice_items i where i.invoice_id = t.invoice_id and i.stock_movement_id is not null));
$$;

create or replace function public.season_results(p_org uuid, p_farm uuid default null, p_season uuid default null)
returns table (season_id uuid, season_name text, status text, farm_id uuid, farm_name text, crop_name text, start_date date, area_ha numeric, expected_yield numeric, harvested_kg numeric, sack_kg numeric, revenue numeric, revenue_received numeric,
  inputs_cost numeric, labor_cost numeric, machine_cost numeric, other_cost numeric, total_cost numeric, budget_cost numeric, budget_revenue numeric, cost_per_ha numeric, cost_per_sack numeric, yield_per_ha numeric, result numeric, contracted_kg numeric)
language sql stable security invoker set search_path = '' as $$
  with b as (
    select s.id, s.name, s.status, s.farm_id, f.name fname, c.name cname, c.sack_weight_kg sk, s.start_date, s.expected_yield_per_ha ey,
      (select sum(planted_area_ha) from public.season_fields x where x.season_id = s.id) area,
      (select sum(quantity_kg) from public.harvest_records x where x.season_id = s.id) kg,
      coalesce((select sum(amount) from public.transactions x where x.season_id = s.id and x.kind = 'receita' and x.status <> 'cancelado' and x.archived_at is null), 0) rev,
      coalesce((select sum(amount) from public.transactions x where x.season_id = s.id and x.kind = 'receita' and x.status = 'pago' and x.archived_at is null), 0) recv,
      coalesce((select sum(total_cost) from public.stock_movements x where x.season_id = s.id and x.kind = 'saida' and coalesce(x.reason, 'consumo') not in ('venda', 'maquina')), 0) inp,
      coalesce((select sum(labor_cost + other_cost) from public.activities x where x.season_id = s.id and x.status <> 'cancelada' and x.archived_at is null), 0) lab,
      coalesce((select sum(coalesce(x.fuel_cost, 0) + coalesce(x.hours, 0) * coalesce(private.hourly_depreciation(e), 0)) from public.equipment_usage x join public.equipment e on e.id = x.equipment_id where x.season_id = s.id), 0) mac,
      coalesce((select sum(amount) from public.transactions x where x.season_id = s.id and x.kind = 'despesa' and x.status <> 'cancelado' and x.archived_at is null and not private.expense_went_to_stock(x)), 0) oth,
      (select sum(total_amount) from public.budget_lines x where x.season_id = s.id and x.kind = 'despesa' and x.status <> 'cancelado' and x.archived_at is null) bc,
      (select sum(total_amount) from public.budget_lines x where x.season_id = s.id and x.kind = 'receita' and x.status <> 'cancelado' and x.archived_at is null) br,
      (select sum(private.unit_to_kg(x.quantity, x.unit, x.crop_id)) from public.sales_contracts x where x.season_id = s.id and x.status <> 'cancelado' and x.archived_at is null) ckg
    from public.seasons s join public.farms f on f.id = s.farm_id join public.crops c on c.id = s.crop_id
    where s.organization_id = p_org and s.archived_at is null and (p_farm is null or s.farm_id = p_farm) and (p_season is null or s.id = p_season))
  select id, name, status, farm_id, fname, cname, start_date, area, ey, kg, sk, rev, recv, inp, lab, mac, oth, inp + lab + mac + oth, bc, br,
    case when area > 0 then round((inp + lab + mac + oth) / area, 2) end, case when kg > 0 and sk > 0 then round((inp + lab + mac + oth) / (kg / sk), 2) end,
    case when area > 0 and kg > 0 then round(coalesce(kg / nullif(sk, 0), kg / 1000) / area, 2) end, rev - (inp + lab + mac + oth), ckg
  from b order by start_date desc limit 200;
$$;

create or replace function public.field_results(p_org uuid, p_season uuid) returns table (field_id uuid, field_name text, area_ha numeric, harvested_kg numeric, yield_per_ha numeric, inputs_cost numeric, labor_cost numeric, machine_cost numeric, other_cost numeric, total_cost numeric, cost_per_ha numeric)
language sql stable security invoker set search_path = '' as $$
  with b as (select sf.field_id, f.name, sf.planted_area_ha area, c.sack_weight_kg sk,
      (select sum(quantity_kg) from public.harvest_records x where x.season_id = p_season and x.field_id = sf.field_id) kg,
      coalesce((select sum(total_cost) from public.stock_movements x where x.season_id = p_season and x.field_id = sf.field_id and x.kind = 'saida' and coalesce(x.reason, 'consumo') not in ('venda', 'maquina')), 0) inp,
      coalesce((select sum(labor_cost + other_cost) from public.activities x where x.season_id = p_season and x.field_id = sf.field_id and x.status <> 'cancelada' and x.archived_at is null), 0) lab,
      coalesce((select sum(coalesce(x.fuel_cost, 0) + coalesce(x.hours, 0) * coalesce(private.hourly_depreciation(e), 0)) from public.equipment_usage x join public.equipment e on e.id = x.equipment_id where x.season_id = p_season and x.field_id = sf.field_id), 0) mac,
      coalesce((select sum(amount) from public.transactions x where x.season_id = p_season and x.field_id = sf.field_id and x.kind = 'despesa' and x.status <> 'cancelado' and x.archived_at is null and not private.expense_went_to_stock(x)), 0) oth
    from public.season_fields sf join public.fields f on f.id = sf.field_id join public.seasons s on s.id = sf.season_id join public.crops c on c.id = s.crop_id where sf.season_id = p_season and sf.organization_id = p_org)
  select field_id, name, area, kg, case when area > 0 and kg > 0 then round(coalesce(kg / nullif(sk, 0), kg / 1000) / area, 2) end, inp, lab, mac, oth, inp + lab + mac + oth, case when area > 0 then round((inp + lab + mac + oth) / area, 2) end from b order by name;
$$;

grant execute on function private.hourly_depreciation(public.equipment), private.expense_went_to_stock(public.transactions), private.unit_to_kg(numeric, text, uuid) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['contract_deliver(jsonb)','equipment_costs(uuid,date,date,uuid)','season_results(uuid,uuid,uuid)','field_results(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- combustível baixado do estoque também pelo registro de atividade
create or replace function public.register_activity(p_activity jsonb, p_inputs jsonb default '[]'::jsonb, p_usage jsonb default null::jsonb) returns uuid language plpgsql set search_path to '' as $function$
declare a public.activities; a_id uuid; i jsonb;
begin
  a := jsonb_populate_record(null::public.activities, p_activity);
  if jsonb_array_length(coalesce(p_inputs, '[]'::jsonb)) > 0 and coalesce(a.status, 'concluida') not in ('em_andamento', 'concluida') then
    raise exception 'Insumos só podem ser lançados em atividades em andamento ou concluídas' using errcode = '23514';
  end if;
  insert into public.activities (organization_id, farm_id, field_id, season_id, activity_type_id, title, status, started_at, ended_at, responsible_employee_id, team_id, equipment_id, area_worked_ha, labor_cost, other_cost, notes)
  values (a.organization_id, a.farm_id, a.field_id, a.season_id, a.activity_type_id, a.title, coalesce(a.status, 'concluida'), a.started_at, a.ended_at, a.responsible_employee_id, a.team_id, a.equipment_id, a.area_worked_ha, coalesce(a.labor_cost, 0), coalesce(a.other_cost, 0), a.notes)
  returning id into a_id;
  for i in select * from jsonb_array_elements(coalesce(p_inputs, '[]'::jsonb)) loop
    insert into public.activity_inputs (organization_id, activity_id, item_id, quantity, dose_per_ha, notes) values (a.organization_id, a_id, (i->>'item_id')::uuid, (i->>'quantity')::numeric, nullif(i->>'dose_per_ha', '')::numeric, nullif(i->>'notes', ''));
  end loop;
  if p_usage is not null and a.equipment_id is not null and (nullif(p_usage->>'hours', '') is not null or nullif(p_usage->>'fuel_liters', '') is not null or nullif(p_usage->>'hour_meter_end', '') is not null) then
    insert into public.equipment_usage (organization_id, equipment_id, usage_date, hours, hour_meter_end, fuel_liters, fuel_cost, fuel_item_id, operator_employee_id, activity_id, field_id)
    values (a.organization_id, a.equipment_id, (a.started_at at time zone 'America/Sao_Paulo')::date, nullif(p_usage->>'hours', '')::numeric, nullif(p_usage->>'hour_meter_end', '')::numeric, nullif(p_usage->>'fuel_liters', '')::numeric, nullif(p_usage->>'fuel_cost', '')::numeric,
      nullif(p_usage->>'fuel_item_id', '')::uuid, a.responsible_employee_id, a_id, a.field_id);
  end if;
  return a_id;
end $function$;

-- limpeza de demonstração cobre as novas tabelas (somente registros is_demo)
create or replace function private.clear_demo_expansion(p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.payment_orders where organization_id = p_org and is_demo;
  delete from public.sales_contracts where organization_id = p_org and is_demo;
  delete from public.stock_reservations where organization_id = p_org and is_demo;
  delete from public.purchase_requests r where organization_id = p_org and is_demo;
  delete from public.invoices where organization_id = p_org and is_demo;
  delete from public.fiscal_emitters where organization_id = p_org and is_demo;
end $$;
do $$
declare d text;
begin
  d := pg_get_functiondef('public.clear_demo_data(uuid)'::regprocedure);
  d := replace(d, '  delete from public.transactions where organization_id = p_org and is_demo;', E'  perform private.clear_demo_expansion(p_org);\n  delete from public.transactions where organization_id = p_org and is_demo;');
  d := replace(d, '  delete from public.stock_movements where', E'  update public.harvest_records set stock_movement_id = null where organization_id = p_org and is_demo;\n  delete from public.stock_movements where');
  execute d;
end $$;
