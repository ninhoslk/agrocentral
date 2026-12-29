-- AgroCentral — Compras (2/2): regras das etapas, todas validadas no servidor.
create or replace function private.purchase_lock(p_request uuid, p_action text) returns public.purchase_requests
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests;
begin
  select * into r from public.purchase_requests where id = p_request for update;
  if not found or not private.has_perm(r.organization_id, 'purchases', 'view') or not private.can_access_farm(r.organization_id, r.farm_id) then
    raise exception 'Solicitação não encontrada' using errcode = 'P0002';
  end if;
  if not private.has_perm(r.organization_id, 'purchases', p_action) then
    raise exception 'Seu papel não permite esta ação em Compras' using errcode = '42501';
  end if;
  return r;
end $$;

create or replace function private.purchase_order_lock(p_order uuid) returns public.purchase_orders
language plpgsql security definer set search_path = '' as $$
declare o public.purchase_orders;
begin
  select * into o from public.purchase_orders where id = p_order for update;
  if not found or not private.has_perm(o.organization_id, 'purchases', 'view') or not private.can_access_farm(o.organization_id, o.farm_id) then
    raise exception 'Pedido não encontrado' using errcode = 'P0002';
  end if;
  if not private.has_perm(o.organization_id, 'purchases', 'edit') then
    raise exception 'Seu papel não permite esta ação em Compras' using errcode = '42501';
  end if;
  return o;
end $$;

create or replace function private.purchase_log(p_org uuid, p_request uuid, p_action text, p_note text default null, p_quote uuid default null, p_amount numeric default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.purchase_events (organization_id, request_id, action, note, quote_id, amount, actor, actor_role)
  values (p_org, p_request, p_action, nullif(btrim(left(p_note, 1000)), ''), p_quote, p_amount, auth.uid(), private.my_role(p_org));
$$;

create or replace function private.purchase_recalc_quotes(p_request uuid) returns void language sql security definer set search_path = '' as $$
  update public.purchase_quotes q set items_total = t.v, total = greatest(0, t.v + q.freight - q.discount)
  from (select q2.id, coalesce(sum(round(qi.unit_price * ri.quantity, 2)), 0) v from public.purchase_quotes q2
        left join public.purchase_quote_items qi on qi.quote_id = q2.id left join public.purchase_request_items ri on ri.id = qi.request_item_id
        where q2.request_id = p_request group by q2.id) t
  where t.id = q.id;
$$;

create or replace function private.quote_is_complete(p_request uuid, p_quote uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.purchase_request_items ri where ri.request_id = p_request
    and not exists (select 1 from public.purchase_quote_items qi where qi.quote_id = p_quote and qi.request_item_id = ri.id));
$$;

create or replace function public.can_approve_purchase(p_org uuid, p_amount numeric) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.has_perm(p_org, 'purchases', 'view') and (
      private.my_role(p_org) = any (s.purchase_approver_roles)
      or (private.my_role(p_org) in ('manager','finance','admin') and s.purchase_manager_limit > 0 and coalesce(p_amount, 1e15) <= s.purchase_manager_limit))
    from public.approval_settings s where s.organization_id = p_org), false);
$$;

