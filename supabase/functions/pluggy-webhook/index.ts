// AgroCentral — Edge Function "pluggy-webhook" (pública, autenticada pela assinatura HMAC)
// O aviso só serve de gatilho: a situação real é sempre consultada de novo na parceira.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { verifySignature } from '../_shared/webhook.ts'
import { pluggyConfigured, refreshPayment, syncConnection } from '../_shared/pluggy.ts'
type Any = Record<string, any>
const reply = (s: number, m: string) => new Response(JSON.stringify({ message: m }), { status: s, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, 'method')
  const secret = Deno.env.get('PLUGGY_WEBHOOK_SECRET') ?? ''
  if (!secret || !pluggyConfigured()) return reply(503, 'not configured')
  if (Number(req.headers.get('content-length') ?? 0) > 100_000) return reply(413, 'too large')
  const raw = await req.text()
  if (raw.length > 100_000) return reply(413, 'too large')
  if (!(await verifySignature(req.headers.get('x-pluggy-signature'), raw, secret))) return reply(401, 'invalid signature')
  let ev: Any
  try { ev = JSON.parse(raw) } catch { return reply(400, 'invalid body') }
  const id = String(ev.eventId ?? '').slice(0, 100)
  if (!id) return reply(400, 'missing eventId')
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { error: dup } = await admin.from('webhook_events').insert({ provider: 'pluggy', event_id: id, type: String(ev.event ?? '').slice(0, 80) })
  if (dup) {
    const { data: old } = await admin.from('webhook_events').select('status').eq('provider', 'pluggy').eq('event_id', id).maybeSingle()
    if (old?.status !== 'erro') return reply(200, 'duplicate')
  }
  const finish = (status: string, error: string | null = null) => admin.from('webhook_events').update({ status, error, processed_at: new Date().toISOString() }).eq('provider', 'pluggy').eq('event_id', id)
  try {
    const name = String(ev.event ?? '')
    if (name.startsWith('payment_intent/') || name.startsWith('payment_request/')) {
      const rid = ev.paymentRequestId ?? ev.data?.paymentRequestId
      const { data: p } = rid ? await admin.from('payment_orders').select('id, provider_request_id').eq('provider', 'pluggy').eq('provider_request_id', String(rid)).maybeSingle() : { data: null }
      if (!p) { await finish('ignorado'); return reply(200, 'ignored') }
      await refreshPayment(admin, p as never)
    } else if (name.startsWith('item/') || name.startsWith('transactions/')) {
      const { data: c } = ev.itemId ? await admin.from('bank_connections').select('*').eq('provider', 'pluggy').eq('provider_item_id', String(ev.itemId)).maybeSingle() : { data: null }
      if (!c || c.status === 'revogado') { await finish('ignorado'); return reply(200, 'ignored') }
      if (name === 'item/deleted') await admin.from('bank_connections').update({ status: 'revogado' }).eq('id', c.id)
      else await syncConnection(admin, c)
    } else { await finish('ignorado'); return reply(200, 'ignored') }
    await finish('processado')
    return reply(200, 'ok')
  } catch (e) {
    await finish('erro', (e instanceof Error ? e.message : 'erro').slice(0, 300))
    return reply(500, 'retry')
  }
})
