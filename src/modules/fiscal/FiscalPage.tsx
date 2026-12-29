import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CircleAlert, FileDown, FileText, FileUp, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { fetchAll, unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader, StatCard } from '@/components/ui/layout'
import { Badge, Button, Card, CardHeader, FieldWrap, Input, Select, Tabs } from '@/components/ui/primitives'
import { Dropdown } from '@/components/ui/overlay'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { DemoBadge, EmptyState, LoadingRows } from '@/components/feedback/states'
import { ResourceFormDialog } from '@/components/forms/ResourceForm'
import { digits, formatDocument, validDocument } from '@/lib/fiscal/codes'
import { formatBRL, formatDate, toISODate } from '@/lib/format'
import { exportCSV, exportPDF, exportXLSX } from '@/utils/export'
import { toUserMessage } from '@/lib/errors'
import type { Tables } from '@/types/database'
import { DIRECTIONS, inRuralBook, INVOICE_STATUS, MODELS, ruralBook, ruralDocType, RURAL_DOC_TYPES, TAX_LABEL, type RuralTx } from './config'
import { ImportDialog } from './ImportDialog'

type Tab = 'notas' | 'livro' | 'tributos' | 'emissao'
type Inv = Tables<'invoices'>

export function FiscalPage() {
  const { can } = useCurrentOrg()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('aba') ?? 'notas') as Tab
  const [imp, setImp] = useState<'arquivo' | 'manual' | null>(params.get('importar') ? 'arquivo' : null)
  const [order] = useState(params.get('pedido') ?? undefined)
  const close = () => { setImp(null); if (params.get('importar')) { params.delete('importar'); params.delete('pedido'); setParams(params, { replace: true }) } }
  return (
    <>
      <PageHeader title="Fiscal" actions={can('fiscal', 'create') && <><Button variant="outline" onClick={() => setImp('manual')}><Plus className="h-4 w-4" />Digitar nota</Button><Button onClick={() => setImp('arquivo')}><FileUp className="h-4 w-4" />Importar notas</Button></>} />
      <Tabs value={tab} onChange={(t: Tab) => setParams(t === 'notas' ? {} : { aba: t }, { replace: true })} className="mb-4" items={[{ value: 'notas', label: 'Notas' }, ...(can('finance') ? [{ value: 'livro' as const, label: 'Livro Caixa' }] : []), { value: 'tributos', label: 'Tributos' }, { value: 'emissao', label: 'Emissão de notas' }]} />
      {tab === 'notas' && <Invoices onImport={() => setImp('arquivo')} />}
      {tab === 'livro' && can('finance') && <RuralBook />}
      {tab === 'tributos' && <Taxes />}
      {tab === 'emissao' && <Emission />}
      {imp && <ImportDialog manual={imp === 'manual'} orderId={order} onClose={close} />}
    </>
  )
}

const year = new Date().getFullYear()
function useInvoices(from: string, to: string) {
  const { orgId, farmId } = useCurrentOrg()
  return useQuery({ queryKey: ['invoices', orgId, farmId, from, to], enabled: !!from && !!to, queryFn: () => fetchAll<Inv>((a, b) => {
    let q = supabase.from('invoices').select('*').eq('organization_id', orgId).gte('issue_date', from).lte('issue_date', to).order('issue_date', { ascending: false }).order('id')
    if (farmId) q = q.or(`farm_id.eq.${farmId},farm_id.is.null`)
    return q.range(a, b)
  }) })
}
function Period({ from, to, onChange }: { from: string; to: string; onChange: (p: { from: string; to: string }) => void }) {
  return <><FieldWrap label="Emissão de" htmlFor="fp-from"><Input id="fp-from" type="date" value={from} onChange={(e) => onChange({ from: e.target.value, to })} /></FieldWrap><FieldWrap label="até" htmlFor="fp-to"><Input id="fp-to" type="date" value={to} onChange={(e) => onChange({ from, to: e.target.value })} /></FieldWrap></>
}

