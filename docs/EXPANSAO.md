# Expansão do AgroCentral — dezembro de 2026

O que entrou, o que mudou no banco, como desfazer e o que ainda depende de terceiros.

## Módulos e onde ficam

| Módulo | Tela | Código |
| --- | --- | --- |
| Compras, cotações, aprovação, recebimento | `/compras` | `src/modules/purchases` |
| Notas fiscais, Livro Caixa, tributos, emissão | `/fiscal` | `src/modules/fiscal`, `src/lib/fiscal` |
| Contas ao lado, aprovação de pagamentos, extrato, conciliação | `/financeiro` | `src/modules/finance`, `src/lib/bank` |
| Estoque por depósito, reservas, lotes, contagem | `/estoque` | `src/modules/inventory` |
| Resultado da safra, comparação, contratos de venda | `/safras` | `src/modules/seasons` |
| Custo de máquinas | `/maquinas` | `src/modules/equipment` |
| Oferta mundial, exportações | `/mercado` | `src/modules/market`, `supabase/functions/market-world` |
| 14 relatórios com filtros, PDF e Excel | `/relatorios` | `src/modules/reports` |
| Importação do Aegro e de planilhas | `/importar` | `src/modules/imports`, `supabase/functions/aegro-import` |
| IA com dados da operação | `/agroia` | `supabase/functions/ai-finance` |

## Banco de dados

**Tabelas novas**

- Compras: `purchase_requests`, `purchase_request_items`, `purchase_quotes`, `purchase_quote_items`, `purchase_orders`, `purchase_order_items`, `purchase_receipts`, `purchase_receipt_items`, `purchase_events`, `approval_settings`
- Fiscal: `invoices`, `invoice_items`, `invoice_charges`, `invoice_events`, `fiscal_emitters`
- Pagamentos e bancos: `payment_orders`, `payment_events`, `bank_connections`, `bank_transactions`, `bank_statement_imports`, `webhook_events`
- Estoque e venda: `stock_balances`, `stock_reservations`, `sales_contracts`, `sales_deliveries`
- Mercado: `commodity_balances`, `trade_flows`, `market_sync_state`
- Importação: `import_jobs`, `import_rows`, `import_links`

**Tabelas que ganharam colunas** (nenhuma coluna foi removida)

- `transactions`: `purchase_order_id`, `invoice_id`, `rural_book`, `rural_doc_type`
- `financial_accounts`: `connection_id`, `provider_account_id`, `agency`, `number_masked`, `bank_balance`, `bank_balance_at`, `bank_balance_source`
- `inventory_items`: `crop_id` · `stock_movements`: `reason`
- `harvest_records`: `employee_id`, `location_id`, `to_stock`, `stock_movement_id`, `ticket`
- `equipment`: `residual_value`, `useful_life_hours`, `useful_life_years` · `equipment_usage`: `season_id`, `fuel_item_id`, `stock_movement_id`

**Visões**: `account_balances`, `inventory_items_v`, `sales_contracts_v`, `supplier_performance`, `transactions_v` (todas com `security_invoker`).

### Regras garantidas no banco

- Compra só vira pedido depois de aprovada por quem tem alçada; aprovar a compra não autoriza o pagamento.
- Pagamento: aguardando autorização → autorizado → processando → concluído (ou recusado, cancelado, estornado). Só a confirmação dá baixa na conta.
- As etapas de compra e pagamento não podem ser gravadas direto na tabela, nem pelo dono da conta.
- Não há duplicidade de nota (chave, arquivo ou número do emitente), boleto, movimento de extrato, recebimento nem ordem de pagamento.
- "Hoje" é o dia no Brasil (`private.today()`), não o do servidor.

## Como desfazer

Antes da expansão, 24 tabelas foram copiadas para o esquema `backup_20261229`, sem acesso pela API.

