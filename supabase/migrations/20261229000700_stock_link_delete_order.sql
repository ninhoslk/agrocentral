-- A devolução ao estoque acontece depois da exclusão do registro de origem (evita conflito com a chave estrangeira)
create or replace function private.drop_linked_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.stock_movement_id is not null then delete from public.stock_movements where id = old.stock_movement_id; end if;
  return null;
end $$;
drop trigger equipment_usage_links on public.equipment_usage;
create trigger equipment_usage_links before insert or update on public.equipment_usage for each row execute function private.usage_links();
create trigger equipment_usage_unlink after delete on public.equipment_usage for each row execute function private.drop_linked_movement();

create or replace function private.harvest_guard_delete() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.stock_movements;
begin
  if old.stock_movement_id is not null then
    select * into m from public.stock_movements where id = old.stock_movement_id;
    if (select current_quantity from public.inventory_items where id = m.item_id) < m.quantity then raise exception 'Parte desta colheita já saiu do estoque; ela não pode mais ser removida' using errcode = '23514'; end if;
  end if;
  return old;
end $$;
drop trigger harvest_stock_delete on public.harvest_records;
create trigger harvest_stock_delete before delete on public.harvest_records for each row execute function private.harvest_guard_delete();
create trigger harvest_stock_unlink after delete on public.harvest_records for each row execute function private.drop_linked_movement();
