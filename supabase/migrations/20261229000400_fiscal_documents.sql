-- AgroCentral — Notas fiscais, itens, tributos, eventos, cobranças (boleto/Pix) e preparação para emissão.
-- Escrita só por funções com validação no servidor. Nenhuma autorização da SEFAZ é simulada.

create or replace function private.digits(t text) returns text language sql immutable set search_path = '' as $$ select nullif(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '') $$;

create or replace function private.mod10(t text) returns int language plpgsql immutable set search_path = '' as $$
declare s int := 0; w int := 2; p int; i int;
begin
  for i in reverse char_length(t)..1 loop
    p := substr(t, i, 1)::int * w; s := s + p / 10 + p % 10; w := 3 - w;
  end loop;
  return (10 - s % 10) % 10;
end $$;
-- soma ponderada 2..9 da direita para a esquerda
create or replace function private.mod11_sum(t text) returns int language plpgsql immutable set search_path = '' as $$
declare s int := 0; w int := 2; i int;
begin
  for i in reverse char_length(t)..1 loop
    s := s + substr(t, i, 1)::int * w; w := case when w = 9 then 2 else w + 1 end;
  end loop;
  return s;
end $$;

create or replace function private.valid_access_key(k text) returns boolean language sql immutable set search_path = '' as $$
  select k ~ '^\d{44}$' and right(k, 1)::int = case when private.mod11_sum(left(k, 43)) % 11 < 2 then 0 else 11 - private.mod11_sum(left(k, 43)) % 11 end;
$$;

-- valida os dígitos da linha digitável (47 = boleto bancário, 48 = convênio/conta de consumo)
create or replace function private.valid_digitable_line(l text) returns boolean language plpgsql immutable set search_path = '' as $$
declare bar text; r int; i int; blk text; dv int;
begin
  if l ~ '^\d{47}$' then
    if private.mod10(substr(l, 1, 9)) <> substr(l, 10, 1)::int or private.mod10(substr(l, 11, 10)) <> substr(l, 21, 1)::int or private.mod10(substr(l, 22, 10)) <> substr(l, 32, 1)::int then return false; end if;
    bar := substr(l, 1, 4) || substr(l, 34, 14) || substr(l, 5, 5) || substr(l, 11, 10) || substr(l, 22, 10);
    r := 11 - private.mod11_sum(bar) % 11;
    if r in (0, 10, 11) then r := 1; end if;
    return r = substr(l, 33, 1)::int;
  elsif l ~ '^8\d{47}$' then
    for i in 0..3 loop
      blk := substr(l, i * 12 + 1, 11);
      if substr(l, 3, 1) in ('6', '7') then dv := private.mod10(blk);
      else dv := 11 - private.mod11_sum(blk) % 11; if dv >= 10 then dv := 0; end if; end if;
      if dv <> substr(l, i * 12 + 12, 1)::int then return false; end if;
    end loop;
    return true;
  end if;
  return false;
end $$;

