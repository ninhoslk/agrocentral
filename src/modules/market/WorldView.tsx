import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '@/services/supabase/client'
import { fetchAll } from '@/services/supabase/query'
import { Card, CardHeader } from '@/components/ui/primitives'
import { StatCard } from '@/components/ui/layout'
import { EmptyState, ErrorState, LoadingRows } from '@/components/feedback/states'
import { DataTable } from '@/components/tables/DataTable'
import { formatDate, formatDateTime, formatNumber, formatPct } from '@/lib/format'
import { destinations, KIND_LABEL, marketYear, METRICS, monthly, topCountries, worldByYear, type Balance, type Trade } from './world'

const A = '#3b8250', B = '#c98500'
const Source = ({ children, url }: { children: ReactNode; url?: string | null }) => <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">{children}{url && <> <a href={url} target="_blank" rel="noreferrer" className="underline">Ver na fonte</a></>}</p>
const pending = (what: string) => <EmptyState title="Dados ainda chegando" description={`${what} são buscados aos poucos nas fontes oficiais, de hora em hora. Nada é estimado pelo AgroCentral enquanto isso.`} />

export function SupplyView({ commodity }: { commodity: string }) {
  const q = useQuery({ queryKey: ['world-balance', commodity], staleTime: 3600_000, queryFn: () => fetchAll<Balance>((a, b) => supabase.from('commodity_balances').select('*').eq('commodity', commodity).order('market_year').order('country_code').order('metric').range(a, b)) })
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (q.isLoading) return <LoadingRows />
  const rows = q.data ?? [], years = worldByYear(rows), last = years.at(-1), prev = years.at(-2)
  if (!last) return <Card>{pending('Os números do USDA')}</Card>
  const u = last.unit === 'mil t' ? 'mi t' : 'mi sacas', n = (v?: number) => (v === undefined ? 'Sem dado' : `${formatNumber(v / 1000, 1)} ${u}`)
  const vs = (k: string) => { const a = last.values[k], b = prev?.values[k]; return a !== undefined && b ? `${formatPct((a / b - 1) * 100, 1)} sobre ${marketYear(prev!.year)}` : undefined }
  const fetched = rows.reduce((m, r) => (r.fetched_at > m ? r.fetched_at : m), ''), ref = rows.find((r) => r.country_code === '00' && r.market_year === last.year)
  const src = <>Fonte: {ref?.source}, relatório de {last.release}. Buscado em {formatDateTime(fetched)}. Unidade: {u === 'mi t' ? 'milhões de toneladas' : 'milhões de sacas de 60 kg'}.</>
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Estoque mundial ${marketYear(last.year)}`} value={n(last.values.estoque_final)} hint={vs('estoque_final') ?? KIND_LABEL[last.kind]} />
        <StatCard label="Estoque sobre consumo" value={last.stockUse === null ? 'Sem dado' : `${formatNumber(last.stockUse, 1)}%`} hint={prev?.stockUse != null ? `Era ${formatNumber(prev.stockUse, 1)}% em ${marketYear(prev.year)}` : 'Quanto menor, mais apertada a oferta'} />
        <StatCard label="Produção" value={n(last.values.producao)} hint={vs('producao') ?? KIND_LABEL[last.kind]} />
        <StatCard label="Consumo" value={n(last.values.consumo)} hint={vs('consumo') ?? KIND_LABEL[last.kind]} />
      </div>
      <Card className="min-w-0"><CardHeader title="Mundo, safra a safra" />
        {years.length > 1 && <div className="h-60 px-4 pt-4"><ResponsiveContainer><LineChart data={years.map((y) => ({ name: marketYear(y.year), p: (y.values.producao ?? NaN) / 1000, c: (y.values.consumo ?? NaN) / 1000 }))}><CartesianGrid vertical={false} stroke="#e2e6e1" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} width={48} domain={['auto', 'auto']} /><Tooltip formatter={(v) => `${formatNumber(Number(v), 1)} ${u}`} /><Legend wrapperStyle={{ fontSize: 12 }} /><Line dataKey="p" name="Produção" stroke={A} strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} /><Line dataKey="c" name="Consumo" stroke={B} strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>}
        <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-4 py-2 font-medium sm:px-5">Em {u}</th>{years.map((y) => <th key={y.year} className="px-3 py-2 text-right font-medium">{marketYear(y.year)}<span className="block font-normal">{KIND_LABEL[y.kind]}</span></th>)}</tr></thead>
          <tbody className="divide-y divide-line">{METRICS.map(([k, l]) => <tr key={k}><th className="px-4 py-2 text-left font-normal sm:px-5">{l}</th>{years.map((y) => <td key={y.year} className="px-3 py-2 text-right tabular">{y.values[k] === undefined ? '' : formatNumber(y.values[k]! / 1000, 1)}</td>)}</tr>)}
            <tr><th className="px-4 py-2 text-left font-medium sm:px-5">Estoque sobre consumo</th>{years.map((y) => <td key={y.year} className="px-3 py-2 text-right font-medium tabular">{y.stockUse === null ? '' : `${formatNumber(y.stockUse, 1)}%`}</td>)}</tr></tbody></table></div>
        {years.length < 5 && <p className="px-4 py-2 text-xs text-muted sm:px-5">As safras anteriores ainda estão chegando da fonte.</p>}
        <Source url={ref?.source_url?.startsWith('https://api.') ? 'https://apps.fas.usda.gov/psdonline/' : ref?.source_url}>{src}</Source></Card>
      <div className="grid gap-5 lg:grid-cols-3">{([['producao', 'Quem mais produz'], ['exportacao', 'Quem mais exporta'], ['importacao', 'Quem mais compra']] as const).map(([k, title]) => { const t = topCountries(rows, k); return (
        <Card key={k}><CardHeader title={title} description={t.items.length ? `Safra ${marketYear(t.year)}` : undefined} />{t.items.length ? <ul className="space-y-3 p-4 text-sm sm:p-5">{t.items.map((c) => <li key={c.name}><div className="flex justify-between gap-2"><span>{c.name}</span><span className="tabular">{formatNumber(c.value / 1000, 1)} {u}{c.share !== null && <span className="text-muted"> ({formatNumber(c.share, 0)}%)</span>}</span></div><div className="mt-1 h-1.5 rounded-full bg-black/[0.06]"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(c.value / t.items[0].value) * 100}%` }} /></div></li>)}</ul> : pending('Os países')}</Card>) })}</div>
    </div>
  )
}

