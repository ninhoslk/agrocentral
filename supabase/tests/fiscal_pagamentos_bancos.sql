-- TESTE: notas, pagamentos e bancos
begin;
create temp table r(n int generated always as identity, t text) on commit drop; grant all on r to authenticated;
insert into public.memberships(organization_id,user_id,role,status,all_farms) values ('6960f932-0a91-42a9-88b3-d85ca0d37515','3c2dbaf0-3422-4d64-838b-fbac9be05187','finance','active',true);
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true) $$;
create or replace function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'PASSOU (não devia)'; exception when others then return 'bloqueado: '||sqlerrm; end $$;
create or replace function pg_temp.mkkey(b text) returns text language sql as $$ select b || case when private.mod11_sum(b)%11<2 then 0 else 11-private.mod11_sum(b)%11 end $$;
select set_config('t.key', pg_temp.mkkey('5226121234567800019555001000001234100000123'), true);
insert into r(t) select 'linha de exemplo FEBRABAN: '||private.valid_digitable_line('00190500954014481606906809350314337370000000100')::text||' / alterada: '||private.valid_digitable_line('00190500954014481606906809350314337370000000101')::text;
insert into r(t) select 'pix exemplo BCB: '||private.valid_pix_payload('00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D')::text;
set local role authenticated;
do $$
declare org uuid := '6960f932-0a91-42a9-88b3-d85ca0d37515'; ua text := '02127ecc-67fa-4530-94c9-043db0651c1f'; ub text := 'bd4f0351-0f61-461d-8ae8-21dbbfdc949c'; uc text := '3c2dbaf0-3422-4d64-838b-fbac9be05187';
 inv jsonb; nota jsonb; tx uuid; tx2 uuid; pay uuid; acc uuid; farm uuid; k text := current_setting('t.key'); b uuid; st jsonb; ii uuid;
