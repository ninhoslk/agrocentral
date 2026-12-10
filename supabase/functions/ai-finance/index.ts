// AgroCentral — Edge Function "ai-finance" (AgroCentral IA)
// 1. Lê os agregados financeiros com o JWT do usuário (RLS e permissões valem: public.ai_finance_facts).
// 2. Calcula tudo de forma determinística (../_shared/finance-core.ts).
// 3. Só então pede à IA que explique os números. A IA nunca altera dados.
// Ações: overview (sem IA) · brief (resumo do dia, em cache por dia) · chat (pergunta livre).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { contextForAI, overview, type Facts, type Options, type Overview } from '../_shared/finance-core.ts'
import { AIError, generate, providerConfig, type ChatMessage } from '../_shared/ai-provider.ts'

const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') ?? 60)
const MINUTE_LIMIT = Number(Deno.env.get('AI_MINUTE_LIMIT') ?? 6)
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '*').split(',')
const UUID = /^[0-9a-f-]{36}$/i

function cors(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const allow = ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin) ? origin || '*' : ALLOWED_ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' }
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })
const todaySP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const clampNum = (v: unknown, lo: number, hi: number) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : undefined }

const SYSTEM = `Você é a AgroCentral IA, analista financeira de uma operação rural brasileira.
Regras obrigatórias:
- Use SOMENTE os números do bloco DADOS (JSON calculado pelo sistema a partir do Financeiro e do Orçamento). Nunca invente valores, datas ou lançamentos.
- Não refaça cálculos que já estão prontos; cite-os. Contas simples (diferença, divisão por dias restantes) são permitidas e devem mostrar a conta.
- Se faltar dado para responder, diga exatamente o que precisa ser cadastrado e onde (ex.: "Financeiro → Contas", "Orçamento → MICRO").
- Diferencie sempre: realizado (pago/recebido, caixa) × previsto (vencimentos, orçamento) × projetado (estimativa). Projeção nunca é garantia.
- Não confunda lucro com dinheiro disponível em caixa.
- Você não executa lançamentos nem altera dados; se pedirem, explique que o usuário deve fazê-lo no módulo correspondente.
- Responda em português do Brasil, direto: primeiro a resposta em uma frase com o número principal em negrito, depois no máximo 4 itens curtos com explicação, comparação e recomendação prática. Valores em R$ no formato brasileiro.
- Termine com uma linha "Fonte:" curta indicando de onde vêm os números.`

