import { useMemo, useState } from 'react'
import { Bar, CartesianGrid, Legend, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { StatCard } from '@/components/ui/layout'
import { Card, CardHeader, Select, Skeleton } from '@/components/ui/primitives'
import { EmptyState } from '@/components/feedback/states'
import { useLookups } from '@/hooks/useLookups'
import { byCategory, monthlyCashflow, summarize } from '@/lib/finance'
import { formatBRL, formatNumber, toISODate } from '@/lib/format'
import type { Tx } from './FinancePage'

/** Resumo do período: o que entrou, saiu, falta receber e pagar. */
export function SummaryView({ txs, loading }: { txs: Tx[]; loading: boolean }) {
  const { farmId, farms } = useCurrentOrg()
  const lk = useLookups()
  const [by, setBy] = useState<'categoria' | 'fazenda' | 'safra'>('categoria')
  const s = useMemo(() => summarize(txs, toISODate()), [txs])
  const flow = useMemo(() => monthlyCashflow(txs).map((m) => ({ ...m, label: `${m.month.slice(5)}/${m.month.slice(2, 4)}` })), [txs])
  const groups = useMemo(() => {
    const farm = new Map(farms.map((f) => [f.id, f.name])), season = new Map((lk.seasons.data ?? []).map((x) => [x.id, x.name]))
    return byCategory(txs.map((t) => ({ ...t, category_name: by === 'categoria' ? t.category_name : by === 'fazenda' ? farm.get(t.farm_id ?? '') ?? 'Sem fazenda' : season.get(t.season_id ?? '') ?? 'Sem safra' })), 'despesa')
  }, [txs, by, farms, lk.seasons.data])
  const area = farms.filter((f) => !farmId || f.id === farmId).reduce((a, f) => a + Number(f.total_area_ha ?? 0), 0)
  if (loading) return <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Recebido" value={formatBRL(s.revenue - s.receivable)} tone="good" />
        <StatCard label="Pago" value={formatBRL(s.expense - s.payable)} />
        <StatCard label="Saldo do período" value={formatBRL(s.cashBalance)} tone={s.cashBalance >= 0 ? 'good' : 'bad'} hint="recebido menos pago" />
        <StatCard label="A receber" value={formatBRL(s.receivable)} hint={s.overdueReceivable ? <span className="text-danger">{formatBRL(s.overdueReceivable)} atrasado</span> : 'nada atrasado'} />
        <StatCard label="A pagar" value={formatBRL(s.payable)} hint={s.overduePayable ? <span className="text-danger">{formatBRL(s.overduePayable)} vencido</span> : 'nada vencido'} />
        <StatCard label="Despesa por hectare" value={area ? formatBRL(s.expense / area) : 'Sem área'} hint={area ? `${formatNumber(area)} ha` : 'informe a área da fazenda'} />
      </div>
      <Card>
        <CardHeader title="Entradas e saídas por mês" />
        <div className="h-64 p-4">
          {flow.length ? (
            <ResponsiveContainer>
              <ComposedChart data={flow}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${formatNumber(v / 1000, 0)} mil`} width={64} /><Tooltip formatter={(v) => formatBRL(Number(v))} /><Legend />
                <Bar dataKey="receitas" name="Entradas" fill="#3b8250" radius={[4, 4, 0, 0]} /><Bar dataKey="despesas" name="Saídas" fill="#b42318" radius={[4, 4, 0, 0]} />
                <Line dataKey="saldo" name="Saldo do mês" stroke="#14532d" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : <EmptyState title="Sem lançamentos no período" />}
        </div>
      </Card>
      <Card>
        <CardHeader title="Despesas" actions={<Select aria-label="Agrupar despesas" value={by} onChange={(e) => setBy(e.target.value as typeof by)}><option value="categoria">Por categoria</option><option value="fazenda">Por fazenda</option><option value="safra">Por safra</option></Select>} />
        {groups.length ? <ul className="divide-y divide-line">{groups.slice(0, 12).map((c) => <li key={c.name} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm sm:px-5"><span className="min-w-0 break-words">{c.name}</span><span className="shrink-0 tabular"><span className="font-medium">{formatBRL(c.value)}</span><span className="ml-2 inline-block w-10 text-right text-xs text-muted">{formatNumber(s.expense ? (c.value / s.expense) * 100 : 0, 0)}%</span></span></li>)}
          {groups.length > 12 && <li className="px-5 py-2.5 text-xs text-muted">e mais {groups.length - 12}</li>}</ul> : <EmptyState title="Sem despesas no período" />}
      </Card>
    </div>
  )
}