begin
 perform pg_temp.as_user(uc);
 select id into farm from public.farms where organization_id=org limit 1;
 nota := jsonb_build_object('organization_id',org,'farm_id',farm,'direction','entrada','model','nfe','number','1234','series','1','access_key',k,'issue_date',current_date,'issuer_name','Adubos Teste LTDA','issuer_document','12345678000195','total',1000,'source','xml','sefaz_protocol','152',
  'items',jsonb_build_array(jsonb_build_object('description','ADUBO NF zzz','quantity',2,'unit','BB','unit_price',500,'total',1000,'ncm','31052000')),'create_payables',true,
  'dues',jsonb_build_array(jsonb_build_object('amount',400,'due_date',current_date+1),jsonb_build_object('amount',600,'due_date',current_date+30)),
  'charges',jsonb_build_array(jsonb_build_object('kind','pix','pix_payload','00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D','amount',400,'due_index',0)));
 inv := public.invoice_save(nota);
 tx := (inv->'transactions'->>0)::uuid; tx2 := (inv->'transactions'->>1)::uuid;
 insert into r(t) select 'nota '||sefaz_status||' forn '||(select name from public.contacts where id=contact_id) from public.invoices where id=(inv->>'id')::uuid;
 insert into r(t) values('nota duplicada: '||pg_temp.try(format('select public.invoice_save(%L)',nota)));
 insert into r(t) values('mesmo nº sem chave: '||pg_temp.try(format('select public.invoice_save(%L)',nota-'access_key')));
 insert into r(t) values('chave errada: '||pg_temp.try(format('select public.invoice_save(%L)',nota||'{"access_key":"52261212345678000195550010000012341000001239"}')));
 insert into r(t) values('financeiro marca pago direto: '||pg_temp.try(format('update public.transactions set status=''pago'',paid_date=current_date where id=%L',tx)));
 insert into r(t) values('financeiro insere já pago: '||pg_temp.try(format('insert into public.transactions(organization_id,category_id,kind,description,amount,due_date,paid_date,status) select %L,id,''despesa'',''xx pago'',10,current_date,current_date,''pago'' from public.financial_categories where slug=''despesas_diversas''',org)));
 perform public.payment_request(org,jsonb_build_array(jsonb_build_object('transaction_id',tx)));
 insert into r(t) values('solicita 2x: '||pg_temp.try(format('select public.payment_request(%L,%L)',org,jsonb_build_array(jsonb_build_object('transaction_id',tx)))));
 select id into pay from public.payment_orders where transaction_id=tx;
 insert into r(t) select 'pagamento '||method||' '||status||' cobrança '||(charge_id is not null)::text from public.payment_orders where id=pay;
 insert into r(t) values('financeiro aprova: '||pg_temp.try(format('select public.payment_decide(array[%L]::uuid[],''aprovar'')',pay)));
 insert into r(t) values('confirma sem aprovação: '||pg_temp.try(format('select public.payment_confirm(%L,current_date)',pay)));
 insert into r(t) values('muda valor em autorização: '||pg_temp.try(format('update public.transactions set amount=1 where id=%L',tx)));
 insert into r(t) values('forja evento do provedor: '||pg_temp.try(format('select public.payment_provider_update(%L,''{"status":"concluido"}'')',pay)));
 insert into r(t) values('altera tabela direto: '||pg_temp.try('update public.payment_orders set status=''autorizado'''));
 perform pg_temp.as_user(ua);
 perform public.payment_decide(array[pay],'aprovar');
 insert into r(t) select 'tx após aprovação segue: '||status from public.transactions where id=tx;
 perform pg_temp.as_user(uc);
 insert into public.financial_accounts(organization_id,name,kind,bank,initial_balance,bank_balance) select org,'Conta T',(select kind from public.financial_accounts limit 1),'B',1000,99999 returning id into acc;
 insert into r(t) select 'saldo de banco forjado vira: '||coalesce(bank_balance::text,'nulo') from public.financial_accounts where id=acc;
 insert into r(t) values('forja saldo update: '||pg_temp.try(format('update public.financial_accounts set bank_balance=5 where id=%L',acc)));
 st := jsonb_build_object('source','ofx','file_name','e.ofx','balance',12.5,'balance_at',now(),'rows',jsonb_build_array(
   jsonb_build_object('date',current_date,'amount',-400,'description','PIX ADUBOS TESTE','fitid','1'),jsonb_build_object('date',current_date,'amount',-600,'description','PAG ADUBOS','fitid','2'),
   jsonb_build_object('date',current_date,'amount',-15.9,'description','TARIFA','fitid','3'),jsonb_build_object('date',current_date,'amount',-15.9,'description','TARIFA','fitid','3')));
 insert into r(t) values('importa '||public.bank_import_statement(acc,st)::text);
 insert into r(t) values('reimporta '||(public.bank_import_statement(acc,st)-'import_id')::text);
 insert into r(t) select 'sugestão '||description||' score '||score||' '||status from public.bank_suggestions(acc);
 select bank_transaction_id into b from public.bank_suggestions(acc) where transaction_id=tx;
 insert into r(t) values('concilia valor diferente: '||pg_temp.try(format('select public.bank_reconcile(%L,%L)',b,tx2)));
 perform public.bank_reconcile(b,tx);
 insert into r(t) select 'pagamento após extrato: '||status||'/'||bank_status from public.payment_orders where id=pay;
 select id into b from public.bank_transactions where account_id=acc and amount=-600;
 perform public.bank_reconcile(b,tx2);
 insert into r(t) values('cria lançamento da tarifa: '||(public.bank_create_entry((select id from public.bank_transactions where description='TARIFA' limit 1),jsonb_build_object('category_id',(select id from public.financial_categories where slug='despesas_diversas'),'description','Tarifa')) is not null)::text);
 insert into r(t) select 'saldo calc '||balance||' banco '||bank_balance||' a conciliar '||to_reconcile from public.account_balances where id=acc;
 insert into r(t) values('estorno por financeiro: '||pg_temp.try(format('select public.payment_refund(%L,''erro'')',pay)));
 perform pg_temp.as_user(ua);
 perform public.payment_refund(pay,'devolvido');
 insert into r(t) select 'após estorno: '||p.status||' / lançamento '||t.status from public.payment_orders p join public.transactions t on t.id=p.transaction_id where p.id=pay;
 insert into r(t) select 'histórico: '||string_agg(status||'('||coalesce(actor_role::text,'-')||','||origin||')',' > ' order by id) from public.payment_events where payment_id=pay;
 select id into ii from public.invoice_items where invoice_id=(inv->>'id')::uuid;
 perform public.invoice_to_stock((inv->>'id')::uuid,jsonb_build_array(jsonb_build_object('invoice_item_id',ii,'quantity',2,'unit','bag','category','fertilizante')));
 insert into r(t) values('entrada 2x: '||pg_temp.try(format('select public.invoice_to_stock(%L,%L)',inv->>'id',jsonb_build_array(jsonb_build_object('invoice_item_id',ii,'quantity',2,'unit','bag','category','fertilizante')))));
 insert into r(t) select 'revisão: '||count(*)||' destaque '||count(*) filter (where highlight) from public.payment_review(org);
 perform pg_temp.as_user(ub);
 insert into r(t) select 'outra empresa vê: '||(select count(*) from public.invoices)||(select count(*) from public.payment_orders)||(select count(*) from public.bank_transactions)||(select count(*) from public.payment_review(org))||(select count(*) from public.account_balances where organization_id=org);
 insert into r(t) values('outra empresa aprova: '||pg_temp.try(format('select public.payment_decide(array[%L]::uuid[],''aprovar'')',pay)));
 insert into r(t) values('outra empresa importa extrato: '||pg_temp.try(format('select public.bank_import_statement(%L,%L)',acc,st)));
 insert into r(t) values('outra empresa nota: '||pg_temp.try(format('select public.invoice_save(%L)',nota||'{"access_key":null}')));
end $$;
reset role;
insert into r(t) select 'avisos: '||string_agg(distinct title,' | ') from public.notifications where link like '/financeiro?aba%';
insert into r(t) select 'funções public definer executáveis por anon: '||coalesce(string_agg(proname,','),'nenhuma') from pg_proc where pronamespace='public'::regnamespace and prosecdef and has_function_privilege('anon',oid,'execute') and proname ~ '^(purchase|payment|bank|invoice|charge|can_)';
select string_agg(n||'. '||t, E'\n' order by n) from r;
rollback;
