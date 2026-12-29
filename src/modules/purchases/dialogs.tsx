import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { uploadDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Badge, Button, Checkbox, FieldWrap, Input, Select, Textarea } from '@/components/ui/primitives'
import { useLookups } from '@/hooks/useLookups'
import { moneyInput, numInput, parseNum, round2 } from '@/lib/number'
import { addDays, formatBRL, formatNumber, toISODate } from '@/lib/format'
import { splitInstallments } from '@/lib/finance'
import { PAYMENT_METHODS } from './config'

export interface ReqItem { id: string; item_id: string | null; description: string; quantity: number; unit: string; position: number }
export interface Quote {
  id: string; supplier_id: string; items_total: number; freight: number; discount: number; total: number; payment_terms: string | null; payment_method: string | null; installments: number; first_due_days: number
  delivery_days: number | null; valid_until: string | null; notes: string | null; document_id: string | null; contacts: { name: string } | null; items: { request_item_id: string; unit_price: number; brand: string | null }[]
}
export interface OrderItem { id: string; item_id: string | null; description: string; quantity: number; unit: string; unit_price: number; received_quantity: number; position: number }
export interface Order { id: string; number: number; supplier_id: string; farm_id: string | null; category: string; ordered_at: string; expected_date: string | null; items_total: number; freight: number; discount: number; total: number; payment_terms: string | null; payment_method: string | null; installments: number; first_due_date: string | null; status: string; contacts: { name: string } | null; items: OrderItem[] }
const INVAL = [['purchase'], ['purchases'], ['supplier-performance']]

