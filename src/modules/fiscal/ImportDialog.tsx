import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, FileUp, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { discardDocument, uploadDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Badge, Button, Checkbox, FieldWrap, Input, Select, Spinner } from '@/components/ui/primitives'
import { useLookups } from '@/hooks/useLookups'
import { digits, formatDocument, validAccessKey, validDocument } from '@/lib/fiscal/codes'
import { emptyInvoice, guessCategorySlug, guessDirection, type ParsedCharge, type ParsedEvent, type ParsedInvoice } from '@/lib/fiscal/invoice'
import { expandZip, READABLE, readInvoiceFile, type ReadFile } from '@/lib/fiscal/readFile'
import { toUserMessage } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { moneyInput, parseNum, round2 } from '@/lib/number'
import { formatBRL, formatDate, formatNumber } from '@/lib/format'
import { ChargeInput, ChargeSummary } from './ChargeDialog'
import { MODELS } from './config'

const INVAL = ['invoices', 'invoice', 'transactions', 'purchase', 'purchases', 'payment-review', 'documents', 'lk-contacts', 'charges']
type Nota = ReadFile & { result: ParsedInvoice; pdf?: File }

/** Documentos (CPF/CNPJ) da própria empresa, para saber se a nota é de compra ou de venda. */
function useOwnDocs() {
  const { orgId } = useCurrentOrg()
  return useQuery({ queryKey: ['own-documents', orgId], staleTime: 300_000, queryFn: async () => {
    const [e, o] = await Promise.all([unwrap(supabase.from('fiscal_emitters').select('document').eq('organization_id', orgId).is('archived_at', null)), unwrap(supabase.from('organizations').select('legal_document').eq('id', orgId).single())])
    return [...e.map((x) => x.document), digits(o.legal_document)].filter(Boolean)
  } })
}
/** Na nota de entrada do comprador, a outra parte é quem emitiu. Garante o contato certo. */
async function contactFor(orgId: string, n: ParsedInvoice, direction: string, own: string[]): Promise<string | null> {
  if (direction !== 'saida' || !own.includes(n.recipient.document) || !n.issuer.document) return null
  const list = await unwrap(supabase.from('contacts').select('id, document').eq('organization_id', orgId).is('archived_at', null).not('document', 'is', null).limit(1000))
  const hit = list.find((c) => digits(c.document) === n.issuer.document)
  return hit?.id ?? (await unwrap(supabase.from('contacts').insert({ organization_id: orgId, kind: 'cliente', name: n.issuer.name.slice(0, 160) || n.issuer.document, document: n.issuer.document }).select('id').single())).id
}
const payload = (n: ParsedInvoice, direction: string) => ({
  direction, model: n.model, number: n.number, series: n.series || null, access_key: n.access_key || null, issue_date: n.issue_date, issuer_name: n.issuer.name || null, issuer_document: n.issuer.document || null, recipient_name: n.recipient.name || null, recipient_document: n.recipient.document || null,
  other_city: (direction === 'entrada' ? n.issuer : n.recipient).city || null, other_state: (direction === 'entrada' ? n.issuer : n.recipient).uf || null, operation: n.operation || null, products_total: n.products_total, freight: n.freight, discount: n.discount, total: n.total,
  taxes: n.taxes, transport: n.transport, payment_terms: n.payment_terms || null, source: n.source, sefaz_protocol: n.sefaz_protocol || null, sefaz_at: n.sefaz_at || null, items: n.items,
})
async function saveInvoice(orgId: string, nota: { file?: File; pdf?: File; hash?: string; result: ParsedInvoice }, p: Record<string, unknown>): Promise<string> {
  const n = nota.result, name = `${MODELS[n.model]} ${n.number} ${n.issuer.name}`.trim().slice(0, 180), sent: string[] = []
  try {
    const up = async (f: File | undefined) => { if (!f) return null; const id = await uploadDocument(orgId, f, { doc_type: 'nota_fiscal', name, issue_date: n.issue_date || null, farm_id: (p.farm_id as string) || null }); sent.push(id); return id }
    const isXml = n.source === 'xml'
    const xml_document_id = isXml ? await up(nota.file) : null, document_id = await up(isXml ? nota.pdf : nota.file)
    const r = await unwrap(supabase.rpc('invoice_save', { p: { ...p, organization_id: orgId, file_hash: nota.hash ?? null, xml_document_id, document_id } as never })) as { id: string }
    return r.id
  } catch (e) { await Promise.all(sent.map(discardDocument)); throw e }
}

