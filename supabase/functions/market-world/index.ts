// AgroCentral — Edge Function "market-world"
// Estoques, produção e consumo mundiais (USDA PSD) e comércio exterior do Brasil (Comex Stat).
// Busca aos poucos para respeitar os limites das fontes. USDA_API_KEY (gratuita, api.data.gov) aumenta o ritmo;
// sem ela usa a chave pública de demonstração da própria api.data.gov (10 consultas/hora).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { cors, fetchJson, HttpError, json } from '../_shared/http.ts'
import { COMMODITIES, parseComex, parsePsd, pickJobs, type ComexRow, type PsdRow } from '../_shared/world-core.ts'

const PSD = 'https://api.fas.usda.gov/api/psd'
const COMEX = 'https://api-comexstat.mdic.gov.br/general'

/** Ano-safra mais novo publicado: o USDA abre a nova safra no relatório de maio. */
function currentMarketYear(d = new Date()) { return d.getUTCMonth() >= 4 ? d.getUTCFullYear() : d.getUTCFullYear() - 1 }

async function run(admin: SupabaseClient) {
  const my = currentMarketYear(), key = Deno.env.get('USDA_API_KEY') ?? 'DEMO_KEY'
  const psdJobs = [
    ...COMMODITIES.map((c) => ({ job: `psd:${c.slug}:world:${my}`, maxAgeDays: 7 })),
    ...COMMODITIES.map((c) => ({ job: `psd:${c.slug}:all:${my}`, maxAgeDays: 10 })),
    ...[1, 2, 3, 4].flatMap((n) => COMMODITIES.map((c) => ({ job: `psd:${c.slug}:world:${my - n}`, maxAgeDays: n === 1 ? 25 : 180 }))),
  ]
  const comexJobs = COMMODITIES.flatMap((c) => [{ job: `comex:${c.slug}:exportacao:pais`, maxAgeDays: 7 }, { job: `comex:${c.slug}:exportacao:mes`, maxAgeDays: 7 }, { job: `comex:${c.slug}:importacao:pais`, maxAgeDays: 20 }])
  const { data: st } = await admin.from('market_sync_state').select('*')
  const state = new Map((st ?? []).map((s) => [s.job as string, { ok: s.last_ok_at as string | null, tried: s.last_try_at as string | null }]))
  const jobs = [...pickJobs(psdJobs, state, Date.now(), key === 'DEMO_KEY' ? 6 : 30), ...pickJobs(comexJobs, state, Date.now(), 4)]
  let rows = 0
  const errors: string[] = []
  let last: { year: number; month: number } | null = null
  let psdBlocked = false
  for (const job of jobs) {
    const [src, slug, a, b] = job.split(':')
    if (src === 'psd' && psdBlocked) continue
    const c = COMMODITIES.find((x) => x.slug === slug)!
    const started = Date.now()
    try {
      if (src === 'psd') {
        const url = `${PSD}/commodity/${c.psd}/${a === 'world' ? 'world' : 'country/all'}/year/${b}`
        const data = parsePsd(await fetchJson<PsdRow[]>(url, { headers: { 'X-Api-Key': key } }), c.slug, my, url)
        if (data.length) { const { error } = await admin.from('commodity_balances').upsert(data.map((d) => ({ ...d, fetched_at: new Date().toISOString() }))); if (error) throw error }
        rows += data.length
      } else {
        if (!last) {
          const u = await fetchJson<{ data: { year: string | number; monthNumber: string | number } }>(`${COMEX}/dates/updated`)
          last = { year: Number(u.data.year), month: Number(u.data.monthNumber) }
        }
        // o Comex Stat aplica os meses do período a todos os anos: pedir até dezembro para não cortar os anos completos
        const byMonth = b === 'mes'
        const res = await fetchJson<{ data: { list: ComexRow[] } }>(COMEX, { method: 'POST', body: JSON.stringify({
          flow: a === 'exportacao' ? 'export' : 'import', monthDetail: byMonth, period: { from: `${last.year - 3}-01`, to: `${last.year}-12` },
          filters: [{ filter: 'heading', values: [c.heading] }], details: byMonth ? [] : ['country'], metrics: ['metricFOB', 'metricKG'] }) }, 40_000)
        const data = parseComex(res.data.list, c.slug, a as 'exportacao' | 'importacao', last, 'https://comexstat.mdic.gov.br')
        if (data.length) { const { error } = await admin.from('trade_flows').upsert(data.map((d) => ({ ...d, fetched_at: new Date().toISOString() }))); if (error) throw error }
        rows += data.length
        await new Promise((r) => setTimeout(r, 1500))
      }
      await admin.from('market_sync_state').upsert({ job, last_ok_at: new Date().toISOString(), last_try_at: new Date().toISOString(), error: null })
      await admin.from('integration_logs').insert({ provider: src === 'psd' ? 'usda_psd' : 'comexstat', endpoint: job, status: 'ok', http_status: 200, duration_ms: Date.now() - started })
    } catch (e) {
      const msg = e instanceof Error ? e.message : JSON.stringify(e)
      if (src === 'psd' && e instanceof HttpError && e.status === 429) psdBlocked = true
      errors.push(`${job}: ${msg}`)
      await admin.from('market_sync_state').upsert({ job, last_try_at: new Date().toISOString(), error: msg.slice(0, 300) })
      await admin.from('integration_logs').insert({ provider: src === 'psd' ? 'usda_psd' : 'comexstat', endpoint: job, status: 'error', duration_ms: Date.now() - started, error: msg.slice(0, 300) })
    }
  }
  return { jobs: jobs.length, rows, errors }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  // só o agendador do banco pode acionar: evita que usuários gastem o limite das fontes
  const { data: ok } = await admin.rpc('verify_cron_secret', { p_secret: req.headers.get('x-cron-secret') ?? '' })
  if (!ok) return json(req, { error: 'Não autorizado' }, 401)
  return json(req, await run(admin))
})
