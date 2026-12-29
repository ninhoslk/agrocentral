-- O limitador aceitava só chaves já cadastradas; agora cria a chave no primeiro uso (por usuário).
create or replace function public.take_rate_slot(p_key text, p_interval_ms int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  insert into private.rate_gates as g (key, last_at) values (left(p_key, 200), clock_timestamp())
  on conflict (key) do update set last_at = clock_timestamp() where g.last_at <= clock_timestamp() - make_interval(secs => p_interval_ms / 1000.0)
  returning true into ok;
  return coalesce(ok, false);
end $$;
-- a função só busca o que venceu e respeita o limite das fontes; de hora em hora completa a carga inicial mais cedo
select cron.unschedule('agro-market-world');
select cron.schedule('agro-market-world', '25 * * * *', $$select private.call_function('market-world')$$);