-- confere o CRC16 do Pix copia e cola (padrão EMV)
create or replace function private.valid_pix_payload(p text) returns boolean language plpgsql immutable set search_path = '' as $$
declare b bytea; crc int := 65535; i int; j int;
begin
  if p is null or p !~ '^000201' or p !~ '6304[0-9A-Fa-f]{4}$' or char_length(p) > 1000 or p !~* 'br\.gov\.bcb\.pix' then return false; end if;
  b := convert_to(left(p, char_length(p) - 4), 'UTF8');
  for i in 0..octet_length(b) - 1 loop
    crc := crc # (get_byte(b, i) << 8);
    for j in 1..8 loop crc := case when crc & 32768 <> 0 then ((crc << 1) # 4129) & 65535 else (crc << 1) & 65535 end; end loop;
  end loop;
  return upper(lpad(to_hex(crc), 4, '0')) = upper(right(p, 4));
end $$;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid, season_id uuid, field_id uuid,
  direction text not null check (direction in ('entrada','saida')),
  model text not null default 'nfe' check (model in ('nfe','nfce','nfse','cte','mdfe','outro')),
  number text not null check (char_length(btrim(number)) between 1 and 60),
  series text check (char_length(series) <= 10),
  access_key text check (access_key is null or private.valid_access_key(access_key)),
  issue_date date not null,
  contact_id uuid,
  issuer_name text check (char_length(issuer_name) <= 200), issuer_document text check (issuer_document ~ '^\d{11}(\d{3})?$'),
  recipient_name text check (char_length(recipient_name) <= 200), recipient_document text check (recipient_document ~ '^\d{11}(\d{3})?$'),
  operation text check (char_length(operation) <= 200),
  products_total numeric(16,2), freight numeric(16,2), discount numeric(16,2),
  total numeric(16,2) not null check (total >= 0),
  taxes jsonb not null default '{}' check (jsonb_typeof(taxes) = 'object' and pg_column_size(taxes) < 8000),
  transport jsonb check (transport is null or (jsonb_typeof(transport) = 'object' and pg_column_size(transport) < 16000)),
  payment_terms text check (char_length(payment_terms) <= 300),
  source text not null check (source in ('xml','pdf','manual','aegro')),
  status text not null default 'ativa' check (status in ('ativa','cancelada','rejeitada')),
  -- situação na SEFAZ: 'nao_consultada' até existir consulta real; 'autorizada_xml' = protocolo de autorização presente no XML recebido
  sefaz_status text not null default 'nao_consultada' check (sefaz_status in ('nao_consultada','autorizada_xml','autorizada','cancelada','denegada','rejeitada')),
  sefaz_protocol text check (char_length(sefaz_protocol) <= 60), sefaz_at timestamptz,
  file_hash text check (file_hash ~ '^[0-9a-f]{64}$'),
  purchase_order_id uuid, document_id uuid references public.documents(id) on delete set null, xml_document_id uuid references public.documents(id) on delete set null,
  notes text check (char_length(notes) <= 2000),
  is_demo boolean not null default false,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id),
  foreign key (organization_id, season_id) references public.seasons (organization_id, id),
  foreign key (organization_id, field_id) references public.fields (organization_id, id),
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id),
  foreign key (organization_id, purchase_order_id) references public.purchase_orders (organization_id, id)
);
create unique index invoices_key_uq on public.invoices (organization_id, access_key) where access_key is not null;
create unique index invoices_number_uq on public.invoices (organization_id, model, issuer_document, number, coalesce(series, '')) where issuer_document is not null and status = 'ativa';
create unique index invoices_hash_uq on public.invoices (organization_id, file_hash) where file_hash is not null;
create index invoices_list on public.invoices (organization_id, issue_date desc);
create index on public.invoices (organization_id, farm_id, issue_date desc);
create index on public.invoices (organization_id, season_id);
create index on public.invoices (organization_id, field_id);
create index on public.invoices (organization_id, contact_id);
create index on public.invoices (organization_id, purchase_order_id);
create index on public.invoices (document_id);
create index on public.invoices (xml_document_id);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, invoice_id uuid not null,
  position int not null, code text, description text not null, ncm text, cfop text,
  quantity numeric(16,4), unit text, unit_price numeric(18,6), total numeric(16,2) not null default 0,
  taxes jsonb not null default '{}' check (jsonb_typeof(taxes) = 'object' and pg_column_size(taxes) < 6000),
  item_id uuid, stock_movement_id uuid references public.stock_movements(id) on delete set null,
  unique (organization_id, id),
  foreign key (organization_id, invoice_id) references public.invoices (organization_id, id) on delete cascade,
  foreign key (organization_id, item_id) references public.inventory_items (organization_id, id)
);
create index on public.invoice_items (organization_id, invoice_id);
create index on public.invoice_items (organization_id, item_id);
create index on public.invoice_items (stock_movement_id);

create table public.invoice_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null, invoice_id uuid not null,
  type text not null check (type in ('importada','vinculada','estoque','financeiro','cancelamento','rejeicao','autorizacao','consulta','carta_correcao','alterada')),
  origin text not null default 'usuario' check (origin in ('usuario','xml','sefaz')),
  code text, message text check (char_length(message) <= 1000), protocol text,
  actor uuid references auth.users(id) on delete set null, at timestamptz not null default now(),
  foreign key (organization_id, invoice_id) references public.invoices (organization_id, id) on delete cascade
);
create index on public.invoice_events (organization_id, invoice_id, at);

create table public.invoice_charges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid, transaction_id uuid,
  kind text not null check (kind in ('boleto','pix')),
  digitable_line text check (digitable_line is null or private.valid_digitable_line(digitable_line)),
  barcode text check (barcode ~ '^\d{44}$'),
  pix_payload text check (pix_payload is null or private.valid_pix_payload(pix_payload)),
  pix_key text check (char_length(pix_key) <= 100),
  beneficiary_name text check (char_length(beneficiary_name) <= 200), beneficiary_document text check (beneficiary_document ~ '^\d{11}(\d{3})?$'),
  amount numeric(16,2) check (amount > 0), due_date date,
  document_id uuid references public.documents(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check ((kind = 'boleto' and digitable_line is not null) or (kind = 'pix' and (pix_payload is not null or pix_key is not null))),
  foreign key (organization_id, invoice_id) references public.invoices (organization_id, id) on delete cascade,
  foreign key (organization_id, transaction_id) references public.transactions (organization_id, id) on delete cascade
);
create unique index invoice_charges_line_uq on public.invoice_charges (organization_id, digitable_line) where digitable_line is not null;
create unique index invoice_charges_pix_uq on public.invoice_charges (organization_id, md5(pix_payload)) where pix_payload is not null;
create index on public.invoice_charges (organization_id, invoice_id);
create index on public.invoice_charges (organization_id, transaction_id);
create index on public.invoice_charges (document_id);

