# AgroCentral

Plataforma de gestão rural, clima, mercado e marketplace — *Sua fazenda, seus dados, suas decisões.*

Primeira versão construída a partir do documento **"Estrutura Base do Site e Plano de Implementação"** (com o Documento Mestre como referência), por etapas: fundação → fazenda → operação → financeiro → clima/mercado → marketplace → relatórios/PWA.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite, React Router, TanStack Query |
| Estilo | Tailwind CSS v4, Radix (diálogos/menus), lucide-react |
| Formulários | React Hook Form + Zod (validação no cliente; o banco valida de novo) |
| Backend | Supabase: Auth, PostgreSQL + PostGIS, Storage, Edge Functions (Deno), pg_cron + pg_net |
| Mapas | Leaflet + Geoman (desenho/edição), Turf (área/perímetro), togeojson/JSZip (KML/KMZ) |
| Gráficos | Recharts |
| PWA | vite-plugin-pwa (instalável; pré-cache só do núcleo) |
| Testes | Vitest (domínio) + Playwright (E2E desktop e celular) + testes de RLS em SQL |

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

Testes:

```bash
npm test            # unitários (cálculos, unidades, financeiro, geo, mercado, manutenção)
npm run typecheck
npx playwright test # E2E — requer .env.test.local com E2E_USER_A/B_EMAIL e _PASSWORD
```

## Estrutura

```
src/
  app/          router, providers (auth, organização/permissões), layouts (menu, barra inferior do celular)
  components/   ui, forms (formulário dirigido por schema), tables (tabela/lista responsiva), maps, feedback
  modules/      dashboard, farms, fields, seasons, field-activities, tasks, team, finance, inventory, equipment,
                documents, weather, market, marketplace, calculators, reports, notifications, settings, tech
  services/     supabase (cliente + helpers), providers (adaptadores: clima, câmbio, IBGE, geocodificação)
  hooks/ lib/ utils/ types/
supabase/
  migrations/   schema completo, RLS, regras de negócio, dados demonstrativos, agendamentos
  functions/    weather (Open-Meteo), market-sync (BCB/SGS), geocode (Nominatim), send-invite
e2e/            testes Playwright (desktop e iPhone)
```

## Segurança

- Multi-organização desde o início; **RLS em todas as tabelas expostas**, por organização, propriedade e papel/módulo/ação.
- Regras críticas no banco (triggers): saldo de estoque só por movimentação (sem saldo negativo, FEFO por lote), colheita só em talhão da safra, categoria compatível com o tipo de lançamento, auditoria de alterações.
- Chaves secretas só nas Edge Functions; o navegador usa apenas a chave publicável.
- Documentos em bucket privado com URLs assinadas de 60 s; mídia de anúncios em bucket público com pasta por usuário.
- Cabeçalhos de segurança e CSP em `vercel.json`.

## Fontes de dados externas

| Dado | Fonte | Situação |
| --- | --- | --- |
| Previsão do tempo | Open-Meteo | Ativo (uso gratuito não comercial — contratar plano antes de vender) |
| Dólar/Euro | Banco Central do Brasil — SGS | Ativo (taxa de referência oficial) |
| UF/municípios | IBGE Localidades | Ativo |
| Geocodificação | Nominatim/OSM | Ativo (1 req/s, cache) |
| Avisos oficiais | INMET | Link para o portal oficial |
| Cotações agrícolas | CEPEA/CONAB | Não integrado (licença) — lançamento manual ou demonstrativo rotulado |
| Satélite/NDVI | Copernicus | Fase 8 |

## Orçamento rural (MICRO · MACRO · RESUMO)

Rota `/orcamento` (módulo `budget`, ativável em Configurações → Organização).

| Nível | O que faz |
| --- | --- |
| **MICRO** | Linhas de despesa e receita previstas: categoria/subcategoria, propriedade, safra, cultura, talhão, atividade, fornecedor, item de estoque, máquina, quantidade × valor unitário (total **calculado no banco**, coluna gerada), datas prevista/efetiva, pagamento, parcelas, recorrência (mensal/trimestral/anual), extraordinária, status. No desktop funciona como planilha (edição direta de quantidade e valor unitário); no celular, cartões agrupados por categoria. |
| **MACRO** | Consolida orçado × realizado por categoria, subcategoria, safra, cultura, talhão, propriedade, atividade, tipo de despesa e mês; custo/ha por grupo; gráficos de comparação e evolução acumulada. |
| **RESUMO** | Indicadores (orçado, realizado, a desembolsar, investimentos, receita prevista/realizada, resultado, margem, custo/ha, ponto de equilíbrio), perguntas-chave e recomendações — cada uma com a **fonte** do número; quando falta dado, o sistema diz o que preencher. |
| **Cenários** | Conservador/realista/otimista/personalizado como ajustes percentuais (preço, produtividade, custos, categoria, investimento extra) sobre o orçamento base, mais um simulador rápido. |