export function ImportDialog({ onClose, orderId, manual }: { onClose: () => void; orderId?: string; manual?: boolean }) {
  const own = useOwnDocs()
  const [status, setStatus] = useState(''), [drag, setDrag] = useState(false)
  const [notas, setNotas] = useState<Nota[]>([]), [bad, setBad] = useState<ReadFile[]>([]), [events, setEvents] = useState<(ReadFile & { result: ParsedEvent })[]>([])
  const [blank, setBlank] = useState(!!manual)

  const read = async (list: FileList | File[] | null) => {
    if (!list?.length) return
    try {
      let files = [...list]
      setStatus('Abrindo arquivos…')
      files = (await Promise.all(files.map(async (f) => (/\.zip$/i.test(f.name) ? expandZip(f) : [f])))).flat()
      if (files.length > 300) throw new Error('Envie até 300 arquivos por vez')
      const out: ReadFile[] = []
      for (const [i, f] of files.entries()) { setStatus(files.length > 1 ? `Lendo ${i + 1} de ${files.length}…` : 'Lendo…'); out.push(await readInvoiceFile(f, files.length > 1 ? undefined : setStatus)) }
      const inv = out.filter((r): r is Nota => r.result?.kind === 'nota' && !r.error)
      // mesmo documento em XML e PDF: usa os dados do XML e guarda o PDF junto
      const byKey = new Map<string, Nota>(), final: Nota[] = []
      for (const r of inv.sort((a, b) => (a.result.source === 'xml' ? 0 : 1) - (b.result.source === 'xml' ? 0 : 1))) {
        const k = r.result.access_key, prev = k ? byKey.get(k) : undefined
        if (prev) { if (r.result.source !== 'xml') prev.pdf ??= r.file; continue }
        if (k) byKey.set(k, r)
        final.push(r)
      }
      setNotas(final); setBad(out.filter((r) => r.error)); setEvents(out.filter((r): r is ReadFile & { result: ParsedEvent } => r.result?.kind === 'evento'))
      if (!final.length && out.length === 1 && out[0].error) toast.error(out[0].error)
    } catch (e) { toast.error(toUserMessage(e)) } finally { setStatus('') }
  }

  if (blank) return <Review nota={{ result: emptyInvoice('manual') }} own={own.data ?? []} orderId={orderId} onClose={onClose} />
  if (notas.length === 1 && !events.length) return <Review key={notas[0].hash} nota={notas[0]} own={own.data ?? []} orderId={orderId} onClose={onClose} onBack={() => setNotas([])} />
  if (notas.length > 1 || events.length) return <Batch notas={notas} events={events} bad={bad} own={own.data ?? []} onClose={onClose} />
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="md" title="Importar notas" description="XML, PDF ou foto. A leitura é feita no seu aparelho.">
      <label onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void read(e.dataTransfer.files) }}
        className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center focus-within:border-brand-600', drag ? 'border-brand-600 bg-brand-50' : 'border-line hover:border-brand-400', status && 'pointer-events-none opacity-70')}>
        {status ? <Spinner /> : <FileUp className="h-8 w-8 text-brand-700" />}
        <span className="font-medium" role="status">{status || 'Escolher arquivos'}</span>
        <span className="text-sm text-muted">Prefira o XML: traz os produtos, impostos e vencimentos completos. Aceita vários de uma vez ou um .zip.</span>
        <input type="file" multiple className="sr-only" aria-label="Escolher arquivos de nota" accept={READABLE} onChange={(e) => { void read(e.target.files); e.target.value = '' }} />
      </label>
      {bad.map((b) => <p key={b.hash} role="alert" className="mt-3 text-sm text-danger">{b.file.name}: {b.error}</p>)}
      <div className="mt-4 text-center"><Button variant="ghost" size="sm" onClick={() => setBlank(true)}>Não tenho o arquivo, quero digitar</Button></div>
    </Dialog>
  )
}

