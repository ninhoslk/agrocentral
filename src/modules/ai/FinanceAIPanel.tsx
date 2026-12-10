import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Info, LineChart, Sparkles, TrendingDown, Wrench } from 'lucide-react'
import { Card, Skeleton } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { formatBRL, formatDate, formatPct } from '@/lib/format'
import { AIChat, AIText } from './AIChat'
import { NewsList } from './NewsList'
import { useDailyBrief, useFinanceOverview } from './useAIFinance'

function Big({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'ok' | 'bad' | 'brand' }) {
  return (
    <div className={cn('min-w-0 rounded-2xl border border-line bg-surface p-3 sm:p-4', tone === 'brand' && 'border-brand-200 bg-brand-50')}>
      <div className="truncate text-[11px] font-medium text-muted sm:text-xs">{label}</div>
      <div className={cn('mt-1 break-words text-base font-bold leading-tight tracking-tight tabular-nums sm:text-2xl', tone === 'ok' && 'text-ok', tone === 'bad' && 'text-danger', tone === 'brand' && 'text-brand-800')}>{value}</div>
      {hint && <div className="mt-0.5 break-words text-[10px] text-muted sm:text-[11px]">{hint}</div>}
    </div>
  )
}

const TONE = { bad: [AlertTriangle, 'text-danger'], warn: [TrendingDown, 'text-warn'], good: [CheckCircle2, 'text-ok'], info: [Info, 'text-info'] } as const