function suggestions(ov: Overview) {
  const s: string[] = ['Como está minha empresa hoje?', 'Quanto posso gastar hoje?', 'Como fechamos ontem?']
  if (ov.alerts.some((a) => a.title.includes('orçamento'))) s.push('Quais categorias ultrapassaram o orçamento?')
  if (ov.alerts.some((a) => a.title.includes('custo subiu') || a.title.startsWith('Maior gasto'))) s.push('Onde podemos reduzir custos?')
  if (ov.open.payable_overdue > 0) s.push('Quais contas estão vencidas?')
  s.push('Qual a previsão de lucro até o final do ano?', 'Se mantivermos esse ritmo, como estaremos em 12 meses?')
  return [...new Set(s)].slice(0, 6)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json(req, { error: 'Não autenticado' }, 401)

  const body = await req.json().catch(() => ({}))
  const action = ['overview', 'brief', 'chat'].includes(body.action) ? body.action as 'overview' | 'brief' | 'chat' : null
  const org = typeof body.organization_id === 'string' && UUID.test(body.organization_id) ? body.organization_id : null
  const farm = typeof body.farm_id === 'string' && UUID.test(body.farm_id) ? body.farm_id : null
  if (!action || !org) return json(req, { error: 'Requisição inválida' }, 400)
  const opts: Options = {
    reserveMonths: clampNum(body.options?.reserveMonths, 0, 12), spend: clampNum(body.options?.spend, 0, 1e10), invest: clampNum(body.options?.invest, 0, 1e10),
    revenuePct: clampNum(body.options?.revenuePct, -100, 300), costPct: clampNum(body.options?.costPct, -100, 300),
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: userData } = await db.auth.getUser()
  const userId = userData?.user?.id
  if (!userId) return json(req, { error: 'Sessão expirada' }, 401)

  const today = todaySP()
  const { data: facts, error } = await db.rpc('ai_finance_facts', { p_org: org, p_farm: farm, p_today: today })
  if (error) return json(req, { error: error.code === '42501' ? 'Seu papel não tem acesso ao Financeiro.' : 'Não foi possível ler os dados financeiros.' }, error.code === '42501' ? 403 : 500)
  const ov = overview(facts as Facts, opts)
  const cfg = providerConfig()
  const aiConfigured = !!cfg.key

  if (action === 'overview') return json(req, { overview: ov, suggestions: suggestions(ov), ai: { configured: aiConfigured, provider: cfg.provider, model: cfg.model } })

  const log = (row: Record<string, unknown>) => db.from('ai_requests').insert({ organization_id: org, user_id: userId, farm_id: farm, kind: action, context_date: today, provider: cfg.provider, model: cfg.model, ...row })

  // Resumo do dia: reaproveita o gerado hoje para a mesma visão (economiza a cota gratuita)
  if (action === 'brief' && !body.refresh) {
    let q = db.from('ai_requests').select('answer, created_at').eq('organization_id', org).eq('user_id', userId).eq('kind', 'brief').eq('status', 'ok').eq('context_date', today).order('created_at', { ascending: false }).limit(1)
    q = farm ? q.eq('farm_id', farm) : q.is('farm_id', null)
    const { data: cached } = await q
    if (cached?.[0]?.answer) return json(req, { text: cached[0].answer, cached: true, generated_at: cached[0].created_at, overview: ov, suggestions: suggestions(ov) })
  }

  // Limites de uso por usuário
  const since = (ms: number) => new Date(Date.now() - ms).toISOString()
  const [{ count: perDay }, { count: perMin }] = await Promise.all([
    db.from('ai_requests').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('kind', ['brief', 'chat']).gte('created_at', since(86_400_000)),
    db.from('ai_requests').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('kind', ['brief', 'chat']).gte('created_at', since(60_000)),
  ])
  if ((perDay ?? 0) >= DAILY_LIMIT || (perMin ?? 0) >= MINUTE_LIMIT) {
    await log({ status: 'rate_limited', question: action === 'chat' ? String(body.question ?? '').slice(0, 2000) : null })
    return json(req, { error: (perMin ?? 0) >= MINUTE_LIMIT ? 'Muitas perguntas seguidas. Aguarde um minuto.' : `Limite diário de ${DAILY_LIMIT} consultas à IA atingido.`, overview: ov }, 429)
  }

  let messages: ChatMessage[]
  let question: string | null = null
  if (action === 'chat') {
    question = String(body.question ?? '').trim().slice(0, 1000)
    if (question.length < 2) return json(req, { error: 'Pergunta vazia' }, 400)
    const hist: ChatMessage[] = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .filter((m: ChatMessage) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
      .map((m: ChatMessage) => ({ role: m.role, content: m.content.slice(0, 1500) }))
    messages = [...hist, { role: 'user', content: `DADOS (calculados em ${today}${farm ? ', propriedade selecionada' : ', todas as propriedades'}):\n${contextForAI(ov)}\n\nPERGUNTA: ${question}` }]
  } else {
    messages = [{ role: 'user', content: `DADOS (calculados em ${today}):\n${contextForAI(ov)}\n\nEscreva o resumo financeiro da manhã: como fechamos ontem, quanto temos disponível e podemos gastar, como está o mês e o orçamento, a projeção do ano e as 2 ações mais importantes para hoje. Máximo de 120 palavras.` }]
  }

  const started = Date.now()
  try {
    const r = await generate({ system: SYSTEM, messages, maxTokens: action === 'brief' ? 500 : 900 })
    const inputChars = messages.reduce((a, m) => a + m.content.length, 0)
    await log({ status: 'ok', question, answer: r.text.slice(0, 20000), input_chars: inputChars, output_chars: r.text.length, duration_ms: Date.now() - started })
    return json(req, { text: r.text, cached: false, generated_at: new Date().toISOString(), overview: ov, suggestions: suggestions(ov) })
  } catch (e) {
    const err = e instanceof AIError ? e : new AIError('Erro inesperado na IA.', 'error')
    await log({ status: err.status, question, error: err.message.slice(0, 1000), duration_ms: Date.now() - started })
    // Os números continuam disponíveis mesmo sem a IA
    return json(req, { error: err.message, ai_status: err.status, overview: ov, suggestions: suggestions(ov) }, err.httpStatus)
  }
})
