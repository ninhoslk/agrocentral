import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader } from '@/components/ui/layout'
import { Button, FieldWrap, Input, Select } from '@/components/ui/primitives'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { EmptyState } from '@/components/feedback/states'
import { useLookups } from '@/hooks/useLookups'
import { addDays, formatBRL, formatDate, formatNumber, toISODate } from '@/lib/format'
import { REPORTS, type Row } from './reports'

export function ReportsPage() {
  const { orgId, farmId, can, moduleEnabled, org, farm } = useCurrentOrg()
  const lk = useLookups()
  const [params, setParams] = useSearchParams()
  const available = REPORTS.filter((r) => moduleEnabled(r.module) && can(r.module))
  const rep = available.find((r) => r.id === params.get('r')) ?? available[0]
  const from = params.get('de') || toISODate(addDays(new Date(), -365)), to = params.get('ate') || toISODate()
  const season = rep?.filters.includes('season') ? params.get('safra') ?? '' : '', field = rep?.filters.includes('field') ? params.get('talhao') ?? '' : '', cat = params.get('cat') ?? ''
  const set = (v: Record<string, string>) => { const p = new URLSearchParams(params); Object.entries(v).forEach(([k, x]) => (x ? p.set(k, x) : p.delete(k))); setParams(p, { replace: true }) }

  const period = rep?.filters.includes('period') ? [from, to] : []
  const q = useQuery({ queryKey: ['report', rep?.id, orgId, farmId, ...period, season, field], enabled: !!rep && from <= to, queryFn: () => rep!.load({ orgId, farmId, from, to, season, field, finance: can('finance') }) })
  const cats = useMemo(() => [...new Set((q.data ?? []).map((r) => r.Categoria).filter(Boolean) as string[])].sort(), [q.data])
  const rows = (q.data ?? []).filter((r) => !cat || !cats.includes(cat) || r.Categoria === cat)
  const columns: Column<Row>[] = useMemo(() => {
    const data = q.data ?? [], keys = [...new Set(data.flatMap((r) => Object.keys(r)))]
    return keys.map((k, i) => { const num = data.some((r) => typeof r[k] === 'number'); return {
      key: k, header: k, sortable: true, primary: i === 0, align: num ? 'right' as const : 'left' as const, value: (r: Row) => r[k],
      cell: (r: Row) => { const v = r[k]; return typeof v === 'number' ? (k.includes('R$') ? formatBRL(v) : formatNumber(v, 2)) : v ?? '' },
    } })
  }, [q.data])
  if (!rep) return <><PageHeader title="Relatórios" /><EmptyState title="Nenhum relatório liberado" description="Peça ao responsável pela conta para liberar os módulos que você usa." /></>
  const groups = [...new Set(available.map((r) => r.group))], fields = (lk.fields.data ?? []).filter((f) => !farmId || f.farm_id === farmId), seasonOpts = (lk.seasons.data ?? []).filter((s) => !farmId || s.farm_id === farmId)
  const when = rep.filters.includes('period') ? `${formatDate(from)} a ${formatDate(to)}` : ''
  return (
    <>
      <PageHeader title="Relatórios" actions={<Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir</Button>} />
      <div className="card no-print mb-4 flex flex-wrap items-end gap-3 p-3">
        <FieldWrap label="Relatório" htmlFor="rep" className="w-full sm:w-80"><Select id="rep" value={rep.id} onChange={(e) => set({ r: e.target.value, cat: '' })}>{groups.map((g) => <optgroup key={g} label={g}>{available.filter((r) => r.group === g).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</optgroup>)}</Select></FieldWrap>
        {rep.filters.includes('period') && <><FieldWrap label="De" htmlFor="rf" className="w-[calc(50%-6px)] sm:w-40"><Input id="rf" type="date" value={from} max={to} onChange={(e) => set({ de: e.target.value })} /></FieldWrap><FieldWrap label="Até" htmlFor="rt" className="w-[calc(50%-6px)] sm:w-40"><Input id="rt" type="date" value={to} min={from} onChange={(e) => set({ ate: e.target.value })} /></FieldWrap></>}
        {rep.filters.includes('season') && <FieldWrap label="Safra" htmlFor="rs" className="w-[calc(50%-6px)] sm:w-44"><Select id="rs" value={season} onChange={(e) => set({ safra: e.target.value })}><option value="">Todas</option>{seasonOpts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></FieldWrap>}
        {rep.filters.includes('field') && <FieldWrap label="Talhão" htmlFor="rfi" className="w-[calc(50%-6px)] sm:w-40"><Select id="rfi" value={field} onChange={(e) => set({ talhao: e.target.value })}><option value="">Todos</option>{fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></FieldWrap>}
        {cats.length > 1 && <FieldWrap label="Categoria" htmlFor="rc" className="w-full sm:w-44"><Select id="rc" value={cats.includes(cat) ? cat : ''} onChange={(e) => set({ cat: e.target.value })}><option value="">Todas</option>{cats.map((c) => <option key={c}>{c}</option>)}</Select></FieldWrap>}
      </div>
      <h2 className="mb-2 hidden text-lg font-semibold print:block">{[org.name, rep.label, when, farm?.name].filter(Boolean).join(', ')}</h2>
      {!!rows.length && !!rep.totals && <p className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-label="Totais">{rep.totals.map((t) => { const v = rows.reduce((s, r) => s + Number(r[t] ?? 0), 0); return <span key={t}><span className="text-muted">{t.replace(' (R$)', '')} </span><strong className="tabular">{t.includes('R$') ? formatBRL(v) : formatNumber(v, 2)}</strong></span> })}</p>}
      <DataTable key={rep.id} rows={rows} columns={columns} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={(r) => JSON.stringify(r)} exportName={`${rep.label} ${when}`.trim()} pageSize={50} empty={<EmptyState title="Nada neste filtro" description="Mude o período, a safra ou a fazenda." />} />
      {rep.note && <p className="mt-2 text-xs text-muted">{rep.note}</p>}
    </>
  )
}
