-- TESTE: limpeza e recriação da demonstração (desfeito ao final)
begin;
select set_config('request.jwt.claims', '{"sub":"02127ecc-67fa-4530-94c9-043db0651c1f","role":"authenticated"}', true);
set local role authenticated;
select public.clear_demo_data('6960f932-0a91-42a9-88b3-d85ca0d37515');
create temp table z on commit drop as select (select count(*) from public.farms where organization_id='6960f932-0a91-42a9-88b3-d85ca0d37515' and is_demo and archived_at is null) f, (select count(*) from public.transactions where organization_id='6960f932-0a91-42a9-88b3-d85ca0d37515' and is_demo) t, (select count(*) from public.inventory_items where organization_id='6960f932-0a91-42a9-88b3-d85ca0d37515' and is_demo and archived_at is null) i;
select * from z;
rollback;
