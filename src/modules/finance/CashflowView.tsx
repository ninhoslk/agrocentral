import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Landmark, Plus } from 'lucide-react'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { StatCard } from '@/components/ui/layout'
import { Badge, Button, Card, CardHeader, Skeleton } from '@/components/ui/primitives'
import { ResourceFormDialog, type FieldDef } from '@/components/forms/ResourceForm'
import { useLookups, toOptions } from '@/hooks/useLookups'
import { cn } from '@/lib/cn'
import { formatBRL, formatDate, formatPct, toISODate } from '@/lib/format'
import { useFinanceOverview } from '@/modules/ai/useAIFinance'
import { db } from '@/modules/equipment/MaintenancePlans'

const monthLabel = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '')

/** Fluxo de caixa: 12 meses realizados + 12 meses previstos, com saldo projetado. Números do núcleo determinístico. */
export function CashflowView() {
  const ov = useFinanceOverview()
  const [scenario, setScenario] = useState<'conservador' | 'realista' | 'otimista'>('realista')
  if (ov.isLoading) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
  if (!ov.data) return <Card className="p-4 text-sm text-muted">Não foi possível calcular o fluxo de caixa. {(ov.error as Error | null)?.message}</Card>
  const o = ov.data.overview
  const p = o.projections
  const sc = o.scenarios.find((s) => s.name === scenario)!
  const adj = { conservador: { r: 0.9, c: 1.1 }, realista: { r: 1, c: 1 }, otimista: { r: 1.1, c: 0.95 } }[scenario]
  let cash = o.availability.cash
  const future = p.months.map((m) => { const revenue = m.revenue * adj.r, expense = m.expense * adj.c; cash += revenue - expense; return { ...m, revenue, expense, net: revenue - expense, cumulativeCash: cash } })
  const low = Math.min(o.availability.cash, ...future.map((m) => m.cumulativeCash))

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Saldo disponível" value={formatBRL(o.availability.cash)} hint="saldo das contas" />
        <StatCard label="A receber" value={formatBRL(o.open.receivable)} hint={`${formatBRL(o.open.receivable_30)} em 30 dias`} tone="good" />
        <StatCard label="A pagar" value={formatBRL(o.open.payable)} hint={o.open.payable_overdue ? <span className="text-danger">{formatBRL(o.open.payable_overdue)} vencido</span> : 'nada vencido'} tone="bad" />
        <StatCard label="Dívidas (financiamentos)" value={formatBRL(o.debt.open)} hint={o.debt.next ? `próxima ${formatBRL(o.debt.next.amount)} em ${formatDate(o.debt.next.due)}` : 'sem parcelas em aberto'} />
        <StatCard label={`Resultado ${o.today.slice(0, 4)} (caixa)`} value={formatBRL(o.periods.year.net)} hint={`entrou ${formatBRL(o.periods.year.revenue)} · saiu ${formatBRL(o.periods.year.expense)}`} tone={o.periods.year.net >= 0 ? 'good' : 'bad'} />
      </div>

      <Card className="min-w-0">
        <CardHeader title="Próximos 12 meses" description="Previsão de entradas, saídas e saldo. Estimativa, não garantia."
          actions={<div className="flex gap-1">{(['conservador', 'realista', 'otimista'] as const).map((k) => (
            <Button key={k} size="sm" variant={scenario === k ? 'primary' : 'ghost'} onClick={() => setScenario(k)}>{k[0].toUpperCase() + k.slice(1)}</Button>
          ))}</div>} />
        <div className="grid grid-cols-2 gap-3 border-b border-line p-4 text-sm sm:grid-cols-4">
          <div><div className="text-xs text-muted">Entradas previstas</div><div className="font-semibold text-ok">{formatBRL(sc.next12.revenue)}</div></div>
          <div><div className="text-xs text-muted">Saídas previstas</div><div className="font-semibold text-danger">{formatBRL(sc.next12.expense)}</div></div>
          <div><div className="text-xs text-muted">Resultado previsto</div><div className={cn('font-semibold', sc.next12.net >= 0 ? 'text-ok' : 'text-danger')}>{formatBRL(sc.next12.net)}</div></div>
          <div><div className="text-xs text-muted">Menor saldo no período</div><div className={cn('font-semibold', low < 0 ? 'text-danger' : '')}>{formatBRL(low)}</div>{low < 0 && <div className="text-[11px] text-danger">precisa de {formatBRL(-low)} de capital de giro</div>}</div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="px-4 py-2 font-medium">Mês</th><th className="px-2 py-2 text-right font-medium">Entradas</th><th className="px-2 py-2 text-right font-medium">Saídas</th><th className="px-2 py-2 text-right font-medium">Resultado</th><th className="px-4 py-2 text-right font-medium">Saldo previsto</th></tr></thead>
            <tbody className="divide-y divide-line">
              {future.map((m) => (
                <tr key={m.month}>
                  <td className="px-4 py-2 capitalize">{monthLabel(m.month)}{m.method === 'agendado' && <Badge tone="blue" className="ml-2">agendado</Badge>}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-ok">{formatBRL(m.revenue)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-danger">{formatBRL(m.expense)}</td>
                  <td className={cn('px-2 py-2 text-right tabular-nums', m.net >= 0 ? 'text-ok' : 'text-danger')}>{formatBRL(m.net)}</td>
                  <td className={cn('px-4 py-2 text-right font-medium tabular-nums', m.cumulativeCash < 0 && 'text-danger')}>{formatBRL(m.cumulativeCash)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="space-y-0.5 border-t border-line p-4 text-[11px] text-muted">{[...p.premises, ...p.insufficient].map((x) => <li key={x}>• {x}</li>)}</ul>
      </Card>

      <Card className="min-w-0">
        <CardHeader title="Últimos 12 meses (realizado)" description="O que de fato entrou e saiu (pago e recebido)." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="px-4 py-2 font-medium">Mês</th><th className="px-2 py-2 text-right font-medium">Recebido</th><th className="px-2 py-2 text-right font-medium">Pago</th><th className="px-4 py-2 text-right font-medium">Resultado</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[...o.pastMonths].reverse().map((m) => (
                <tr key={m.month}>
                  <td className="px-4 py-2 capitalize">{monthLabel(m.month)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatBRL(m.revenue)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatBRL(m.expense)}</td>
                  <td className={cn('px-4 py-2 text-right font-medium tabular-nums', m.net >= 0 ? 'text-ok' : 'text-danger')}>{formatBRL(m.net)}{m.revenue > 0 && <span className="ml-1 text-[10px] text-muted">({formatPct((m.net / m.revenue) * 100, 0)})</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

interface Loan { id: string; lender: string; kind: string; principal: number; rate_month_pct: number; installments: number; amortization: string; open_amount: number; paid_amount: number; open_count: number; next_due: string | null; next_amount: number | null; total_interest: number; is_demo: boolean }
const LOAN_KINDS = [{ value: 'custeio', label: 'Custeio' }, { value: 'investimento', label: 'Investimento' }, { value: 'maquinas', label: 'Máquinas (Finame)' }, { value: 'comercializacao', label: 'Comercialização' }, { value: 'pessoal', label: 'Pessoal' }, { value: 'outro', label: 'Outro' }]

/** Financiamentos: cadastro em um formulário; as parcelas viram contas a pagar automaticamente. */
export function LoansView() {
  const { orgId, farmId, can } = useCurrentOrg()
  const lk = useLookups()
  const [open, setOpen] = useState(false)
  const q = useQuery({ queryKey: ['loans', orgId], queryFn: () => unwrap(db.from('loans_v').select('*').eq('organization_id', orgId).order('next_due', { ascending: true, nullsFirst: false })) as Promise<Loan[]> })
  const create = useAppMutation(async (v: Record<string, unknown>) => unwrap(db.rpc('create_loan', { p: { ...v, organization_id: orgId } })),
    { invalidate: [['loans'], ['finance'], ['transactions'], ['ai-finance'], ['dashboard']], success: 'Financiamento cadastrado. As parcelas já estão em Contas a pagar.' })
  const loans = q.data ?? []
  const openTotal = loans.reduce((a, l) => a + Number(l.open_amount), 0)
  const fields: FieldDef[] = [
    { name: 'lender', label: 'Banco / credor', type: 'text', required: true, maxLength: 120, span: 2, placeholder: 'Ex.: Banco do Brasil — custeio soja' },
    { name: 'kind', label: 'Tipo', type: 'select', required: true, options: LOAN_KINDS, span: 1 },
    { name: 'principal', label: 'Valor contratado', type: 'money', required: true, min: 1, span: 1 },
    { name: 'rate_month_pct', label: 'Juros ao mês', type: 'number', min: 0, max: 20, step: 0.01, suffix: '%', span: 1 },
    { name: 'installments', label: 'Parcelas', type: 'number', required: true, min: 1, max: 360, span: 1 },
    { name: 'amortization', label: 'Como paga', type: 'select', required: true, span: 1, options: [{ value: 'price', label: 'Parcelas iguais (Price)' }, { value: 'sac', label: 'Parcelas decrescentes (SAC)' }, { value: 'unica', label: 'Tudo no final (parcela única)' }] },
    { name: 'contract_date', label: 'Data do contrato', type: 'date', required: true, span: 1 },
    { name: 'first_due', label: 'Primeiro vencimento', type: 'date', required: true, span: 1, hint: 'Na parcela única, conte os meses até o vencimento em "Parcelas".' },
    { name: 'account_id', label: 'Conta', type: 'select', options: toOptions(lk.accounts.data, (x) => x.name), span: 2 },
    { name: 'register_inflow', label: 'Registrar a entrada do dinheiro na conta', type: 'checkbox', span: 3 },
    { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 1000, span: 3 },
  ]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Dívida em aberto" value={formatBRL(openTotal)} tone={openTotal ? 'bad' : 'default'} />
        <StatCard label="Contratos ativos" value={loans.filter((l) => Number(l.open_amount) > 0).length} />
        <StatCard label="Juros totais contratados" value={formatBRL(loans.reduce((a, l) => a + Math.max(0, Number(l.total_interest)), 0))} />
        <StatCard label="Já pago" value={formatBRL(loans.reduce((a, l) => a + Number(l.paid_amount), 0))} tone="good" />
      </div>
      <Card className="min-w-0">
        <CardHeader title="Financiamentos e empréstimos" actions={can('finance', 'create') && <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Novo financiamento</Button>} />
        <ul className="divide-y divide-line">
          {q.isLoading && <li className="p-4 text-sm text-muted">Carregando…</li>}
          {!q.isLoading && !loans.length && <li className="p-4 text-sm text-muted">Nenhum financiamento. Cadastre um e as parcelas entram sozinhas em Contas a pagar.</li>}
          {loans.map((l) => {
            const pct = Number(l.paid_amount) + Number(l.open_amount) > 0 ? (Number(l.paid_amount) / (Number(l.paid_amount) + Number(l.open_amount))) * 100 : 0
            return (
              <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                <Landmark className="h-5 w-5 shrink-0 text-brand-700" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{l.lender}</div>
                  <div className="text-xs text-muted">{LOAN_KINDS.find((k) => k.value === l.kind)?.label} · {formatBRL(l.principal)} a {Number(l.rate_month_pct).toLocaleString('pt-BR')}% a.m. · {l.open_count} parcela(s) em aberto</div>
                  <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line"><div className="h-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold tabular-nums">{formatBRL(l.open_amount)}</div>
                  <div className="text-[11px] text-muted">{l.next_due ? `próx. ${formatBRL(l.next_amount)} · ${formatDate(l.next_due)}` : 'quitado'}</div>
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
      <ResourceFormDialog open={open} onOpenChange={setOpen} title="Novo financiamento" fields={fields}
        defaults={{ kind: 'custeio', amortization: 'price', installments: 12, rate_month_pct: 0.8, contract_date: toISODate(), first_due: toISODate(new Date(Date.now() + 30 * 86_400_000)), account_id: lk.accounts.data?.[0]?.id, farm_id: farmId, register_inflow: false }}
        onSubmit={(v) => create.mutateAsync({ ...v, farm_id: farmId })} />
    </div>
  )
}