export function QuoteDialog({ requestId, items, quote, onClose }: { requestId: string; items: ReqItem[]; quote: Quote | null; onClose: () => void }) {
  const { orgId, can } = useCurrentOrg()
  const lk = useLookups()
  const [supplier, setSupplier] = useState(quote?.supplier_id ?? '')
  const [newName, setNewName] = useState('')
  const [price, setPrice] = useState<Record<string, string>>(() => Object.fromEntries((quote?.items ?? []).map((i) => [i.request_item_id, numInput(i.unit_price)])))
  const [brand, setBrand] = useState<Record<string, string>>(() => Object.fromEntries((quote?.items ?? []).map((i) => [i.request_item_id, i.brand ?? ''])))
  const [f, setF] = useState({ freight: numInput(quote?.freight || ''), discount: numInput(quote?.discount || ''), payment_method: quote?.payment_method ?? '', payment_terms: quote?.payment_terms ?? '', installments: String(quote?.installments ?? 1), first_due_days: String(quote?.first_due_days ?? 30),
    delivery_days: quote?.delivery_days?.toString() ?? '', valid_until: quote?.valid_until ?? '', notes: quote?.notes ?? '' })
  const [file, setFile] = useState<File | null>(null)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const total = round2(items.reduce((s, i) => s + round2((parseNum(price[i.id]) ?? 0) * Number(i.quantity)), 0) + (parseNum(f.freight) ?? 0) - (parseNum(f.discount) ?? 0))

  const save = useAppMutation(async () => {
    let sup = supplier
    if (supplier === 'novo') sup = (await unwrap(supabase.from('contacts').insert({ organization_id: orgId, name: newName.trim(), kind: 'fornecedor' }).select('id').single())).id
    const document_id = file ? await uploadDocument(orgId, file, { doc_type: 'contrato', name: `Proposta: ${file.name}`.slice(0, 200) }) : quote?.document_id ?? null
    return unwrap(supabase.rpc('purchase_save_quote', { p: {
      request_id: requestId, id: quote?.id ?? null, supplier_id: sup, freight: parseNum(f.freight) ?? 0, discount: parseNum(f.discount) ?? 0, payment_terms: f.payment_terms.trim() || null, payment_method: f.payment_method || null,
      installments: parseNum(f.installments) ?? 1, first_due_days: parseNum(f.first_due_days) ?? 30, delivery_days: parseNum(f.delivery_days), valid_until: f.valid_until || null, notes: f.notes.trim() || null, document_id,
      items: items.filter((i) => parseNum(price[i.id]) !== null).map((i) => ({ request_item_id: i.id, unit_price: parseNum(price[i.id]), brand: brand[i.id]?.trim() || null })),
    } as never }))
  }, { invalidate: [...INVAL, ['lk-contacts']], success: 'Cotação salva', onSuccess: onClose })
  const submit = () => {
    if (!supplier || (supplier === 'novo' && newName.trim().length < 2)) return toast.error('Informe o fornecedor')
    if (!items.some((i) => parseNum(price[i.id]) !== null)) return toast.error('Informe ao menos um preço')
    save.mutate(undefined)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="lg" title={quote ? 'Editar cotação' : 'Registrar cotação'}
      footer={<><span className="mr-auto self-center text-sm">Total <strong className="tabular">{formatBRL(total)}</strong></span><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={save.isPending}>Salvar cotação</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldWrap label="Fornecedor" htmlFor="qt-sup" required><Select id="qt-sup" value={supplier} onChange={(e) => setSupplier(e.target.value)}><option value="">Selecione…</option>{can('finance', 'create') && <option value="novo">+ Cadastrar novo fornecedor</option>}{(lk.contacts.data ?? []).filter((c) => c.kind !== 'cliente').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></FieldWrap>
          {supplier === 'novo' && <FieldWrap label="Nome do novo fornecedor" htmlFor="qt-new" required><Input id="qt-new" value={newName} maxLength={160} onChange={(e) => setNewName(e.target.value)} /></FieldWrap>}
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Preços</legend>
          {items.map((i) => (
            <div key={i.id} className="grid grid-cols-2 items-end gap-2 border-b border-line pb-3 last:border-0 sm:grid-cols-[1fr_150px_150px_110px]">
              <div className="col-span-2 text-sm sm:col-span-1 sm:pb-2.5"><span className="font-medium">{i.description}</span><span className="block text-xs text-muted">{formatNumber(i.quantity, 3)} {i.unit}</span></div>
              <FieldWrap label={`Preço por ${i.unit}`} htmlFor={`qt-p-${i.id}`}><Input id={`qt-p-${i.id}`} inputMode="decimal" placeholder="0,00" value={price[i.id] ?? ''} onChange={(e) => setPrice({ ...price, [i.id]: e.target.value })} /></FieldWrap>
              <FieldWrap label="Marca" htmlFor={`qt-b-${i.id}`}><Input id={`qt-b-${i.id}`} maxLength={120} value={brand[i.id] ?? ''} onChange={(e) => setBrand({ ...brand, [i.id]: e.target.value })} /></FieldWrap>
              <div className="col-span-2 text-right text-sm tabular sm:col-span-1 sm:pb-2.5">{parseNum(price[i.id]) === null ? <span className="text-muted">sem preço</span> : formatBRL(round2(parseNum(price[i.id])! * Number(i.quantity)))}</div>
            </div>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <FieldWrap label="Frete (R$)" htmlFor="qt-fr"><Input id="qt-fr" inputMode="decimal" value={f.freight} onChange={(e) => set({ freight: e.target.value })} /></FieldWrap>
          <FieldWrap label="Desconto (R$)" htmlFor="qt-ds"><Input id="qt-ds" inputMode="decimal" value={f.discount} onChange={(e) => set({ discount: e.target.value })} /></FieldWrap>
          <FieldWrap label="Entrega (dias)" htmlFor="qt-dd"><Input id="qt-dd" inputMode="numeric" value={f.delivery_days} onChange={(e) => set({ delivery_days: e.target.value })} /></FieldWrap>
          <FieldWrap label="Válida até" htmlFor="qt-vu"><Input id="qt-vu" type="date" value={f.valid_until} onChange={(e) => set({ valid_until: e.target.value })} /></FieldWrap>
          <FieldWrap label="Pagamento" htmlFor="qt-pm"><Select id="qt-pm" value={f.payment_method} onChange={(e) => set({ payment_method: e.target.value })}><option value="">—</option>{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></FieldWrap>
          <FieldWrap label="Parcelas" htmlFor="qt-in"><Input id="qt-in" inputMode="numeric" value={f.installments} onChange={(e) => set({ installments: e.target.value })} /></FieldWrap>
          <FieldWrap label="1ª parcela em (dias)" htmlFor="qt-fd"><Input id="qt-fd" inputMode="numeric" value={f.first_due_days} onChange={(e) => set({ first_due_days: e.target.value })} /></FieldWrap>
          <FieldWrap label="Condição" htmlFor="qt-pt"><Input id="qt-pt" maxLength={200} placeholder="Ex.: 30/60/90" value={f.payment_terms} onChange={(e) => set({ payment_terms: e.target.value })} /></FieldWrap>
        </div>
        <FieldWrap label="Proposta do fornecedor (PDF ou foto)" htmlFor="qt-file" hint={quote?.document_id && !file ? 'Já existe uma proposta anexada; enviar outra substitui.' : undefined}><Input id="qt-file" type="file" className="py-2" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></FieldWrap>
        <FieldWrap label="Observações" htmlFor="qt-nt"><Textarea id="qt-nt" maxLength={2000} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></FieldWrap>
      </div>
    </Dialog>
  )
}

const DECISION = {
  aprovar: { title: 'Aprovar esta compra?', cta: 'Aprovar compra', note: 'Observação (opcional)', help: 'Autoriza o escritório a fazer o pedido. O pagamento continua dependendo de outra aprovação.' },
  pedir_ajuste: { title: 'Pedir ajuste', cta: 'Pedir ajuste', note: 'O que precisa mudar?', help: 'A solicitação volta para o escritório revisar as cotações.' },
  recusar: { title: 'Recusar esta compra?', cta: 'Recusar compra', note: 'Motivo da recusa', help: 'A solicitação é encerrada e quem pediu é avisado.' },
} as const
export type Decision = keyof typeof DECISION
export function DecideDialog({ requestId, action, quote, onClose }: { requestId: string; action: Decision; quote: Quote; onClose: () => void }) {
  const [note, setNote] = useState('')
  const c = DECISION[action]
  const m = useAppMutation(async () => { const { error } = await supabase.rpc('purchase_decide', { p_request: requestId, p_quote: quote.id, p_action: action, p_note: note.trim() || undefined }); if (error) throw error }, { invalidate: INVAL, success: { aprovar: 'Compra aprovada', pedir_ajuste: 'Ajuste pedido ao escritório', recusar: 'Compra recusada' }[action], onSuccess: onClose })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title={c.title} description={`${quote.contacts?.name ?? 'Fornecedor'} · ${formatBRL(quote.total)}`}
      footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button variant={action === 'recusar' ? 'danger' : 'primary'} loading={m.isPending} disabled={action !== 'aprovar' && note.trim().length < 3} onClick={() => m.mutate(undefined)}>{c.cta}</Button></>}>
      <p className="mb-3 text-sm text-muted">{c.help}</p>
      <FieldWrap label={c.note} htmlFor="dc-note" required={action !== 'aprovar'}><Textarea id="dc-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></FieldWrap>
    </Dialog>
  )
}

export function OrderDialog({ requestId, quote, onClose }: { requestId: string; quote: Quote; onClose: () => void }) {
  const [expected, setExpected] = useState(toISODate(addDays(new Date(), quote.delivery_days ?? 15)))
  const [due, setDue] = useState(toISODate(addDays(new Date(), quote.first_due_days)))
  const [notes, setNotes] = useState('')
  const m = useAppMutation(async () => unwrap(supabase.rpc('purchase_create_order', { p_request: requestId, p_expected: expected || undefined, p_first_due: due || undefined, p_notes: notes.trim() || undefined })), { invalidate: INVAL, success: 'Pedido registrado', onSuccess: onClose })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title="Registrar pedido ao fornecedor" description={`${quote.contacts?.name} · ${formatBRL(quote.total)}`}
      footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button loading={m.isPending} onClick={() => m.mutate(undefined)}>Registrar pedido</Button></>}>
      <div className="space-y-4">
        <FieldWrap label="Entrega prevista" htmlFor="od-e"><Input id="od-e" type="date" value={expected} onChange={(e) => setExpected(e.target.value)} /></FieldWrap>
        <FieldWrap label={quote.installments > 1 ? `Vencimento da 1ª de ${quote.installments} parcelas` : 'Vencimento'} htmlFor="od-d"><Input id="od-d" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></FieldWrap>
        <FieldWrap label="Observações" htmlFor="od-n"><Textarea id="od-n" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></FieldWrap>
      </div>
    </Dialog>
  )
}

export function ReceiveDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const lk = useLookups()
  // a mesma chave é reenviada se a internet cair: o recebimento não duplica
  const [key] = useState(() => crypto.randomUUID())
  const pend = useMemo(() => order.items.map((i) => ({ ...i, left: round2((Number(i.quantity) - Number(i.received_quantity)) * 1000) / 1000 })).filter((i) => i.left > 0), [order])
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(pend.map((i) => [i.id, numInput(i.left)])))
  const [lot, setLot] = useState<Record<string, string>>({})
  const [exp, setExp] = useState<Record<string, string>>({})
  const [f, setF] = useState({ received_at: toISODate(), document_number: '', location_id: '', notes: '', to_stock: order.category !== 'escritorio' })
  const locations = (lk.locations.data ?? []).filter((l) => !order.farm_id || !l.farm_id || l.farm_id === order.farm_id)
  const m = useAppMutation(async () => unwrap(supabase.rpc('purchase_receive', { p_order: order.id, p: {
    request_key: key, received_at: f.received_at, document_number: f.document_number.trim() || null, notes: f.notes.trim() || null, location_id: f.location_id || null,
    items: pend.filter((i) => (parseNum(qty[i.id]) ?? 0) > 0).map((i) => ({ order_item_id: i.id, quantity: parseNum(qty[i.id]), lot_code: lot[i.id]?.trim() || null, expires_at: exp[i.id] || null, to_stock: f.to_stock })),
  } as never })), { invalidate: [...INVAL, ['inventory'], ['lk-items'], ['stock-movements']], success: f.to_stock ? 'Recebimento registrado e estoque atualizado' : 'Recebimento registrado', onSuccess: onClose })
  const submit = () => {
    if (!pend.some((i) => (parseNum(qty[i.id]) ?? 0) > 0)) return toast.error('Informe a quantidade que chegou')
    const over = pend.find((i) => (parseNum(qty[i.id]) ?? 0) > i.left)
    if (over) return toast.error(`${over.description}: faltam só ${formatNumber(over.left, 3)} ${over.unit}`)
    m.mutate(undefined)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="lg" title="Confirmar recebimento" description={`Pedido nº ${order.number} · ${order.contacts?.name ?? ''}`}
      footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button loading={m.isPending} onClick={submit}>Confirmar recebimento</Button></>}>
      <div className="space-y-5">
        <div className="space-y-3">
          {pend.map((i) => (
            <div key={i.id} className="grid grid-cols-2 items-end gap-2 border-b border-line pb-3 last:border-0 sm:grid-cols-[1fr_140px_140px_150px]">
              <div className="col-span-2 text-sm sm:col-span-1 sm:pb-2.5"><span className="font-medium">{i.description}</span><span className="block text-xs text-muted">Falta receber {formatNumber(i.left, 3)} de {formatNumber(i.quantity, 3)} {i.unit}</span></div>
              <FieldWrap label={`Chegou (${i.unit})`} htmlFor={`rc-q-${i.id}`} className="col-span-2 sm:col-span-1"><Input id={`rc-q-${i.id}`} inputMode="decimal" value={qty[i.id] ?? ''} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} /></FieldWrap>
              {f.to_stock && <><FieldWrap label="Lote" htmlFor={`rc-l-${i.id}`}><Input id={`rc-l-${i.id}`} value={lot[i.id] ?? ''} maxLength={60} onChange={(e) => setLot({ ...lot, [i.id]: e.target.value })} /></FieldWrap>
                <FieldWrap label="Validade" htmlFor={`rc-e-${i.id}`}><Input id={`rc-e-${i.id}`} type="date" value={exp[i.id] ?? ''} onChange={(e) => setExp({ ...exp, [i.id]: e.target.value })} /></FieldWrap></>}
            </div>
          ))}
        </div>
        <Checkbox label="Dar entrada no estoque" checked={f.to_stock} onChange={(e) => setF({ ...f, to_stock: e.target.checked })} />
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldWrap label="Data" htmlFor="rc-d"><Input id="rc-d" type="date" max={toISODate()} value={f.received_at} onChange={(e) => setF({ ...f, received_at: e.target.value })} /></FieldWrap>
          <FieldWrap label="Nº da nota ou romaneio" htmlFor="rc-n"><Input id="rc-n" maxLength={60} value={f.document_number} onChange={(e) => setF({ ...f, document_number: e.target.value })} /></FieldWrap>
          {f.to_stock && <FieldWrap label="Depósito" htmlFor="rc-loc"><Select id="rc-loc" value={f.location_id} onChange={(e) => setF({ ...f, location_id: e.target.value })}><option value="">Sem depósito definido</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></FieldWrap>}
        </div>
        <FieldWrap label="Observações (avaria, falta, troca)" htmlFor="rc-o"><Textarea id="rc-o" maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></FieldWrap>
      </div>
    </Dialog>
  )
}

