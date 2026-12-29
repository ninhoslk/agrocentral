import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { MoreVertical, PackagePlus, Paperclip, Pencil, Trash2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { openDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { KeyValue, PageHeader } from '@/components/ui/layout'
import { Badge, Button, Card, CardHeader, Checkbox, FieldWrap, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { Dialog, Dropdown, useConfirm } from '@/components/ui/overlay'
import { DemoBadge, EmptyState, ErrorState } from '@/components/feedback/states'
import { ResourceFormDialog } from '@/components/forms/ResourceForm'
import { toOptions, useLookups } from '@/hooks/useLookups'
import { formatDocument } from '@/lib/fiscal/codes'
import { guessCategorySlug, STOCK_BY_SLUG, stockUnit, emptyInvoice } from '@/lib/fiscal/invoice'
import { numInput, parseNum } from '@/lib/number'
import { formatBRL, formatDate, formatDateTime, formatNumber } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import type { Tables } from '@/types/database'
import { DIRECTIONS, EVENT_LABEL, INVOICE_STATUS, MODELS, SEFAZ_STATUS, TAX_LABEL } from './config'
import { ChargeDialog, ChargeSummary } from './ChargeDialog'

type Inv = Tables<'invoices'> & { farms: { name: string } | null; seasons: { name: string } | null; purchase_orders: { number: number; request_id: string } | null; contacts: { name: string } | null }
type Item = Tables<'invoice_items'>
const open = (id: string) => openDocument(id).catch((e) => toast.error(toUserMessage(e)))
const PAY_LABEL: Record<string, string> = { aguardando_autorizacao: 'Aguardando autorização', autorizado: 'Autorizado', processando: 'Processando', concluido: 'Pago' }
const TRANSPORT: Record<string, string> = { transportadora: 'Transportadora', placa: 'Placa', origem: 'Origem', destino: 'Destino', remetente: 'Remetente', destinatario: 'Destinatário', motorista: 'Motorista', peso_kg: 'Peso (kg)' }

export function InvoiceDetailPage() {
  const { id = '' } = useParams()
  const { orgId, can, farms } = useCurrentOrg()
  const lk = useLookups()
  const { confirm, node } = useConfirm()
  const [dlg, setDlg] = useState<ReactNode>(null), [edit, setEdit] = useState(false)
  const close = () => setDlg(null)
  const q = useQuery({ queryKey: ['invoice', id], queryFn: async () => {
    const [inv, items, charges, bills, events] = await Promise.all([
      unwrap(supabase.from('invoices').select('*, farms(name), seasons(name), purchase_orders(number, request_id), contacts(name)').eq('id', id).eq('organization_id', orgId).single()),
      unwrap(supabase.from('invoice_items').select('*').eq('invoice_id', id).order('position')),
      unwrap(supabase.from('invoice_charges').select('*').eq('invoice_id', id).order('due_date')),
      can('finance') ? unwrap(supabase.from('transactions_v').select('id, description, amount, due_date, status, situation, payment_status').eq('invoice_id', id).order('due_date')) : [],
      unwrap(supabase.from('invoice_events').select('*').eq('invoice_id', id).order('at', { ascending: false })),
    ])
    return { inv: inv as unknown as Inv, items, charges, bills, events }
  } })
  const orders = useQuery({ queryKey: ['open-orders', orgId], enabled: edit && can('purchases'), queryFn: () => unwrap(supabase.from('purchase_orders').select('id, number, total, payables_at, farm_id, season_id, contacts(name, document)').eq('organization_id', orgId).neq('status', 'cancelada').order('ordered_at', { ascending: false }).limit(200)) })
  const inval = [['invoice'], ['invoices'], ['transactions'], ['purchase']]
  const update = useAppMutation(async (v: Record<string, unknown>) => { const { error } = await supabase.rpc('invoice_update', { p_id: id, p: v as never }); if (error) throw error }, { invalidate: inval })
  const delCharge = useAppMutation(async (c: string) => { const { error } = await supabase.rpc('charge_delete', { p_id: c }); if (error) throw error }, { invalidate: [...inval, ['payment-review']], success: 'Cobrança removida' })

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>
  const { inv, items, charges, bills, events } = q.data
  const active = inv.status === 'ativa', toStock = active && inv.direction === 'entrada' && !['cte', 'mdfe', 'nfse'].includes(inv.model) && items.some((i) => !i.stock_movement_id) && (can('inventory', 'create') || can('purchases', 'edit'))
  const taxes = Object.entries((inv.taxes ?? {}) as Record<string, number>).filter(([, v]) => Number(v))
  const tr = Object.entries((inv.transport ?? {}) as Record<string, unknown>).filter(([k, v]) => TRANSPORT[k] && v)
  const refs = ((inv.transport as { notas?: string[] } | null)?.notas ?? []).filter(Boolean)
  return (
    <>
      <PageHeader title={`${MODELS[inv.model]} ${inv.number}`} crumbs={[{ label: 'Fiscal', to: '/fiscal' }, { label: inv.number }]} description={`${DIRECTIONS[inv.direction]} · ${(inv.direction === 'entrada' ? inv.issuer_name : inv.contacts?.name ?? inv.recipient_name) ?? ''}`} badge={<><Badge tone={INVOICE_STATUS[inv.status].tone}>{INVOICE_STATUS[inv.status].label}</Badge><DemoBadge show={inv.is_demo} /></>}
        actions={<>
          {(inv.document_id || inv.xml_document_id) && <Dropdown align="end" trigger={<Button variant="outline"><Paperclip className="h-4 w-4" />Arquivos</Button>} items={[...(inv.document_id ? [{ label: 'Abrir PDF ou foto', onSelect: () => void open(inv.document_id!) }] : []), ...(inv.xml_document_id ? [{ label: 'Abrir XML', onSelect: () => void open(inv.xml_document_id!) }] : [])]} />}
          {toStock && <Button onClick={() => setDlg(<StockDialog inv={inv} items={items.filter((i) => !i.stock_movement_id)} onClose={close} />)}><PackagePlus className="h-4 w-4" />Dar entrada no estoque</Button>}
          {can('fiscal', 'edit') && active && <Dropdown align="end" trigger={<Button variant="outline" size="icon" aria-label="Mais opções"><MoreVertical className="h-4 w-4" /></Button>} items={[{ label: 'Mudar fazenda, safra ou pedido', icon: <Pencil className="h-4 w-4" />, onSelect: () => setEdit(true) }, { label: 'Marcar como cancelada', danger: true, icon: <XCircle className="h-4 w-4" />, onSelect: () => setDlg(<StatusDialog id={id} status="cancelada" onClose={close} />) }, { label: 'Marcar como rejeitada', danger: true, icon: <XCircle className="h-4 w-4" />, onSelect: () => setDlg(<StatusDialog id={id} status="rejeitada" onClose={close} />) }]} />}
        </>} />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          <Card><CardHeader title="Itens" actions={<span className="font-semibold tabular">{formatBRL(inv.total)}</span>} />
            {items.length ? <ul className="divide-y divide-line text-sm">{items.map((i) => <li key={i.id} className="flex justify-between gap-3 px-4 py-2.5 sm:px-5"><span className="min-w-0"><span className="font-medium">{i.description}</span><span className="block text-xs text-muted">{i.quantity !== null && `${formatNumber(i.quantity, 3)} ${i.unit ?? ''}`}{i.unit_price !== null && ` × ${formatBRL(i.unit_price)}`}{i.ncm && ` · NCM ${i.ncm}`}{i.cfop && ` · CFOP ${i.cfop}`}</span></span><span className="shrink-0 text-right tabular">{formatBRL(i.total)}{i.stock_movement_id && <span className="block text-xs text-ok">no estoque</span>}</span></li>)}</ul> : <p className="px-5 py-5 text-sm text-muted">Esta nota foi salva sem a lista de itens.</p>}
          </Card>
          {inv.model !== 'mdfe' && can('finance') && <Card><CardHeader title={inv.direction === 'entrada' ? 'Contas a pagar' : 'Contas a receber'} />
            {bills.length ? <ul className="divide-y divide-line text-sm">{bills.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"><span>Vence {formatDate(b.due_date)}<span className="block text-xs text-muted">{b.status === 'cancelado' ? 'Cancelada' : PAY_LABEL[b.payment_status ?? ''] ?? (b.situation === 'pago' ? 'Paga' : b.situation === 'vencido' ? 'Vencida' : 'Em aberto')}</span></span><span className="flex items-center gap-2 tabular font-medium">{formatBRL(b.amount)}{inv.direction === 'entrada' && b.status === 'pendente' && !charges.some((c) => c.transaction_id === b.id) && can('finance', 'edit') && <Button size="sm" variant="outline" onClick={() => setDlg(<ChargeDialog transactionId={b.id!} amount={Number(b.amount)} onClose={close} />)}>Informar boleto ou Pix</Button>}</span></li>)}</ul> : <p className="px-5 py-5 text-sm text-muted">Nenhum lançamento no Financeiro ligado a esta nota.</p>}
          </Card>}
          {charges.length > 0 && <Card><CardHeader title="Boletos e Pix" /><ul className="divide-y divide-line">{charges.map((c) => <li key={c.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5"><ChargeSummary c={c as never} /><span className="flex">{c.document_id && <Button size="icon" variant="ghost" aria-label="Abrir arquivo da cobrança" onClick={() => void open(c.document_id!)}><Paperclip className="h-4 w-4" /></Button>}{can('finance', 'edit') && <Button size="icon" variant="ghost" aria-label="Remover cobrança" onClick={async () => { if (await confirm('Remover cobrança?', 'O código de pagamento será apagado desta nota.', 'Remover')) delCharge.mutate(c.id) }}><Trash2 className="h-4 w-4" /></Button>}</span></li>)}</ul></Card>}
          {(tr.length > 0 || refs.length > 0) && <Card className="p-4 sm:p-5"><KeyValue items={[...tr.map(([k, v]) => ({ label: TRANSPORT[k], value: typeof v === 'number' ? formatNumber(v) : String(v) })), ...(refs.length ? [{ label: 'Notas transportadas', value: refs.join(', ') }] : [])]} /></Card>}
        </div>
        <aside className="space-y-5">
          <Card className="p-4 sm:p-5"><KeyValue className="sm:grid-cols-2 lg:grid-cols-1" items={[
            { label: 'Emissão', value: formatDate(inv.issue_date) }, { label: 'Emitente', value: <>{inv.issuer_name ?? '—'}<span className="block text-xs font-normal text-muted">{formatDocument(inv.issuer_document)}</span></> }, ...(inv.recipient_document || inv.recipient_name ? [{ label: 'Destinatário', value: <>{inv.recipient_name ?? '—'}<span className="block text-xs font-normal text-muted">{formatDocument(inv.recipient_document)}</span></> }] : []),
            { label: 'Fazenda', value: inv.farms?.name ?? 'Geral' }, ...(inv.seasons ? [{ label: 'Safra', value: inv.seasons.name }] : []), ...(inv.purchase_orders ? [{ label: 'Pedido de compra', value: <Link className="text-brand-800 underline" to={`/compras/${inv.purchase_orders.request_id}`}>Nº {inv.purchase_orders.number}</Link> }] : []),
            { label: 'SEFAZ', value: <>{SEFAZ_STATUS[inv.sefaz_status]}{inv.sefaz_protocol && <span className="block text-xs font-normal text-muted">Protocolo {inv.sefaz_protocol}</span>}</> }, ...(inv.access_key ? [{ label: 'Chave de acesso', value: <span className="break-all text-xs">{inv.access_key}</span> }] : []), ...(inv.notes ? [{ label: 'Observações', value: <span className="font-normal">{inv.notes}</span> }] : [])]} /></Card>
          {taxes.length > 0 && <Card className="p-4 sm:p-5"><h2 className="mb-2 text-sm font-semibold">Tributos na nota</h2><dl className="space-y-1 text-sm">{taxes.map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-muted">{TAX_LABEL[k] ?? k}</dt><dd className="tabular">{formatBRL(v)}</dd></div>)}</dl></Card>}
          <Card><CardHeader title="Histórico" /><ol className="space-y-3 px-4 py-4 text-sm sm:px-5">{events.length ? events.map((e) => <li key={e.id} className="border-l-2 border-line pl-3"><span className="font-medium">{EVENT_LABEL[e.type] ?? e.type}</span>{e.message && <span className="block">{({ 'Origem: xml': 'Lida do arquivo XML', 'Origem: pdf': 'Lida do PDF ou foto', 'Origem: manual': 'Digitada', 'Origem: aegro': 'Trazida do Aegro' } as Record<string, string>)[e.message] ?? e.message}</span>}{e.protocol && <span className="block text-xs text-muted">Protocolo {e.protocol}</span>}<span className="block text-xs text-muted">{formatDateTime(e.at)}</span></li>) : <EmptyState title="Sem eventos" />}</ol></Card>
        </aside>
      </div>
      {dlg}{node}
      <ResourceFormDialog open={edit} onOpenChange={setEdit} title="Vínculos da nota" size="md" initial={inv} onSubmit={(v) => update.mutateAsync({ ...v, contact_id: inv.contact_id })} fields={[
        { name: 'farm_id', label: 'Fazenda', type: 'select', span: 3, emptyOption: 'Geral', options: farms.map((f) => ({ value: f.id, label: f.name })) }, { name: 'season_id', label: 'Safra', type: 'select', span: 3, emptyOption: 'Não se aplica', options: toOptions(lk.seasons.data, (s) => s.name) },
        ...(inv.direction === 'entrada' && can('purchases') ? [{ name: 'purchase_order_id', label: 'Pedido de compra', type: 'select' as const, span: 3 as const, emptyOption: 'Sem pedido', options: (orders.data ?? []).map((o) => ({ value: o.id, label: `Nº ${o.number}: ${o.contacts?.name}, ${formatBRL(o.total)}` })) }] : []), { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 2000, span: 3 }]} />
    </>
  )
}

function StatusDialog({ id, status, onClose }: { id: string; status: 'cancelada' | 'rejeitada'; onClose: () => void }) {
  const [msg, setMsg] = useState(''), [code, setCode] = useState(''), [prot, setProt] = useState('')
  const m = useAppMutation(async () => { const { error } = await supabase.rpc('invoice_set_status', { p_id: id, p_status: status, p_message: msg.trim(), p_code: code.trim() || undefined, p_protocol: prot.trim() || undefined }); if (error) throw error }, { invalidate: [['invoice'], ['invoices'], ['transactions']], success: 'Situação da nota atualizada', onSuccess: onClose })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title={`Marcar como ${status}?`} footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button variant="danger" disabled={msg.trim().length < 3} loading={m.isPending} onClick={() => m.mutate(undefined)}>Confirmar</Button></>}>
      <div className="space-y-4"><p className="text-sm text-muted">Isto só atualiza o seu controle; não envia nada à SEFAZ. As contas em aberto criadas por esta nota são canceladas.</p>
        <FieldWrap label="Motivo" htmlFor="st-m" required><Textarea id="st-m" maxLength={1000} value={msg} onChange={(e) => setMsg(e.target.value)} /></FieldWrap>
        <div className="grid grid-cols-2 gap-3"><FieldWrap label="Código" htmlFor="st-c"><Input id="st-c" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} /></FieldWrap><FieldWrap label="Protocolo" htmlFor="st-p"><Input id="st-p" maxLength={60} value={prot} onChange={(e) => setProt(e.target.value)} /></FieldWrap></div></div>
    </Dialog>
  )
}

const FACTOR: Record<string, number> = { 't>kg': 1000, 'kg>t': 0.001, 'kg>g': 1000, 'g>kg': 0.001, 'L>mL': 1000, 'mL>L': 0.001 }
const CATS = [['fertilizante', 'Fertilizante'], ['semente', 'Semente'], ['defensivo', 'Defensivo'], ['combustivel', 'Combustível'], ['lubrificante', 'Lubrificante'], ['peca', 'Peça'], ['material', 'Material'], ['outro', 'Outro']]
function StockDialog({ inv, items, onClose }: { inv: Inv; items: Item[]; onClose: () => void }) {
  const { can } = useCurrentOrg()
  const lk = useLookups()
  const stock = (lk.items.data ?? []).filter((s) => s.farm_id === inv.farm_id)
  const [loc, setLoc] = useState('')
  const [rows, setRows] = useState(() => items.map((i) => {
    const n = emptyInvoice('xml'); n.items = [{ code: '', description: i.description, ncm: i.ncm ?? '', cfop: '', quantity: null, unit: '', unit_price: null, total: 1, taxes: {} }]
    const unit = stockUnit(i.unit ?? '') ?? 'un', hit = stock.find((s) => s.name.trim().toLowerCase() === i.description.trim().toLowerCase()), k = hit ? FACTOR[`${unit}>${hit.unit}`] ?? 1 : 1
    return { id: i.id, name: i.description, from: `${formatNumber(i.quantity ?? 0, 3)} ${i.unit ?? ''}`, base: Number(i.quantity ?? 0), src: unit, use: true, item_id: hit?.id ?? '', qty: numInput(Number(i.quantity ?? 0) * k), unit: hit?.unit ?? unit, category: STOCK_BY_SLUG[guessCategorySlug(n, 'entrada')] ?? 'outro', lot: '', exp: '' }
  }))
  const set = (k: number, p: Partial<(typeof rows)[number]>) => setRows((x) => x.map((r, i) => (i === k ? { ...r, ...p } : r)))
  const convert = (r: (typeof rows)[number], unit: string) => numInput(r.base * (FACTOR[`${r.src}>${unit}`] ?? 1))
  const m = useAppMutation(async () => unwrap(supabase.rpc('invoice_to_stock', { p_id: inv.id, p_location: loc || undefined, p_items: rows.filter((r) => r.use).map((r) => ({ invoice_item_id: r.id, item_id: r.item_id || null, quantity: parseNum(r.qty), unit: r.unit, category: r.category, lot_code: r.lot.trim() || null, expires_at: r.exp || null })) as never })), { invalidate: [['invoice'], ['inventory'], ['lk-items']], success: (n) => `${n as number} item(ns) no estoque`, onSuccess: onClose })
  const use = rows.filter((r) => r.use), bad = use.some((r) => !(parseNum(r.qty)! > 0))
  if (!inv.farm_id) return <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title="Falta a fazenda" footer={<Button onClick={onClose}>Entendi</Button>}><p className="text-sm">Informe a fazenda da nota no menu de opções antes de dar entrada no estoque.</p></Dialog>
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="xl" title="Dar entrada no estoque" description="Confira a unidade: o custo de cada produto sai do valor da nota." footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button disabled={!use.length || bad} loading={m.isPending} onClick={() => m.mutate(undefined)}>Dar entrada em {use.length}</Button></>}>
      <div className="space-y-4">
        <FieldWrap label="Depósito" htmlFor="ns-loc" className="sm:max-w-xs"><Select id="ns-loc" value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">Sem depósito definido</option>{(lk.locations.data ?? []).filter((l) => !l.farm_id || l.farm_id === inv.farm_id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></FieldWrap>
        {rows.map((r, i) => (
          <div key={r.id} className="space-y-3 rounded-lg border border-line p-3">
            <Checkbox label={<span><span className="font-medium">{r.name}</span> <span className="text-muted">({r.from})</span></span>} checked={r.use} onChange={(e) => set(i, { use: e.target.checked })} />
            {r.use && <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <FieldWrap label="Produto no estoque" htmlFor={`ns-i-${i}`} className="col-span-2"><Select id={`ns-i-${i}`} value={r.item_id} onChange={(e) => { const s = stock.find((x) => x.id === e.target.value); set(i, { item_id: e.target.value, ...(s ? { unit: s.unit, qty: convert(r, s.unit) } : {}) }) }}><option value="">+ Cadastrar como novo</option>{stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}</Select></FieldWrap>
              <FieldWrap label="Quantidade" htmlFor={`ns-q-${i}`}><Input id={`ns-q-${i}`} inputMode="decimal" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} /></FieldWrap>
              <FieldWrap label="Unidade" htmlFor={`ns-u-${i}`}><Select id={`ns-u-${i}`} value={r.unit} disabled={!!r.item_id} onChange={(e) => set(i, { unit: e.target.value, qty: convert(r, e.target.value) })}>{['kg', 't', 'g', 'L', 'mL', 'un', 'sc', 'cx', 'm', 'bag'].map((u) => <option key={u}>{u}</option>)}</Select></FieldWrap>
              <FieldWrap label="Lote" htmlFor={`ns-l-${i}`}><Input id={`ns-l-${i}`} maxLength={60} value={r.lot} onChange={(e) => set(i, { lot: e.target.value })} /></FieldWrap>
              <FieldWrap label="Validade" htmlFor={`ns-e-${i}`}><Input id={`ns-e-${i}`} type="date" value={r.exp} onChange={(e) => set(i, { exp: e.target.value })} /></FieldWrap>
              {!r.item_id && <FieldWrap label="Tipo" htmlFor={`ns-c-${i}`} className="col-span-2"><Select id={`ns-c-${i}`} value={r.category} onChange={(e) => set(i, { category: e.target.value })}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FieldWrap>}
            </div>}
          </div>))}
        {!can('inventory') && <p className="text-sm text-muted">Você não vê o estoque completo; os produtos novos serão cadastrados pelo nome da nota.</p>}
      </div>
    </Dialog>
  )
}