/** Painel financeiro inteligente: números grandes (determinísticos) + resumo da IA + alertas + chat. */
export function FinanceAIPanel() {
  const ov = useFinanceOverview()
  const configured = ov.data?.ai?.configured ?? false
  const brief = useDailyBrief(configured)
  if (ov.isLoading) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
  if (ov.isError || !ov.data) return <Card className="p-4 text-sm text-muted">Não foi possível carregar a análise financeira. {(ov.error as Error | null)?.message}</Card>
  const o = ov.data.overview
  const a = o.availability, y = o.yesterday, m = o.periods.month, b = o.budget, py = o.projections.year
  const ops = o.operations as typeof o.operations | undefined

  return (
    <section className="min-w-0 max-w-full space-y-4 overflow-hidden">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-5">
        <Big label="Pode gastar hoje" value={formatBRL(a.spendable)} hint="livre após contas e reserva" tone="brand" />
        <Big label="Disponível em caixa" value={formatBRL(a.cash)} hint={a.missing[0] ? 'veja as premissas' : 'saldo das contas'} />
        <Big label="Contas vencidas" value={formatBRL(o.open.payable_overdue)} hint={o.open.payable_overdue > 0 ? 'pagar o quanto antes' : 'nada vencido'} tone={o.open.payable_overdue > 0 ? 'bad' : 'ok'} />
        <Big label="A pagar em 30 dias" value={formatBRL(o.open.payable_30)} hint={`${formatBRL(o.open.payable_7)} nos próximos 7 dias`} />
        <Big label={`Ontem${y ? ` (${formatDate(y.date)})` : ''}`} value={formatBRL(y?.net ?? 0)} hint={y ? `recebido ${formatBRL(y.received)} · pago ${formatBRL(y.paid)}` : 'sem movimento'} tone={(y?.net ?? 0) >= 0 ? 'ok' : 'bad'} />
        <Big label="Lucro do mês (caixa)" value={formatBRL(m.net)} hint={`margem ${m.marginPct === null ? '—' : formatPct(m.marginPct)}`} tone={m.net >= 0 ? 'ok' : 'bad'} />
        <Big label="Faturamento do mês" value={formatBRL(m.revenue)} hint={`+ ${formatBRL(m.receivableOpen)} a receber`} />
        <Big label="Despesas do mês" value={formatBRL(m.expense)} hint={`+ ${formatBRL(m.payableOpen)} a pagar`} />
        <Big label="Orçamento" value={b ? (b.executionPct === null ? '—' : `${formatPct(b.executionPct)} executado`) : 'Sem orçamento'} hint={b ? `${formatBRL(b.realizedExpense)} de ${formatBRL(b.plannedExpense)}` : undefined} tone={b && b.overBudget.length ? 'bad' : undefined} />
        <Big label="Projeção do ano" value={formatBRL(py.net)} hint={o.projections.insufficient.length ? 'dados insuficientes: estimativa fraca' : 'lucro estimado (realista)'} tone={py.net >= 0 ? 'ok' : 'bad'} />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="min-w-0 p-3 sm:p-4">
          <div className="mb-2 flex items-center justify-between text-sm font-semibold"><span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-brand-700" />Máquinas</span><Link to="/maquinas" className="text-xs font-normal text-brand-700 underline">ver</Link></div>
          {ops?.items.length ? (
            <ul className="space-y-2">{ops.items.slice(0, 4).map((m, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', m.situation === 'atrasada' ? 'bg-danger' : 'bg-warn')} />
                <span className="min-w-0"><span className="block truncate font-medium">{m.equipment_name}</span><span className="block text-xs text-muted">{m.item} · {m.due}</span></span>
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">{ops ? 'Nenhuma manutenção atrasada ou próxima.' : 'Sem lembretes de manutenção.'}</p>}
        </Card>
        <Card className="min-w-0 p-3 sm:p-4">
          <div className="mb-2 flex items-center justify-between text-sm font-semibold"><span className="flex items-center gap-2"><LineChart className="h-4 w-4 text-brand-700" />Mercado</span><Link to="/mercado" className="text-xs font-normal text-brand-700 underline">ver</Link></div>
          {o.market?.length ? (
            <ul className="space-y-1.5">{o.market.slice(0, 5).map((q) => (
              <li key={q.name} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{q.name}</span>
                <span className="shrink-0 tabular-nums">{q.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}{q.change_pct !== null && <span className={cn('ml-1.5 text-xs', q.change_pct >= 0 ? 'text-ok' : 'text-danger')}>{q.change_pct >= 0 ? '▲' : '▼'}{Math.abs(q.change_pct).toLocaleString('pt-BR')}%</span>}</span>
              </li>
            ))}<li className="pt-1 text-[10px] text-muted">variação em ~30 dias · {o.market[0].source}</li></ul>
          ) : <p className="text-xs text-muted">Sem cotações recentes.</p>}
        </Card>
        <Card className="min-w-0 p-3 sm:p-4">
          <div className="mb-2 text-sm font-semibold">Notícias que afetam o agro</div>
          <NewsList limit={3} compact />
        </Card>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="min-w-0 p-3 sm:p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-brand-700" />AgroCentral IA</div>
          {configured ? (
            brief.isLoading ? <Skeleton className="h-20" /> : brief.data?.text ? <div className="mb-4 break-words rounded-xl bg-brand-50/60 p-3"><AIText text={brief.data.text} /></div>
              : <p className="mb-4 text-xs text-muted">{brief.data?.error ?? (brief.error as Error | null)?.message ?? 'Resumo indisponível.'}</p>
          ) : <p className="mb-4 rounded-xl bg-warn/10 p-3 text-xs">A IA ainda não está configurada (segredo <code>AI_API_KEY</code> da Edge Function). Os números acima já são calculados normalmente.</p>}
          <AIChat compact suggestions={ov.data.suggestions} />
        </Card>
        <Card className="min-w-0 p-3 sm:p-4">
          <div className="mb-2 flex items-center justify-between text-sm font-semibold">Alertas<Link to="/agroia" className="text-xs font-normal text-brand-700 underline">abrir IA</Link></div>
          <ul className="space-y-2.5">
            {o.alerts.slice(0, 6).map((al, i) => {
              const [Icon, cls] = TONE[al.tone]
              return (
                <li key={i} className="flex gap-2">
                  <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', cls)} />
                  <div className="min-w-0 flex-1 break-words"><div className="text-sm font-medium">{al.title}</div><div className="text-xs text-muted">{al.detail}</div><div className="text-[10px] text-muted/80">Fonte: {al.source}</div></div>
                </li>
              )
            })}
            {!o.alerts.length && <li className="text-sm text-muted">Nenhum alerta. Cadastre lançamentos no Financeiro para ativar a análise.</li>}
          </ul>
          {a.missing.length > 0 && <div className="mt-3 border-t border-line pt-2 text-[11px] text-muted">{a.missing.map((x) => <p key={x}>• {x}</p>)}</div>}
        </Card>
      </div>
    </section>
  )
}