alter table public.transactions add column invoice_id uuid references public.invoices(id) on delete set null,
  add column rural_book text check (rural_book in ('incluir','excluir')),
  add column rural_doc_type smallint check (rural_doc_type between 1 and 6);
create index on public.transactions (invoice_id);
comment on column public.transactions.rural_book is 'Livro Caixa do Produtor Rural: null = automático pela categoria';
comment on column public.transactions.rural_doc_type is '1 nota fiscal, 2 fatura, 3 recibo, 4 contrato, 5 folha de pagamento, 6 outros';

-- Preparação da emissão: dados do emitente por propriedade. Sem certificado nem chave privada em tabela.
create table public.fiscal_emitters (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  farm_id uuid,
  legal_name text not null check (char_length(btrim(legal_name)) between 2 and 200),
  document text not null check (document ~ '^\d{11}(\d{3})?$'),
  state_registration text check (char_length(state_registration) <= 30),
  caepf text check (char_length(caepf) <= 20),
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  tax_regime text not null default 'produtor_rural' check (tax_regime in ('produtor_rural','simples','presumido','real')),
  series text not null default '1' check (series ~ '^\d{1,3}$'),
  environment text not null default 'homologacao' check (environment in ('homologacao','producao')),
  certificate_status text not null default 'nao_configurado' check (certificate_status in ('nao_configurado','configurado','vencido')),
  certificate_expires_at date,
  homologated_at timestamptz,
  notes text check (char_length(notes) <= 1000),
  is_demo boolean not null default false, archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null, updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, farm_id, document),
  foreign key (organization_id, farm_id) references public.farms (organization_id, id)
);
create index on public.fiscal_emitters (organization_id, farm_id);
select private.apply_std_policies('fiscal_emitters', 'fiscal', true);
create trigger fiscal_emitters_audit after insert or update or delete on public.fiscal_emitters for each row execute function private.audit_row();
create or replace function private.guard_fiscal_emitter() returns trigger language plpgsql set search_path = '' as $$
begin
  -- certificado, homologação e ambiente de produção só mudam pelo servidor de emissão
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.certificate_status := 'nao_configurado'; new.certificate_expires_at := null; new.homologated_at := null; new.environment := 'homologacao';
    elsif (new.certificate_status, new.certificate_expires_at, new.homologated_at, new.environment) is distinct from (old.certificate_status, old.certificate_expires_at, old.homologated_at, old.environment) then
      raise exception 'Certificado, homologação e ambiente são alterados somente pela integração fiscal' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger fiscal_emitters_guard before insert or update on public.fiscal_emitters for each row execute function private.guard_fiscal_emitter();