interface DueRow { amount: string; due_date: string }
function Review({ nota, own, orderId, onClose, onBack }: { nota: Partial<Nota> & { result: ParsedInvoice }; own: string[]; orderId?: string; onClose: () => void; onBack?: () => void }) {
  const { orgId, farmId, farms, can } = useCurrentOrg()
  const lk = useLookups(), qc = useQueryClient(), nav = useNavigate()
  const [n, setN] = useState(nota.result)
  const guess = guessDirection(nota.result, own)
  const [dirPick, setDir] = useState<'entrada' | 'saida' | null>(null)
  const direction = dirPick ?? guess.direction
  const [link, setLink] = useState({ farm_id: farmId ?? (farms.length === 1 ? farms[0].id : ''), season_id: '', field_id: '' })
  const [orderPick, setOrder] = useState<string | null>(orderId ?? null)
  const [cat, setCat] = useState(''), [toFinance, setToFinance] = useState(true)
  const [dues, setDues] = useState<DueRow[]>(() => (n.dues.length ? n.dues.map((d) => ({ amount: moneyInput(d.amount), due_date: d.due_date })) : [{ amount: moneyInput(n.total), due_date: n.payment_terms === 'À vista' ? n.issue_date : '' }]))
  const [charges, setCharges] = useState<ParsedCharge[]>(n.charges), [addCharge, setAddCharge] = useState(false)
  const set = (p: Partial<ParsedInvoice>) => setN((x) => ({ ...x, ...p }))

  const dup = useQuery({ queryKey: ['invoice-dup', orgId, n.access_key, nota.hash], enabled: !!(n.access_key || nota.hash), queryFn: async () => (await unwrap(supabase.from('invoices').select('id, number').eq('organization_id', orgId).or([n.access_key && `access_key.eq.${n.access_key}`, nota.hash && `file_hash.eq.${nota.hash}`].filter(Boolean).join(',')).limit(1)))[0] ?? null })
  const orders = useQuery({ queryKey: ['open-orders', orgId], enabled: can('purchases'), queryFn: () => unwrap(supabase.from('purchase_orders').select('id, number, total, payables_at, farm_id, season_id, contacts(name, document)').eq('organization_id', orgId).neq('status', 'cancelada').order('ordered_at', { ascending: false }).limit(200)) })
  // sugere o pedido do mesmo fornecedor (ou de mesmo valor, se houver só um)
  const suggested = useMemo(() => {
    if (direction !== 'entrada' || n.model === 'cte') return undefined
    const list = orders.data ?? [], same = list.filter((o) => n.issuer.document && digits(o.contacts?.document) === n.issuer.document), val = (same.length ? same : list).filter((o) => n.total && Math.abs(Number(o.total) - n.total) / n.total < 0.01)
    return val.length === 1 ? val[0] : same.length === 1 ? same[0] : undefined
  }, [orders.data, n.issuer.document, n.total, direction, n.model])
  const orderSel = orderPick ?? suggested?.id ?? ''
  const order = orders.data?.find((o) => o.id === orderSel)
  const slugId = (lk.categories.data ?? []).find((c) => c.slug === guessCategorySlug(n, direction))?.id ?? ''
  const category = cat || slugId
  const seasons = (lk.seasons.data ?? []).filter((s) => !link.farm_id || s.farm_id === link.farm_id)
  const linkedBills = !!order?.payables_at, finance = can('finance', 'create') && n.model !== 'mdfe' && !linkedBills, sum = round2(dues.reduce((s, d) => s + (parseNum(d.amount) ?? 0), 0))

  const save = useAppMutation(async () => {
    const list = dues.map((d) => ({ amount: parseNum(d.amount)!, due_date: d.due_date }))
    const idx = (c: ParsedCharge, i: number) => { const k = list.findIndex((d) => c.due_date === d.due_date && c.amount === d.amount); return k >= 0 ? k : Math.min(i, list.length - 1) }
    const contact_id = await contactFor(orgId, n, direction, own)
    return saveInvoice(orgId, { ...nota, result: n }, {
      ...payload(n, direction), contact_id, farm_id: link.farm_id || null, season_id: link.season_id || null, field_id: link.field_id || null, purchase_order_id: orderSel || null, notes: n.notes || null, category_id: category || null, payment_method: n.payment_method || null,
      create_payables: finance && toFinance, dues: finance && toFinance ? list : [],
      charges: direction === 'entrada' && (linkedBills || (finance && toFinance)) && can('finance', 'edit') ? charges.map((c, i) => ({ ...c, due_index: idx(c, i) })) : [],
    })
  }, { success: 'Nota salva', onSuccess: (id) => { INVAL.forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onClose(); nav(`/fiscal/${id}`) } })

  const submit = () => {
    const doc = direction === 'entrada' ? n.issuer.document : n.recipient.document
    const err = !n.number.trim() ? 'Informe o número da nota' : !n.issue_date ? 'Informe a data de emissão' : n.total === null ? 'Informe o valor total' : n.access_key && !validAccessKey(n.access_key) ? 'Chave de acesso inválida: confira os 44 números' : doc && !validDocument(doc) ? 'CPF ou CNPJ inválido'
      : finance && toFinance && dues.some((d) => !d.due_date || !parseNum(d.amount)) ? 'Informe o vencimento e o valor de cada parcela' : finance && toFinance && sum > (n.total ?? 0) + 0.05 ? 'As parcelas somam mais que a nota' : ''
    if (err) toast.error(err); else save.mutate(undefined)
  }
  const other = direction === 'entrada' ? 'issuer' : 'recipient'
  const party = direction === 'saida' && own.includes(n.recipient.document) ? 'issuer' : other
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="xl" title={n.source === 'manual' ? 'Digitar nota' : 'Conferir nota'} description={nota.file ? `${nota.file.name}${nota.usedOcr ? ' (lida de imagem)' : ''}` : undefined}
      footer={<>{onBack && <Button variant="ghost" className="mr-auto" onClick={onBack}>Trocar arquivo</Button>}<Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={save.isPending} disabled={!!dup.data}>Salvar nota</Button></>}>
      <div className="space-y-6">
        {dup.data ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">Esta nota já foi importada (nº {dup.data.number}). <button className="font-medium underline" onClick={() => { onClose(); nav(`/fiscal/${dup.data!.id}`) }}>Abrir a nota</button></p>
          : n.warnings.length > 0 && <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{n.warnings.map((w) => <li key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</li>)}</ul>}
        <div className="grid gap-4 sm:grid-cols-4">
          <FieldWrap label="Esta nota é de" htmlFor="iv-dir" hint={!guess.sure && !dirPick ? 'Confira: não reconheci seu CPF/CNPJ na nota' : undefined}><Select id="iv-dir" value={direction} onChange={(e) => setDir(e.target.value as 'entrada')}><option value="entrada">Compra</option><option value="saida">Venda</option></Select></FieldWrap>
          <FieldWrap label="Tipo" htmlFor="iv-model"><Select id="iv-model" value={n.model} disabled={n.source === 'xml'} onChange={(e) => set({ model: e.target.value as 'nfe' })}>{Object.entries(MODELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FieldWrap>
          <FieldWrap label="Número" htmlFor="iv-num" required><Input id="iv-num" value={n.number} maxLength={60} disabled={n.source === 'xml'} onChange={(e) => set({ number: e.target.value })} /></FieldWrap>
          <FieldWrap label="Série" htmlFor="iv-ser"><Input id="iv-ser" value={n.series} maxLength={10} disabled={n.source === 'xml'} onChange={(e) => set({ series: e.target.value })} /></FieldWrap>
          <FieldWrap label={party === 'issuer' ? (direction === 'entrada' ? 'Fornecedor' : 'Comprador') : 'Cliente'} htmlFor="iv-nm" className="sm:col-span-2"><Input id="iv-nm" value={n[party].name} maxLength={160} disabled={n.source === 'xml'} onChange={(e) => set({ [party]: { ...n[party], name: e.target.value } })} /></FieldWrap>
          <FieldWrap label="CPF ou CNPJ" htmlFor="iv-doc" className="sm:col-span-2"><Input id="iv-doc" inputMode="numeric" value={n.source === 'xml' ? formatDocument(n[party].document) : n[party].document} disabled={n.source === 'xml'} onChange={(e) => set({ [party]: { ...n[party], document: digits(e.target.value).slice(0, 14) } })} /></FieldWrap>
          <FieldWrap label="Emissão" htmlFor="iv-dt" required><Input id="iv-dt" type="date" value={n.issue_date} disabled={n.source === 'xml'} onChange={(e) => set({ issue_date: e.target.value })} /></FieldWrap>
          <FieldWrap label="Valor total" htmlFor="iv-tot" required><MoneyInput id="iv-tot" value={n.total} disabled={n.source === 'xml'} onChange={(v) => { set({ total: v }); if (dues.length === 1 && !nota.result.dues.length) setDues([{ ...dues[0], amount: moneyInput(v) }]) }} /></FieldWrap>
          <FieldWrap label="Chave de acesso" htmlFor="iv-key" className="sm:col-span-2"><Input id="iv-key" inputMode="numeric" value={n.access_key} disabled={n.source === 'xml'} onChange={(e) => set({ access_key: digits(e.target.value).slice(0, 44) })} /></FieldWrap>
        </div>

        {n.items.length > 0 && (
          <details className="rounded-lg border border-line" open={n.items.length <= 6}>
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{n.items.length} {n.items.length === 1 ? 'item' : 'itens'} na nota</summary>
            <ul className="max-h-64 divide-y divide-line overflow-y-auto border-t border-line text-sm">{n.items.map((i, k) => <li key={k} className="flex justify-between gap-3 px-4 py-2"><span>{i.description}<span className="block text-xs text-muted">{i.quantity !== null && `${formatNumber(i.quantity, 3)} ${i.unit}`}{i.unit_price !== null && ` × ${formatBRL(i.unit_price)}`}</span></span><span className="tabular">{formatBRL(i.total)}</span></li>)}</ul>
          </details>)}

        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Onde entra na fazenda</legend>
          {direction === 'entrada' && n.model !== 'mdfe' && can('purchases') && <FieldWrap label="Pedido de compra" htmlFor="iv-po" className="sm:col-span-3" hint={linkedBills ? 'As parcelas já foram criadas no pedido. A nota será ligada a elas, sem duplicar.' : !orderPick && suggested ? 'Sugerido pelo fornecedor e valor. Confira.' : undefined}>
            <Select id="iv-po" value={orderSel} onChange={(e) => setOrder(e.target.value)}><option value="">Compra sem pedido</option>{(orders.data ?? []).map((o) => <option key={o.id} value={o.id}>Pedido nº {o.number}: {o.contacts?.name}, {formatBRL(o.total)}</option>)}</Select></FieldWrap>}
          <FieldWrap label="Fazenda" htmlFor="iv-farm"><Select id="iv-farm" value={link.farm_id || order?.farm_id || ''} onChange={(e) => setLink({ farm_id: e.target.value, season_id: '', field_id: '' })}><option value="">Geral</option>{farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></FieldWrap>
          <FieldWrap label="Safra" htmlFor="iv-season"><Select id="iv-season" value={link.season_id || order?.season_id || ''} onChange={(e) => { const s = seasons.find((x) => x.id === e.target.value); setLink({ ...link, season_id: e.target.value, ...(s ? { farm_id: s.farm_id } : {}) }) }}><option value="">Não se aplica</option>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></FieldWrap>
          {n.model !== 'mdfe' && <FieldWrap label="Categoria" htmlFor="iv-cat"><Select id="iv-cat" value={category} onChange={(e) => setCat(e.target.value)}>{(lk.categories.data ?? []).filter((c) => c.kind === (direction === 'entrada' ? 'despesa' : 'receita')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></FieldWrap>}
        </fieldset>

        {finance && (
          <fieldset className="space-y-3">
            <Checkbox label={direction === 'entrada' ? 'Criar conta a pagar' : 'Criar conta a receber'} checked={toFinance} onChange={(e) => setToFinance(e.target.checked)} />
            {toFinance && <>
              {!nota.result.dues.length && n.source !== 'manual' && <p className="text-sm text-muted">A nota não traz os vencimentos. Informe abaixo.</p>}
              {dues.map((d, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                  <Input type="date" aria-label={`Vencimento ${i + 1}`} value={d.due_date} onChange={(e) => setDues(dues.map((x, k) => (k === i ? { ...x, due_date: e.target.value } : x)))} />
                  <Input inputMode="decimal" aria-label={`Valor ${i + 1}`} value={d.amount} onChange={(e) => setDues(dues.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} />
                  <Button variant="ghost" size="icon" aria-label={`Remover parcela ${i + 1}`} disabled={dues.length === 1} onClick={() => setDues(dues.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>
                </div>))}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><Button size="sm" variant="outline" onClick={() => setDues([...dues, { amount: '', due_date: '' }])}><Plus className="h-4 w-4" />Parcela</Button>
                <span className="tabular">Soma {formatBRL(sum)}{n.total !== null && Math.abs(sum - n.total) > 0.01 && <span className="ml-2 text-amber-800">nota: {formatBRL(n.total)}</span>}</span></div>
            </>}
          </fieldset>)}

        {direction === 'entrada' && (linkedBills || (finance && toFinance)) && can('finance', 'edit') && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-semibold">Boleto ou Pix</legend>
            {!charges.length && !addCharge && <p className="text-sm text-muted">Nenhum código de pagamento encontrado na nota. Você pode informar agora ou depois.</p>}
            {charges.map((c, i) => <div key={i} className="flex items-start justify-between gap-3 rounded-lg border border-line p-3"><ChargeSummary c={c} /><Button size="icon" variant="ghost" aria-label="Remover cobrança" onClick={() => setCharges(charges.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}
            {addCharge ? <ChargeInput onFound={(c) => { setAddCharge(false); setCharges((x) => (x.some((y) => (y.digitable_line ?? y.pix_payload) === (c.digitable_line ?? c.pix_payload)) ? x : [...x, c])) }} /> : <Button size="sm" variant="outline" onClick={() => setAddCharge(true)}><Plus className="h-4 w-4" />Informar boleto ou Pix</Button>}
          </fieldset>)}
      </div>
    </Dialog>
  )
}
function MoneyInput({ value, onChange, ...p }: { id: string; value: number | null; disabled?: boolean; onChange: (v: number | null) => void }) {
  const [t, setT] = useState(moneyInput(value))
  return <Input {...p} inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); onChange(parseNum(e.target.value)) }} />
}

function Batch({ notas, events, bad, own, onClose }: { notas: Nota[]; events: (ReadFile & { result: ParsedEvent })[]; bad: ReadFile[]; own: string[]; onClose: () => void }) {
  const { orgId, farmId, farms, can } = useCurrentOrg()
  const lk = useLookups(), qc = useQueryClient()
  const [farm, setFarm] = useState(farmId ?? (farms.length === 1 ? farms[0].id : '')), [bills, setBills] = useState(can('finance', 'create'))
  const [res, setRes] = useState<Record<string, { ok: boolean; msg: string }>>({}), [running, setRunning] = useState(false), [done, setDone] = useState(false)
  const ready = (n: Nota) => n.result.source === 'xml'
  const run = async () => {
    setRunning(true)
    for (const n of notas) {
      let r = { ok: false, msg: 'PDF precisa de conferência: importe sozinho' }
      if (ready(n)) {
        const g = guessDirection(n.result, own), dues = bills && n.result.model !== 'mdfe' ? n.result.dues : []
        try {
          const contact_id = await contactFor(orgId, n.result, g.direction, own)
          await saveInvoice(orgId, n, { ...payload(n.result, g.direction), contact_id, farm_id: farm || null, notes: n.result.notes || null, category_id: (lk.categories.data ?? []).find((c) => c.slug === guessCategorySlug(n.result, g.direction))?.id ?? null, payment_method: n.result.payment_method || null, create_payables: dues.length > 0, dues, charges: [] })
          r = { ok: true, msg: bills && !dues.length && n.result.model !== 'mdfe' ? 'Importada, sem vencimentos na nota' : 'Importada' }
        } catch (e) { r = { ok: false, msg: toUserMessage(e) } }
      }
      setRes((x) => ({ ...x, [n.hash]: r }))
    }
    for (const e of events) {
      let r: { ok: boolean; msg: string }
      try {
        if (e.result.type !== 'cancelamento') throw new Error('Evento informativo: nada a alterar')
        const inv = (await unwrap(supabase.from('invoices').select('id').eq('organization_id', orgId).eq('access_key', e.result.access_key).limit(1)))[0]
        if (!inv) throw new Error('A nota cancelada não está cadastrada')
        const { error } = await supabase.rpc('invoice_set_status', { p_id: inv.id, p_status: 'cancelada', p_message: e.result.message || 'Cancelamento informado pelo emitente', p_protocol: e.result.protocol || undefined })
        if (error) throw error
        r = { ok: true, msg: 'Nota marcada como cancelada' }
      } catch (x) { r = { ok: false, msg: toUserMessage(x) } }
      setRes((x) => ({ ...x, [e.hash]: r }))
    }
    INVAL.forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    setRunning(false); setDone(true)
  }
  const ok = Object.values(res).filter((r) => r.ok).length
  return (
    <Dialog open onOpenChange={(o) => !o && !running && onClose()} size="lg" title={`${notas.length + events.length} documentos encontrados`} description={done ? `${ok} importados, ${notas.length + events.length - ok} não importados` : 'Notas repetidas são ignoradas automaticamente.'}
      footer={done ? <Button onClick={onClose}>Concluir</Button> : <><Button variant="outline" disabled={running} onClick={onClose}>Cancelar</Button><Button loading={running} onClick={() => void run()}>Importar {notas.filter(ready).length + events.length}</Button></>}>
      {!done && <div className="mb-4 grid items-end gap-4 sm:grid-cols-2">
        <FieldWrap label="Fazenda" htmlFor="bt-farm"><Select id="bt-farm" value={farm} disabled={running} onChange={(e) => setFarm(e.target.value)}><option value="">Geral</option>{farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></FieldWrap>
        {can('finance', 'create') && <div className="pb-2.5"><Checkbox label="Criar contas a pagar e a receber com os vencimentos" checked={bills} disabled={running} onChange={(e) => setBills(e.target.checked)} /></div>}
      </div>}
      <ul className="divide-y divide-line rounded-lg border border-line text-sm">
        {notas.map((n) => { const g = guessDirection(n.result, own), r = res[n.hash]; return (
          <li key={n.hash} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"><span><span className="font-medium">{MODELS[n.result.model]} {n.result.number || n.file.name}</span> · {(g.direction === 'entrada' ? n.result.issuer : n.result.recipient).name || 'sem nome'}<span className="block text-xs text-muted">{formatDate(n.result.issue_date)} · {formatBRL(n.result.total)} · {g.direction === 'entrada' ? 'compra' : 'venda'}{!g.sure && ' (confira)'}{n.pdf && ' · com PDF'}</span></span>
            {r ? <span className={cn('text-xs', r.ok ? 'text-ok' : 'text-danger')}>{r.msg}</span> : !ready(n) && <Badge tone="yellow">Importe sozinho</Badge>}</li>) })}
        {events.map((e) => <li key={e.hash} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"><span><span className="font-medium">{e.result.type === 'cancelamento' ? 'Cancelamento' : 'Evento'}</span><span className="block break-all text-xs text-muted">{e.result.access_key}</span></span>{res[e.hash] && <span className={cn('text-xs', res[e.hash].ok ? 'text-ok' : 'text-danger')}>{res[e.hash].msg}</span>}</li>)}
        {bad.map((b) => <li key={b.hash} className="px-4 py-2.5"><span className="font-medium">{b.file.name}</span><span className="block text-xs text-danger">{b.error}</span></li>)}
      </ul>
    </Dialog>
  )
}
