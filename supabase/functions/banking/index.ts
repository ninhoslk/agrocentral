// AgroCentral — Edge Function "banking"
// Open Finance e pagamentos por parceira autorizada (Pluggy). Nenhuma senha bancária passa pelo AgroCentral:
// a pessoa autoriza na tela da parceira e no aplicativo do próprio banco.
// Sem PLUGGY_CLIENT_ID/PLUGGY_CLIENT_SECRET responde "não configurado" e nada é simulado.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { cors, HttpError, json, UUID } from '../_shared/http.ts'
import { paymentsEnabled, pluggy, pluggyConfigured, pluggyEnv, refreshPayment, syncConnection } from '../_shared/pluggy.ts'
type Any = Record<string, any>

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!, auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json(req, { error: 'Não autenticado' }, 401)
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } })
  const { data: u } = await user.auth.getUser(auth.slice(7))
  if (!u?.user) return json(req, { error: 'Sessão inválida' }, 401)
  const b = await req.json().catch(() => ({})) as Any
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const need = async (org: string, action: string, ownerOnly = false) => {
    const { data } = await user.rpc('my_permissions', { p_org: org })
    const p = (data ?? []).find((x: Any) => x.module === 'finance')
    if (!p?.actions.includes(action) || (ownerOnly && !['owner', 'admin'].includes(p.role))) throw new HttpError('Seu papel não permite esta ação', 403)
  }
  try {
    if (b.action === 'status') {
      if (!UUID.test(b.organization_id ?? '')) throw new HttpError('Pedido inválido', 400)
      await need(b.organization_id, 'view')
      return json(req, { configured: pluggyConfigured(), payments: paymentsEnabled(), environment: pluggyConfigured() ? pluggyEnv() : null })
    }
    if (!pluggyConfigured()) return json(req, { error: 'A conexão com bancos ainda não foi configurada.', code: 'not_configured' }, 409)
    const { data: slot } = await admin.rpc('take_rate_slot', { p_key: `bank:${u.user.id}`, p_interval_ms: 1000 })
    if (slot !== true) throw new HttpError('Muitos pedidos seguidos. Aguarde um instante.', 429)

    // a leitura usa a sessão da pessoa: a RLS decide o que ela enxerga
    const conn = async (id: string) => {
      const { data } = UUID.test(id ?? '') ? await user.from('bank_connections').select('*').eq('id', id).maybeSingle() : { data: null }
      if (!data) throw new HttpError('Conexão não encontrada', 404)
      return data as Any
    }
    switch (b.action) {
      case 'connect_token': {
        if (!UUID.test(b.organization_id ?? '')) throw new HttpError('Pedido inválido', 400)
        await need(b.organization_id, 'create', true)
        const c = b.connection_id ? await conn(b.connection_id) : null
        if (c && c.organization_id !== b.organization_id) throw new HttpError('Conexão não encontrada', 404)
        const r = await pluggy('/connect_token', 'POST', { ...(c ? { itemId: c.provider_item_id } : {}), options: { clientUserId: b.organization_id, avoidDuplicates: true, webhookUrl: `${url}/functions/v1/pluggy-webhook` } })
        return json(req, { token: r.accessToken, sandbox: pluggyEnv() === 'sandbox' })
      }
      case 'link': {
        if (!UUID.test(b.organization_id ?? '') || !UUID.test(b.item_id ?? '')) throw new HttpError('Pedido inválido', 400)
        await need(b.organization_id, 'create', true)
        const item = await pluggy(`/items/${b.item_id}`)
        // o consentimento precisa ter sido aberto por esta empresa: impede vincular a conta de outra
        if (item.clientUserId !== b.organization_id) throw new HttpError('Esta autorização não pertence à sua empresa', 403)
        const { data, error } = await admin.from('bank_connections').upsert({ organization_id: b.organization_id, provider: 'pluggy', provider_item_id: b.item_id, institution: item.connector?.name ?? 'Banco', environment: item.connector?.isSandbox ? 'sandbox' : 'producao', created_by: u.user.id }, { onConflict: 'provider,provider_item_id' }).select('*').single()
        if (error) throw new Error(error.message)
        return json(req, { id: data.id, ...(await syncConnection(admin, data)) })
      }
      case 'sync': {
        const c = await conn(b.connection_id); await need(c.organization_id, 'edit')
        if (c.status === 'revogado') throw new HttpError('Esta conexão foi encerrada', 409)
        return json(req, await syncConnection(admin, c as never))
      }
      case 'revoke': {
        const c = await conn(b.connection_id); await need(c.organization_id, 'delete', true)
        await pluggy(`/items/${c.provider_item_id}`, 'DELETE').catch((e) => { if (!(e instanceof HttpError && e.status === 404)) throw e })
        await admin.from('bank_connections').update({ status: 'revogado', updated_at: new Date().toISOString() }).eq('id', c.id)
        return json(req, { status: 'revogado' })
      }
      case 'pay': case 'payment_status': {
        const { data: p } = UUID.test(b.payment_id ?? '') ? await user.from('payment_orders').select('*, charge:invoice_charges(pix_payload)').eq('id', b.payment_id).maybeSingle() : { data: null }
        if (!p) throw new HttpError('Pagamento não encontrado', 404)
        await need(p.organization_id, 'edit')
        if (b.action === 'payment_status') {
          if (!p.provider_request_id) throw new HttpError('Este pagamento não foi enviado ao banco', 409)
          return json(req, { state: await refreshPayment(admin, p as never) })
        }
        if (!paymentsEnabled()) return json(req, { error: 'O pagamento pelo AgroCentral ainda não foi liberado pela parceira. Pague no aplicativo do banco e confirme aqui.', code: 'not_configured' }, 409)
        if (p.status !== 'autorizado') throw new HttpError('O pagamento precisa estar aprovado e ainda não enviado', 409)
        const pix = (p.charge as Any)?.pix_payload
        if (!pix) throw new HttpError('Só o Pix copia e cola pode ser enviado ao banco. Boleto: pague no aplicativo do banco e confirme aqui.', 409)
        // reserva atômica antes de falar com o provedor: dois cliques não geram dois pedidos
        const { data: lock } = await admin.from('payment_orders').update({ provider: 'pluggy', provider_status: 'CRIANDO', updated_at: new Date().toISOString() }).eq('id', p.id).eq('status', 'autorizado').is('provider_request_id', null).or(`provider_status.is.null,provider_status.neq.CRIANDO,updated_at.lt.${new Date(Date.now() - 300_000).toISOString()}`).select('id')
        if (!lock?.length) throw new HttpError('Este pagamento já está sendo enviado', 409)
        const sandbox = pluggyEnv() === 'sandbox'
        const r = await pluggy('/payments/requests/pix-qr', 'POST', { pixQrCode: pix, isSandbox: sandbox })
        if (r.amount != null && Math.abs(Number(r.amount) - Number(p.amount)) > 0.009) {
          await admin.from('payment_orders').update({ provider_status: 'VALOR_DIFERENTE', error: `O Pix é de R$ ${r.amount} e o valor aprovado é R$ ${p.amount}` }).eq('id', p.id)
          throw new HttpError(`O Pix é de R$ ${Number(r.amount).toFixed(2)}, diferente do valor aprovado. Nada foi enviado.`, 409)
        }
        const { error } = await admin.rpc('payment_provider_update', { p_id: p.id, p: { status: 'processando', provider: 'pluggy', provider_request_id: r.id, provider_status: r.status, payment_url: r.paymentUrl, environment: sandbox ? 'sandbox' : 'producao' } })
        if (error) throw new Error(error.message)
        return json(req, { url: r.paymentUrl, sandbox })
      }
    }
    throw new HttpError('Ação inválida', 400)
  } catch (e) {
    const known = e instanceof HttpError && !/^HTTP \d+$/.test(e.message)
    if (!known) await admin.from('integration_logs').insert({ provider: 'pluggy', endpoint: String(b.action).slice(0, 40), status: 'error', error: (e instanceof Error ? e.message : 'erro').slice(0, 200) })
    return json(req, { error: known ? (e as Error).message : 'A parceira bancária não respondeu. Tente de novo em alguns minutos.' }, known ? (e as HttpError).status : 502)
  }
})