create or replace function public.purchase_save_request(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := (p->>'organization_id')::uuid; v_id uuid := nullif(p->>'id', '')::uuid; v_farm uuid := nullif(p->>'farm_id', '')::uuid;
  r public.purchase_requests; it jsonb; n int := 0; kept uuid[] := '{}'; v_item uuid;
begin
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 50 then
    raise exception 'Informe de 1 a 50 produtos na solicitação' using errcode = '23514';
  end if;
  if v_id is null then
    if not private.has_perm(v_org, 'purchases', 'create') then raise exception 'Você não tem permissão para solicitar compras' using errcode = '42501'; end if;
    insert into public.purchase_requests (organization_id, number, farm_id, season_id, field_id, category, purpose, urgency, needed_by, notes, requested_by, is_demo)
    values (v_org, private.next_number(v_org, 'purchase_request'), v_farm, nullif(p->>'season_id', '')::uuid, nullif(p->>'field_id', '')::uuid,
      p->>'category', p->>'purpose', coalesce(p->>'urgency', 'normal'), nullif(p->>'needed_by', '')::date, p->>'notes', auth.uid(),
      coalesce((select f.is_demo from public.farms f where f.id = v_farm), false))
    returning * into r;
  else
    r := private.purchase_lock(v_id, 'create');
    if r.requested_by is distinct from auth.uid() and not private.has_perm(r.organization_id, 'purchases', 'edit') then
      raise exception 'Só quem pediu ou o escritório pode alterar esta solicitação' using errcode = '42501';
    end if;
    if r.status not in ('solicitada','em_cotacao','ajuste_solicitado') then
      raise exception 'A solicitação já foi enviada para aprovação e não pode ser alterada' using errcode = '23514';
    end if;
    update public.purchase_requests set farm_id = v_farm, season_id = nullif(p->>'season_id', '')::uuid, field_id = nullif(p->>'field_id', '')::uuid,
      category = p->>'category', purpose = p->>'purpose', urgency = coalesce(p->>'urgency', 'normal'), needed_by = nullif(p->>'needed_by', '')::date, notes = p->>'notes'
    where id = r.id returning * into r;
  end if;
  -- a propriedade pode ter sido deduzida do talhão/safra: valida o acesso depois da gravação
  if not private.can_access_farm(r.organization_id, r.farm_id) then raise exception 'Sem acesso à propriedade informada' using errcode = '42501'; end if;
  for it in select * from jsonb_array_elements(p->'items') loop
    n := n + 1;
    v_item := nullif(it->>'id', '')::uuid;
    if v_item is not null then
      update public.purchase_request_items set item_id = nullif(it->>'item_id', '')::uuid, description = it->>'description', quantity = (it->>'quantity')::numeric, unit = it->>'unit', position = n
      where id = v_item and request_id = r.id;
      if not found then raise exception 'Produto da solicitação não encontrado' using errcode = 'P0002'; end if;
    else
      insert into public.purchase_request_items (organization_id, request_id, item_id, description, quantity, unit, position)
      values (r.organization_id, r.id, nullif(it->>'item_id', '')::uuid, it->>'description', (it->>'quantity')::numeric, it->>'unit', n) returning id into v_item;
    end if;
    kept := array_append(kept, v_item);
  end loop;
  delete from public.purchase_request_items where request_id = r.id and not id = any (kept);
  perform private.purchase_recalc_quotes(r.id);
  perform private.purchase_log(r.organization_id, r.id, case when v_id is null then 'solicitada' else 'editada' end);
  if v_id is null then
    perform private.notify_roles(r.organization_id, r.farm_id, '{owner,admin,finance}'::public.app_role[], 'compras', case when r.urgency in ('alta','urgente') then 'alta' else 'media' end,
      format('Nova solicitação de compra nº %s', r.number), r.purpose, '/compras/' || r.id, 'purchase-new:' || r.id);
  end if;
  return r.id;
end $$;

create or replace function public.purchase_save_quote(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests; q_id uuid := nullif(p->>'id', '')::uuid; it jsonb; v_doc uuid := nullif(p->>'document_id', '')::uuid; v_sup uuid := (p->>'supplier_id')::uuid;
begin
  r := private.purchase_lock((p->>'request_id')::uuid, 'edit');
  if r.status not in ('solicitada','em_cotacao','ajuste_solicitado') then
    raise exception 'Não é possível alterar cotações depois do envio para aprovação' using errcode = '23514';
  end if;
  if v_doc is not null and not exists (select 1 from public.documents d where d.id = v_doc and d.organization_id = r.organization_id) then
    raise exception 'Documento não encontrado' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.purchase_quotes q where q.request_id = r.id and q.supplier_id = v_sup and q.id is distinct from q_id) then
    raise exception 'Já existe cotação deste fornecedor para esta solicitação' using errcode = '23505';
  end if;
  if q_id is null then
    insert into public.purchase_quotes (organization_id, request_id, supplier_id, freight, discount, payment_terms, payment_method, installments, first_due_days, delivery_days, valid_until, notes, document_id)
    values (r.organization_id, r.id, v_sup, coalesce((p->>'freight')::numeric, 0), coalesce((p->>'discount')::numeric, 0), p->>'payment_terms', nullif(p->>'payment_method', ''),
      coalesce((p->>'installments')::int, 1), coalesce((p->>'first_due_days')::int, 30), (p->>'delivery_days')::int, nullif(p->>'valid_until', '')::date, p->>'notes', v_doc)
    returning id into q_id;
  else
    update public.purchase_quotes set supplier_id = v_sup, freight = coalesce((p->>'freight')::numeric, 0), discount = coalesce((p->>'discount')::numeric, 0),
      payment_terms = p->>'payment_terms', payment_method = nullif(p->>'payment_method', ''), installments = coalesce((p->>'installments')::int, 1),
      first_due_days = coalesce((p->>'first_due_days')::int, 30), delivery_days = (p->>'delivery_days')::int, valid_until = nullif(p->>'valid_until', '')::date, notes = p->>'notes',
      document_id = coalesce(v_doc, document_id)
    where id = q_id and request_id = r.id;
    if not found then raise exception 'Cotação não encontrada' using errcode = 'P0002'; end if;
    delete from public.purchase_quote_items where quote_id = q_id;
  end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    if not exists (select 1 from public.purchase_request_items ri where ri.id = (it->>'request_item_id')::uuid and ri.request_id = r.id) then
      raise exception 'Produto não pertence à solicitação' using errcode = '23514';
    end if;
    insert into public.purchase_quote_items (organization_id, quote_id, request_item_id, unit_price, brand)
    values (r.organization_id, q_id, (it->>'request_item_id')::uuid, (it->>'unit_price')::numeric, nullif(it->>'brand', ''));
  end loop;
  perform private.purchase_recalc_quotes(r.id);
  if r.status = 'solicitada' then update public.purchase_requests set status = 'em_cotacao' where id = r.id; end if;
  perform private.purchase_log(r.organization_id, r.id, 'cotacao', null, q_id, (select total from public.purchase_quotes where id = q_id));
  return q_id;
end $$;

create or replace function public.purchase_delete_quote(p_quote uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests; rid uuid;
begin
  select request_id into rid from public.purchase_quotes where id = p_quote;
  r := private.purchase_lock(rid, 'edit');
  if r.status not in ('em_cotacao','ajuste_solicitado') then raise exception 'Não é possível remover cotações nesta etapa' using errcode = '23514'; end if;
  delete from public.purchase_quotes where id = p_quote;
  perform private.purchase_log(r.organization_id, r.id, 'cotacao_removida');
end $$;

create or replace function public.purchase_submit(p_request uuid, p_quote uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests; q public.purchase_quotes; s public.approval_settings;
begin
  r := private.purchase_lock(p_request, 'edit');
  if r.status not in ('em_cotacao','ajuste_solicitado') then raise exception 'Registre ao menos uma cotação antes de enviar para aprovação' using errcode = '23514'; end if;
  select * into q from public.purchase_quotes where id = p_quote and request_id = r.id;
  if not found then raise exception 'Cotação não encontrada' using errcode = 'P0002'; end if;
  if not private.quote_is_complete(r.id, q.id) then raise exception 'A cotação escolhida não tem preço para todos os produtos' using errcode = '23514'; end if;
  if q.total <= 0 then raise exception 'A cotação escolhida está sem valor' using errcode = '23514'; end if;
  update public.purchase_requests set status = 'aguardando_aprovacao', chosen_quote_id = q.id, round = case when status = 'ajuste_solicitado' then round + 1 else round end,
    decided_by = null, decided_at = null, approved_amount = null where id = r.id returning * into r;
  perform private.purchase_log(r.organization_id, r.id, 'enviada', p_note, q.id, q.total);
  select * into s from public.approval_settings where organization_id = r.organization_id;
  perform private.notify_roles(r.organization_id, r.farm_id, s.purchase_approver_roles, 'compras', 'alta', format('Compra nº %s aguarda sua aprovação', r.number),
    format('%s · R$ %s', r.purpose, to_char(q.total, 'FM999G999G990D00')), '/compras/' || r.id, format('purchase-approve:%s:%s', r.id, r.round));
end $$;

create or replace function public.purchase_decide(p_request uuid, p_quote uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests; q public.purchase_quotes; v_status text; v_label text;
begin
  r := private.purchase_lock(p_request, 'view');
  if r.status <> 'aguardando_aprovacao' then raise exception 'Esta solicitação não está aguardando aprovação' using errcode = '23514'; end if;
  -- quem aprova pode trocar a cotação recomendada por outra completa
  select * into q from public.purchase_quotes where id = p_quote and request_id = r.id;
  if not found then raise exception 'Cotação não encontrada' using errcode = 'P0002'; end if;
  if not public.can_approve_purchase(r.organization_id, q.total) then raise exception 'Você não está autorizado a aprovar compras deste valor' using errcode = '42501'; end if;
  case p_action when 'aprovar' then v_status := 'aprovada'; v_label := 'aprovada';
    when 'recusar' then v_status := 'recusada'; v_label := 'recusada';
    when 'pedir_ajuste' then v_status := 'ajuste_solicitado'; v_label := 'ajuste solicitado';
    else raise exception 'Ação inválida' using errcode = '22023'; end case;
  if v_status = 'aprovada' and not private.quote_is_complete(r.id, q.id) then raise exception 'A cotação escolhida não tem preço para todos os produtos' using errcode = '23514'; end if;
  if v_status <> 'aprovada' and coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Escreva a justificativa' using errcode = '23514'; end if;
  update public.purchase_requests set status = v_status, chosen_quote_id = q.id, approved_amount = case when v_status = 'aprovada' then q.total end, decided_by = auth.uid(), decided_at = now() where id = r.id;
  perform private.purchase_log(r.organization_id, r.id, v_status, p_note, q.id, q.total);
  perform private.notify_roles(r.organization_id, r.farm_id, '{finance,admin}'::public.app_role[], 'compras', 'media', format('Compra nº %s: %s', r.number, v_label), p_note, '/compras/' || r.id, format('purchase-decided:%s:%s', r.id, r.round));
  if r.requested_by is not null then
    perform private.notify(r.requested_by, r.organization_id, 'compras', 'media', format('Sua solicitação nº %s: %s', r.number, v_label), p_note, '/compras/' || r.id, format('purchase-decided:%s:%s', r.id, r.round), 'AgroCentral');
  end if;
end $$;

create or replace function public.purchase_create_order(p_request uuid, p_expected date default null, p_first_due date default null, p_notes text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests; q public.purchase_quotes; o uuid;
begin
  r := private.purchase_lock(p_request, 'edit');
  if r.status <> 'aprovada' then raise exception 'O pedido só pode ser feito depois da aprovação' using errcode = '23514'; end if;
  select * into q from public.purchase_quotes where id = r.chosen_quote_id;
  if q.total is distinct from r.approved_amount then raise exception 'O valor da cotação difere do valor aprovado' using errcode = '23514'; end if;
  insert into public.purchase_orders (organization_id, number, request_id, quote_id, supplier_id, farm_id, season_id, field_id, category, expected_date, items_total, freight, discount, total,
    payment_terms, payment_method, installments, first_due_date, notes, is_demo)
  values (r.organization_id, private.next_number(r.organization_id, 'purchase_order'), r.id, q.id, q.supplier_id, r.farm_id, r.season_id, r.field_id, r.category,
    coalesce(p_expected, current_date + coalesce(q.delivery_days, 15)), q.items_total, q.freight, q.discount, q.total, q.payment_terms, q.payment_method, q.installments,
    coalesce(p_first_due, current_date + q.first_due_days), p_notes, r.is_demo) returning id into o;
  insert into public.purchase_order_items (organization_id, order_id, request_item_id, item_id, description, quantity, unit, unit_price, position)
  select r.organization_id, o, ri.id, ri.item_id, ri.description, ri.quantity, ri.unit, qi.unit_price, ri.position
  from public.purchase_request_items ri join public.purchase_quote_items qi on qi.request_item_id = ri.id and qi.quote_id = q.id where ri.request_id = r.id;
  update public.purchase_requests set status = 'comprada' where id = r.id;
  perform private.purchase_log(r.organization_id, r.id, 'pedido', p_notes, q.id, q.total);
  return o;
end $$;

-- recebimento (parcial ou total) → entrada no estoque com frete e desconto rateados no custo
create or replace function public.purchase_receive(p_order uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  o public.purchase_orders; oi public.purchase_order_items; it jsonb; rec uuid; v_item uuid; v_mov uuid; v_unit text; factor numeric; q numeric; n int := 0;
  v_key uuid := (p->>'request_key')::uuid; v_loc uuid := nullif(p->>'location_id', '')::uuid; v_status text; v_date date := coalesce(nullif(p->>'received_at', '')::date, current_date);
begin
  o := private.purchase_order_lock(p_order);
  if v_key is null then raise exception 'Chave do recebimento ausente' using errcode = '22023'; end if;
  select id into rec from public.purchase_receipts where order_id = o.id and request_key = v_key;
  if found then return rec; end if; -- reenvio do mesmo recebimento: não duplica
  if o.status not in ('aberta','parcial') then raise exception 'Este pedido já foi recebido ou cancelado' using errcode = '23514'; end if;
  if v_date > current_date + 1 then raise exception 'A data do recebimento não pode ser futura' using errcode = '23514'; end if;
  insert into public.purchase_receipts (organization_id, order_id, received_at, document_number, notes, request_key, received_by)
  values (o.organization_id, o.id, v_date, nullif(p->>'document_number', ''), nullif(p->>'notes', ''), v_key, auth.uid()) returning id into rec;
  factor := case when o.items_total > 0 then o.total / o.items_total else 1 end;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    q := (it->>'quantity')::numeric;
    continue when coalesce(q, 0) = 0;
    if q < 0 then raise exception 'Quantidade inválida' using errcode = '23514'; end if;
    select * into oi from public.purchase_order_items where id = (it->>'order_item_id')::uuid and order_id = o.id for update;
    if not found then raise exception 'Produto não pertence ao pedido' using errcode = 'P0002'; end if;
    if oi.received_quantity + q > oi.quantity then
      raise exception 'Quantidade recebida de "%" maior que o pedido (faltam % %)', oi.description, oi.quantity - oi.received_quantity, oi.unit using errcode = '23514';
    end if;
    v_mov := null;
    v_item := coalesce(oi.item_id, nullif(it->>'item_id', '')::uuid);
    if coalesce((it->>'to_stock')::boolean, true) then
      if v_item is null then -- produto ainda sem cadastro: cria o item automaticamente
        insert into public.inventory_items (organization_id, farm_id, name, category, unit, supplier_id, location_id, is_demo)
        values (o.organization_id, o.farm_id, oi.description, case when o.category in ('manutencao','escritorio') then 'material' else o.category end, oi.unit, o.supplier_id, v_loc, o.is_demo) returning id into v_item;
      end if;
      select unit into v_unit from public.inventory_items where id = v_item and organization_id = o.organization_id;
      if v_unit is null then raise exception 'Item de estoque não encontrado' using errcode = 'P0002'; end if;
      if v_unit <> oi.unit then raise exception 'A unidade do pedido (%) é diferente da unidade do estoque (%) em "%"', oi.unit, v_unit, oi.description using errcode = '23514'; end if;
      insert into public.stock_movements (organization_id, farm_id, item_id, kind, quantity, unit_cost, lot_code, lot_expires_at, location_to_id, occurred_at, contact_id, document_number, notes, is_demo)
      values (o.organization_id, o.farm_id, v_item, 'entrada', q, round(oi.unit_price * factor, 4), nullif(btrim(it->>'lot_code'), ''), nullif(it->>'expires_at', '')::date, v_loc,
        (v_date + time '12:00') at time zone 'America/Sao_Paulo', o.supplier_id, nullif(p->>'document_number', ''), format('Recebimento do pedido nº %s', o.number), o.is_demo) returning id into v_mov;
    end if;
    update public.purchase_order_items set received_quantity = received_quantity + q, item_id = v_item where id = oi.id;
    insert into public.purchase_receipt_items (organization_id, receipt_id, order_item_id, quantity, lot_code, expires_at, stock_movement_id)
    values (o.organization_id, rec, oi.id, q, nullif(btrim(it->>'lot_code'), ''), nullif(it->>'expires_at', '')::date, v_mov);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Informe a quantidade recebida' using errcode = '23514'; end if;
  v_status := case when exists (select 1 from public.purchase_order_items where order_id = o.id and received_quantity < quantity) then 'parcial' else 'recebida' end;
  update public.purchase_orders set status = v_status where id = o.id;
  update public.purchase_requests set status = case v_status when 'recebida' then 'entregue' else 'entregue_parcial' end where id = o.request_id;
  perform private.purchase_log(o.organization_id, o.request_id, 'recebimento', p->>'notes');
  return rec;
end $$;

-- gera as parcelas em contas a pagar (não autoriza pagamento)
create or replace function public.purchase_create_payables(p_order uuid, p_dues jsonb default null) returns int
language plpgsql security definer set search_path = '' as $$
declare o public.purchase_orders; v_cat uuid; cents bigint; base bigint; i int; n int; v_group uuid := gen_random_uuid(); total numeric; sup text;
begin
  o := private.purchase_order_lock(p_order);
  if o.status = 'cancelada' then raise exception 'Pedido cancelado' using errcode = '23514'; end if;
  if exists (select 1 from public.transactions t where t.purchase_order_id = o.id and t.status <> 'cancelado') then raise exception 'As parcelas deste pedido já estão no contas a pagar' using errcode = '23505'; end if;
  select id into v_cat from public.financial_categories where organization_id is null and slug = case o.category
    when 'fertilizante' then 'fertilizantes' when 'semente' then 'sementes' when 'defensivo' then 'defensivos' when 'combustivel' then 'combustivel'
    when 'peca' then 'pecas_servicos' when 'manutencao' then 'manutencao' when 'escritorio' then 'administrativas' else 'despesas_diversas' end;
  select name into sup from public.contacts where id = o.supplier_id;
  if p_dues is not null then
    n := jsonb_array_length(p_dues);
    if n not between 1 and 60 then raise exception 'Informe de 1 a 60 parcelas' using errcode = '23514'; end if;
    select sum((x->>'amount')::numeric) into total from jsonb_array_elements(p_dues) x;
    if total is null or abs(total - o.total) > 0.01 then raise exception 'A soma das parcelas (R$ %) é diferente do pedido (R$ %)', total, o.total using errcode = '23514'; end if;
  else
    n := o.installments; cents := round(o.total * 100); base := cents / n;
  end if;
  for i in 1..n loop
    insert into public.transactions (organization_id, farm_id, season_id, field_id, category_id, contact_id, kind, description, amount, issue_date, due_date, status, payment_method,
      installment_number, installment_count, installment_group, purchase_order_id, is_demo)
    values (o.organization_id, o.farm_id, o.season_id, o.field_id, v_cat, o.supplier_id, 'despesa', left(format('Pedido nº %s — %s', o.number, sup), 200) || case when n > 1 then format(' (%s/%s)', i, n) else '' end,
      case when p_dues is not null then (p_dues->(i-1)->>'amount')::numeric when i = n then (cents - base * (n - 1)) / 100.0 else base / 100.0 end, o.ordered_at,
      case when p_dues is not null then (p_dues->(i-1)->>'due_date')::date else (o.first_due_date + make_interval(months => i - 1))::date end,
      'pendente', o.payment_method, i, n, case when n > 1 then v_group end, o.id, o.is_demo);
  end loop;
  update public.purchase_orders set payables_at = now() where id = o.id;
  perform private.purchase_log(o.organization_id, o.request_id, 'financeiro', format('%s parcela(s) no contas a pagar', n), null, o.total);
  return n;
end $$;

-- redefinida na migração de pagamentos
create or replace function private.purchase_has_active_payment(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$ select false $$;

create or replace function public.purchase_cancel(p_request uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.purchase_requests; o public.purchase_orders;
begin
  r := private.purchase_lock(p_request, 'create');
  if r.requested_by is distinct from auth.uid() and not private.has_perm(r.organization_id, 'purchases', 'edit') then raise exception 'Só quem pediu ou o escritório pode cancelar' using errcode = '42501'; end if;
  if coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Escreva o motivo do cancelamento' using errcode = '23514'; end if;
  if r.status in ('cancelada','recusada') then raise exception 'Solicitação já encerrada' using errcode = '23514'; end if;
  select * into o from public.purchase_orders where request_id = r.id for update;
  if found then
    if not private.has_perm(r.organization_id, 'purchases', 'edit') then raise exception 'Seu papel não permite cancelar pedidos' using errcode = '42501'; end if;
    if o.status <> 'aberta' then raise exception 'O pedido já teve recebimento; registre a devolução no estoque' using errcode = '23514'; end if;
    if exists (select 1 from public.transactions t where t.purchase_order_id = o.id and t.status = 'pago') then raise exception 'O pedido já tem pagamento registrado' using errcode = '23514'; end if;
    if private.purchase_has_active_payment(o.id) then raise exception 'Cancele antes a autorização de pagamento deste pedido' using errcode = '23514'; end if;
    update public.transactions set status = 'cancelado' where purchase_order_id = o.id and status = 'pendente';
    update public.purchase_orders set status = 'cancelada' where id = o.id;
  end if;
  update public.purchase_requests set status = 'cancelada' where id = r.id;
  perform private.purchase_log(r.organization_id, r.id, 'cancelada', p_note);
end $$;

create or replace view public.supplier_performance with (security_invoker = true) as
select o.organization_id, o.supplier_id, c.name as supplier_name, count(*) filter (where o.status <> 'cancelada') as orders,
  coalesce(sum(o.total) filter (where o.status <> 'cancelada'), 0) as total_bought, max(o.ordered_at) as last_order,
  count(*) filter (where o.status = 'recebida') as delivered,
  count(*) filter (where o.status = 'recebida' and l.last_receipt <= o.expected_date) as on_time,
  round(avg(l.last_receipt - o.ordered_at) filter (where o.status = 'recebida'), 1) as avg_delivery_days,
  count(*) filter (where o.status in ('aberta','parcial') and o.expected_date < current_date) as late_open
from public.purchase_orders o join public.contacts c on c.id = o.supplier_id
left join lateral (select max(received_at) as last_receipt from public.purchase_receipts r where r.order_id = o.id) l on true
group by o.organization_id, o.supplier_id, c.name;
revoke all on public.supplier_performance from anon, authenticated;
grant select on public.supplier_performance to authenticated;

do $$
declare f text;
begin
  foreach f in array array['can_approve_purchase(uuid,numeric)','purchase_save_request(jsonb)','purchase_save_quote(jsonb)','purchase_delete_quote(uuid)','purchase_submit(uuid,uuid,text)','purchase_decide(uuid,uuid,text,text)',
    'purchase_create_order(uuid,date,date,text)','purchase_receive(uuid,jsonb)','purchase_create_payables(uuid,jsonb)','purchase_cancel(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- contatos (fornecedores) também podem ser vistos/cadastrados por quem trabalha com compras
do $$
declare r record;
begin
  for r in select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'contacts' loop
    raise notice '% %', r.policyname, r.cmd;
  end loop;
end $$;
