-- AgroCentral — Mercado mundial (USDA PSD e Comex Stat) e importação de dados (Aegro e planilhas).

create or replace function private.crop_item(p_org uuid, p_farm uuid, p_crop uuid, p_demo boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; c record;
begin
  select id into i from public.inventory_items where organization_id = p_org and farm_id is not distinct from p_farm and crop_id = p_crop and category = 'produto_colhido' and archived_at is null order by created_at limit 1;
  if i is null then
    select * into c from public.crops where id = p_crop;
    insert into public.inventory_items (organization_id, farm_id, name, category, unit, crop_id, is_demo) values (p_org, p_farm, c.name || ' (colheita)', 'produto_colhido', case when c.yield_unit = 'sc' and c.sack_weight_kg is not null then 'sc' else 'kg' end, p_crop, p_demo) returning id into i;
  end if;
  return i;
end $$;

create table public.commodity_balances (
  commodity text not null check (commodity in ('soja','milho','trigo','algodao','cafe','acucar')),
  country_code text not null, country_name text not null, market_year int not null,
  metric text not null check (metric in ('producao','consumo','exportacao','importacao','estoque_inicial','estoque_final','area','oferta_total')),
  value numeric not null, unit text not null,
  data_kind text not null check (data_kind in ('historico','estimado','projetado')),
  release text, source text not null, source_url text, fetched_at timestamptz not null default now(),
  primary key (commodity, country_code, market_year, metric)
);
create index on public.commodity_balances (commodity, metric, market_year);
create table public.trade_flows (
  commodity text not null check (commodity in ('soja','milho','trigo','algodao','cafe','acucar')),
  flow text not null check (flow in ('exportacao','importacao')), year int not null, month smallint not null default 0 check (month between 0 and 12),
  country text not null, kg numeric not null, fob_usd numeric not null,
  partial_until date, source text not null, source_url text, fetched_at timestamptz not null default now(),
  primary key (commodity, flow, year, month, country)
);
create table public.market_sync_state (job text primary key, last_ok_at timestamptz, last_try_at timestamptz, error text);
alter table public.commodity_balances enable row level security; alter table public.trade_flows enable row level security; alter table public.market_sync_state enable row level security;
revoke all on public.commodity_balances, public.trade_flows, public.market_sync_state from anon, authenticated;
grant select on public.commodity_balances, public.trade_flows to authenticated;
create policy commodity_balances_select on public.commodity_balances for select to authenticated using (true);
create policy trade_flows_select on public.trade_flows for select to authenticated using (true);
select cron.schedule('agro-market-world', '25 */3 * * *', $$select private.call_function('market-world')$$);

-- ---------------------------------------------------------------------------
create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade, farm_id uuid,
  source text not null check (source in ('aegro_api','aegro_arquivo','planilha')),
  entity text not null check (entity in ('contatos','talhoes','safras','estoque','contas','maquinas','colheitas','lancamentos')),
  file_name text check (char_length(file_name) <= 200),
  total int not null default 0, created int not null default 0, duplicated int not null default 0, failed int not null default 0,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), foreign key (organization_id, farm_id) references public.farms (organization_id, id) on delete cascade
);
create index on public.import_jobs (organization_id, created_at desc);
create index on public.import_jobs (organization_id, farm_id);
create table public.import_rows (
  id bigint generated always as identity primary key, organization_id uuid not null, job_id uuid not null, row_no int not null,
  external_id text, label text, status text not null check (status in ('criado','duplicado','erro')), message text, record_id uuid,
  foreign key (organization_id, job_id) references public.import_jobs (organization_id, id) on delete cascade
);
create index on public.import_rows (organization_id, job_id, row_no);
-- vínculo com o registro de origem: impede importar a mesma coisa duas vezes
create table public.import_links (
  organization_id uuid not null references public.organizations(id) on delete cascade, source text not null, entity text not null, external_id text not null, record_id uuid not null, created_at timestamptz not null default now(),
  primary key (organization_id, source, entity, external_id)
);
do $$
declare t text;
begin
  foreach t in array array['import_jobs','import_rows','import_links'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_role(organization_id, ''{owner,admin,manager,finance}''::public.app_role[]))', t || '_select', t);
  end loop;
end $$;

