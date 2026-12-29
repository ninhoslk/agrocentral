// Cliente mínimo da Pluggy (parceira autorizada de Open Finance). As credenciais ficam só no servidor.
import { type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { fetchJson } from './http.ts'
import { bankRows, connectionStatus, paymentState } from './pluggy-core.ts'

const BASE = 'https://api.pluggy.ai'
type Any = Record<string, any>
export const pluggyConfigured = () => !!(Deno.env.get('PLUGGY_CLIENT_ID') && Deno.env.get('PLUGGY_CLIENT_SECRET'))
export const pluggyEnv = () => (Deno.env.get('PLUGGY_ENV') === 'producao' ? 'producao' : 'sandbox')
export const paymentsEnabled = () => pluggyConfigured() && Deno.env.get('PLUGGY_PAYMENTS') === 'on'

let cached: { key: string; at: number } | null = null
export async function pluggy<T = Any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!cached || Date.now() - cached.at > 90 * 60_000) {
    const r = await fetchJson<{ apiKey: string }>(`${BASE}/auth`, { method: 'POST', body: JSON.stringify({ clientId: Deno.env.get('PLUGGY_CLIENT_ID'), clientSecret: Deno.env.get('PLUGGY_CLIENT_SECRET') }) })
    cached = { key: r.apiKey, at: Date.now() }
  }
  return fetchJson<T>(BASE + path, { method, headers: { 'X-API-KEY': cached.key }, ...(body ? { body: JSON.stringify(body) } : {}) })
}

/** Atualiza a conexão: situação, contas, saldos e movimentos. */
export async function syncConnection(admin: SupabaseClient, c: { id: string; organization_id: string; provider_item_id: string; last_sync_at: string | null }) {
  const item = await pluggy(`/items/${c.provider_item_id}`)
  const status = connectionStatus(item.status, item.executionStatus)
  await admin.from('bank_connections').update({ status, institution: item.connector?.name ?? 'Banco', consent_expires_at: item.consentExpiresAt ?? null, error: item.error?.message?.slice(0, 300) ?? null, updated_at: new Date().toISOString() }).eq('id', c.id)
  if (status !== 'conectado') return { status, accounts: 0, transactions: 0 }
  const { results } = await pluggy<{ results: Any[] }>(`/accounts?itemId=${c.provider_item_id}`)
  const from = new Date((c.last_sync_at ? Date.parse(c.last_sync_at) - 10 * 86_400_000 : Date.now() - 90 * 86_400_000)).toISOString().slice(0, 10)
  let news = 0
  for (const a of results) {
    const row = { connection_id: c.id, provider_account_id: a.id, bank: item.connector?.name ?? null, number_masked: a.number ? `•••${String(a.number).replace(/\D/g, '').slice(-4)}` : null }
    const { data: ex } = await admin.from('financial_accounts').select('id').eq('organization_id', c.organization_id).eq('provider_account_id', a.id).maybeSingle()
    let id = ex?.id as string | undefined
    if (id) await admin.from('financial_accounts').update(row).eq('id', id)
    else {
      const kind = a.type === 'CREDIT' ? 'cartao' : a.subtype === 'SAVINGS_ACCOUNT' ? 'poupanca' : 'conta_corrente'
      const { data, error } = await admin.from('financial_accounts').insert({ ...row, organization_id: c.organization_id, name: `${item.connector?.name ?? 'Banco'} ${row.number_masked ?? ''}`.trim().slice(0, 80), kind }).select('id').single()
      if (error) throw new Error(error.message)
      id = data.id
    }
    const rows: Any[] = []
    let after: string | null = null
    for (let p = 0; p < 20; p++) {
      const r: Any = await pluggy(`/v2/transactions?accountId=${a.id}&dateFrom=${from}${after ? `&after=${encodeURIComponent(after)}` : ''}`)
      rows.push(...(r.results ?? [])); after = r.next ?? null
      if (!after) break
    }
    const mapped = bankRows(rows as never[], a.type === 'CREDIT')
    const balance = { bank_balance: a.type === 'CREDIT' ? -a.balance : a.balance, bank_balance_at: new Date().toISOString(), bank_balance_source: 'open_finance' }
    for (let i = 0; i < mapped.length; i += 5000) {
      const { data, error } = await admin.rpc('bank_import_open_finance', { p_account: id, p: { rows: mapped.slice(i, i + 5000) } })
      if (error) throw new Error(error.message)
      news += Number((data as Any)?.new ?? 0)
    }
    await admin.from('financial_accounts').update(balance).eq('id', id)
  }
  await admin.from('bank_connections').update({ last_sync_at: new Date().toISOString() }).eq('id', c.id)
  return { status, accounts: results.length, transactions: news }
}

/** Consulta o pagamento direto no provedor e só então atualiza a situação. Nunca confia no aviso recebido. */
export async function refreshPayment(admin: SupabaseClient, p: { id: string; provider_request_id: string }) {
  const { results } = await pluggy<{ results: Any[] }>(`/payments/intents?paymentRequestId=${encodeURIComponent(p.provider_request_id)}`)
  const intent = [...(results ?? [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0]
  if (!intent) return 'aguardando'
  const st = paymentState(intent.status)
  if (st === 'aguardando') { await admin.rpc('payment_provider_update', { p_id: p.id, p: { status: 'processando', provider_status: intent.status } }); return st }
  const { data, error } = await admin.rpc('payment_provider_update', { p_id: p.id, p: { status: st, provider_status: intent.status, provider_payment_id: intent.referenceId ?? intent.id, paid_at: String(intent.updatedAt ?? '').slice(0, 10) || null, error: intent.errorDetail?.description ?? intent.errorDetail?.code ?? null } })
  if (error) throw new Error(error.message)
  return data as string
}
