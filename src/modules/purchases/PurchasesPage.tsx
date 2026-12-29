import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus, ShoppingCart } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { unwrap } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader } from '@/components/ui/layout'
import { Badge, Button, Tabs } from '@/components/ui/primitives'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { DemoBadge, EmptyState } from '@/components/feedback/states'
import { formatBRL, formatDate, formatNumber, formatPct, toISODate } from '@/lib/format'
import { categoryLabel, CLOSED, REQUEST_STATUS, URGENCY } from './config'
import { RequestDialog } from './RequestDialog'

type Tab = 'abertas' | 'aprovar' | 'entregas' | 'encerradas' | 'fornecedores'
interface Row {
  id: string; number: number; category: string; purpose: string; urgency: string; needed_by: string | null; status: string; created_at: string; is_demo: boolean; approved_amount: number | null; farms: { name: string } | null
  items: { description: string; quantity: number; unit: string }[]; order: { number: number; expected_date: string | null; status: string; total: number; contacts: { name: string } | null }[] | null
}
const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)

export function PurchasesPage() {
  const { orgId, farmId, can } = useCurrentOrg()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('aba') ?? 'abertas') as Tab
  const [create, setCreate] = useState(params.get('novo') === '1')
  const q = useQuery({
    queryKey: ['purchases', orgId, farmId],
    queryFn: () => {
      let qb = supabase.from('purchase_requests').select('id, number, category, purpose, urgency, needed_by, status, created_at, is_demo, approved_amount, farms(name), items:purchase_request_items(description, quantity, unit), order:purchase_orders(number, expected_date, status, total, contacts(name))')
        .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(500)
      if (farmId) qb = qb.or(`farm_id.eq.${farmId},farm_id.is.null`)
      return unwrap(qb) as unknown as Promise<Row[]>
    },
  })
  const suppliers = useQuery({ queryKey: ['supplier-performance', orgId], enabled: tab === 'fornecedores', queryFn: () => unwrap(supabase.from('supplier_performance').select('*').eq('organization_id', orgId).order('total_bought', { ascending: false }).limit(500)) })

  const rows = q.data ?? [], today = toISODate()
  const by: Record<Exclude<Tab, 'fornecedores'>, Row[]> = {
    abertas: rows.filter((r) => !CLOSED.includes(r.status)), aprovar: rows.filter((r) => r.status === 'aguardando_aprovacao'),
    entregas: rows.filter((r) => ['comprada', 'entregue_parcial'].includes(r.status)), encerradas: rows.filter((r) => CLOSED.includes(r.status)),
  }
  const cols: Column<Row>[] = [
    { key: 'n', header: 'Nº', sortable: true, value: (r) => r.number, cell: (r) => <span className="tabular text-muted">{r.number}</span> },
    { key: 'what', header: 'Compra', primary: true, value: (r) => `${r.purpose} ${r.items.map((i) => i.description).join(' ')}`, cell: (r) => <span className="block max-w-md"><span className="flex items-center gap-2 font-medium">{r.items[0] ? `${r.items[0].description}, ${formatNumber(r.items[0].quantity)} ${r.items[0].unit}` : r.purpose}{r.items.length > 1 && <span className="text-xs font-normal text-muted">+{r.items.length - 1}</span>}<DemoBadge show={r.is_demo} /></span><span className="block truncate text-xs text-muted">{r.purpose}</span></span> },
    { key: 'cat', header: 'Tipo', sortable: true, value: (r) => categoryLabel(r.category), cell: (r) => categoryLabel(r.category) },
    { key: 'farm', header: 'Fazenda', sortable: true, hidden: true, value: (r) => r.farms?.name, cell: (r) => r.farms?.name ?? '—' },
    { key: 'urg', header: 'Urgência', value: (r) => URGENCY[r.urgency].label, cell: (r) => <Badge tone={URGENCY[r.urgency].tone}>{URGENCY[r.urgency].label}</Badge> },
    { key: 'need', header: tab === 'entregas' ? 'Entrega prevista' : 'Precisa até', sortable: true, value: (r) => (tab === 'entregas' ? one(r.order)?.expected_date : r.needed_by), cell: (r) => { const d = tab === 'entregas' ? one(r.order)?.expected_date : r.needed_by; return d ? <span className={!CLOSED.includes(r.status) && d < today ? 'font-medium text-danger' : ''}>{formatDate(d)}</span> : '—' } },
    { key: 'sup', header: 'Fornecedor', hidden: tab !== 'entregas', value: (r) => one(r.order)?.contacts?.name, cell: (r) => one(r.order)?.contacts?.name ?? '—' },
    { key: 'val', header: 'Valor aprovado', align: 'right', sortable: true, value: (r) => (r.approved_amount === null ? null : Number(r.approved_amount)), cell: (r) => formatBRL(r.approved_amount) },
    { key: 'st', header: 'Situação', sortable: true, value: (r) => REQUEST_STATUS[r.status].label, cell: (r) => <Badge tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</Badge> },
  ]
  const setTab = (t: Tab) => setParams(t === 'abertas' ? {} : { aba: t }, { replace: true })
  return (
    <>
      <PageHeader title="Compras" actions={can('purchases', 'create') && <Button onClick={() => setCreate(true)}><Plus className="h-4 w-4" />Pedir uma compra</Button>} />
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[
        { value: 'abertas', label: 'Em andamento', count: by.abertas.length }, { value: 'aprovar', label: 'Para aprovar', count: by.aprovar.length }, { value: 'entregas', label: 'A receber', count: by.entregas.length },
        { value: 'encerradas', label: 'Encerradas' }, { value: 'fornecedores', label: 'Fornecedores' },
      ]} />
      {tab !== 'fornecedores' ? (
        <DataTable key={tab} rows={by[tab]} columns={cols} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => nav(`/compras/${r.id}`)} exportName="Compras"
          empty={<EmptyState icon={<ShoppingCart className="h-6 w-6" />} title={{ abertas: 'Nenhuma compra em andamento', aprovar: 'Nada esperando aprovação', entregas: 'Nenhuma entrega pendente', encerradas: 'Nenhuma compra encerrada' }[tab]}
            description={tab === 'abertas' ? 'Peça produtos para a fazenda. O escritório cota e o responsável aprova antes de comprar.' : undefined} />} />
      ) : (
        <DataTable rows={suppliers.data} loading={suppliers.isLoading} error={suppliers.error} rowKey={(r) => r.supplier_id!} exportName="Fornecedores" columns={[
          { key: 'n', header: 'Fornecedor', primary: true, sortable: true, value: (r) => r.supplier_name, cell: (r) => <span className="font-medium">{r.supplier_name}</span> },
          { key: 'o', header: 'Pedidos', align: 'right', sortable: true, value: (r) => r.orders, cell: (r) => r.orders },
          { key: 't', header: 'Total comprado', align: 'right', sortable: true, value: (r) => Number(r.total_bought), cell: (r) => formatBRL(r.total_bought) },
          { key: 'p', header: 'Entregas no prazo', align: 'right', sortable: true, value: (r) => (r.delivered ? Math.round((100 * Number(r.on_time)) / r.delivered) : null), cell: (r) => (r.delivered ? `${formatPct((100 * Number(r.on_time)) / r.delivered, 0).replace('+', '')} de ${r.delivered}` : '—') },
          { key: 'd', header: 'Prazo médio', align: 'right', sortable: true, value: (r) => (r.avg_delivery_days === null ? null : Number(r.avg_delivery_days)), cell: (r) => (r.avg_delivery_days === null ? '—' : `${formatNumber(r.avg_delivery_days, 0)} dias`) },
          { key: 'a', header: 'Atrasados agora', align: 'right', value: (r) => r.late_open, cell: (r) => (r.late_open ? <span className="text-danger">{r.late_open}</span> : '0') },
          { key: 'l', header: 'Última compra', sortable: true, value: (r) => r.last_order, cell: (r) => formatDate(r.last_order) },
        ]} empty={<EmptyState title="Sem histórico de fornecedores" description="O desempenho aparece depois dos primeiros pedidos." />} />
      )}
      <RequestDialog open={create} onOpenChange={(o) => { setCreate(o); if (!o && params.get('novo')) { params.delete('novo'); setParams(params, { replace: true }) } }} onSaved={(id) => nav(`/compras/${id}`)} />
    </>
  )
}
