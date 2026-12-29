import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, FileText, MoreVertical, Paperclip, Pencil, Plus, Send, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { openDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { useAuth } from '@/app/providers/AuthProvider'
import { KeyValue, PageHeader } from '@/components/ui/layout'
import { Badge, Button, Card, CardHeader, Skeleton } from '@/components/ui/primitives'
import { Dropdown, useConfirm } from '@/components/ui/overlay'
import { DemoBadge, EmptyState, ErrorState } from '@/components/feedback/states'
import { formatBRL, formatDate, formatDateTime, formatNumber, toISODate } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { categoryLabel, compareQuotes, EVENT_LABEL, PAYMENT_METHODS, purchaseSteps, REQUEST_STATUS, STEPS, URGENCY } from './config'
import { itemToForm, RequestDialog } from './RequestDialog'
import { CancelDialog, DecideDialog, OrderDialog, PayablesDialog, QuoteDialog, ReceiveDialog, type Decision, type Order, type Quote, type ReqItem } from './dialogs'

interface Req {
  id: string; organization_id: string; number: number; category: string; purpose: string; urgency: string; needed_by: string | null; notes: string | null; status: string; round: number; chosen_quote_id: string | null; approved_amount: number | null
  requested_by: string | null; decided_by: string | null; decided_at: string | null; created_at: string; is_demo: boolean; farm_id: string | null; season_id: string | null; field_id: string | null
  farms: { name: string } | null; seasons: { name: string } | null; fields: { name: string } | null
}
const open = (id: string) => openDocument(id).catch((e) => toast.error(toUserMessage(e)))

export function PurchaseDetailPage() {
  const { id = '' } = useParams()
  const { orgId, can } = useCurrentOrg()
  const { user } = useAuth()
  const { confirm, node } = useConfirm()
  const [dlg, setDlg] = useState<ReactNode>(null)
  const [edit, setEdit] = useState(false)
  const close = () => setDlg(null)

  const q = useQuery({ queryKey: ['purchase', id], queryFn: async () => {
    const [req, items, quotes, events, orders] = await Promise.all([
      unwrap(supabase.from('purchase_requests').select('*, farms(name), seasons(name), fields(name)').eq('id', id).eq('organization_id', orgId).single()),
      unwrap(supabase.from('purchase_request_items').select('*').eq('request_id', id).order('position')),
      unwrap(supabase.from('purchase_quotes').select('*, contacts(name), items:purchase_quote_items(request_item_id, unit_price, brand)').eq('request_id', id).order('total')),
      unwrap(supabase.from('purchase_events').select('*').eq('request_id', id).order('at', { ascending: false })),
      unwrap(supabase.from('purchase_orders').select('*, contacts(name), items:purchase_order_items(*)').eq('request_id', id)),
    ])
    const order = orders[0]
    const [receipts, invoices, bills] = order ? await Promise.all([
      unwrap(supabase.from('purchase_receipts').select('id, received_at, document_number, notes, items:purchase_receipt_items(quantity, order_item_id)').eq('order_id', order.id).order('received_at')),
      can('fiscal') ? unwrap(supabase.from('invoices').select('id, number, series, total, issue_date, status').eq('purchase_order_id', order.id)) : [],
      can('finance') ? unwrap(supabase.from('transactions_v').select('id, description, amount, due_date, situation, payment_status').eq('purchase_order_id', order.id).neq('status', 'cancelado').order('due_date')) : [],
    ]) : [[], [], []]
    return { req: req as unknown as Req, items: items as unknown as ReqItem[], quotes: quotes as unknown as Quote[], events, order: order as unknown as Order | undefined, receipts, invoices, bills }
  } })
  const members = useQuery({ queryKey: ['members', orgId], staleTime: 300_000, queryFn: () => unwrap(supabase.rpc('list_members', { p_org: orgId })) })
  const amount = q.data?.quotes.find((x) => x.id === q.data?.req.chosen_quote_id)?.total
  const canApprove = useQuery({ queryKey: ['can-approve-purchase', orgId, amount], enabled: q.data?.req.status === 'aguardando_aprovacao', queryFn: async () => (await supabase.rpc('can_approve_purchase', { p_org: orgId, p_amount: Number(amount ?? 0) })).data ?? false })
  const submit = useAppMutation(async (quoteId: string) => { const { error } = await supabase.rpc('purchase_submit', { p_request: id, p_quote: quoteId }); if (error) throw error }, { invalidate: [['purchase'], ['purchases']], success: 'Enviada para aprovação' })
  const delQuote = useAppMutation(async (quoteId: string) => { const { error } = await supabase.rpc('purchase_delete_quote', { p_quote: quoteId }); if (error) throw error }, { invalidate: [['purchase'], ['purchases']], success: 'Cotação removida' })

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>
  const { req, items, quotes, events, order, receipts, invoices, bills } = q.data
  const st = REQUEST_STATUS[req.status], office = can('purchases', 'edit'), mine = req.requested_by === user?.id
  const quoting = ['solicitada', 'em_cotacao', 'ajuste_solicitado'].includes(req.status)
  const chosen = quotes.find((x) => x.id === req.chosen_quote_id)
  const cmp = compareQuotes(quotes, items.map((i) => i.id), toISODate())
  const who = (u: string | null) => (u ? members.data?.find((m) => m.user_id === u)?.full_name || 'Pessoa da equipe' : 'Sistema')
  const steps = purchaseSteps({ status: req.status, hasInvoice: invoices.length > 0, hasPayables: bills.length > 0 })
  const waitingApproval = req.status === 'aguardando_aprovacao'
  const approver = waitingApproval && canApprove.data === true

  return (
    <>
      <PageHeader title={`Compra nº ${req.number}`} crumbs={[{ label: 'Compras', to: '/compras' }, { label: `Nº ${req.number}` }]} description={req.purpose}
        badge={<><Badge tone={st.tone}>{st.label}</Badge>{['alta', 'urgente'].includes(req.urgency) && <Badge tone={URGENCY[req.urgency].tone}>{URGENCY[req.urgency].label}</Badge>}<DemoBadge show={req.is_demo} /></>}
        actions={<>
          {office && quoting && <Button onClick={() => setDlg(<QuoteDialog requestId={id} items={items} quote={null} onClose={close} />)}><Plus className="h-4 w-4" />Registrar cotação</Button>}
          {office && req.status === 'aprovada' && chosen && <Button onClick={() => setDlg(<OrderDialog requestId={id} quote={chosen} onClose={close} />)}>Registrar pedido</Button>}
          {can('purchases', 'create') && order && ['aberta', 'parcial'].includes(order.status) && <Button onClick={() => setDlg(<ReceiveDialog order={order} onClose={close} />)}>Confirmar recebimento</Button>}
          {(mine || office) && !['recusada', 'cancelada', 'entregue', 'entregue_parcial'].includes(req.status) && <Dropdown trigger={<Button variant="outline" size="icon" aria-label="Mais opções"><MoreVertical className="h-4 w-4" /></Button>} items={[
            ...(quoting ? [{ label: 'Editar solicitação', icon: <Pencil className="h-4 w-4" />, onSelect: () => setEdit(true) }] : []),
            { label: 'Cancelar', danger: true, icon: <X className="h-4 w-4" />, onSelect: () => setDlg(<CancelDialog requestId={id} onClose={close} />) }]} />}
        </>} />

      <ol className="mb-5 flex gap-1 overflow-x-auto pb-1 scrollbar-thin" aria-label="Etapas da compra">
        {STEPS.map((s, i) => (
          <li key={s} className="min-w-[96px] flex-1" aria-current={steps[i] === 'atual' ? 'step' : undefined}>
            <div className={cn('h-1.5 rounded-full', { feito: 'bg-brand-600', atual: 'bg-amber-400', pendente: 'bg-black/10', parado: 'bg-danger' }[steps[i]])} />
            <span className={cn('mt-1.5 flex items-center gap-1 text-xs', steps[i] === 'pendente' ? 'text-muted' : 'font-medium text-ink')}>{steps[i] === 'feito' && <Check className="h-3 w-3 text-brand-700" aria-label="concluída" />}{s}</span>
          </li>
        ))}
      </ol>

      {approver && chosen ? (
        <Card className="mb-5 border-amber-300 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div><p className="text-sm text-muted">Recomendação do escritório</p><p className="text-lg font-semibold">{chosen.contacts?.name} · <span className="tabular">{formatBRL(chosen.total)}</span></p></div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto max-sm:[&>button]:flex-1">
              {(['recusar', 'pedir_ajuste', 'aprovar'] as Decision[]).map((a) => <Button key={a} variant={a === 'aprovar' ? 'primary' : 'outline'} className={cn(a === 'recusar' && 'text-danger', a === 'aprovar' && 'max-sm:order-first max-sm:basis-full')} onClick={() => setDlg(<DecideDialog requestId={id} action={a} quote={chosen} onClose={close} />)}>{{ recusar: 'Recusar', pedir_ajuste: 'Pedir ajuste', aprovar: 'Aprovar compra' }[a as 'aprovar']}</Button>)}
            </div>
          </div>
        </Card>
      ) : <p className="mb-5 text-sm text-muted">{st.hint}</p>}

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          {(quotes.length > 0 || quoting) && (
            <Card>
              <CardHeader title="Cotações" description={quotes.length > 1 ? 'Comparação dos fornecedores, do menor para o maior preço total.' : undefined} />
              {quotes.length === 0 ? <EmptyState title="Nenhuma cotação ainda" description="Registre os preços recebidos dos fornecedores para comparar." /> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-line align-top">
                      <th scope="col" className="sticky left-0 min-w-[120px] bg-white px-4 py-3 text-left text-xs font-medium text-muted">Produto</th>
                      {quotes.map((x) => { const c = cmp.get(x.id)!; return (
                        <th key={x.id} scope="col" className={cn('min-w-[170px] px-4 py-3 text-left font-normal', x.id === req.chosen_quote_id && 'bg-brand-50/60')}>
                          <span className="block font-semibold">{x.contacts?.name}</span>
                          <span className="mt-1 flex flex-wrap gap-1">{x.id === req.chosen_quote_id && <Badge tone="brand">{req.approved_amount !== null ? 'Aprovada' : 'Recomendada'}</Badge>}{c.cheapest && <Badge tone="green">Menor preço</Badge>}{c.fastest && <Badge tone="blue">Entrega mais rápida</Badge>}{!c.complete && <Badge tone="yellow">Incompleta</Badge>}{c.expired && <Badge tone="red">Vencida</Badge>}</span>
                        </th>) })}
                    </tr></thead>
                    <tbody className="divide-y divide-line">
                      {items.map((i) => (
                        <tr key={i.id}><th scope="row" className="sticky left-0 bg-white px-4 py-2 text-left font-normal">{i.description}<span className="block text-xs text-muted">{formatNumber(i.quantity, 3)} {i.unit}</span></th>
                          {quotes.map((x) => { const p = x.items.find((y) => y.request_item_id === i.id); return <td key={x.id} className={cn('px-4 py-2 tabular', x.id === req.chosen_quote_id && 'bg-brand-50/60')}>{p ? <>{formatBRL(p.unit_price)}<span className="text-muted">/{i.unit}</span>{p.brand && <span className="block text-xs text-muted">{p.brand}</span>}</> : <span className="text-muted">sem preço</span>}</td> })}</tr>
                      ))}
                      {([['Frete', (x: Quote) => formatBRL(x.freight)], ['Desconto', (x: Quote) => (Number(x.discount) ? `−${formatBRL(x.discount)}` : '—')], ['Total', (x: Quote) => <span className="font-semibold">{formatBRL(x.total)}{!!cmp.get(x.id)!.diff && <span className="block text-xs font-normal text-muted">+{formatBRL(cmp.get(x.id)!.diff)}</span>}</span>],
                        ['Pagamento', (x: Quote) => <>{x.payment_terms || `${x.installments}x, 1ª em ${x.first_due_days} dias`}{x.payment_method && <span className="block text-xs text-muted">{PAYMENT_METHODS.find((m) => m.value === x.payment_method)?.label}</span>}</>],
                        ['Entrega', (x: Quote) => (x.delivery_days === null ? '—' : `${x.delivery_days} dias`)], ['Validade', (x: Quote) => formatDate(x.valid_until)]] as [string, (x: Quote) => ReactNode][]).map(([l, fn]) => (
                        <tr key={l}><th scope="row" className="sticky left-0 bg-white px-4 py-2 text-left text-xs font-medium text-muted">{l}</th>{quotes.map((x) => <td key={x.id} className={cn('px-4 py-2 tabular', x.id === req.chosen_quote_id && 'bg-brand-50/60')}>{fn(x)}</td>)}</tr>
                      ))}
                      {((office && quoting) || approver || quotes.some((x) => x.document_id)) && <tr><td className="sticky left-0 bg-white" />{quotes.map((x) => (
                        <td key={x.id} className={cn('px-3 py-2', x.id === req.chosen_quote_id && 'bg-brand-50/60')}>
                          <div className="flex flex-wrap items-center gap-1">
                            {x.document_id && <Button variant="ghost" size="sm" onClick={() => void open(x.document_id!)}><Paperclip className="h-4 w-4" />Proposta</Button>}
                            {office && quoting && <>
                              <Button variant="ghost" size="icon" aria-label={`Editar cotação de ${x.contacts?.name}`} onClick={() => setDlg(<QuoteDialog requestId={id} items={items} quote={x} onClose={close} />)}><Pencil className="h-4 w-4" /></Button>
                              <Button variant="ghost" size="icon" aria-label={`Remover cotação de ${x.contacts?.name}`} onClick={async () => { if (await confirm('Remover cotação?', `A cotação de ${x.contacts?.name} será apagada.`, 'Remover')) delQuote.mutate(x.id) }}><Trash2 className="h-4 w-4" /></Button>
                              {cmp.get(x.id)!.complete && req.status !== 'solicitada' && <Button size="sm" variant={cmp.get(x.id)!.cheapest || quotes.length === 1 ? 'primary' : 'outline'} loading={submit.isPending && submit.variables === x.id} onClick={() => submit.mutate(x.id)}><Send className="h-4 w-4" />Enviar para aprovação</Button>}
                            </>}
                            {approver && x.id !== req.chosen_quote_id && cmp.get(x.id)!.complete && <Button size="sm" variant="outline" onClick={() => setDlg(<DecideDialog requestId={id} action="aprovar" quote={x} onClose={close} />)}>Aprovar esta</Button>}
                          </div>
                        </td>))}</tr>}
                    </tbody>
                  </table>
                </div>)}
            </Card>)}

          {!(quotes.length > 0 || quoting) && <Card><CardHeader title="Produtos" /><ul className="divide-y divide-line">{items.map((i) => <li key={i.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm"><span>{i.description}</span><span className="tabular text-muted">{formatNumber(i.quantity, 3)} {i.unit}</span></li>)}</ul></Card>}

          {order && (
            <Card>
              <CardHeader title={`Pedido nº ${order.number}`} description={`${order.contacts?.name ?? ''} · feito em ${formatDate(order.ordered_at)} · entrega prevista ${formatDate(order.expected_date)}`} actions={<span className="font-semibold tabular">{formatBRL(order.total)}</span>} />
              <ul className="divide-y divide-line">
                {order.items.map((i) => { const pct = Math.min(100, (100 * Number(i.received_quantity)) / Number(i.quantity)); return (
                  <li key={i.id} className="px-4 py-3 text-sm sm:px-5"><div className="flex justify-between gap-3"><span className="font-medium">{i.description}</span><span className="tabular">{formatNumber(i.received_quantity, 3)} de {formatNumber(i.quantity, 3)} {i.unit}</span></div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-black/[0.06]"><div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div></li>) })}
              </ul>
              {receipts.length > 0 && <div className="border-t border-line px-4 py-3 text-sm sm:px-5"><p className="mb-1 text-xs font-medium text-muted">Recebimentos</p>{receipts.map((r) => <p key={r.id}>{formatDate(r.received_at)}{r.document_number && ` · doc. ${r.document_number}`}{r.notes && <span className="text-muted"> · {r.notes}</span>}</p>)}</div>}
            </Card>)}

          {order && order.status !== 'cancelada' && (can('fiscal') || can('finance')) && (
            <Card>
              <CardHeader title="Nota e contas a pagar" actions={<>
                {can('fiscal', 'create') && <Link to={`/fiscal?importar=1&pedido=${order.id}`}><Button size="sm" variant="outline"><FileText className="h-4 w-4" />Importar nota</Button></Link>}
                {can('finance', 'create') && !bills.length && <Button size="sm" variant={invoices.length ? 'primary' : 'outline'} onClick={() => setDlg(<PayablesDialog order={order} onClose={close} />)}>Enviar ao contas a pagar</Button>}</>} />
              {!invoices.length && !bills.length ? <p className="px-4 py-5 text-sm text-muted sm:px-5">Nenhuma nota vinculada e nenhuma conta a pagar criada. Ao importar a nota, as parcelas dela já viram contas a pagar.</p> : (
                <ul className="divide-y divide-line text-sm">
                  {invoices.map((n) => <li key={n.id}><Link to={`/fiscal/${n.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface sm:px-5"><span>Nota {n.number}{n.series && `/${n.series}`} · {formatDate(n.issue_date)}</span><span className="tabular font-medium">{formatBRL(n.total)}</span></Link></li>)}
                  {bills.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"><span>{b.description}<span className="block text-xs text-muted">vence {formatDate(b.due_date)}</span></span><span className="text-right tabular font-medium">{formatBRL(b.amount)}<span className="block text-xs font-normal text-muted">{b.situation === 'pago' ? 'Pago' : b.situation === 'vencido' ? 'Vencido' : 'Em aberto'}</span></span></li>)}
                </ul>)}
            </Card>)}
        </div>

        <aside className="space-y-5">
          <Card className="p-4 sm:p-5">
            <KeyValue className="sm:grid-cols-2 lg:grid-cols-1" items={[
              { label: 'Tipo', value: categoryLabel(req.category) }, { label: 'Fazenda', value: req.farms?.name ?? 'Todas / escritório' }, ...(req.seasons ? [{ label: 'Safra', value: req.seasons.name }] : []), ...(req.fields ? [{ label: 'Talhão', value: req.fields.name }] : []),
              { label: 'Precisa até', value: formatDate(req.needed_by) }, { label: 'Pedido por', value: `${who(req.requested_by)}, ${formatDate(req.created_at)}` },
              ...(req.approved_amount !== null ? [{ label: 'Aprovado por', value: `${who(req.decided_by)}, ${formatDate(req.decided_at)}` }, { label: 'Valor aprovado', value: formatBRL(req.approved_amount) }] : []), ...(req.notes ? [{ label: 'Observações', value: req.notes }] : [])]} />
          </Card>
          <Card>
            <CardHeader title="Histórico" />
            <ol className="space-y-3 px-4 py-4 text-sm sm:px-5">{events.map((e) => <li key={e.id} className="border-l-2 border-line pl-3"><span className="font-medium">{EVENT_LABEL[e.action] ?? e.action}</span>{e.amount !== null && <span className="tabular"> · {formatBRL(e.amount)}</span>}{e.note && <span className="block">{e.note}</span>}<span className="block text-xs text-muted">{who(e.actor)} · {formatDateTime(e.at)}</span></li>)}</ol>
          </Card>
        </aside>
      </div>
      {dlg}{node}
      {edit && <RequestDialog open onOpenChange={setEdit} initial={{ id: req.id, farm_id: req.farm_id ?? '', season_id: req.season_id ?? '', field_id: req.field_id ?? '', category: req.category, purpose: req.purpose, urgency: req.urgency, needed_by: req.needed_by ?? '', notes: req.notes ?? '', items: items.map(itemToForm) }} />}
    </>
  )
}
