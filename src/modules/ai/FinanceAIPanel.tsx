import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronRight, Info, Sparkles, TrendingDown } from 'lucide-react'
import { Card, Skeleton } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { formatBRL, formatDate, formatPct } from '@/lib/format'
import { AIChat, AIText } from './AIChat'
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

/** Tela que resolve cada aviso, a partir da origem informada pelo servidor. */
const ROUTES: [RegExp, string][] = [
  [/→ Aprovar/, ''], [/^Compras → Entregas/, '/compras?aba=entregas'], [/^Estoque → Lotes/, '/estoque?aba=lotes'], [/^Estoque/, '/estoque'], [/^Safras → Contratos/, '/safras?aba=contratos'], [/^Safras/, '/safras'], [/^Máquinas/, '/maquinas'],
  [/financiamentos/, '/financeiro?aba=financiamentos'], [/receitas pendentes/, '/financeiro?aba=receber'], [/^Orçamento/, '/orcamento'], [/pendentes|contas a pagar|mesmo fornecedor/, '/financeiro?aba=pagar'], [/.*/, '/financeiro'],
]
export const alertRoute = (source: string) => (/→ Aprovar/.test(source) ? (source.startsWith('Compras') ? '/compras?aba=aprovar' : '/financeiro?aba=aprovar') : ROUTES.slice(1).find(([re]) => re.test(source))![1])

/** Painel financeiro inteligente: números grandes (determinísticos) + resumo da IA + alertas + chat. */
export function FinanceAIPanel() {
  const ov = useFinanceOverview()
  const configured = ov.data?.ai?.configured ?? false
  const brief = useDailyBrief(configured)
  if (ov.isLoading) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
  if (ov.isError || !ov.data) return <Card className="p-4 text-sm text-muted">Não foi possível carregar a análise financeira. {(ov.error as Error | null)?.message}</Card>
  const o = ov.data.overview
  const a = o.availability, y = o.yesterday, m = o.periods.month, b = o.budget, py = o.projections.year

  return (
    <section className="min-w-0 max-w-full space-y-4 overflow-hidden">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Big label="Pode gastar hoje" value={formatBRL(a.spendable)} hint="depois das contas e da reserva" tone="brand" />
        <Big label="Dinheiro em conta" value={formatBRL(a.cash)} hint={a.missing[0] ? 'faltam dados, veja abaixo' : undefined} />
        <Big label="Contas vencidas" value={formatBRL(o.open.payable_overdue)} tone={o.open.payable_overdue > 0 ? 'bad' : 'ok'} />
        <Big label="A pagar em 30 dias" value={formatBRL(o.open.payable_30)} hint={`${formatBRL(o.open.payable_7)} em 7 dias`} />
      </div>
      <details className="rounded-xl border border-line bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Mais números do mês e do ano</summary>
        <div className="grid grid-cols-2 gap-2 border-t border-line p-3 sm:gap-3 md:grid-cols-3">
          <Big label={`Ontem${y ? ` (${formatDate(y.date)})` : ''}`} value={formatBRL(y?.net ?? 0)} hint={y ? `recebido ${formatBRL(y.received)}, pago ${formatBRL(y.paid)}` : 'sem movimento'} tone={(y?.net ?? 0) >= 0 ? 'ok' : 'bad'} />
          <Big label="Resultado do mês" value={formatBRL(m.net)} hint={m.marginPct === null ? 'recebido menos pago' : `margem ${formatPct(m.marginPct)}`} tone={m.net >= 0 ? 'ok' : 'bad'} />
          <Big label="Recebido no mês" value={formatBRL(m.revenue)} hint={`mais ${formatBRL(m.receivableOpen)} a receber`} />
          <Big label="Pago no mês" value={formatBRL(m.expense)} hint={`mais ${formatBRL(m.payableOpen)} a pagar`} />
          <Big label="Orçamento" value={b ? (b.executionPct === null ? '—' : `${formatPct(b.executionPct)} usado`) : 'Sem orçamento'} hint={b ? `${formatBRL(b.realizedExpense)} de ${formatBRL(b.plannedExpense)}` : undefined} tone={b && b.overBudget.length ? 'bad' : undefined} />
          <Big label="Estimativa do ano" value={formatBRL(py.net)} hint={o.projections.insufficient.length ? 'poucos dados: estimativa fraca' : 'estimativa, não garantia'} tone={py.net >= 0 ? 'ok' : 'bad'} />
          {a.missing.length > 0 && <div className="col-span-full text-xs text-muted">{a.missing.map((x) => <p key={x}>{x}</p>)}</div>}
        </div>
      </details>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Card className="min-w-0">
          <h2 className="px-4 pb-1 pt-4 text-sm font-semibold">Para resolver</h2>
          <ul className="divide-y divide-line">
            {o.alerts.filter((al) => al.tone !== 'info' || /→ Aprovar/.test(al.source)).slice(0, 7).map((al, i) => {
              const [Icon, cls] = TONE[al.tone]
              return (
                <li key={i}><Link to={alertRoute(al.source)} title={`Fonte: ${al.source}`} className="flex items-start gap-2.5 px-4 py-3 hover:bg-black/[0.03]">
                  <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', cls)} aria-hidden />
                  <span className="min-w-0 flex-1 break-words"><span className="block text-sm font-medium">{al.title}</span><span className="block text-xs text-muted">{al.detail}</span></span>
                  <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                </Link></li>
              )
            })}
            {!o.alerts.length && <li className="px-4 pb-4 text-sm text-muted">Nada pendente.</li>}
          </ul>
        </Card>
        <Card className="min-w-0 p-3 sm:p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-brand-700" />AgroCentral IA</h2>
          {configured ? (
            brief.isLoading ? <Skeleton className="h-20" /> : brief.data?.text ? <div className="mb-4 break-words rounded-xl bg-brand-50/60 p-3"><AIText text={brief.data.text} /></div>
              : <p className="mb-4 text-xs text-muted">{brief.data?.error ?? (brief.error as Error | null)?.message ?? 'Resumo indisponível.'}</p>
          ) : <p className="mb-4 rounded-xl bg-warn/10 p-3 text-xs">A IA ainda não está configurada. Os números acima são calculados normalmente.</p>}
          <AIChat compact suggestions={ov.data.suggestions} />
        </Card>
      </div>
    </section>
  )
}