export function TradeView({ commodity }: { commodity: string }) {
  const q = useQuery({ queryKey: ['world-trade', commodity], staleTime: 3600_000, queryFn: () => fetchAll<Trade>((a, b) => supabase.from('trade_flows').select('*').eq('commodity', commodity).order('year').order('flow').order('month').order('country').range(a, b)) })
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (q.isLoading) return <LoadingRows />
  const rows = q.data ?? [], ex = destinations(rows, 'exportacao'), im = destinations(rows, 'importacao'), mo = monthly(rows), mt = (kg: number) => `${formatNumber(kg / 1e9, kg < 1e8 ? 3 : 1)} mi t`
  if (!ex.items.length) return <Card>{pending('Os números de exportação')}</Card>
  const full = ex.byYear.filter((y) => !y.partial).at(-1), top = ex.items[0], until = ex.partial ? `janeiro a ${formatDate(ex.partial).slice(3, 5)}/${ex.year}` : String(ex.year), ref = rows[0]
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Exportado em ${ex.year}`} value={mt(ex.total)} hint={ex.partial ? `Até ${formatDate(ex.partial)}` : 'Ano completo'} />
        <StatCard label="Preço médio de embarque" value={`US$ ${formatNumber(ex.usd / (ex.total / 1000), 0)}/t`} hint="Valor FOB dividido pelo peso" />
        <StatCard label="Maior comprador" value={top.country} hint={`${formatNumber(top.share, 0)}% do volume`} />
        {full && <StatCard label={`Ano completo de ${full.year}`} value={mt(full.t * 1000)} hint={`US$ ${formatNumber(full.usd / 1e9, 1)} bi`} />}
      </div>
      {mo.years.length > 0 && <Card className="min-w-0"><CardHeader title="Exportação por mês" description="Milhões de toneladas" /><div className="h-64 p-4"><ResponsiveContainer><BarChart data={mo.data} barGap={2}><CartesianGrid vertical={false} stroke="#e2e6e1" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} width={40} /><Tooltip formatter={(v) => `${formatNumber(Number(v), 2)} mi t`} cursor={{ fill: 'rgba(0,0,0,.04)' }} /><Legend wrapperStyle={{ fontSize: 12 }} />{mo.years.map((y, i) => <Bar key={y} dataKey={String(y)} fill={i === mo.years.length - 1 ? A : B} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />)}</BarChart></ResponsiveContainer></div></Card>}
      <DataTable rows={ex.items} rowKey={(r) => r.country} pageSize={10} exportName={`Destinos da exportação ${commodity} ${ex.year}`} columns={[
        { key: 'c', header: 'Destino', primary: true, value: (r) => r.country, cell: (r) => <span className="font-medium">{r.country}</span> },
        { key: 'k', header: 'Volume (mil t)', align: 'right', sortable: true, value: (r) => r.kg / 1e6, cell: (r) => formatNumber(r.kg / 1e6, 1) },
        { key: 's', header: 'Participação', align: 'right', sortable: true, value: (r) => r.share, cell: (r) => `${formatNumber(r.share, 1)}%` },
        { key: 'p', header: `Participação em ${ex.base}`, align: 'right', value: (r) => r.prevShare, cell: (r) => (r.prevShare === null ? 'Não comprou' : `${formatNumber(r.prevShare, 1)}%`) },
        { key: 'u', header: 'US$ milhões', align: 'right', sortable: true, value: (r) => r.usd / 1e6, cell: (r) => formatNumber(r.usd / 1e6, 1) }]} />
      {im.items.length > 0 && <p className="text-sm">O Brasil também importou {mt(im.total)} em {im.year}, principalmente de {im.items.slice(0, 3).map((x) => x.country).join(', ')}.</p>}
      <div className="card [&>p]:border-0"><Source url={ref.source_url}>Fonte: {ref.source}. Período: {until}. Buscado em {formatDateTime(ref.fetched_at)}. Dados históricos de embarque.</Source></div>
    </div>
  )
}