create or replace function private.import_ref(p_org uuid, p_source text, p_entity text, p_ext text) returns uuid language sql stable security definer set search_path = '' as $$
  select record_id from public.import_links where organization_id = p_org and source = p_source and entity = p_entity and external_id = p_ext;
$$;

-- aplica um lote já conferido pela pessoa. Nunca altera registros existentes: o que já existe é marcado como duplicado.
create or replace function public.import_apply(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := (p->>'organization_id')::uuid; v_farm uuid := nullif(p->>'farm_id', '')::uuid; v_src text := p->>'source'; v_ent text := p->>'entity'; v_job uuid := nullif(p->>'job_id', '')::uuid;
  mod text; r jsonb; d jsonb; n int := 0; base int; rid uuid; ex text; dup uuid; c1 int := 0; c2 int := 0; c3 int := 0; msg text; st text; crop uuid; k uuid; cat uuid; f jsonb; fid uuid; q numeric; lbl text;
begin
  mod := case v_ent when 'contatos' then 'finance' when 'contas' then 'finance' when 'lancamentos' then 'finance' when 'talhoes' then 'fields' when 'safras' then 'seasons' when 'colheitas' then 'seasons' when 'estoque' then 'inventory' when 'maquinas' then 'equipment' end;
  if mod is null then raise exception 'Tipo de dado inválido' using errcode = '22023'; end if;
  if not private.has_perm(v_org, mod, 'create') then raise exception 'Seu papel não permite importar estes dados' using errcode = '42501'; end if;
  if v_farm is not null and not private.can_access_farm(v_org, v_farm) then raise exception 'Sem acesso à propriedade' using errcode = '42501'; end if;
  if v_farm is null and v_ent in ('talhoes','safras','colheitas') then raise exception 'Escolha a propriedade de destino' using errcode = '23514'; end if;
  if jsonb_array_length(coalesce(p->'rows', '[]')) not between 1 and 500 then raise exception 'Envie de 1 a 500 linhas por vez' using errcode = '54000'; end if;
  if v_job is null then
    insert into public.import_jobs (organization_id, farm_id, source, entity, file_name, created_by) values (v_org, v_farm, v_src, v_ent, left(p->>'file_name', 200), auth.uid()) returning id into v_job;
  elsif not exists (select 1 from public.import_jobs where id = v_job and organization_id = v_org and created_by = auth.uid() and entity = v_ent) then raise exception 'Importação não encontrada' using errcode = 'P0002'; end if;
  select total into base from public.import_jobs where id = v_job for update;

  for r in select * from jsonb_array_elements(p->'rows') loop
    n := n + 1; d := r->'data'; ex := nullif(r->>'external_id', ''); rid := null; dup := null; msg := null; st := 'criado'; lbl := left(coalesce(d->>'name', d->>'description', r->>'label'), 200);
    begin
      if ex is not null then dup := private.import_ref(v_org, v_src, v_ent, ex); end if;
      if dup is null then
        case v_ent
        when 'contatos' then
          select id into dup from public.contacts x where x.organization_id = v_org and x.archived_at is null and ((private.digits(d->>'document') is not null and private.digits(x.document) = private.digits(d->>'document')) or lower(btrim(x.name)) = lower(btrim(d->>'name'))) limit 1;
          if dup is null then insert into public.contacts (organization_id, kind, name, document, phone, email, city, state) values (v_org, coalesce(d->>'kind', 'fornecedor'), btrim(d->>'name'), nullif(d->>'document', ''), nullif(d->>'phone', ''), nullif(d->>'email', ''), nullif(d->>'city', ''), nullif(upper(d->>'state'), '')) returning id into rid; end if;
        when 'talhoes' then
          select id into dup from public.fields x where x.organization_id = v_org and x.farm_id = v_farm and x.archived_at is null and lower(btrim(x.name)) = lower(btrim(d->>'name')) limit 1;
          if dup is null then insert into public.fields (organization_id, farm_id, name, manual_area_ha) values (v_org, v_farm, btrim(d->>'name'), nullif(d->>'area_ha', '')::numeric) returning id into rid; end if;
        when 'safras' then
          select id into dup from public.seasons x where x.organization_id = v_org and x.farm_id = v_farm and x.archived_at is null and lower(btrim(x.name)) = lower(btrim(d->>'name')) limit 1;
          if dup is null then
            select id into crop from public.crops where (organization_id is null or organization_id = v_org) and (slug = d->>'crop' or lower(name) = lower(d->>'crop')) order by organization_id nulls last limit 1;
            if crop is null then raise exception 'Cultura "%" não reconhecida', d->>'crop'; end if;
            insert into public.seasons (organization_id, farm_id, name, crop_id, start_date, end_date, status) values (v_org, v_farm, btrim(d->>'name'), crop, (d->>'start_date')::date, nullif(d->>'end_date', '')::date,
              coalesce(d->>'status', case when nullif(d->>'end_date', '')::date < current_date then 'encerrada' when (d->>'start_date')::date > current_date then 'planejada' else 'em_andamento' end)) returning id into rid;
            for f in select * from jsonb_array_elements(coalesce(d->'fields', '[]')) loop
              fid := coalesce(private.import_ref(v_org, v_src, 'talhoes', f->>'external_id'), (select id from public.fields where organization_id = v_org and farm_id = v_farm and lower(name) = lower(f->>'name') and archived_at is null limit 1));
              if fid is not null then insert into public.season_fields (organization_id, season_id, field_id, planted_area_ha) values (v_org, rid, fid, nullif(f->>'area_ha', '')::numeric) on conflict do nothing; end if;
            end loop;
          end if;
        when 'contas' then
          select id into dup from public.financial_accounts x where x.organization_id = v_org and x.archived_at is null and lower(btrim(x.name)) = lower(btrim(d->>'name')) limit 1;
          if dup is null then insert into public.financial_accounts (organization_id, name, kind, bank, initial_balance) values (v_org, left(btrim(d->>'name'), 80), coalesce(d->>'kind', 'conta_corrente'), nullif(d->>'bank', ''), coalesce(nullif(d->>'initial_balance', '')::numeric, 0)) returning id into rid; end if;
        when 'maquinas' then
          select id into dup from public.equipment x where x.organization_id = v_org and x.archived_at is null and lower(btrim(x.name)) = lower(btrim(d->>'name')) limit 1;
          if dup is null then insert into public.equipment (organization_id, farm_id, name, kind, brand, model, year, hour_meter, odometer_km, acquisition_date, acquisition_value) values (v_org, v_farm, btrim(d->>'name'), coalesce(d->>'kind', 'outro'), nullif(d->>'brand', ''), nullif(d->>'model', ''), nullif(d->>'year', '')::int,
            coalesce(nullif(d->>'hour_meter', '')::numeric, 0), coalesce(nullif(d->>'odometer_km', '')::numeric, 0), nullif(d->>'acquisition_date', '')::date, nullif(d->>'acquisition_value', '')::numeric) returning id into rid; end if;
        when 'estoque' then
          select id into dup from public.inventory_items x where x.organization_id = v_org and x.farm_id is not distinct from v_farm and x.archived_at is null and lower(btrim(x.name)) = lower(btrim(d->>'name')) limit 1;
          if dup is null then
            insert into public.inventory_items (organization_id, farm_id, name, category, unit, min_quantity) values (v_org, v_farm, btrim(d->>'name'), coalesce(d->>'category', 'outro'), d->>'unit', nullif(d->>'min_quantity', '')::numeric) returning id into rid;
            q := coalesce(nullif(d->>'quantity', '')::numeric, 0);
            if q > 0 then insert into public.stock_movements (organization_id, farm_id, item_id, kind, reason, quantity, unit_cost, notes) values (v_org, v_farm, rid, 'entrada', 'inventario', q, coalesce(nullif(d->>'unit_cost', '')::numeric, 0), 'Saldo inicial importado'); end if;
          end if;
        when 'colheitas' then
          k := coalesce(private.import_ref(v_org, v_src, 'safras', d->>'season_external_id'), (select id from public.seasons where organization_id = v_org and farm_id = v_farm and lower(name) = lower(d->>'season') and archived_at is null limit 1));
          fid := coalesce(private.import_ref(v_org, v_src, 'talhoes', d->>'field_external_id'), (select id from public.fields where organization_id = v_org and farm_id = v_farm and lower(name) = lower(d->>'field') and archived_at is null limit 1));
          if k is null then raise exception 'Safra não encontrada: importe as safras antes'; end if;
          if fid is null then raise exception 'Talhão não encontrado: importe os talhões antes'; end if;
          insert into public.season_fields (organization_id, season_id, field_id) values (v_org, k, fid) on conflict do nothing;
          select id into dup from public.harvest_records x where x.season_id = k and x.field_id = fid and x.harvest_date = (d->>'date')::date and x.quantity = (d->>'quantity')::numeric and x.unit = d->>'unit' limit 1;
          if dup is null then insert into public.harvest_records (organization_id, season_id, field_id, harvest_date, quantity, unit, notes) values (v_org, k, fid, (d->>'date')::date, (d->>'quantity')::numeric, d->>'unit', 'Importado') returning id into rid; end if;
        when 'lancamentos' then
          k := coalesce(private.import_ref(v_org, v_src, 'contatos', d->>'contact_external_id'), (select id from public.contacts where organization_id = v_org and archived_at is null and lower(btrim(name)) = lower(btrim(d->>'contact')) limit 1));
          if k is null and coalesce(btrim(d->>'contact'), '') <> '' then insert into public.contacts (organization_id, kind, name) values (v_org, case d->>'kind' when 'receita' then 'cliente' else 'fornecedor' end, left(btrim(d->>'contact'), 160)) returning id into k; end if;
          select id into dup from public.transactions x where x.organization_id = v_org and x.archived_at is null and x.kind = d->>'kind' and x.amount = round((d->>'amount')::numeric, 2) and x.due_date = (d->>'due_date')::date and lower(btrim(x.description)) = lower(btrim(d->>'description')) limit 1;
          if dup is null then
            select id into cat from public.financial_categories where (organization_id is null or organization_id = v_org) and kind = d->>'kind' and (slug = d->>'category' or lower(name) = lower(d->>'category')) limit 1;
            if cat is null then select id into cat from public.financial_categories where organization_id is null and slug = case d->>'kind' when 'receita' then 'outras_receitas' else 'despesas_diversas' end; msg := case when coalesce(d->>'category', '') <> '' then format('Categoria "%s" não existe aqui; ficou em "outras"', d->>'category') end; end if;
            insert into public.transactions (organization_id, farm_id, category_id, contact_id, kind, description, amount, issue_date, due_date, paid_date, status, document_number, notes)
            values (v_org, v_farm, cat, k, d->>'kind', left(btrim(d->>'description'), 240), round((d->>'amount')::numeric, 2), coalesce(nullif(d->>'issue_date', '')::date, (d->>'due_date')::date), (d->>'due_date')::date, nullif(d->>'paid_date', '')::date, case when nullif(d->>'paid_date', '') is not null then 'pago' else 'pendente' end, nullif(d->>'document_number', ''), nullif(d->>'notes', '')) returning id into rid;
          end if;
        end case;
      end if;
      if dup is not null then st := 'duplicado'; msg := 'Já existe no AgroCentral; nada foi alterado'; rid := dup; c2 := c2 + 1; else c1 := c1 + 1; end if;
      if ex is not null and rid is not null then insert into public.import_links (organization_id, source, entity, external_id, record_id) values (v_org, v_src, v_ent, ex, rid) on conflict do nothing; end if;
    exception when others then
      st := 'erro'; rid := null; c3 := c3 + 1;
      msg := case when sqlstate in ('P0001','23514','42501') and sqlerrm !~* 'violates' then sqlerrm when sqlstate = '23514' then 'Valor fora do permitido em algum campo' when sqlstate = '23502' then 'Falta um campo obrigatório' when sqlstate in ('22007','22008') then 'Data inválida' when sqlstate = '22P02' then 'Número ou data em formato inválido' else 'Não foi possível importar esta linha (' || sqlstate || ')' end;
    end;
    insert into public.import_rows (organization_id, job_id, row_no, external_id, label, status, message, record_id) values (v_org, v_job, base + n, ex, lbl, st, msg, rid);
  end loop;
  update public.import_jobs set total = total + n, created = import_jobs.created + c1, duplicated = duplicated + c2, failed = failed + c3, updated_at = now() where id = v_job;
  return jsonb_build_object('job_id', v_job, 'created', c1, 'duplicated', c2, 'failed', c3);
end $$;
revoke all on function public.import_apply(jsonb) from public, anon; grant execute on function public.import_apply(jsonb) to authenticated;
