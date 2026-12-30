-- AgroCentral — Nomes das telas para a IA indicar o caminho certo (ela não executa a ação).
-- Reversão: reaplicar 20261229001100_ai_farm_facts.sql.
do $m$
declare d text := pg_get_functiondef('public.ai_farm_facts(uuid,uuid,date)'::regprocedure); a text := 'SELECT jsonb_build_object('; b text := 'select jsonb_build_object(';
  s text := $s$
    'screens', jsonb_build_object('aprovar compra', 'Compras → Para aprovar', 'pedir compra', 'Compras → Pedir compra', 'receber entrega', 'Compras → A receber', 'aprovar pagamento', 'Financeiro → Aprovar', 'contas a pagar', 'Financeiro → A pagar', 'contas a receber', 'Financeiro → A receber', 'conferir com o banco', 'Financeiro → Conciliação', 'importar nota', 'Fiscal → Notas', 'livro caixa', 'Fiscal → Livro Caixa', 'validade e lotes', 'Estoque → Lotes', 'contratos de venda', 'Safras → Contratos de venda', 'comparar safras', 'Safras → Comparar', 'manutenção', 'Máquinas', 'orçamento', 'Orçamento'),$s$;
  p int;
begin
  if position('''screens''' in d) > 0 then return; end if;
  p := position(b in d); if p = 0 then p := position(a in d); end if;
  if p = 0 then raise exception 'ai_farm_facts com formato inesperado'; end if;
  execute overlay(d placing b || s from p for length(b));
end $m$;
