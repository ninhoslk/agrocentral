import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/services/supabase/client'
import { unwrap } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Card, CardHeader } from '@/components/ui/primitives'
import { ErrorState, LoadingRows } from '@/components/feedback/states'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { formatArea, formatBRL, formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'

export type SeasonResult = Awaited<ReturnType<typeof loadResults>>[number]
const loadResults = async (org: string, farm?: string | null, season?: string) => unwrap(supabase.rpc('season_results', { p_org: org, p_farm: farm ?? undefined, p_season: season }))
/** Resultado calculado no servidor. Insumo entra pelo uso no estoque; a compra que virou estoque não é somada de novo. */
export function useSeasonResults(season?: string) {
  const { orgId, farmId } = useCurrentOrg()
  return useQuery({ queryKey: ['season-results', orgId, season ?? farmId ?? 'todas'], queryFn: () => loadResults(orgId, season ? null : farmId, season) })
}
export const sacks = (r: Pick<SeasonResult, 'harvested_kg' | 'sack_kg'>) => (Number(r.harvested_kg) > 0 && Number(r.sack_kg) > 0 ? Number(r.harvested_kg) / Number(r.sack_kg) : null)
export const harvestLabel = (r: Pick<SeasonResult, 'harvested_kg' | 'sack_kg'>) => { const s = sacks(r); return s !== null ? `${formatNumber(s, 0)} sc` : Number(r.harvested_kg) > 0 ? `${formatNumber(Number(r.harvested_kg) / 1000, 1)} t` : 'Sem colheita' }
export const yieldLabel = (r: Pick<SeasonResult, 'yield_per_ha' | 'sack_kg'>) => (r.yield_per_ha ? `${formatNumber(r.yield_per_ha, 1)} ${r.sack_kg ? 'sc' : 't'}/ha` : 'Sem colheita')

export function SeasonResultView({ seasonId, notes }: { seasonId: string; notes?: string | null }) {
  const { orgId, can } = useCurrentOrg()
  const q = useSeasonResults(seasonId)
  const fields = useQuery({ queryKey: ['season-results', 'fields', seasonId], queryFn: () => unwrap(supabase.rpc('field_results', { p_org: orgId, p_season: seasonId })) })
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  const r = q.data?.[0]
  if (!r) return <LoadingRows />
  const cost = Number(r.total_cost), budget = r.budget_cost === null ? null : Number(r.budget_cost), over = budget !== null && cost > budget, fin = can('finance')
  const lines: [string, number, string?][] = [['Insumos usados', Number(r.inputs_cost), 'pelo estoque'], ['Mão de obra e serviços', Number(r.labor_cost), 'pelo diário de campo'], ['Máquinas', Number(r.machine_cost), 'combustível e desgaste'], ...(fin ? [['Outras despesas', Number(r.other_cost), 'lançadas no Financeiro'] as [string, number, string]] : [])]
  const cols: Column<NonNullable<typeof fields.data>[number]>[] = [
    { key: 'f', header: 'Talhão', primary: true, value: (x) => x.field_name, cell: (x) => <span className="font-medium">{x.field_name}</span> }, { key: 'a', header: 'Área', align: 'right', value: (x) => Number(x.area_ha), cell: (x) => formatArea(x.area_ha) },
    { key: 'y', header: 'Produtividade', align: 'right', sortable: true, value: (x) => Number(x.yield_per_ha ?? 0), cell: (x) => (x.yield_per_ha ? `${formatNumber(x.yield_per_ha, 1)} ${r.sack_kg ? 'sc' : 't'}/ha` : 'Sem colheita') },
    { key: 'c', header: 'Custo', align: 'right', sortable: true, value: (x) => Number(x.total_cost), cell: (x) => formatBRL(x.total_cost) }, { key: 'h', header: 'Custo por ha', align: 'right', sortable: true, value: (x) => Number(x.cost_per_ha ?? 0), cell: (x) => (x.cost_per_ha ? formatBRL(x.cost_per_ha) : '') },
  ]
  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card><CardHeader title="Custos" />
          <ul className="divide-y divide-line text-sm">{lines.map(([l, v, h]) => <li key={l} className="flex justify-between gap-3 px-4 py-2.5 sm:px-5"><span>{l}{h && <span className="block text-xs text-muted">{h}</span>}</span><span className="tabular">{formatBRL(v)}</span></li>)}
            <li className="flex justify-between gap-3 px-4 py-3 font-semibold sm:px-5"><span>Total</span><span className="tabular">{formatBRL(cost)}</span></li></ul>
          <dl className="grid grid-cols-2 gap-3 border-t border-line px-4 py-3 text-sm sm:px-5"><div><dt className="text-xs text-muted">Por hectare</dt><dd className="font-medium tabular">{r.cost_per_ha ? formatBRL(r.cost_per_ha) : 'Informe a área'}</dd></div><div><dt className="text-xs text-muted">Por saca</dt><dd className="font-medium tabular">{r.cost_per_sack ? formatBRL(r.cost_per_sack) : 'Depois da colheita'}</dd></div></dl></Card>
        <Card><CardHeader title={fin ? 'Resultado e orçamento' : 'Orçamento'} />
          <ul className="divide-y divide-line text-sm">
            {fin && <><li className="flex justify-between gap-3 px-4 py-2.5 sm:px-5"><span>Receitas<span className="block text-xs text-muted">{formatBRL(r.revenue_received)} já recebido</span></span><span className="tabular text-ok">{formatBRL(r.revenue)}</span></li>
              <li className="flex justify-between gap-3 px-4 py-3 font-semibold sm:px-5"><span>Resultado</span><span className={cn('tabular', Number(r.result) < 0 ? 'text-danger' : 'text-ok')}>{formatBRL(r.result)}</span></li></>}
            {budget !== null && <li className="px-4 py-3 sm:px-5"><div className="flex justify-between gap-3"><span>Custo orçado</span><span className="tabular">{formatBRL(budget)}</span></div>
              <div className="mt-2 h-2 rounded-full bg-black/[0.06]" role="img" aria-label={`${formatNumber((cost / (budget || 1)) * 100, 0)}% do orçamento usado`}><div className={cn('h-2 rounded-full', over ? 'bg-danger' : 'bg-brand-600')} style={{ width: `${Math.min(100, (cost / (budget || 1)) * 100)}%` }} /></div>
              <p className={cn('mt-1 text-xs', over ? 'text-danger' : 'text-muted')}>{over ? `Passou ${formatBRL(cost - budget)} do orçado` : `Restam ${formatBRL(budget - cost)}`}</p></li>}
            {budget === null && <li className="px-4 py-3 text-muted sm:px-5">Sem orçamento para esta safra.</li>}
            {fin && r.contracted_kg !== null && <li className="flex justify-between gap-3 px-4 py-2.5 sm:px-5"><span>Vendido em contrato</span><span className="tabular">{r.sack_kg ? `${formatNumber(Number(r.contracted_kg) / Number(r.sack_kg), 0)} sc` : `${formatNumber(Number(r.contracted_kg) / 1000, 1)} t`}</span></li>}
          </ul></Card>
      </div>
      <DataTable rows={fields.data} columns={cols} loading={fields.isLoading} error={fields.error} exportName="Resultado por talhão" />
      {notes && <p className="whitespace-pre-wrap text-sm text-muted">{notes}</p>}
    </div>
  )
}
