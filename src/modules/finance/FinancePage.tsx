import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FileUp, MoreVertical, Plus, QrCode, Receipt, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { fetchAll, unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader } from '@/components/ui/layout'
import { FilterPanel } from '@/components/ui/FilterPanel'
import { Badge, Button, FieldWrap, Input, Select, Tabs } from '@/components/ui/primitives'
import { Dropdown, useConfirm } from '@/components/ui/overlay'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { DemoBadge, EmptyState } from '@/components/feedback/states'
import { ResourceFormDialog, type FieldDef } from '@/components/forms/ResourceForm'
import { useLookups, toOptions } from '@/hooks/useLookups'
import { addDays, formatBRL, formatDate, toISODate } from '@/lib/format'
import { CashflowView, LoansView } from './CashflowView'
import { splitInstallments } from '@/lib/finance'
import { cn } from '@/lib/cn'
import { toUserMessage } from '@/lib/errors'
import { ContactsTable } from './ContactsTable'
import { AccountsPanel } from './AccountsPanel'
import { ApproveView, PAY_STATUS } from './ApproveView'
import { BillDialog } from './BillDialog'
import { FIN_KEYS, PAY_METHODS, useCanApprove } from './banking'
import { ReconcileView } from './ReconcileView'
import { SettleDialog } from './SettleDialog'
import { SummaryView } from './SummaryView'

const SITUATION = {
  pago: { label: 'Pago', tone: 'green' }, cancelado: { label: 'Cancelado', tone: 'neutral' }, vencido: { label: 'Vencido', tone: 'red' },
  vence_em_breve: { label: 'Vence em breve', tone: 'yellow' }, em_aberto: { label: 'Em aberto', tone: 'blue' },
} as const
const TABS = ['resumo', 'aprovar', 'pagar', 'receber', 'lancamentos', 'conciliacao', 'fluxo', 'financiamentos', 'cadastros'] as const
type Tab = (typeof TABS)[number]

export interface Tx {
  id: string; kind: string; description: string; amount: number; due_date: string; paid_date: string | null; issue_date: string; status: string; situation: keyof typeof SITUATION
  category_name: string; category_id: string; farm_id: string | null; season_id: string | null; field_id: string | null; contact_id: string | null; account_id: string | null
  cost_center_id: string | null; crop_id: string | null; budget_line_id: string | null; equipment_id?: string | null; payment_method: string | null; document_number: string | null; installment_number: number | null; installment_count: number | null
  notes: string | null; is_demo: boolean; quantity: number | null; quantity_unit: string | null
  invoice_id: string | null; payment_id: string | null; payment_status: string | null
}