function Invoices({ onImport }: { onImport: () => void }) {
  const { farms, can } = useCurrentOrg()
  const nav = useNavigate()
  const [p, setP] = useState({ from: `${year}-01-01`, to: `${year}-12-31` }), [dir, setDir] = useState(''), [model, setModel] = useState(''), [status, setStatus] = useState('')
  const q = useInvoices(p.from, p.to)
  const [zipping, setZipping] = useState(false)
  const farmName = useMemo(() => new Map(farms.map((f) => [f.id, f.name])), [farms])
  const rows = (q.data ?? []).filter((r) => (!dir || r.direction === dir) && (!model || r.model === model) && (!status || r.status === status))
  const other = (r: Inv) => (r.direction === 'entrada' ? r.issuer_name : r.recipient_name) ?? r.issuer_name
  const cols: Column<Inv>[] = [
    { key: 'd', header: 'Emissão', sortable: true, value: (r) => r.issue_date, cell: (r) => formatDate(r.issue_date) },
    { key: 'n', header: 'Nota', primary: true, sortable: true, value: (r) => `${r.number} ${r.access_key ?? ''}`, cell: (r) => <span className="flex items-center gap-2 font-medium">{MODELS[r.model]} {r.number}<DemoBadge show={r.is_demo} /></span> },
    { key: 'w', header: 'Fornecedor ou cliente', sortable: true, value: (r) => `${other(r) ?? ''} ${r.issuer_document ?? ''}`, cell: (r) => other(r) ?? '—' },
    { key: 't', header: 'Compra ou venda', value: (r) => DIRECTIONS[r.direction], cell: (r) => DIRECTIONS[r.direction] },
    { key: 'f', header: 'Fazenda', hidden: true, sortable: true, value: (r) => farmName.get(r.farm_id ?? ''), cell: (r) => farmName.get(r.farm_id ?? '') ?? 'Geral' },
    { key: 'v', header: 'Valor', align: 'right', sortable: true, value: (r) => Number(r.total), cell: (r) => formatBRL(r.total) },
    { key: 's', header: 'Situação', value: (r) => INVOICE_STATUS[r.status].label, cell: (r) => <Badge tone={INVOICE_STATUS[r.status].tone}>{INVOICE_STATUS[r.status].label}</Badge> },
  ]
  const accountant = async () => {
    setZipping(true)
    try {
      const { default: JSZip } = await import('jszip'), XLSX = await import('xlsx')
      const zip = new JSZip(), ids = rows.flatMap((r) => [r.xml_document_id, r.document_id]).filter((x): x is string => !!x)
      const docs = (await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => unwrap(supabase.from('documents').select('id, storage_path').in('id', ids.slice(i * 100, i * 100 + 100)))))).flat()
      const path = new Map(docs.map((d) => [d.id, d.storage_path]))
      let missing = 0
      const jobs = rows.flatMap((r) => [r.xml_document_id, r.document_id].filter(Boolean).map((id) => ({ r, id: id! })))
      for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(async ({ r, id }) => {
        const sp = path.get(id); const f = sp ? await supabase.storage.from('documents').download(sp) : null
        if (f?.data) zip.file(`${r.direction === 'entrada' ? 'compras' : 'vendas'}/${r.issue_date}_${r.model}_${r.number.replace(/\W/g, '')}_${id.slice(0, 4)}.${sp!.split('.').pop()}`, f.data); else missing++
      }))
      const sheet = XLSX.utils.json_to_sheet(rows.map((r) => ({ Emissão: formatDate(r.issue_date), Tipo: DIRECTIONS[r.direction], Modelo: MODELS[r.model], Número: r.number, Série: r.series, Chave: r.access_key, Emitente: r.issuer_name, 'CNPJ/CPF emitente': formatDocument(r.issuer_document), Destinatário: r.recipient_name, 'CNPJ/CPF destinatário': formatDocument(r.recipient_document), Fazenda: farmName.get(r.farm_id ?? '') ?? 'Geral', Situação: INVOICE_STATUS[r.status].label, Total: Number(r.total),
        ...Object.fromEntries(['icms', 'icms_st', 'ipi', 'pis', 'cofins', 'iss', 'ibs', 'cbs'].map((k) => [TAX_LABEL[k], Number((r.taxes as Record<string, number>)[k] ?? 0)])) })))
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, sheet, 'Notas'); zip.file('notas.xlsx', XLSX.write(wb, { bookType: 'xlsx', type: 'array' }))
      const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' })), a = document.createElement('a')
      a.href = url; a.download = `notas-${p.from}-a-${p.to}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
      if (missing) toast.warning(`${missing} arquivo(s) não puderam ser incluídos`)
    } catch (e) { toast.error(toUserMessage(e)) } finally { setZipping(false) }
  }
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <Period {...p} onChange={setP} />
        <FieldWrap label="Tipo" htmlFor="fl-dir"><Select id="fl-dir" value={dir} onChange={(e) => setDir(e.target.value)}><option value="">Compras e vendas</option><option value="entrada">Compras</option><option value="saida">Vendas</option></Select></FieldWrap>
        <FieldWrap label="Documento" htmlFor="fl-mod"><Select id="fl-mod" value={model} onChange={(e) => setModel(e.target.value)}><option value="">Todos</option>{Object.entries(MODELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FieldWrap>
        <FieldWrap label="Situação" htmlFor="fl-st"><Select id="fl-st" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas</option>{Object.entries(INVOICE_STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}</Select></FieldWrap>
      </div>
      <DataTable rows={rows} columns={cols} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => nav(`/fiscal/${r.id}`)} exportName="Notas fiscais" searchPlaceholder="Buscar por número, chave ou nome"
        toolbar={can('fiscal', 'export') && rows.length > 0 ? <Button variant="outline" size="sm" loading={zipping} onClick={() => void accountant()}><FileDown className="h-4 w-4" />Pacote para o contador</Button> : undefined}
        empty={<EmptyState icon={<FileText className="h-6 w-6" />} title="Nenhuma nota no período" description="Importe o XML ou PDF. O sistema preenche fornecedor, produtos, impostos e vencimentos." action={can('fiscal', 'create') && <Button onClick={onImport}>Importar notas</Button>} />} />
    </>
  )
}

function RuralBook() {
  const { orgId, farmId, farms, can } = useCurrentOrg()
  const [y, setY] = useState(year), [farm, setFarm] = useState(farmId ?? ''), [all, setAll] = useState(false)
  const contacts = useQuery({ queryKey: ['contact-docs', orgId], queryFn: () => fetchAll<{ id: string; name: string; document: string | null }>((a, b) => supabase.from('contacts').select('id, name, document').eq('organization_id', orgId).order('id').range(a, b)) })
  const q = useQuery({ queryKey: ['transactions', 'rural-book', orgId, farm, y], queryFn: () => fetchAll<RuralTx>((a, b) => {
    let qb = supabase.from('transactions_v').select('id, kind, description, amount, paid_date, farm_id, contact_id, document_number, category_name, category_slug, rural_book, rural_doc_type, invoice_id').eq('organization_id', orgId).eq('status', 'pago').is('archived_at', null).gte('paid_date', `${y}-01-01`).lte('paid_date', `${y}-12-31`).order('paid_date').order('id')
    if (farm) qb = qb.eq('farm_id', farm)
    return qb.range(a, b)
  }) })
  const book = useMemo(() => ruralBook(q.data ?? []), [q.data])
  const out = (q.data ?? []).filter((t) => !inRuralBook(t))
  const who = useMemo(() => new Map((contacts.data ?? []).map((c) => [c.id, c])), [contacts.data])
  const farmOf = useMemo(() => new Map(farms.map((f) => [f.id, f.name])), [farms])
  const edit = useAppMutation(async (v: { id: string; rural_book?: string | null; rural_doc_type?: number }) => { const { id, ...r } = v; await unwrap(supabase.from('transactions').update(r as never).eq('id', id).select('id').single()) }, { invalidate: [['transactions']] })
  const noDoc = book.rows.filter((r) => !r.contact_id || !who.get(r.contact_id)?.document).length, noNumber = book.rows.filter((r) => !r.document_number).length
  const canEdit = can('finance', 'edit')
  const rows = () => book.rows.map((r) => { const c = who.get(r.contact_id ?? ''); return { Data: formatDate(r.paid_date), Imóvel: farmOf.get(r.farm_id ?? '') ?? 'Não informado', 'Tipo de documento': `${ruralDocType(r)} ${RURAL_DOC_TYPES[ruralDocType(r)]}`, 'Nº documento': r.document_number ?? '', 'CPF/CNPJ': c?.document ? formatDocument(c.document) : '', Participante: c?.name ?? '', Histórico: r.description, 'Tipo de lançamento': r.kind === 'receita' ? '1 Receita' : '2 Despesa', Entrada: r.income || null, Saída: r.expense || null, Saldo: r.balance } })
  const name = `Livro Caixa Produtor Rural ${y}${farm ? ` ${farmOf.get(farm)}` : ''}`
  const cols: Column<(typeof book.rows)[number]>[] = [
    { key: 'd', header: 'Pago em', sortable: true, value: (r) => r.paid_date, cell: (r) => formatDate(r.paid_date) },
    { key: 'h', header: 'Histórico', primary: true, value: (r) => `${r.description} ${who.get(r.contact_id ?? '')?.name ?? ''}`, cell: (r) => <span><span className="font-medium">{r.description}</span><span className="block text-xs text-muted">{who.get(r.contact_id ?? '')?.name ?? 'Sem fornecedor ou cliente'} · {r.category_name}</span></span> },
    { key: 'dt', header: 'Documento', value: (r) => RURAL_DOC_TYPES[ruralDocType(r)], cell: (r) => canEdit ? <Select aria-label={`Tipo de documento de ${r.description}`} className="h-9 min-w-32 text-xs" value={ruralDocType(r)} onChange={(e) => edit.mutate({ id: r.id, rural_doc_type: Number(e.target.value) })}>{Object.entries(RURAL_DOC_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select> : RURAL_DOC_TYPES[ruralDocType(r)] },
    { key: 'i', header: 'Entrada', align: 'right', value: (r) => r.income, cell: (r) => (r.income ? <span className="text-ok">{formatBRL(r.income)}</span> : '') },
    { key: 'e', header: 'Saída', align: 'right', value: (r) => r.expense, cell: (r) => (r.expense ? formatBRL(r.expense) : '') },
    { key: 'b', header: 'Saldo', align: 'right', value: (r) => r.balance, cell: (r) => <span className="font-medium">{formatBRL(r.balance)}</span> },
    { key: 'a', header: '', align: 'right', cell: (r) => canEdit && <Button size="sm" variant="ghost" onClick={() => edit.mutate({ id: r.id, rural_book: 'excluir' })}>Tirar do livro</Button> },
  ]
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <FieldWrap label="Ano" htmlFor="rb-y"><Select id="rb-y" value={y} onChange={(e) => setY(Number(e.target.value))}>{[0, 1, 2, 3, 4, 5].map((i) => <option key={i} value={year - i}>{year - i}</option>)}</Select></FieldWrap>
          <FieldWrap label="Imóvel rural" htmlFor="rb-f"><Select id="rb-f" value={farm} onChange={(e) => setFarm(e.target.value)}><option value="">Todos</option>{farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></FieldWrap>
        </div>
        {can('fiscal', 'export') && <Dropdown align="end" trigger={<Button variant="outline" disabled={!book.rows.length}><FileDown className="h-4 w-4" />Exportar</Button>} items={[{ label: 'Excel', onSelect: () => void exportXLSX(name, rows()) }, { label: 'CSV', onSelect: () => exportCSV(name, rows()) }, { label: 'PDF', onSelect: () => void exportPDF(name, rows().map((r) => ({ ...r, Entrada: r.Entrada ? formatBRL(r.Entrada) : '', Saída: r.Saída ? formatBRL(r.Saída) : '', Saldo: formatBRL(r.Saldo) }))) }]} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Receitas recebidas" value={formatBRL(book.income)} tone="good" /><StatCard label="Despesas pagas" value={formatBRL(book.expense)} /><StatCard label="Resultado" value={formatBRL(book.result)} tone={book.result >= 0 ? 'good' : 'bad'} /></div>
      {(noDoc > 0 || noNumber > 0) && <p className="flex gap-2 text-sm text-amber-900"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{[noDoc && `${noDoc} lançamento(s) sem CPF/CNPJ do fornecedor ou cliente`, noNumber && `${noNumber} sem número de documento`].filter(Boolean).join(' e ')}. O contador vai precisar desses dados.</p>}
      <DataTable rows={book.rows} columns={cols} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} empty={<EmptyState title={`Nenhum pagamento ou recebimento em ${y}`} description="O livro usa a data em que o dinheiro entrou ou saiu. Registre os pagamentos no Financeiro." />} />
      {out.length > 0 && <Card><CardHeader title={`${out.length} lançamento(s) fora do livro`} description="Financiamentos e arrendamento recebido não são receita da atividade rural e ficam de fora automaticamente." actions={<Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? 'Esconder' : 'Ver'}</Button>} />
        {all && <ul className="divide-y divide-line text-sm">{out.map((t) => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-5"><span>{formatDate(t.paid_date)} · {t.description}</span><span className="flex items-center gap-2 tabular">{formatBRL(t.amount)}{canEdit && <Button size="sm" variant="ghost" onClick={() => edit.mutate({ id: t.id, rural_book: 'incluir' })}>Incluir no livro</Button>}</span></li>)}</ul>}</Card>}
      <p className="text-xs text-muted">O arquivo oficial do LCDPR (formato .txt da Receita Federal) ainda não é gerado aqui. Entregue esta exportação ao contador, que confere a classificação.</p>
    </div>
  )
}

function Taxes() {
  const [p, setP] = useState({ from: `${year}-01-01`, to: toISODate() })
  const q = useInvoices(p.from, p.to)
  const KEYS = ['icms', 'ipi', 'pis', 'cofins', 'iss', 'ibs', 'cbs']
  const act = (q.data ?? []).filter((r) => r.status === 'ativa' && r.model !== 'mdfe')
  const months = [...new Set(act.map((r) => r.issue_date.slice(0, 7)))].sort().reverse()
  const sum = (rows: Inv[], k: string) => rows.reduce((s, r) => s + Number((r.taxes as Record<string, number>)[k] ?? 0), 0)
  const table = (dir: string) => { const rows = act.filter((r) => r.direction === dir); return (
    <Card key={dir}><CardHeader title={dir === 'entrada' ? 'Destacados nas compras' : 'Destacados nas vendas'} description={`${rows.length} nota(s) no período`} />
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-line text-xs text-muted"><th className="px-4 py-2 text-left font-medium">Mês</th>{KEYS.map((k) => <th key={k} className="px-4 py-2 text-right font-medium">{TAX_LABEL[k]}</th>)}</tr></thead>
        <tbody className="divide-y divide-line tabular">{months.map((m) => <tr key={m}><td className="px-4 py-2">{m.slice(5)}/{m.slice(0, 4)}</td>{KEYS.map((k) => <td key={k} className="px-4 py-2 text-right">{formatBRL(sum(rows.filter((r) => r.issue_date.startsWith(m)), k))}</td>)}</tr>)}
          <tr className="font-semibold"><td className="px-4 py-2">Total</td>{KEYS.map((k) => <td key={k} className="px-4 py-2 text-right">{formatBRL(sum(rows, k))}</td>)}</tr></tbody></table></div></Card>) }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3"><Period {...p} onChange={setP} /></div>
      <p className="flex gap-2 text-sm"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />Estes são os valores escritos nas notas, para conferência. Não significam crédito garantido: o direito a crédito de IBS, CBS ou outros tributos depende do seu regime e precisa ser confirmado pelo contador.</p>
      {q.isLoading ? <LoadingRows /> : act.length ? ['entrada', 'saida'].map(table) : <EmptyState title="Nenhuma nota no período" />}
    </div>
  )
}

const REGIME: Record<string, string> = { produtor_rural: 'Produtor rural', simples: 'Simples Nacional', presumido: 'Lucro presumido', real: 'Lucro real' }
function Emission() {
  const { orgId, farms, can } = useCurrentOrg()
  const [edit, setEdit] = useState<Partial<Tables<'fiscal_emitters'>> | null>(null)
  const q = useQuery({ queryKey: ['fiscal-emitters', orgId], queryFn: () => unwrap(supabase.from('fiscal_emitters').select('*').eq('organization_id', orgId).is('archived_at', null).order('legal_name')) })
  const save = useAppMutation(async (v: Record<string, unknown>) => {
    const row = { ...v, document: digits(v.document as string), uf: String(v.uf).toUpperCase() }
    await unwrap(edit?.id ? supabase.from('fiscal_emitters').update(row as never).eq('id', edit.id).select('id').single() : supabase.from('fiscal_emitters').insert({ ...row, organization_id: orgId } as never).select('id').single())
  }, { invalidate: [['fiscal-emitters'], ['own-documents']] })
  const steps = [
    { t: 'Dados de quem emite', ok: !!q.data?.length, d: 'CPF ou CNPJ, inscrição estadual e série.' },
    { t: 'Certificado digital A1', ok: false, d: 'Comprado em uma certificadora, no nome de quem emite. Precisa de um serviço seguro para guardar a chave, que ainda não foi contratado.' },
    { t: 'Autorização na SEFAZ do estado', ok: false, d: 'O contador ou o produtor pede o credenciamento para emitir NF-e.' },
    { t: 'Testes em homologação', ok: false, d: 'Notas de teste, sem valor fiscal, até a SEFAZ aceitar. Só depois a emissão real pode ser ligada.' },
  ]
  return (
    <div className="space-y-5">
      <Card className="border-amber-300 p-4 sm:p-5"><p className="font-semibold">A emissão de notas está desligada</p><p className="mt-1 text-sm">O AgroCentral guarda e organiza as notas, mas ainda não transmite nada à SEFAZ. Para emitir, falta concluir as etapas abaixo.</p>
        <ol className="mt-4 space-y-3">{steps.map((s, i) => <li key={s.t} className="flex gap-3 text-sm"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.ok ? 'bg-brand-600 text-white' : 'bg-black/10'}`}>{s.ok ? '✓' : i + 1}</span><span><span className="font-medium">{s.t}</span><span className="block text-muted">{s.d}</span></span></li>)}</ol></Card>
      <Card><CardHeader title="Quem emite" description="Também usamos este CPF/CNPJ para saber se uma nota importada é de compra ou de venda." actions={can('fiscal', 'create') && <Button size="sm" onClick={() => setEdit({})}><Plus className="h-4 w-4" />Cadastrar</Button>} />
        {q.isLoading ? <LoadingRows /> : q.data?.length ? <ul className="divide-y divide-line">{q.data.map((e) => <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm sm:px-5"><span><span className="font-medium">{e.legal_name}</span><span className="block text-xs text-muted">{formatDocument(e.document)} · {e.uf} · {REGIME[e.tax_regime]}{e.state_registration && ` · IE ${e.state_registration}`} · {farms.find((f) => f.id === e.farm_id)?.name ?? 'Todas as fazendas'}</span></span><span className="flex items-center gap-2"><Badge tone="yellow">Sem certificado</Badge>{can('fiscal', 'edit') && <Button size="sm" variant="ghost" onClick={() => setEdit(e)}>Editar</Button>}</span></li>)}</ul> : <EmptyState title="Nenhum cadastro" description="Cadastre o CPF ou CNPJ do produtor." />}</Card>
      <ResourceFormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? 'Editar emitente' : 'Quem emite as notas'} initial={edit} defaults={{ tax_regime: 'produtor_rural', series: '1' }} onSubmit={(v) => save.mutateAsync(v)} refine={(v) => (validDocument(String(v.document ?? '')) ? null : 'CPF ou CNPJ inválido')} fields={[
        { name: 'legal_name', label: 'Nome ou razão social', type: 'text', required: true, maxLength: 200, span: 2 }, { name: 'document', label: 'CPF ou CNPJ', type: 'text', required: true, maxLength: 18, span: 1 },
        { name: 'state_registration', label: 'Inscrição estadual', type: 'text', maxLength: 30, span: 1 }, { name: 'caepf', label: 'CAEPF', type: 'text', maxLength: 20, span: 1, hint: 'Cadastro da pessoa física, se tiver' }, { name: 'uf', label: 'Estado', type: 'select', required: true, span: 1, options: ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'].map((u) => ({ value: u, label: u })) },
        { name: 'tax_regime', label: 'Regime', type: 'select', required: true, span: 1, options: Object.entries(REGIME).map(([value, label]) => ({ value, label })) }, { name: 'series', label: 'Série', type: 'text', required: true, maxLength: 3, span: 1 }, { name: 'farm_id', label: 'Fazenda', type: 'select', span: 1, emptyOption: 'Todas', options: farms.map((f) => ({ value: f.id, label: f.name })) },
        { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 1000, span: 3 }]} />
    </div>
  )
}