export function PayablesDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const [rows, setRows] = useState(() => {
    const first = new Date(`${order.first_due_date ?? toISODate(addDays(new Date(), 30))}T12:00:00`)
    return splitInstallments(Number(order.total), order.installments).map((a, i) => ({ amount: moneyInput(a), due_date: toISODate(new Date(first.getFullYear(), first.getMonth() + i, Math.min(first.getDate(), 28 + (i === 0 ? 3 : 0)))) }))
  })
  const sum = round2(rows.reduce((s, r) => s + (parseNum(r.amount) ?? 0), 0)), ok = Math.abs(sum - Number(order.total)) < 0.01
  const m = useAppMutation(async () => unwrap(supabase.rpc('purchase_create_payables', { p_order: order.id, p_dues: rows.map((r) => ({ amount: parseNum(r.amount), due_date: r.due_date })) as never })), { invalidate: [...INVAL, ['transactions'], ['payment-review']], success: (n) => `${n as number} conta(s) a pagar criada(s)`, onSuccess: onClose })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="md" title="Enviar ao contas a pagar" description={`${order.contacts?.name ?? ''} · ${formatBRL(order.total)}`}
      footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button loading={m.isPending} disabled={!ok || rows.some((r) => !r.due_date)} onClick={() => m.mutate(undefined)}>Criar contas a pagar</Button></>}>
      <p className="mb-4 text-sm text-muted">Isto só registra a dívida. O pagamento é aprovado depois, no Financeiro.</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[2.5rem_1fr_1fr] items-center gap-2 text-sm">
            <span className="text-muted">{i + 1}ª</span>
            <Input type="date" aria-label={`Vencimento da parcela ${i + 1}`} value={r.due_date} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, due_date: e.target.value } : x)))} />
            <Input inputMode="decimal" aria-label={`Valor da parcela ${i + 1}`} value={r.amount} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} />
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm"><span>Soma das parcelas</span><span className="flex items-center gap-2 tabular font-medium">{formatBRL(sum)}{!ok && <Badge tone="red">Diferente do pedido</Badge>}</span></div>
    </Dialog>
  )
}

export function CancelDialog({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const [note, setNote] = useState('')
  const m = useAppMutation(async () => { const { error } = await supabase.rpc('purchase_cancel', { p_request: requestId, p_note: note.trim() }); if (error) throw error }, { invalidate: [...INVAL, ['transactions']], success: 'Solicitação cancelada', onSuccess: onClose })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title="Cancelar solicitação?" footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button variant="danger" loading={m.isPending} disabled={note.trim().length < 3} onClick={() => m.mutate(undefined)}>Cancelar solicitação</Button></>}>
      <p className="mb-3 text-sm text-muted">Contas a pagar em aberto deste pedido também são canceladas. O histórico continua guardado.</p>
      <FieldWrap label="Motivo" htmlFor="cn-note" required><Textarea id="cn-note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></FieldWrap>
    </Dialog>
  )
}