export function FinancePage() {
  const { orgId, farmId, farms, can } = useCurrentOrg()
  const lk = useLookups()
  const [params, setParams] = useSearchParams()
  const aba = params.get('aba') as Tab, tab: Tab = TABS.includes(aba) ? aba : params.get('q') ? 'lancamentos' : 'resumo'
  const setTab = (t: Tab, extra?: Record<string, string>) => setParams(t === 'resumo' ? {} : { aba: t, ...extra }, { replace: true })
  const [settle, setSettle] = useState<Tx | null>(null), [bill, setBill] = useState(false)
  const navigate = useNavigate(), canApprove = useCanApprove().data === true
  const [edit, setEdit] = useState<Partial<Tx> & { kind?: string } | null>(null)
  const [period, setPeriod] = useState({ from: toISODate(new Date(new Date().getFullYear(), 0, 1)), to: toISODate(new Date(new Date().getFullYear(), 11, 31)) })
  const [seasonFilter, setSeasonFilter] = useState('')
  const { confirm, node } = useConfirm()
  const qc = useQueryClient()

  useEffect(() => {
    const n = params.get('novo')
    if (n === 'despesa' || n === 'receita') setEdit({ kind: n })
  }, [params])

  const q = useQuery({
    queryKey: ['transactions', orgId, farmId, period, seasonFilter],
    enabled: tab === 'resumo' || tab === 'lancamentos',
    queryFn: () => fetchAll<Tx>((from, to) => {
      let qb = supabase.from('transactions_v').select('*').eq('organization_id', orgId).is('archived_at', null)
        .gte('due_date', period.from).lte('due_date', period.to).order('due_date', { ascending: false }).order('id').range(from, to)
      if (farmId) qb = qb.eq('farm_id', farmId)
      if (seasonFilter) qb = qb.eq('season_id', seasonFilter)
      return qb
    }),
  })
  // contas em aberto independem do período
  const open = useQuery({
    queryKey: ['transactions', 'open', orgId, farmId],
    queryFn: () => fetchAll<Tx>((from, to) => { let qb = supabase.from('transactions_v').select('*').eq('organization_id', orgId).eq('status', 'pendente').is('archived_at', null).order('due_date').order('id').range(from, to); if (farmId) qb = qb.eq('farm_id', farmId); return qb }),
  })
  const inval = FIN_KEYS
  const request = useAppMutation(async (t: Tx) => unwrap(supabase.rpc('payment_request', { p_org: orgId, p_items: [{ transaction_id: t.id }] })), { invalidate: inval, success: 'Enviada para aprovação' })
  const cancel = useAppMutation(async (t: Tx) => unwrap(supabase.from('transactions').update({ status: 'cancelado' }).eq('id', t.id)), { invalidate: inval, success: 'Lançamento cancelado' })
  const saveCC = useAppMutation(async (v: Record<string, unknown>) => unwrap(supabase.from('cost_centers').insert({ ...v, organization_id: orgId } as never)), { invalidate: [['lk-cost-centers']] })
  const saveCat = useAppMutation(async (v: Record<string, unknown>) => unwrap(supabase.from('financial_categories').insert({ ...v, organization_id: orgId } as never)), { invalidate: [['lk-fin-categories']] })
  const [ccOpen, setCcOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)

  const txs = q.data ?? []

  const kindOf = edit?.kind ?? 'despesa'
  const txFields = (farm?: string | null): FieldDef[] => [
    { name: 'kind', label: 'Tipo', type: 'select', required: true, options: [{ value: 'despesa', label: 'Despesa' }, { value: 'receita', label: 'Receita' }], span: 1, disabled: true, hint: 'Definido pelo botão escolhido' },
    { name: 'description', label: 'Descrição', type: 'text', required: true, maxLength: 240, span: 2 },
    { name: 'category_id', label: 'Categoria', type: 'select', required: true, options: toOptions((lk.categories.data ?? []).filter((c) => c.kind === kindOf), (c) => c.name), span: 1 },
    { name: 'amount', label: 'Valor total', type: 'money', required: true, min: 0.01, span: 1 },
    { name: 'contact_id', label: kindOf === 'receita' ? 'Cliente' : 'Fornecedor', type: 'select', options: toOptions(lk.contacts.data, (c) => c.name), span: 1 },
    { name: 'issue_date', label: 'Emissão', type: 'date', span: 1 },
    { name: 'due_date', label: edit?.id ? 'Vencimento' : 'Vencimento (1ª parcela)', type: 'date', required: true, span: 1 },
    { name: 'status', label: 'Situação', type: 'select', required: true, options: [{ value: 'pendente', label: 'Pendente' }, { value: 'pago', label: kindOf === 'receita' ? 'Recebido' : 'Pago' }, { value: 'cancelado', label: 'Cancelado' }], span: 1 },
    { name: 'paid_date', label: 'Data do pagamento', type: 'date', span: 1, showIf: (v) => v.status === 'pago' },
    ...(edit?.id ? [] : [
      { name: 'installments', label: 'Parcelas', type: 'number' as const, min: 1, max: 120, span: 1 as const, hint: 'Valor dividido em parcelas mensais' },
      { name: 'recurrence', label: 'Recorrência', type: 'select' as const, options: [{ value: 'mensal', label: 'Repetir mensalmente (valor cheio)' }], span: 1 as const, emptyOption: 'Sem recorrência', hint: 'Cria 12 lançamentos' },
    ]),
    { name: 'payment_method', label: 'Forma de pagamento', type: 'select', options: PAY_METHODS, span: 1 },
    { name: 'account_id', label: 'Conta', type: 'select', options: toOptions(lk.accounts.data, (a) => a.name), span: 1 },
    { name: 'farm_id', label: 'Propriedade', type: 'select', options: farms.map((f) => ({ value: f.id, label: f.name })), span: 1 },
    { name: 'season_id', label: 'Safra', type: 'select', options: toOptions((lk.seasons.data ?? []).filter((x) => !farm || x.farm_id === farm), (x) => x.name), span: 1 },
    { name: 'field_id', label: 'Talhão', type: 'select', options: toOptions((lk.fields.data ?? []).filter((x) => !farm || x.farm_id === farm), (x) => x.name), span: 1 },
    { name: 'crop_id', label: 'Cultura', type: 'select', options: toOptions(lk.crops.data, (c) => c.name), span: 1 },
    ...(can('budget') ? [{ name: 'budget_line_id', label: 'Linha do orçamento', type: 'select' as const, span: 2 as const, hint: 'Vincula este lançamento ao orçado (MICRO) para comparar orçado × realizado',
      options: toOptions((lk.budgetLines.data ?? []).filter((b) => b.kind === kindOf && (!farm || !b.farm_id || b.farm_id === farm)), (b) => `${b.description} — ${formatBRL(b.total_amount)}`) }] : []),
    ...(kindOf === 'despesa' && can('equipment') ? [{ name: 'equipment_id', label: 'Máquina / veículo', type: 'select' as const, span: 1 as const, hint: 'Soma no custo da máquina', options: toOptions(lk.equipment.data, (x) => x.name) }] : []),
    { name: 'cost_center_id', label: 'Centro de custo', type: 'select', options: toOptions(lk.costCenters.data, (c) => c.name), span: 1 },
    { name: 'quantity', label: 'Quantidade', type: 'number', min: 0, span: 1, hint: 'Ex.: sacas vendidas' },
    { name: 'quantity_unit', label: 'Unidade', type: 'select', options: ['sc', 'kg', 't', '@', 'L', 'un', 'ha', 'h'].map((u) => ({ value: u, label: u })), span: 1 },
    { name: 'document_number', label: 'Nº documento / NF', type: 'text', maxLength: 60, span: 1 },
    { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 2000, span: 3 },
  ]

  const saveTx = async (v: Record<string, unknown>) => {
    if (!edit?.id) v.kind = kindOf
    if (v.status === 'pago' && !v.paid_date) v.paid_date = toISODate()
    if (edit?.id) {
      const { installments: _i, recurrence: _r, ...rest } = v; void _i; void _r
      const { error } = await supabase.from('transactions').update(rest as never).eq('id', edit.id)
      if (error) throw error
    } else {
      const n = v.recurrence === 'mensal' ? 12 : Math.max(1, Number(v.installments ?? 1))
      const amounts = v.recurrence === 'mensal' ? Array(12).fill(Number(v.amount)) : splitInstallments(Number(v.amount), n)
      const group = n > 1 ? crypto.randomUUID() : null
      const base = { ...v, organization_id: orgId }
      delete (base as Record<string, unknown>).installments
      delete (base as Record<string, unknown>).recurrence
      const due = new Date(`${v.due_date as string}T12:00:00`)
      const rows = amounts.map((amt, i) => {
        const d = new Date(due.getFullYear(), due.getMonth() + i, Math.min(due.getDate(), 28))
        return {
          ...base, amount: amt, due_date: i === 0 ? v.due_date : toISODate(d),
          description: n > 1 && v.recurrence !== 'mensal' ? `${v.description as string} — parcela ${i + 1}/${n}` : v.description,
          status: i === 0 ? v.status : 'pendente', paid_date: i === 0 ? v.paid_date : null,
          installment_number: n > 1 ? i + 1 : null, installment_count: n > 1 ? n : null, installment_group: group,
        }
      })
      const { error } = await supabase.rpc('create_transactions', { p_rows: rows as never })
      if (error) throw error
    }
    inval.forEach((k) => qc.invalidateQueries({ queryKey: k }))
  }

  // conta em autorização é decidida em Aprovar; quem não aprova pede aprovação
  const payAction = (r: Tx) => {
    if (r.kind === 'receita') return <Button variant="ghost" size="sm" onClick={() => setSettle(r)}><CheckCircle2 className="h-4 w-4" />Receber</Button>
    if (r.payment_status === 'autorizado') return <Button variant="ghost" size="sm" onClick={() => setSettle(r)}>Já paguei</Button>
    if (r.payment_status) return <Button variant="ghost" size="sm" onClick={() => setTab('aprovar')}>Ver aprovação</Button>
    return canApprove ? <Button variant="ghost" size="sm" onClick={() => setSettle(r)}><CheckCircle2 className="h-4 w-4" />Pagar</Button> : <Button variant="ghost" size="sm" loading={request.isPending && request.variables?.id === r.id} onClick={() => request.mutate(r)}>Pedir aprovação</Button>
  }
  const openTx = (r: Tx) => { if (!can('finance', 'edit')) return; if (r.status === 'pendente' && r.payment_status) { toast.info('Esta conta está em autorização. Cancele a autorização para alterar.'); setTab('aprovar') } else setEdit(r) }
  const cols: Column<Tx>[] = [
    { key: 'due', header: 'Vencimento', sortable: true, value: (r) => r.due_date, cell: (r) => formatDate(r.due_date) },
    { key: 'desc', header: 'Descrição', primary: true, sortable: true, value: (r) => r.description, cell: (r) => <span className="flex items-center gap-2 font-medium">{r.description}<DemoBadge show={r.is_demo} /></span> },
    { key: 'cat', header: 'Categoria', sortable: true, value: (r) => r.category_name, cell: (r) => r.category_name },
    { key: 'kind', header: 'Tipo', value: (r) => (r.kind === 'receita' ? 'Receita' : 'Despesa'), cell: (r) => <Badge tone={r.kind === 'receita' ? 'green' : 'red'}>{r.kind === 'receita' ? 'Receita' : 'Despesa'}</Badge> },
    { key: 'amount', header: 'Valor', align: 'right', sortable: true, value: (r) => Number(r.amount) * (r.kind === 'despesa' ? -1 : 1), cell: (r) => <span className={r.kind === 'despesa' ? 'text-danger' : 'text-ok'}>{r.kind === 'despesa' ? '−' : '+'}{formatBRL(r.amount)}</span> },
    { key: 'sit', header: 'Situação', value: (r) => SITUATION[r.situation].label, cell: (r) => <span className="inline-flex flex-wrap gap-1"><Badge tone={SITUATION[r.situation].tone}>{r.situation === 'pago' && r.kind === 'receita' ? 'Recebido' : SITUATION[r.situation].label}</Badge>{r.status === 'pendente' && r.payment_status && <Badge tone={PAY_STATUS[r.payment_status]?.tone ?? 'neutral'}>{PAY_STATUS[r.payment_status]?.label ?? r.payment_status}</Badge>}</span> },
    { key: 'paid', header: 'Pagamento', hidden: true, value: (r) => r.paid_date, cell: (r) => formatDate(r.paid_date) },
    { key: 'act', header: '', align: 'right', cell: (r) => can('finance', 'edit') && r.status === 'pendente' ? <span onClick={(e) => e.stopPropagation()}>{payAction(r)}</span> : null },
  ]

  const search = params.get('q') ?? ''
  const filteredTx = search ? txs.filter((t) => t.description.toLowerCase().includes(search.toLowerCase())) : txs
  return (
    <>
      <PageHeader title="Financeiro"
        actions={can('finance', 'create') && <>
          <Button variant="outline" onClick={() => setEdit({ kind: 'receita' })}><Plus className="h-4 w-4" />Receita</Button>
          <Button onClick={() => setEdit({ kind: 'despesa' })}><Receipt className="h-4 w-4" />Despesa</Button>
          <Dropdown trigger={<Button variant="outline" size="icon" aria-label="Mais opções"><MoreVertical className="h-4 w-4" /></Button>} items={[
            { label: 'Lançar boleto ou Pix', icon: <QrCode className="h-4 w-4" />, onSelect: () => setBill(true) },
            ...(can('fiscal', 'create') ? [{ label: 'Importar nota fiscal', icon: <FileUp className="h-4 w-4" />, onSelect: () => navigate('/fiscal?importar=1') }] : [])]} />
        </>} />
      <Tabs value={tab} onChange={(t) => setTab(t)} className="mb-4" items={[
        { value: 'resumo', label: 'Resumo' }, { value: 'aprovar', label: 'Aprovar' },
        { value: 'pagar', label: 'A pagar', count: open.data?.filter((t) => t.kind === 'despesa').length },
        { value: 'receber', label: 'A receber', count: open.data?.filter((t) => t.kind === 'receita').length },
        { value: 'lancamentos', label: 'Movimentos' }, { value: 'conciliacao', label: 'Conciliação' }, { value: 'fluxo', label: 'Fluxo de caixa' },
        { value: 'financiamentos', label: 'Financiamentos' }, { value: 'cadastros', label: 'Cadastros' },
      ]} />
      {(tab === 'resumo' || tab === 'lancamentos') && <FilterPanel gridClassName="flex flex-wrap items-end gap-3" summary={`Vencimento ${formatDate(period.from)} a ${formatDate(period.to)}${seasonFilter ? ` · ${lk.seasons.data?.find((x) => x.id === seasonFilter)?.name ?? ''}` : ''}`}>
        <FieldWrap label="Vencimento de" htmlFor="p-from"><Input id="p-from" type="date" value={period.from} onChange={(e) => setPeriod({ ...period, from: e.target.value })} /></FieldWrap>
        <FieldWrap label="até" htmlFor="p-to"><Input id="p-to" type="date" value={period.to} onChange={(e) => setPeriod({ ...period, to: e.target.value })} /></FieldWrap>
        <FieldWrap label="Safra" htmlFor="p-season"><Select id="p-season" value={seasonFilter} onChange={(e) => setSeasonFilter(e.target.value)} className="min-w-48"><option value="">Todas</option>{lk.seasons.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
        <div className="flex gap-1 pb-0.5">
          {[{ l: 'Este mês', f: toISODate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), t: toISODate(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)) },
            { l: '12 meses', f: toISODate(addDays(new Date(), -365)), t: toISODate(addDays(new Date(), 30)) },
            { l: 'Ano', f: toISODate(new Date(new Date().getFullYear(), 0, 1)), t: toISODate(new Date(new Date().getFullYear(), 11, 31)) }].map((p) => (
            <Button key={p.l} variant="ghost" size="sm" onClick={() => setPeriod({ from: p.f, to: p.t })}>{p.l}</Button>
          ))}
        </div>
      </FilterPanel>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <AccountsPanel className={cn('xl:order-last', tab !== 'resumo' && 'hidden xl:block')} onReconcile={(conta) => setTab('conciliacao', { conta })} />
      <div className="min-w-0">

      {tab === 'aprovar' && <ApproveView />}
      {tab === 'conciliacao' && <ReconcileView accountId={params.get('conta') ?? ''} onAccount={(conta) => setTab('conciliacao', { conta })} />}
      {tab === 'fluxo' && <CashflowView />}
      {tab === 'financiamentos' && <LoansView />}
      {tab === 'resumo' && <SummaryView txs={txs} loading={q.isLoading} />}
      {tab === 'lancamentos' && <DataTable rows={filteredTx} columns={cols} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} onRowClick={openTx}
        exportName="Lançamentos financeiros" initialSort={{ key: 'due', dir: 'desc' }}
        toolbar={search ? <Button variant="ghost" size="sm" onClick={() => { params.delete('q'); setParams(params) }}>Limpar busca “{search}”</Button> : undefined}
        empty={<EmptyState icon={<Wallet className="h-6 w-6" />} title="Nenhum lançamento no período" description="Registre receitas e despesas para acompanhar o resultado." />} />}
      {(tab === 'pagar' || tab === 'receber') && <DataTable rows={(open.data ?? []).filter((t) => t.kind === (tab === 'pagar' ? 'despesa' : 'receita'))} columns={cols} loading={open.isLoading} error={open.error}
        onRowClick={openTx} exportName={tab === 'pagar' ? 'Contas a pagar' : 'Contas a receber'} initialSort={{ key: 'due', dir: 'asc' }}
        empty={<EmptyState icon={<CheckCircle2 className="h-6 w-6" />} title="Nada em aberto" />} />}
      {tab === 'cadastros' && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {can('finance', 'create') && <Button variant="outline" size="sm" onClick={() => setCcOpen(true)}><Plus className="h-4 w-4" />Centro de custo</Button>}
            {can('finance', 'create') && <Button variant="outline" size="sm" onClick={() => setCatOpen(true)}><Plus className="h-4 w-4" />Categoria personalizada</Button>}
            <span className="self-center text-xs text-muted">Centros: {(lk.costCenters.data ?? []).map((c) => c.name).join(', ') || 'nenhum'}</span>
          </div>
          <ContactsTable module="finance" />
        </div>
      )}

      </div>
      </div>
      {settle && <SettleDialog t={{ ...settle, payment_id: settle.payment_status === 'autorizado' ? settle.payment_id : null }} onClose={() => setSettle(null)} />}
      {bill && <BillDialog onClose={() => setBill(false)} />}
      <TxDialog edit={edit} onClose={() => { setEdit(null); if (params.get('novo')) { params.delete('novo'); setParams(params, { replace: true }) } }}
        fields={txFields(edit?.farm_id ?? farmId)} onSubmit={async (v) => { try { await saveTx(v) } catch (e) { throw new Error(toUserMessage(e)) } }}
        onCancelTx={edit?.id && edit.status !== 'cancelado' && can('finance', 'edit') ? async () => { if (await confirm('Cancelar lançamento?', 'O lançamento permanece no histórico com situação “cancelado” e deixa de compor os totais.', 'Cancelar lançamento')) { cancel.mutate(edit as Tx); setEdit(null) } } : undefined}
        defaults={{ kind: kindOf, status: 'pendente', due_date: toISODate(), issue_date: toISODate(), farm_id: farmId, installments: 1 }} />
      <ResourceFormDialog open={ccOpen} onOpenChange={setCcOpen} title="Novo centro de custo" size="md" fields={[{ name: 'name', label: 'Nome', type: 'text', required: true, maxLength: 80, span: 3 }]} onSubmit={(v) => saveCC.mutateAsync(v)} />
      <ResourceFormDialog open={catOpen} onOpenChange={setCatOpen} title="Nova categoria" size="md" fields={[
        { name: 'name', label: 'Nome', type: 'text', required: true, maxLength: 80, span: 2 },
        { name: 'kind', label: 'Tipo', type: 'select', required: true, options: [{ value: 'despesa', label: 'Despesa' }, { value: 'receita', label: 'Receita' }], span: 1 },
      ]} defaults={{ kind: 'despesa' }} onSubmit={(v) => saveCat.mutateAsync(v)} />
      {node}
    </>
  )
}

function TxDialog({ edit, onClose, fields, onSubmit, defaults, onCancelTx }: {
  edit: Record<string, unknown> | null; onClose: () => void; fields: FieldDef[]; onSubmit: (v: Record<string, unknown>) => Promise<void>
  defaults: Record<string, unknown>; onCancelTx?: () => void
}) {
  return (
    <ResourceFormDialog open={!!edit} onOpenChange={(o) => !o && onClose()} title={edit?.id ? 'Editar lançamento' : edit?.kind === 'receita' ? 'Nova receita' : 'Nova despesa'}
      fields={fields} initial={edit} defaults={defaults} size="xl"
      onSubmit={async (v) => { try { await onSubmit(v) } catch (e) { toast.error((e as Error).message); throw Object.assign(new Error((e as Error).message), { __toasted: true }) } }}
      refine={(v) => (v.status === 'pago' && v.paid_date && v.paid_date > toISODate() ? 'A data de pagamento não pode ser futura' : null)}
      extra={() => onCancelTx ? <Button variant="outline" className="text-danger" onClick={onCancelTx}>Cancelar lançamento</Button> : null} />
  )
}
