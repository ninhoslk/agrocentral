-- TESTE: importação
begin;
create temp table r(n int generated always as identity, t text) on commit drop; grant all on r to authenticated;
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true) $$;
create or replace function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'PASSOU (não devia)'; exception when others then return 'bloqueado: '||sqlerrm; end $$;
set local role authenticated;
do $$
declare org uuid := '6960f932-0a91-42a9-88b3-d85ca0d37515'; f uuid; b jsonb;
 function_ jsonb;
begin
 perform pg_temp.as_user('02127ecc-67fa-4530-94c9-043db0651c1f');
 select id into f from public.farms where organization_id=org limit 1;
 b := jsonb_build_object('organization_id',org,'farm_id',f,'source','aegro_api');
 insert into r(t) values('talhões '||(public.import_apply(b||'{"entity":"talhoes","rows":[{"external_id":"glebe::1","data":{"name":"Aegro T1","area_ha":50}},{"external_id":"glebe::2","data":{"name":"Aegro T2","area_ha":-3}}]}')-'job_id')::text);
 insert into r(t) values('safras '||(public.import_apply(b||'{"entity":"safras","rows":[{"external_id":"crop::1","data":{"name":"Soja Aegro","crop":"soja","start_date":"2025-10-01","end_date":"2026-03-01","fields":[{"external_id":"glebe::1","area_ha":48}]}},{"external_id":"crop::2","data":{"name":"Xis","crop":"kiwi","start_date":"2025-10-01"}}]}')-'job_id')::text);
 insert into r(t) values('colheitas '||(public.import_apply(b||'{"entity":"colheitas","rows":[{"external_id":"h::1","data":{"season_external_id":"crop::1","field_external_id":"glebe::1","date":"2026-02-20","quantity":170000,"unit":"kg"}}]}')-'job_id')::text);
 insert into r(t) values('lançamentos '||(public.import_apply(b||'{"entity":"lancamentos","rows":[{"external_id":"i::1","data":{"kind":"despesa","description":"Ureia aegro","amount":1500.555,"due_date":"2026-01-10","paid_date":"2026-01-10","category":"Fertilizantes","contact":"Coop Zz"}},{"external_id":"i::2","data":{"kind":"receita","description":"Venda","amount":"abc","due_date":"2026-01-10"}}]}')-'job_id')::text);
 insert into r(t) values('de novo '||(public.import_apply(b||'{"entity":"lancamentos","rows":[{"external_id":"i::1","data":{"kind":"despesa","description":"Ureia aegro","amount":1500.555,"due_date":"2026-01-10","paid_date":"2026-01-10"}},{"data":{"kind":"despesa","description":"ureia AEGRO","amount":1500.56,"due_date":"2026-01-10"}}]}')-'job_id')::text);
 insert into r(t) values('estoque '||(public.import_apply(b||'{"entity":"estoque","rows":[{"data":{"name":"Item aegro","category":"defensivo","unit":"L","quantity":20,"unit_cost":35}}]}')-'job_id')::text);
 insert into r(t) select row_no||' '||coalesce(label,'')||' '||status||': '||coalesce(message,'') from public.import_rows where status<>'criado';
 insert into r(t) select 'safra importada: '||status||' kg '||harvested_kg||' area '||area_ha from public.season_results(org,f) where season_name='Soja Aegro';
 perform pg_temp.as_user('bd4f0351-0f61-461d-8ae8-21dbbfdc949c');
 insert into r(t) values('outra empresa importa: '||pg_temp.try(format('select public.import_apply(%L)',b||'{"entity":"contatos","rows":[{"data":{"name":"zz"}}]}')));
 insert into r(t) select 'outra empresa vê: '||count(*) from public.import_rows;
end $$;
select string_agg(n||'. '||t, E'\n' order by n) from r;
rollback;