1. **Voltar só o site**: na Vercel, promover a publicação anterior. As tabelas e colunas novas não atrapalham a versão antiga.
2. **Desfazer uma regra**: as migrações `...001100` a `...001700` trazem no cabeçalho como reverter.
3. **Remover um módulo**: apagar as funções e tabelas dele. Isso apaga também o que foi lançado depois; exporte antes.
4. **Recuperar um dado antigo**: consultar `backup_20261229.<tabela>` e restaurar **só as linhas necessárias** pelo `id`. Não substitua tabelas inteiras: perderia tudo o que foi lançado depois da cópia.

A cópia fica no mesmo banco: protege contra erro de migração, não contra perda do projeto. Para isso, ative os backups do plano pago do Supabase ou faça `pg_dump` periódico. Quando a expansão estiver estável, o esquema pode ser apagado.

## Integrações

| Integração | Situação | O que falta |
| --- | --- | --- |
| USDA (oferta mundial) | Ativa, atualização de hora em hora | Opcional: `USDA_API_KEY` própria. A fonte às vezes limita os pedidos (HTTP 429); o sistema tenta de novo na próxima hora |
| Comex Stat (exportação) | Ativa | — |
| Banco Central, Open-Meteo, IBGE | Ativas | Open-Meteo exige plano comercial para vender o sistema |
| Aegro | Pronta; o Aegro recusa chave inválida como esperado | Chave de cada fazenda (Aegro → Propriedades → API de integração). Usada na hora, nunca guardada |
| Open Finance (Pluggy) | Estrutura pronta, desligada | `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ENV=producao`, `PLUGGY_WEBHOOK_SECRET`; para pagar, contrato com a Pluggy e `PLUGGY_PAYMENTS=on` |
| Emissão na SEFAZ | Só o cadastro do emitente | Certificado digital, homologação e um emissor. O sistema não simula autorização |
| Satélite (NDVI) | Não ligado | Conta no Copernicus |

Segredos ficam em Supabase → Edge Functions → Secrets, nunca no repositório.

**Não testado de ponta a ponta por falta de credencial**: conexão real com banco, pagamento pela Pluggy, leitura de uma conta real do Aegro. Nos testes, as respostas do Aegro são simuladas; a assinatura dos avisos da Pluggy e a conversão das respostas têm teste próprio.

## Desempenho medido (29/12/2026, plano gratuito)

Com 60 mil lançamentos de ensaio em uma empresa:

| Consulta | Antes | Depois |
| --- | --- | --- |
| Contar lançamentos | 3.799 ms | 12 ms |
| Listar pendentes | 2.670 ms | 4 ms |
| Centro de aprovação | 4.426 ms | 111 ms |
| Números financeiros da IA | 6.733 ms | 1.770 ms |

**Limite conhecido**: com 10 consultas pesadas ao mesmo tempo não há erro; com 15, 3 passaram de 8 s e falharam. A causa provável é o processador compartilhado do plano gratuito. Antes de abrir para muitas fazendas, contrate um plano com processador dedicado e repita o teste.

## Segurança

Testado em `e2e/integracao-api.spec.ts`: 24 tabelas e 7 visões invisíveis para outra empresa; 11 ações cruzadas recusadas; gravação direta de etapas recusada; HTML e SVG recusados no envio; avisos falsos e chamadas sem login recusados; pedidos, aprovações e baixas simultâneas valem uma vez só. Os papéis visualizador, operador, agrônomo e financeiro foram simulados no banco.

Riscos em aberto:

- A proteção contra senhas vazadas do Supabase está desligada (Authentication → Password security).
- Não há segundo fator de login.
- Os e-mails de cadastro usam o envio padrão do Supabase, que é limitado; configure um SMTP próprio.
- A cópia de segurança está no mesmo banco (ver acima).
- 39 funções rodam com privilégio elevado de propósito; cada uma confere papel e empresa por dentro. Ao criar outra, repita essa conferência.
- Não houve teste de invasão feito por terceiros.

## Rodar os testes

```powershell
npm run test
```

```powershell
npx playwright test --workers=2 --fully-parallel
```

Os testes de tela usam as contas de `.env.test.local` e gravam registros na empresa de testes. Deixe `npm run dev` ligado se for rodar mais de um grupo ao mesmo tempo. Com mais de 4 processos, o banco gratuito fica lento e aparecem falhas que não são do sistema.