do $$
declare t text;
begin
  foreach t in array array['invoices','invoice_items','invoice_events','invoice_charges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;
create policy invoices_select on public.invoices for select to authenticated using (private.has_perm(organization_id, 'fiscal', 'view') and private.can_access_farm(organization_id, farm_id));
create policy invoice_items_select on public.invoice_items for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy invoice_events_select on public.invoice_events for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy invoice_charges_select on public.invoice_charges for select to authenticated
  using (private.has_perm(organization_id, 'finance', 'view') and (exists (select 1 from public.invoices i where i.id = invoice_id) or exists (select 1 from public.transactions t where t.id = transaction_id)));
create trigger invoices_links before insert or update on public.invoices for each row execute function private.check_farm_links();
create trigger invoices_touch before insert or update on public.invoices for each row execute function private.touch_row();
create trigger invoices_audit after insert or update or delete on public.invoices for each row execute function private.audit_row();
create trigger invoice_charges_touch before insert or update on public.invoice_charges for each row execute function private.touch_row();
create trigger invoice_charges_audit after insert or update or delete on public.invoice_charges for each row execute function private.audit_row();

create or replace function private.normalize_charge() returns trigger language plpgsql set search_path = '' as $$
declare f int; d date; v numeric; l text;
begin
  new.digitable_line := private.digits(new.digitable_line); new.beneficiary_document := private.digits(new.beneficiary_document); new.pix_payload := nullif(btrim(new.pix_payload), '');
  l := new.digitable_line;
  if new.kind = 'boleto' and not private.valid_digitable_line(coalesce(l, '')) then raise exception 'Linha digitável inválida: confira os números do boleto' using errcode = '23514'; end if;
  if new.pix_payload is not null and not private.valid_pix_payload(new.pix_payload) then raise exception 'Código Pix copia e cola inválido ou incompleto' using errcode = '23514'; end if;
  if char_length(l) = 47 then
    new.barcode := substr(l, 1, 4) || substr(l, 33, 15) || substr(l, 5, 5) || substr(l, 11, 10) || substr(l, 22, 10);
    v := substr(l, 38, 10)::numeric / 100; f := substr(l, 34, 4)::int;
    if v > 0 then
      if new.amount is not null and new.amount <> v then raise exception 'O valor informado (R$ %) é diferente do valor do boleto (R$ %)', new.amount, v using errcode = '23514'; end if;
      new.amount := v;
    end if;
    if f >= 1000 then -- o fator voltou a 1000 em 22/02/2025
      d := date '1997-10-07' + f; if d < date '2025-02-22' and d < current_date - 1500 then d := d + 9000; end if;
      new.due_date := coalesce(new.due_date, d);
    end if;
  elsif char_length(l) = 48 then
    new.barcode := substr(l, 1, 11) || substr(l, 13, 11) || substr(l, 25, 11) || substr(l, 37, 11);
    if substr(l, 3, 1) in ('6', '8') then new.amount := coalesce(new.amount, nullif(substr(new.barcode, 5, 11)::numeric / 100, 0)); end if;
  end if;
  return new;
end $$;
create trigger invoice_charges_normalize before insert or update on public.invoice_charges for each row execute function private.normalize_charge();

-- importar/cadastrar nota: valida duplicidade, vincula fornecedor e pedido, grava itens, cobranças e (opcional) contas a pagar/receber
create or replace function public.invoice_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := (p->>'organization_id')::uuid; v public.invoices; v_key text := private.digits(p->>'access_key'); v_iss text := private.digits(p->>'issuer_document'); v_rec text := private.digits(p->>'recipient_document');
  v_dir text := p->>'direction'; v_contact uuid := nullif(p->>'contact_id', '')::uuid; v_po uuid := nullif(p->>'purchase_order_id', '')::uuid; o public.purchase_orders;
  other_doc text; other_name text; it jsonb; n int := 0; d jsonb; tx uuid[] := '{}'; t uuid; v_cat uuid := nullif(p->>'category_id', '')::uuid; nd int; linked int := 0; dd uuid; c jsonb; s numeric;
begin
  if not private.has_perm(v_org, 'fiscal', 'create') then raise exception 'Seu papel não permite cadastrar notas fiscais' using errcode = '42501'; end if;
  if v_key is not null and not private.valid_access_key(v_key) then raise exception 'Chave de acesso inválida: confira os 44 números' using errcode = '23514'; end if;
  if v_key is not null and exists (select 1 from public.invoices i where i.organization_id = v_org and i.access_key = v_key) then raise exception 'Esta nota já foi importada (mesma chave de acesso)' using errcode = '23505'; end if;
  if p->>'file_hash' is not null and exists (select 1 from public.invoices i where i.organization_id = v_org and i.file_hash = p->>'file_hash') then raise exception 'Este arquivo já foi importado' using errcode = '23505'; end if;
  if v_iss is not null and exists (select 1 from public.invoices i where i.organization_id = v_org and i.status = 'ativa' and i.model = coalesce(p->>'model', 'nfe') and i.issuer_document = v_iss and i.number = p->>'number' and coalesce(i.series, '') = coalesce(p->>'series', '')) then
    raise exception 'Já existe a nota nº % deste emitente', p->>'number' using errcode = '23505';
  end if;
  for dd in select nullif(x, '')::uuid from unnest(array[p->>'document_id', p->>'xml_document_id']) x where nullif(x, '') is not null loop
    if not exists (select 1 from public.documents where id = dd and organization_id = v_org) then raise exception 'Documento não encontrado' using errcode = 'P0002'; end if;
  end loop;
  other_doc := case v_dir when 'entrada' then v_iss else v_rec end; other_name := case v_dir when 'entrada' then p->>'issuer_name' else p->>'recipient_name' end;
  if v_po is not null then
    select * into o from public.purchase_orders where id = v_po and organization_id = v_org;
    if not found then raise exception 'Pedido de compra não encontrado' using errcode = 'P0002'; end if;
    v_contact := coalesce(v_contact, o.supplier_id);
  end if;
  if v_contact is null and other_doc is not null then
    select id into v_contact from public.contacts where organization_id = v_org and archived_at is null and private.digits(document) = other_doc limit 1;
    if v_contact is null and coalesce(btrim(other_name), '') <> '' then
      insert into public.contacts (organization_id, kind, name, document, city, state) values (v_org, case v_dir when 'entrada' then 'fornecedor' else 'cliente' end, left(other_name, 160), other_doc, left(p->>'other_city', 120), case when p->>'other_state' ~ '^[A-Z]{2}$' then p->>'other_state' end) returning id into v_contact;
    end if;
  end if;
  insert into public.invoices (organization_id, farm_id, season_id, field_id, direction, model, number, series, access_key, issue_date, contact_id, issuer_name, issuer_document, recipient_name, recipient_document, operation,
    products_total, freight, discount, total, taxes, transport, payment_terms, source, sefaz_status, sefaz_protocol, sefaz_at, file_hash, purchase_order_id, document_id, xml_document_id, notes, is_demo)
  values (v_org, coalesce(nullif(p->>'farm_id', '')::uuid, o.farm_id), coalesce(nullif(p->>'season_id', '')::uuid, o.season_id), coalesce(nullif(p->>'field_id', '')::uuid, o.field_id), v_dir, coalesce(p->>'model', 'nfe'), btrim(p->>'number'), nullif(p->>'series', ''), v_key,
    (p->>'issue_date')::date, v_contact, left(p->>'issuer_name', 200), v_iss, left(p->>'recipient_name', 200), v_rec, left(p->>'operation', 200), (p->>'products_total')::numeric, (p->>'freight')::numeric, (p->>'discount')::numeric, (p->>'total')::numeric,
    coalesce(p->'taxes', '{}'), nullif(p->'transport', 'null'), left(p->>'payment_terms', 300), p->>'source', case when p->>'source' = 'xml' and p->>'sefaz_protocol' is not null then 'autorizada_xml' else 'nao_consultada' end,
    left(p->>'sefaz_protocol', 60), (p->>'sefaz_at')::timestamptz, p->>'file_hash', v_po, nullif(p->>'document_id', '')::uuid, nullif(p->>'xml_document_id', '')::uuid, p->>'notes', coalesce(o.is_demo, false))
  returning * into v;
  if not private.can_access_farm(v_org, v.farm_id) then raise exception 'Sem acesso à propriedade informada' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]')) > 990 then raise exception 'Nota com itens demais' using errcode = '54000'; end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    n := n + 1;
    insert into public.invoice_items (organization_id, invoice_id, position, code, description, ncm, cfop, quantity, unit, unit_price, total, taxes, item_id)
    values (v_org, v.id, n, left(it->>'code', 60), left(coalesce(nullif(btrim(it->>'description'), ''), 'Item ' || n), 300), left(it->>'ncm', 10), left(it->>'cfop', 6), (it->>'quantity')::numeric, left(it->>'unit', 10), (it->>'unit_price')::numeric,
      coalesce((it->>'total')::numeric, 0), coalesce(it->'taxes', '{}'), nullif(it->>'item_id', '')::uuid);
  end loop;
  insert into public.invoice_events (organization_id, invoice_id, type, origin, message, protocol, actor) values (v_org, v.id, 'importada', case p->>'source' when 'xml' then 'xml' else 'usuario' end, format('Origem: %s', p->>'source'), left(p->>'sefaz_protocol', 60), auth.uid());

  -- parcelas do pedido já lançadas: apenas vincula, sem duplicar
  if v_po is not null then
    update public.transactions set invoice_id = v.id, document_number = coalesce(document_number, v.number) where purchase_order_id = v_po and invoice_id is null and status <> 'cancelado';
    get diagnostics linked = row_count;
    select array_agg(id order by due_date, installment_number) into tx from public.transactions where invoice_id = v.id;
    perform private.purchase_log(v_org, o.request_id, 'nota', format('Nota nº %s', v.number), null, v.total);
  end if;
  if coalesce((p->>'create_payables')::boolean, false) and linked = 0 and v.model <> 'mdfe' then
    if not private.has_perm(v_org, 'finance', 'create') then raise exception 'Seu papel não permite lançar no Financeiro' using errcode = '42501'; end if;
    if v_cat is null then select id into v_cat from public.financial_categories where organization_id is null and slug = case v_dir when 'entrada' then 'despesas_diversas' else 'outras_receitas' end; end if;
    nd := jsonb_array_length(coalesce(p->'dues', '[]'));
    if nd not between 1 and 60 then raise exception 'Informe de 1 a 60 vencimentos' using errcode = '23514'; end if;
    select sum((x->>'amount')::numeric) into s from jsonb_array_elements(p->'dues') x;
    if s is null or s > v.total + 0.05 then raise exception 'As parcelas somam R$ %, mais que o total da nota (R$ %)', s, v.total using errcode = '23514'; end if;
    n := 0;
    for d in select * from jsonb_array_elements(p->'dues') loop
      n := n + 1;
      insert into public.transactions (organization_id, farm_id, season_id, field_id, category_id, contact_id, kind, description, amount, issue_date, due_date, status, payment_method, document_number, installment_number, installment_count, installment_group, invoice_id, purchase_order_id, rural_doc_type, is_demo)
      values (v_org, v.farm_id, v.season_id, v.field_id, v_cat, v_contact, case v_dir when 'entrada' then 'despesa' else 'receita' end, left(format('NF %s — %s', v.number, coalesce(other_name, 'sem nome')), 200) || case when nd > 1 then format(' (%s/%s)', n, nd) else '' end,
        (d->>'amount')::numeric, v.issue_date, (d->>'due_date')::date, 'pendente', nullif(p->>'payment_method', ''), v.number, n, nd, case when nd > 1 then v.id end, v.id, v_po, 1, v.is_demo) returning id into t;
      tx := array_append(tx, t);
    end loop;
    if v_po is not null then update public.purchase_orders set payables_at = now() where id = v_po; end if;
    insert into public.invoice_events (organization_id, invoice_id, type, message, actor) values (v_org, v.id, 'financeiro', format('%s lançamento(s) criado(s)', nd), auth.uid());
  end if;
  for c in select * from jsonb_array_elements(coalesce(p->'charges', '[]')) loop
    perform public.charge_save(c || jsonb_build_object('organization_id', v_org, 'invoice_id', v.id, 'transaction_id', coalesce(c->>'transaction_id', tx[coalesce((c->>'due_index')::int, 0) + 1]::text)));
  end loop;
  return jsonb_build_object('id', v.id, 'contact_id', v_contact, 'transactions', to_jsonb(coalesce(tx, '{}')), 'linked', linked);
