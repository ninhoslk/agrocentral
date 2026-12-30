/** Regras do servidor testadas sem a interface: fluxo completo entre módulos, isolamento, adulteração e concorrência. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { A, B, RUN } from './helpers'

const env = Object.fromEntries(['.env', '.env.local'].filter((f) => existsSync(f)).flatMap((f) => readFileSync(f, 'utf8').split(/\r?\n/)).filter((l) => /^VITE_/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]))
const URL_ = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_ANON_KEY
const enter = async (u: { email: string; password: string }) => { const c = createClient(URL_, KEY, { auth: { persistSession: false } }); const { error } = await c.auth.signInWithPassword(u); if (error) throw error; return c }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ok = async (p: PromiseLike<{ data: any; error: { message: string } | null }>, what = '') => { const { data, error } = await p; if (error) throw new Error(`${what}: ${error.message}`); return data }
const day = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + n * 86_400_000))
const orgOf = async (c: SupabaseClient) => (await ok(c.from('memberships').select('organization_id').eq('status', 'active').limit(1).single(), 'org') as { organization_id: string }).organization_id

test('fertilizante do pedido ao relatório: cada etapa alimenta a seguinte sem digitar de novo', async () => {
  const a = await enter(A), org = await orgOf(a)
  const sf = await ok(a.from('season_fields').select('season_id, field_id, seasons!inner(name, farm_id, status)').eq('organization_id', org).eq('seasons.status', 'em_andamento').limit(1).single(), 'safra')
  const farm = sf.seasons.farm_id as string, name = `NPK ${RUN}`
  const costBefore = (await ok(a.rpc('season_results', { p_org: org, p_farm: farm, p_season: sf.season_id }), 'custo antes'))[0]
  // pedido, duas cotações, aprovação e pedido ao fornecedor
  const req = await ok(a.rpc('purchase_save_request', { p: { organization_id: org, farm_id: farm, season_id: sf.season_id, field_id: sf.field_id, category: 'fertilizante', purpose: 'Teste de integração', items: [{ description: name, quantity: 1000, unit: 'kg' }] } }), 'pedido')
  const item = await ok(a.from('purchase_request_items').select('id').eq('request_id', req).single())
  const quotes: string[] = []
  for (const [i, price] of [4, 3].entries()) {
    const sup = await ok(a.from('contacts').insert({ organization_id: org, kind: 'fornecedor', name: `Fornecedor API ${i} ${RUN}` }).select('id').single(), 'fornecedor')
    quotes.push(await ok(a.rpc('purchase_save_quote', { p: { request_id: req, supplier_id: sup.id, installments: 1, first_due_days: 5, delivery_days: 3, items: [{ request_item_id: item.id, unit_price: price }] } }), 'cotação'))
  }
  expect((await a.rpc('purchase_create_order', { p_request: req })).error?.message, 'pedido antes da aprovação').toMatch(/depois da aprovação/)
  await ok(a.rpc('purchase_submit', { p_request: req, p_quote: quotes[1] }), 'envio')
  await ok(a.rpc('purchase_decide', { p_request: req, p_quote: quotes[1], p_action: 'aprovar' }), 'aprovação')
  const order = await ok(a.rpc('purchase_create_order', { p_request: req }), 'pedido ao fornecedor')
  // recebimento dá entrada no estoque; repetir a mesma chave não duplica
  const oi = await ok(a.from('purchase_order_items').select('id').eq('order_id', order).single()), key = randomUUID()
  const receive = () => a.rpc('purchase_receive', { p_order: order, p: { request_key: key, items: [{ order_item_id: oi.id, quantity: 1000, to_stock: true, category: 'fertilizante' }] } })
  await ok(receive(), 'recebimento'); await receive()
  const stock = () => ok(a.from('inventory_items_v').select('id, current_quantity').eq('organization_id', org).eq('name', name).single(), 'estoque')
  const it0 = await stock(); expect(Number(it0.current_quantity)).toBe(1000)
  // conta a pagar e nota: a nota só se liga à parcela que já existe
  expect(await ok(a.rpc('purchase_create_payables', { p_order: order }), 'contas')).toBe(1)
  const inv = await ok(a.rpc('invoice_save', { p: { organization_id: org, purchase_order_id: order, direction: 'entrada', number: String(Date.now() % 1e9), series: '1', issue_date: day(0), issuer_name: `Fornecedor API 1 ${RUN}`, total: 3000, source: 'manual', create_payables: true, dues: [{ amount: 3000, due_date: day(5) }], items: [{ description: name, quantity: 1000, unit: 'kg', unit_price: 3, total: 3000 }] } }), 'nota')
  expect(inv.linked).toBe(1)
  const tx = await ok(a.from('transactions').select('id, amount, status, season_id, invoice_id').eq('purchase_order_id', order), 'conta')
  expect(tx).toHaveLength(1); expect(tx[0]).toMatchObject({ amount: 3000, status: 'pendente', season_id: sf.season_id, invoice_id: inv.id })
  // pagamento: pedir não paga; aprovar não paga; só a confirmação dá baixa. Duas aprovações ao mesmo tempo: uma vale
  const reqs = await Promise.all([1, 2].map(() => a.rpc('payment_request', { p_org: org, p_items: [{ transaction_id: tx[0].id }] })))
  expect(reqs.filter((r) => !r.error), 'só um pedido de pagamento').toHaveLength(1)
  const pay = await ok(a.from('payment_orders').select('id').eq('transaction_id', tx[0].id).single())
  const dec = await Promise.all([1, 2, 3].map(() => a.rpc('payment_decide', { p_ids: [pay.id], p_action: 'aprovar' })))
  expect(dec.filter((r) => !r.error), 'só uma aprovação').toHaveLength(1)
  const st = () => ok(a.from('transactions').select('status, paid_date').eq('id', tx[0].id).single())
  expect((await st()).status).toBe('pendente')
  const acc = await ok(a.from('financial_accounts').insert({ organization_id: org, name: `Conta API ${RUN}`, kind: 'conta_corrente', initial_balance: 5000 }).select('id').single(), 'conta')
  const conf = await Promise.all([1, 2].map(() => a.rpc('payment_confirm', { p_id: pay.id, p_date: day(0), p_account: acc.id })))
  expect(conf.filter((r) => !r.error), 'só uma baixa').toHaveLength(1)
  expect((await st()).status).toBe('pago')
  const bal = await ok(a.from('account_balances').select('balance').eq('id', acc.id).single(), 'saldo'); expect(Number(bal.balance)).toBe(2000)
  // extrato e conciliação; importar de novo não repete
  const stmt = { source: 'csv', file_name: 't.csv', file_hash: RUN, rows: [{ date: day(0), amount: -3000, description: 'PIX ENVIADO' }] }
  expect((await ok(a.rpc('bank_import_statement', { p_account: acc.id, p: stmt }), 'extrato')).new).toBe(1)
  const again = await a.rpc('bank_import_statement', { p_account: acc.id, p: { ...stmt, file_hash: `${RUN}b` } }); expect(again.data?.new ?? 0).toBe(0)
  const bt = await ok(a.from('bank_transactions').select('id').eq('account_id', acc.id).single())
  await ok(a.rpc('bank_reconcile', { p_bank: bt.id, p_transaction: tx[0].id }), 'conciliação')
  // uso na lavoura baixa o estoque e entra no custo da safra sem contar a compra duas vezes
  const type = await ok(a.from('activity_types').select('id').limit(1).single())
  const used = { p_activity: { organization_id: org, farm_id: farm, field_id: sf.field_id, season_id: sf.season_id, activity_type_id: type.id, title: `Adubação ${RUN}`, status: 'concluida', started_at: new Date().toISOString() }, p_inputs: [{ item_id: it0.id, quantity: 400 }] }
  await ok(a.rpc('register_activity', used), 'atividade')
  expect(Number((await stock()).current_quantity)).toBe(600)
  const over = await a.rpc('register_activity', { ...used, p_inputs: [{ item_id: it0.id, quantity: 601 }] }); expect(over.error, 'uso acima do saldo').not.toBeNull()
  const costAfter = (await ok(a.rpc('season_results', { p_org: org, p_farm: farm, p_season: sf.season_id }), 'custo depois'))[0]
  expect(Number(costAfter.inputs_cost) - Number(costBefore.inputs_cost)).toBeCloseTo(1200, 1)
  expect(Number(costAfter.total_cost) - Number(costBefore.total_cost), 'custo total não duplica').toBeCloseTo(1200, 1)
  // IA e trilha de auditoria
  const facts = await ok(a.rpc('ai_farm_facts', { p_org: org, p_farm: farm }), 'IA'); expect(facts.stock.items).toBeGreaterThan(0)
  const log = await ok(a.from('purchase_events').select('action').eq('request_id', req), 'histórico'); expect(log.length).toBeGreaterThanOrEqual(6)
})

test('outra empresa não lê, não altera e não aciona nada', async () => {
  const [a, b] = await Promise.all([enter(A), enter(B)]), [orgA, orgB] = await Promise.all([orgOf(a), orgOf(b)])
  const tables = ['transactions', 'financial_accounts', 'purchase_requests', 'purchase_quotes', 'purchase_orders', 'invoices', 'invoice_charges', 'payment_orders', 'bank_transactions', 'bank_connections', 'inventory_items', 'stock_movements', 'stock_reservations', 'sales_contracts', 'sales_deliveries', 'equipment', 'import_jobs', 'import_rows', 'contacts', 'documents', 'seasons', 'ai_requests', 'audit_logs', 'memberships']
  const seen = await Promise.all(tables.map(async (t) => { const r = await b.from(t).select('*').eq('organization_id', orgA).limit(1); return [t, r.data?.length ?? 0, r.error?.code] }))
  expect(seen.filter(([, n]) => n)).toEqual([]); expect(seen.filter(([, , e]) => e && !['42501'].includes(e as string)), 'tabela com nome errado').toEqual([])
  const views = await Promise.all(['transactions_v', 'account_balances', 'inventory_items_v', 'sales_contracts_v', 'supplier_performance', 'loans_v', 'maintenance_plans_v'].map(async (t) => [t, (await b.from(t).select('*').eq('organization_id', orgA).limit(1)).data?.length ?? 0]))
  expect(views.filter(([, n]) => n)).toEqual([])
  const [tx, acc, pur, item] = await Promise.all([a.from('transactions').select('id').eq('organization_id', orgA).eq('status', 'pendente').limit(1).single(), a.from('financial_accounts').select('id').eq('organization_id', orgA).limit(1).single(), a.from('purchase_requests').select('id').eq('organization_id', orgA).limit(1).single(), a.from('inventory_items').select('id').eq('organization_id', orgA).limit(1).single()].map((p) => ok(p)))
  const calls = await Promise.all([
    b.rpc('payment_request', { p_org: orgA, p_items: [{ transaction_id: tx.id }] }), b.rpc('payment_request', { p_org: orgB, p_items: [{ transaction_id: tx.id }] }),
    b.rpc('purchase_cancel', { p_request: pur.id, p_note: 'tentativa' }), b.rpc('purchase_save_request', { p: { organization_id: orgA, category: 'fertilizante', items: [{ description: 'x', quantity: 1, unit: 'kg' }] } }),
    b.rpc('bank_import_statement', { p_account: acc.id, p: { source: 'csv', rows: [] } }), b.rpc('invoice_save', { p: { organization_id: orgA, direction: 'entrada', number: '1', total: 1, issue_date: day(0), source: 'manual' } }),
    b.rpc('import_apply', { p: { organization_id: orgA, source: 'planilha', entity: 'contatos', rows: [{ data: { name: 'x', kind: 'cliente' } }] } }), b.rpc('ai_finance_facts', { p_org: orgA }), b.rpc('clear_demo_data', { p_org: orgA }),
    b.from('transactions').insert({ organization_id: orgA, kind: 'despesa', description: 'x', amount: 1, due_date: day(0), issue_date: day(0) }), b.from('stock_movements').insert({ organization_id: orgB, item_id: item.id, kind: 'entrada', quantity: 1 }),
  ])
  expect(calls.map((c, i) => [i, !!c.error]).filter(([, e]) => !e)).toEqual([])
  expect((await b.from('transactions').update({ amount: 1 }).eq('id', tx.id).select()).data ?? []).toEqual([])
  expect((await b.from('inventory_items').delete().eq('id', item.id).select()).data ?? []).toEqual([])
})

test('nem o dono da conta burla as etapas gravando direto nas tabelas', async () => {
  const a = await enter(A), org = await orgOf(a)
  const { data: me } = await a.auth.getUser()
  const po = await a.from('payment_orders').select('id, transaction_id').eq('organization_id', org).limit(1).maybeSingle(), pr = await ok(a.from('purchase_requests').select('id').eq('organization_id', org).limit(1).single())
  const direct = await Promise.all([
    a.from('payment_orders').update({ status: 'concluido' }).eq('id', po.data?.id ?? randomUUID()).select(), a.from('purchase_requests').update({ status: 'aprovada' }).eq('id', pr.id).select(),
    a.from('payment_orders').insert({ organization_id: org, amount: 1, status: 'autorizado' }).select(), a.from('import_jobs').insert({ organization_id: org, source: 'planilha', entity: 'contas' }).select(),
    a.from('platform_admins').insert({ user_id: me.user!.id }).select(), a.from('commodity_balances').insert({ commodity: 'soja' }).select(), a.from('webhook_events').select('*').limit(1), a.from('market_sync_state').select('*').limit(1),
    a.schema('backup_20261229' as never).from('transactions').select('*').limit(1),
  ])
  expect(direct.map((r, i) => [i, (r.data as unknown[] | null)?.length ?? 0]).filter(([, n]) => n)).toEqual([])
})

test('arquivos: só tipos permitidos, dentro da própria empresa; avisos falsos e chamadas sem login são recusados', async () => {
  const [a, b] = await Promise.all([enter(A), enter(B)]), [orgA] = await Promise.all([orgOf(a)])
  const up = (c: SupabaseClient, path: string, type: string) => c.storage.from('documents').upload(path, new Blob(['<script>alert(1)</script>'], { type }), { contentType: type })
  const [html, svg, cross] = await Promise.all([up(a, `${orgA}/x-${RUN}.html`, 'text/html'), up(a, `${orgA}/x-${RUN}.svg`, 'image/svg+xml'), up(b, `${orgA}/x-${RUN}.pdf`, 'application/pdf')])
  expect([html, svg, cross].map((r) => !!r.error)).toEqual([true, true, true])
  const d = await ok(a.from('documents').select('storage_path').eq('organization_id', orgA).not('storage_path', 'is', null).limit(1).maybeSingle())
  if (d) expect((await b.storage.from('documents').createSignedUrl(d.storage_path, 60)).error).not.toBeNull()
  const post = (fn: string, body: unknown, h: Record<string, string> = {}) => fetch(`${URL_}/functions/v1/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, ...h }, body: JSON.stringify(body) }).then((r) => r.status)
  const fake = { event: 'payment_intent/completed', eventId: randomUUID(), paymentRequestId: randomUUID() }
  const st = await Promise.all([post('pluggy-webhook', fake), post('pluggy-webhook', fake, { 'pluggy-signature': 't=1,v1=00' }), post('market-world', {}), post('banking', { action: 'status', organization_id: orgA }), post('aegro-import', { action: 'test' }), post('ai-finance', { action: 'chat', organization_id: orgA, question: 'x' })])
  expect(st.every((s) => s >= 400), `respostas ${st}`).toBe(true)
  const anon = createClient(URL_, KEY); const rows = await Promise.all(['transactions', 'invoices', 'payment_orders', 'contacts', 'purchase_requests'].map(async (t) => (await anon.from(t).select('id').limit(1)).data?.length ?? 0)); expect(rows).toEqual([0, 0, 0, 0, 0])
})

/** Limite medido em 29/12/2026 no plano gratuito do Supabase: 10 consultas pesadas juntas sem erro; com 15, parte estoura o tempo. Ver docs/EXPANSAO.md. */
test('dez consultas pesadas ao mesmo tempo respondem sem erro', async () => {
  const a = await enter(A), org = await orgOf(a)
  const calls = [() => a.from('transactions_v').select('*', { count: 'exact' }).eq('organization_id', org).order('due_date').limit(50), () => a.rpc('ai_farm_facts', { p_org: org }), () => a.rpc('dashboard_summary', { p_org: org }), () => a.rpc('payment_review', { p_org: org }), () => a.rpc('season_results', { p_org: org })]
  const times: number[] = []
  const res = await Promise.all(Array.from({ length: 10 }, async (_, i) => { const t = Date.now(); const r = await calls[i % 5](); times.push(Date.now() - t); return r.error?.message ?? null }))
  expect(res.filter(Boolean)).toEqual([])
  times.sort((x, y) => x - y); console.log(`10 consultas pesadas juntas: metade em até ${times[4]} ms, a mais lenta ${times[9]} ms`)
  expect(times[9]).toBeLessThan(8000)
})