**Sem duplicação:** o realizado vem do Financeiro (`transactions`). Lançamentos podem apontar para a linha orçada (`transactions.budget_line_id`) — pelo botão “Registrar pagamento” no MICRO ou pelo campo “Linha do orçamento” no Financeiro.
Exportação: Excel (abas RESUMO, Recomendações, MACRO, MICRO) e PDF executivo.
Banco: `supabase/migrations/20261127000100_budget.sql` (tabelas `budget_lines`, `budget_scenarios`, view `budget_lines_v`, RPC `create_budget_lines`, RLS por papel/propriedade, auditoria, validações de categoria/safra/talhão). Cálculos testados em `src/lib/budget.test.ts`.

### Experiência mobile
- Barra inferior: Início · Orçamento (ou Mapa) · **+** · Marketplace/Financeiro · Menu; Mapa e Orçamento entram nos atalhos do menu.
- Navegação MICRO/MACRO/RESUMO fixa no topo da tela no celular, totais sempre visíveis, filtros recolhíveis, tabelas viram cartões, formulários em folha inferior com total calculado ao vivo.

## AgroCentral IA (inteligência financeira)

A IA trabalha sobre o Financeiro e o Orçamento que já existem. Nenhum módulo ou tabela financeira foi duplicado.

**Arquitetura**
- **`public.ai_finance_facts(org, farm, today)`** (migration `20261210000100_ai_finance.sql`)
  - Função SQL `security invoker`: as políticas RLS de quem pergunta valem, e ela exige a permissão `finance:view`.
  - Devolve só agregados: totais diários e mensais, contas em aberto, categorias, saldo das contas e orçamento.
- **`supabase/functions/_shared/finance-core.ts`**: cálculos determinísticos, testados em `src/lib/financeCore.test.ts`.
  - Ontem, mês, ano, quanto posso gastar, projeções de 12 meses, cenários (conservador, realista, otimista), simulações (`spend`, `invest`) e alertas com a fonte de cada número.
- **Edge Function `ai-finance`**: usa o JWT do usuário e só depois chama a IA para explicar os números.
  - Ações: `overview` (sem IA), `brief` (resumo diário, com cache por dia) e `chat`.
  - Limites: `AI_MINUTE_LIMIT` (padrão 6) e `AI_DAILY_LIMIT` (padrão 60) por usuário.
  - Cada consulta é registrada em `public.ai_requests` (RLS: cada usuário vê o próprio histórico; o administrador vê o da organização).
  - A IA não altera dados.
- **Frontend**
  - Painel do dashboard em `src/modules/ai/FinanceAIPanel.tsx`.
  - Chat em `/agroia` (`AIChat.tsx`); a rota aceita `?q=pergunta`.

**Configurar o provedor** (a chave fica só no servidor e nunca vai para o frontend):
```
supabase functions deploy ai-finance --project-ref ejclwvxbojtufyiacjdo
supabase secrets set AI_PROVIDER=gemini AI_MODEL=gemini-2.5-flash AI_API_KEY=<chave> --project-ref ejclwvxbojtufyiacjdo
```
- **Google Gemini (recomendado)**: chave gratuita em https://aistudio.google.com/apikey.
  - O plano gratuito do `gemini-2.5-flash` tem limites por minuto e por dia (ordem de 10 req/min e algumas centenas por dia; confira a página de limites, pois eles mudam).
  - No plano gratuito, o Google pode usar os prompts para melhorar seus produtos. Os dados enviados são apenas agregados, sem nomes nem documentos.
- **NVIDIA NIM / Groq / OpenRouter** (APIs compatíveis com OpenAI): defina `AI_PROVIDER=openai`, `AI_BASE_URL` (ex.: `https://integrate.api.nvidia.com/v1` ou `https://api.groq.com/openai/v1`), `AI_MODEL` e `AI_API_KEY`.
- **Sem chave configurada**: os números, alertas e projeções continuam funcionando; só o texto da IA fica desativado.