end $$;

create or replace function private.charge_locked(p_charge uuid) returns boolean language sql stable security definer set search_path = '' as $$ select false $$;

create or replace function public.charge_save(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := (p->>'organization_id')::uuid; v_id uuid := nullif(p->>'id', '')::uuid; v_tx uuid := nullif(p->>'transaction_id', '')::uuid; v_inv uuid := nullif(p->>'invoice_id', '')::uuid; l text := private.digits(p->>'digitable_line'); t public.transactions;
begin
  if not private.has_perm(v_org, 'finance', 'edit') then raise exception 'Seu papel não permite informar cobranças' using errcode = '42501'; end if;
  if v_tx is not null then
    select * into t from public.transactions where id = v_tx and organization_id = v_org;
    if not found or not private.can_access_farm(v_org, t.farm_id) then raise exception 'Lançamento não encontrado' using errcode = 'P0002'; end if;
    if t.kind <> 'despesa' then raise exception 'A cobrança deve ser ligada a uma conta a pagar' using errcode = '23514'; end if;
    v_inv := coalesce(v_inv, t.invoice_id);
  end if;
  if v_tx is null and v_inv is null then raise exception 'Ligue a cobrança a uma conta a pagar ou nota' using errcode = '23514'; end if;
  if l is not null and exists (select 1 from public.invoice_charges c where c.organization_id = v_org and c.digitable_line = l and c.id is distinct from v_id) then raise exception 'Este boleto já está cadastrado' using errcode = '23505'; end if;
  if nullif(p->>'pix_payload', '') is not null and exists (select 1 from public.invoice_charges c where c.organization_id = v_org and md5(c.pix_payload) = md5(btrim(p->>'pix_payload')) and c.id is distinct from v_id) then raise exception 'Este código Pix já está cadastrado' using errcode = '23505'; end if;
  if nullif(p->>'document_id', '') is not null and not exists (select 1 from public.documents where id = (p->>'document_id')::uuid and organization_id = v_org) then raise exception 'Documento não encontrado' using errcode = 'P0002'; end if;
  if v_id is not null then
    if private.charge_locked(v_id) then raise exception 'Cobrança já está em autorização de pagamento e não pode ser alterada' using errcode = '23514'; end if;
    update public.invoice_charges set kind = p->>'kind', digitable_line = l, pix_payload = nullif(p->>'pix_payload', ''), pix_key = nullif(p->>'pix_key', ''), beneficiary_name = nullif(p->>'beneficiary_name', ''), beneficiary_document = p->>'beneficiary_document',
      amount = (p->>'amount')::numeric, due_date = nullif(p->>'due_date', '')::date, document_id = coalesce(nullif(p->>'document_id', '')::uuid, document_id), transaction_id = v_tx, invoice_id = v_inv where id = v_id and organization_id = v_org;
    if not found then raise exception 'Cobrança não encontrada' using errcode = 'P0002'; end if;
  else
    insert into public.invoice_charges (organization_id, invoice_id, transaction_id, kind, digitable_line, pix_payload, pix_key, beneficiary_name, beneficiary_document, amount, due_date, document_id)
    values (v_org, v_inv, v_tx, p->>'kind', l, p->>'pix_payload', nullif(p->>'pix_key', ''), nullif(p->>'beneficiary_name', ''), p->>'beneficiary_document', (p->>'amount')::numeric, nullif(p->>'due_date', '')::date, nullif(p->>'document_id', '')::uuid) returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.charge_delete(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.invoice_charges;
begin
  select * into c from public.invoice_charges where id = p_id for update;
  if not found or not private.has_perm(c.organization_id, 'finance', 'edit') then raise exception 'Cobrança não encontrada' using errcode = 'P0002'; end if;
  if private.charge_locked(c.id) then raise exception 'Cobrança já está em autorização de pagamento' using errcode = '23514'; end if;
  delete from public.invoice_charges where id = p_id;
end $$;

create or replace function private.invoice_lock(p_id uuid, p_action text) returns public.invoices language plpgsql security definer set search_path = '' as $$
declare v public.invoices;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found or not private.has_perm(v.organization_id, 'fiscal', 'view') or not private.can_access_farm(v.organization_id, v.farm_id) then raise exception 'Nota fiscal não encontrada' using errcode = 'P0002'; end if;
  if not private.has_perm(v.organization_id, 'fiscal', p_action) then raise exception 'Seu papel não permite esta ação em Fiscal' using errcode = '42501'; end if;
  return v;
end $$;

create or replace function public.invoice_update(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.invoices; v_po uuid := nullif(p->>'purchase_order_id', '')::uuid; r uuid;
begin
  v := private.invoice_lock(p_id, 'edit');
  if v_po is not null and v_po is distinct from v.purchase_order_id then
    select request_id into r from public.purchase_orders where id = v_po and organization_id = v.organization_id;
    if not found then raise exception 'Pedido não encontrado' using errcode = 'P0002'; end if;
    update public.transactions set invoice_id = v.id where purchase_order_id = v_po and invoice_id is null and status <> 'cancelado';
    perform private.purchase_log(v.organization_id, r, 'nota', format('Nota nº %s', v.number), null, v.total);
  end if;
  update public.invoices set farm_id = nullif(p->>'farm_id', '')::uuid, season_id = nullif(p->>'season_id', '')::uuid, field_id = null, purchase_order_id = v_po, contact_id = nullif(p->>'contact_id', '')::uuid, notes = p->>'notes' where id = v.id returning * into v;
  if not private.can_access_farm(v.organization_id, v.farm_id) then raise exception 'Sem acesso à propriedade informada' using errcode = '42501'; end if;
  insert into public.invoice_events (organization_id, invoice_id, type, message, actor) values (v.organization_id, v.id, case when v_po is not null then 'vinculada' else 'alterada' end, null, auth.uid());
end $$;

-- registra cancelamento/rejeição informado pelo usuário (não é consulta à SEFAZ)
create or replace function public.invoice_set_status(p_id uuid, p_status text, p_message text, p_code text default null, p_protocol text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.invoices;
begin
  v := private.invoice_lock(p_id, 'edit');
  if p_status not in ('cancelada','rejeitada') then raise exception 'Situação inválida' using errcode = '22023'; end if;
  if v.status <> 'ativa' then raise exception 'A nota já está %', v.status using errcode = '23514'; end if;
  if coalesce(char_length(btrim(p_message)), 0) < 3 then raise exception 'Escreva o motivo' using errcode = '23514'; end if;
  if exists (select 1 from public.transactions where invoice_id = v.id and status = 'pago') then raise exception 'A nota tem pagamento registrado; estorne antes de cancelar' using errcode = '23514'; end if;
  if exists (select 1 from public.invoice_items where invoice_id = v.id and stock_movement_id is not null) then raise exception 'A nota já deu entrada no estoque; registre a devolução antes' using errcode = '23514'; end if;
  update public.transactions set status = 'cancelado' where invoice_id = v.id and status = 'pendente' and purchase_order_id is null;
  update public.invoices set status = p_status where id = v.id;
  insert into public.invoice_events (organization_id, invoice_id, type, code, message, protocol, actor) values (v.organization_id, v.id, case p_status when 'cancelada' then 'cancelamento' else 'rejeicao' end, left(p_code, 20), left(p_message, 1000), left(p_protocol, 60), auth.uid());
end $$;

-- entrada no estoque a partir dos itens da nota (cada item só entra uma vez)
create or replace function public.invoice_to_stock(p_id uuid, p_items jsonb, p_location uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare v public.invoices; it jsonb; ii public.invoice_items; v_item uuid; q numeric; m uuid; n int := 0; u text;
begin
  v := private.invoice_lock(p_id, 'edit');
  if not (private.has_perm(v.organization_id, 'inventory', 'create') or private.has_perm(v.organization_id, 'purchases', 'edit')) then raise exception 'Seu papel não permite dar entrada no estoque' using errcode = '42501'; end if;
  if v.direction <> 'entrada' or v.status <> 'ativa' then raise exception 'Só notas de compra ativas dão entrada no estoque' using errcode = '23514'; end if;
  if v.purchase_order_id is not null and exists (select 1 from public.purchase_receipts where order_id = v.purchase_order_id) then raise exception 'O recebimento deste pedido já entrou no estoque pela tela de Compras' using errcode = '23514'; end if;
  if v.farm_id is null then raise exception 'Informe a propriedade da nota antes de dar entrada no estoque' using errcode = '23514'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'quantity')::numeric;
    if coalesce(q, 0) <= 0 then raise exception 'Quantidade inválida' using errcode = '23514'; end if;
    select * into ii from public.invoice_items where id = (it->>'invoice_item_id')::uuid and invoice_id = v.id for update;
    if not found then raise exception 'Item não pertence à nota' using errcode = 'P0002'; end if;
    if ii.stock_movement_id is not null then raise exception '"%" já entrou no estoque', ii.description using errcode = '23505'; end if;
    v_item := nullif(it->>'item_id', '')::uuid;
    if v_item is null then
      insert into public.inventory_items (organization_id, farm_id, name, category, unit, supplier_id, location_id, is_demo)
      values (v.organization_id, v.farm_id, left(ii.description, 160), it->>'category', it->>'unit', v.contact_id, p_location, v.is_demo) returning id into v_item;
    else
      select unit into u from public.inventory_items where id = v_item and organization_id = v.organization_id and farm_id is not distinct from v.farm_id;
      if u is null then raise exception 'Item de estoque não encontrado nesta propriedade' using errcode = 'P0002'; end if;
    end if;
    insert into public.stock_movements (organization_id, farm_id, item_id, kind, quantity, unit_cost, lot_code, lot_expires_at, location_to_id, occurred_at, contact_id, document_number, notes, is_demo)
    values (v.organization_id, v.farm_id, v_item, 'entrada', q, round(ii.total / q, 4), nullif(btrim(it->>'lot_code'), ''), nullif(it->>'expires_at', '')::date, p_location, now(), v.contact_id, v.number, format('Entrada pela nota nº %s', v.number), v.is_demo) returning id into m;
    update public.invoice_items set item_id = v_item, stock_movement_id = m where id = ii.id;
    n := n + 1;
  end loop;
  insert into public.invoice_events (organization_id, invoice_id, type, message, actor) values (v.organization_id, v.id, 'estoque', format('%s item(ns) no estoque', n), auth.uid());
  return n;
end $$;

do $$
declare f text;
begin
  foreach f in array array['invoice_save(jsonb)','charge_save(jsonb)','charge_delete(uuid)','invoice_update(uuid,jsonb)','invoice_set_status(uuid,text,text,text,text)','invoice_to_stock(uuid,jsonb,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- arquivos: aceita XML e OFX; leitura do arquivo segue a permissão do registro (inclui restrição por propriedade)
update storage.buckets set allowed_mime_types = array(select distinct unnest(allowed_mime_types || '{text/xml,application/xml}'::text[])) where id = 'documents';
drop policy documents_objects_select on storage.objects;
create policy documents_objects_select on storage.objects for select to authenticated using (
  bucket_id = 'documents' and private.has_perm(private.storage_org(name), 'documents', 'view')
  and (owner_id = (select auth.uid()::text) or exists (select 1 from public.documents d where d.storage_path = objects.name)));
