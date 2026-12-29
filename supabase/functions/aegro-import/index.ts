// AgroCentral — Edge Function "aegro-import"
// Lê dados pela API pública oficial do Aegro (https://app.aegro.com.br/docs/public-api/) com a chave que o próprio
// usuário gerou na conta dele. A chave vem em cada pedido, é usada na hora e não é gravada nem registrada em log.
// Esta função só LÊ e devolve a prévia; quem grava é o RPC import_apply, depois da conferência da pessoa.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { cors, HttpError, json, UUID } from '../_shared/http.ts'
import { mapAccount, mapAsset, mapCompany, mapCrop, mapGlebe, mapHarvest, mapInstallment, mapStock, type AegroEntity, type ImportRow } from '../_shared/aegro-core.ts'

const BASE = 'https://app.aegro.com.br/pub/v1'
const MODULE: Record<AegroEntity, string> = { contatos: 'finance', contas: 'finance', lancamentos: 'finance', talhoes: 'fields', safras: 'seasons', colheitas: 'seasons', estoque: 'inventory', maquinas: 'equipment' }
type Any = Record<string, any>
interface Page { items: Any[]; currentPageNumber: number; totalPagesCount: number; totalItemsCount: number }

async function call(key: string, path: string, body?: unknown): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 25_000)
    let res: Response
    try {
      res = await fetch(BASE + path, { method: body ? 'POST' : 'GET', signal: ctrl.signal, headers: { 'Aegro-Public-API-Key': key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    } catch { throw new HttpError('O Aegro não respondeu. Tente de novo em alguns minutos.', 502) } finally { clearTimeout(t) }
    if (res.status === 429 && attempt < 2) { await new Promise((r) => setTimeout(r, Math.min(8, Number(res.headers.get('retry-after')) || 3) * 1000)); continue }
    if (res.status === 401) throw new HttpError('O Aegro recusou a chave. Confira se foi copiada inteira e se ainda está válida.', 400)
    if (res.status === 403) throw new HttpError('A chave não tem permissão para ler estes dados. Gere outra no Aegro marcando a leitura deles.', 400)
    if (res.status === 429) throw new HttpError('O Aegro pediu para esperar. Tente de novo em alguns minutos.', 429)
    if (!res.ok) throw new HttpError(`O Aegro respondeu com erro (${res.status}).`, 502)
    if (res.status === 204) return null
    return res.json()
  }
}
const list = (key: string, path: string, page: number, size: number, filter: Any = {}): Promise<Page> => call(key, path, { ...filter, requiredPageNumber: page, maximumItemsPerPageCount: size })
async function all(key: string, path: string, filter: Any = {}, maxPages = 10) {
  const out: Any[] = []
  for (let p = 1; p <= maxPages; p++) { const r = await list(key, path, p, 100, filter); out.push(...(r?.items ?? [])); if (!r || p >= r.totalPagesCount) break }
  return out
}

async function read(key: string, entity: AegroEntity, page: number, extra: Any): Promise<{ rows: ImportRow[]; page: number; pages: number; total: number | null }> {
  const wrap = (r: Page, rows: ImportRow[]) => ({ rows, page, pages: Math.max(1, r.totalPagesCount ?? 1), total: r.totalItemsCount ?? null })
  switch (entity) {
    case 'contatos': { const r = await list(key, '/companies/filter', page, 100); return wrap(r, r.items.map(mapCompany)) }
    case 'talhoes': { const r = await list(key, '/glebes/filter', page, 100); return wrap(r, r.items.map(mapGlebe)) }
    case 'contas': { const r = await list(key, '/bank-accounts/filter', page, 100); return wrap(r, r.items.map(mapAccount)) }
    case 'maquinas': { const r = await list(key, '/assets/filter', page, 100, { types: ['MACHINE', 'VEHICLE', 'PIVOT'] }); return wrap(r, r.items.map(mapAsset).filter((x): x is ImportRow => !!x)) }
    case 'safras': {
      const r = await list(key, '/crops/filter', page, 20)
      const rows: ImportRow[] = []
      for (const c of r.items) rows.push(mapCrop(c, await all(key, `/crops/${encodeURIComponent(c.key)}/crop-glebes/filter`, {}, 3)))
      return wrap(r, rows)
    }
    case 'estoque': { // o mesmo produto pode estar em vários locais: precisa da lista inteira para somar
      const items = await all(key, '/stock-items/filter', {}, 20)
      const keys = [...new Set(items.map((i) => i.elementKey as string))], el = new Map<string, Any>()
      for (let i = 0; i < keys.length; i += 100) for (const e of await all(key, '/elements/filter', { elementKeys: keys.slice(i, i + 100) }, 2)) el.set(e.key, e)
      const rows = mapStock(items, el)
      return { rows, page: 1, pages: 1, total: rows.length }
    }
    case 'colheitas': { // uma safra por página
      const crops = (extra.crops as string[] | undefined) ?? (await all(key, '/crops/filter', {}, 5)).map((c) => c.key as string)
      if (!crops.length) return { rows: [], page: 1, pages: 1, total: 0 }
      const logs = await all(key, '/harvest-logs/filter', { cropKey: crops[page - 1] }, 20)
      return { rows: logs.flatMap(mapHarvest), page, pages: crops.length, total: null }
    }
    case 'lancamentos': {
      const r = await list(key, '/bills/filter', page, 50, { ...(extra.start ? { startDate: extra.start } : {}), ...(extra.end ? { endDate: extra.end } : {}) })
      const bills = r.items.filter((b) => !b.isDeleted && b.paymentMethod !== 'NO_PAYMENT'), byKey = new Map(bills.map((b) => [b.key as string, b]))
      const inst = bills.length ? await all(key, '/installments/filter', { billKeys: [...byKey.keys()] }, 10) : []
      return { ...wrap(r, inst.map((i) => mapInstallment(i, byKey.get(i.billKey)))), total: null }
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!, auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json(req, { error: 'Não autenticado' }, 401)
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } })
  const { data: u } = await user.auth.getUser(auth.slice(7))
  if (!u?.user) return json(req, { error: 'Sessão inválida' }, 401)
  const body = await req.json().catch(() => ({})) as Any
  const key = typeof body.key === 'string' ? body.key.trim() : ''
  if (!UUID.test(body.organization_id ?? '')) return json(req, { error: 'Pedido inválido' }, 400)
  if (key.length < 10 || key.length > 500 || /[^\x21-\x7e]/.test(key)) return json(req, { error: 'Cole a chave completa gerada no Aegro.' }, 400)
  const { data: perms } = await user.rpc('my_permissions', { p_org: body.organization_id })
  const can = (m: string) => (perms ?? []).some((p: Any) => p.module === m && p.actions.includes('create'))
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: slot } = await admin.rpc('take_rate_slot', { p_key: `aegro:${u.user.id}`, p_interval_ms: 400 })
  if (slot !== true) return json(req, { error: 'Muitos pedidos seguidos. Aguarde um instante.' }, 429)
  const started = Date.now()
  try {
    if (body.action === 'test') {
      if (!(perms ?? []).length) return json(req, { error: 'Sem acesso a esta empresa' }, 403)
      const farm = await call(key, '/farms')
      return json(req, { farm: farm ? { key: farm.key, name: farm.name, area_ha: farm.totalArea?.magnitude ?? null } : null })
    }
    const entity = body.entity as AegroEntity
    if (body.action !== 'read' || !MODULE[entity]) return json(req, { error: 'Pedido inválido' }, 400)
    if (!can(MODULE[entity])) return json(req, { error: 'Seu papel não permite importar estes dados' }, 403)
    const page = Math.min(2000, Math.max(1, Number(body.page) || 1)), day = /^\d{4}-\d{2}-\d{2}$/
    const crops = Array.isArray(body.crops) && body.crops.length <= 500 && body.crops.every((c: unknown) => typeof c === 'string' && /^crop::[0-9a-z ]+$/.test(c)) ? body.crops : undefined
    const out = await read(key, entity, page, { crops, start: day.test(body.start ?? '') ? body.start : null, end: day.test(body.end ?? '') ? body.end : null })
    await admin.from('integration_logs').insert({ provider: 'aegro', endpoint: entity, status: 'ok', http_status: 200, duration_ms: Date.now() - started })
    return json(req, out)
  } catch (e) {
    const known = e instanceof HttpError
    await admin.from('integration_logs').insert({ provider: 'aegro', endpoint: String(body.entity ?? body.action).slice(0, 40), status: 'error', duration_ms: Date.now() - started, error: known ? e.message : 'erro interno' })
    return json(req, { error: known ? e.message : 'Não foi possível ler os dados do Aegro.' }, known ? e.status : 500)
  }
})
