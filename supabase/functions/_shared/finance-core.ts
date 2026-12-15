/**
 * AgroCentral IA — núcleo financeiro determinístico.
 *
 * Recebe os agregados de public.ai_finance_facts (Financeiro = realizado, Orçamento = planejado)
 * e calcula resumo do dia, disponibilidade de caixa, projeções, cenários e alertas.
 * TypeScript puro, sem dependências: roda na Edge Function (Deno) e nos testes (Vitest).
 * A IA nunca calcula: ela só recebe o resultado daqui e explica.
 */

export interface DailyFact { day: string; rec_paid: number; exp_paid: number; rec_issued: number; exp_issued: number }
export interface MonthlyFact { month: string; rec_paid: number; exp_paid: number; rec_open: number; exp_open: number; rec_accrual: number; exp_accrual: number }
export interface Facts {
  today: string
  farm_filtered: boolean
  daily: DailyFact[]
  monthly: MonthlyFact[]
  open: { payable: number; payable_overdue: number; payable_7: number; payable_30: number; receivable: number; receivable_overdue: number; receivable_30: number; payable_count: number; receivable_count: number }
  categories: { name: string; month_total: number; avg_prev3: number }[]
  top_expenses: { description: string; category: string; amount: number; status: string; due_date: string }[]
  cash: { accounts: number; balance: number; paid_without_account: number }
  budget: null | {
    lines: number; planned_expense: number; planned_revenue: number; planned_investment: number; realized_linked: number; pending_investment: number
    pending_by_month: Record<string, number>; revenue_pending_by_month: Record<string, number>
    categories: { name: string; planned: number; realized: number }[]; crops: { name: string; planned: number }[]
  }
  budget_access: boolean
  /** extras opcionais lidos pela Edge Function (cada um respeita o RLS do usuário) */
  maintenance?: MaintenanceFact[]
  loans?: LoanFact[]
  market?: MarketFact[]
  news?: NewsFact[]
}
export interface MaintenanceFact { item: string; equipment_name: string; situation: 'atrasada' | 'proxima' | 'em_dia'; remaining_hours: number | null; remaining_km: number | null; remaining_days: number | null; next_date: string | null }
export interface LoanFact { lender: string; principal: number; open_amount: number; open_count: number; next_due: string | null; next_amount: number | null; rate_month_pct: number }
export interface MarketFact { name: string; unit: string; value: number; change_pct: number | null; observed_at: string; source: string; status: string }
export interface NewsFact { title: string; source: string; date: string; link: string; topic: string }

export interface Options {
  /** meses de despesa média mantidos como reserva mínima (padrão 1) */
  reserveMonths?: number
  /** horizonte (dias) dos compromissos considerados no "posso gastar" (padrão 30) */
  horizonDays?: number
  /** simulação: gasto adicional hoje (R$) */
  spend?: number
  /** simulação: investimento adicional na safra (R$), distribuído nos próximos meses */
  invest?: number
  /** simulação de cenário personalizado: variação % de faturamento e custos */
  revenuePct?: number
  costPct?: number
}

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const r2 = (v: number) => Math.round(v * 100) / 100
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null)
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const addMonths = (ym: string, k: number) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` }
const addDays = (iso: string, k: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10) }
const daysInMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate() }

// ---------------------------------------------------------------------------
// 1. Como fechamos ontem
// ---------------------------------------------------------------------------
export function yesterday(f: Facts) {
  const days = [...f.daily].sort((a, b) => a.day.localeCompare(b.day))
  const y = days.at(-1)
  const prev = days.slice(-8, -1)
  if (!y) return null
  const net = n(y.rec_paid) - n(y.exp_paid)
  const avgRec = avg(prev.map((d) => n(d.rec_paid))), avgExp = avg(prev.map((d) => n(d.exp_paid)))
  return {
    date: y.day,
    received: r2(n(y.rec_paid)), paid: r2(n(y.exp_paid)), net: r2(net),
    invoiced: r2(n(y.rec_issued)), expensesIssued: r2(n(y.exp_issued)),
    avg7Received: r2(avgRec), avg7Paid: r2(avgExp), avg7Net: r2(avgRec - avgExp),
    last14: days.slice(-14).map((d) => ({ day: d.day, received: r2(n(d.rec_paid)), paid: r2(n(d.exp_paid)) })),
  }
}

// ---------------------------------------------------------------------------
// 2. Mês e ano (realizado = caixa; previsto = pelo vencimento)
// ---------------------------------------------------------------------------
export function periods(f: Facts) {
  const ym = f.today.slice(0, 7), year = f.today.slice(0, 4)
  const cur = f.monthly.find((m) => m.month === ym)
  const ytd = f.monthly.filter((m) => m.month.startsWith(year) && m.month <= ym)
  const prevM = f.monthly.find((m) => m.month === addMonths(ym, -1))
  const mk = (rec: number, exp: number) => ({ revenue: r2(rec), expense: r2(exp), net: r2(rec - exp), marginPct: pct(rec - exp, rec) })
  return {
    month: { ...mk(n(cur?.rec_paid), n(cur?.exp_paid)), revenueAccrual: r2(n(cur?.rec_accrual)), expenseAccrual: r2(n(cur?.exp_accrual)), receivableOpen: r2(n(cur?.rec_open)), payableOpen: r2(n(cur?.exp_open)) },
    previousMonth: prevM ? mk(n(prevM.rec_paid), n(prevM.exp_paid)) : null,
    year: mk(ytd.reduce((a, m) => a + n(m.rec_paid), 0), ytd.reduce((a, m) => a + n(m.exp_paid), 0)),
  }
}

/** Meses passados com algum movimento realizado (base das médias e projeções). */
export function history(f: Facts) {
  const ym = f.today.slice(0, 7)
  const past = f.monthly.filter((m) => m.month < ym)
  const firstActive = past.findIndex((m) => n(m.rec_paid) + n(m.exp_paid) > 0)
  return firstActive < 0 ? [] : past.slice(firstActive)
}

// ---------------------------------------------------------------------------
// 3. Quanto posso gastar hoje?
// ---------------------------------------------------------------------------
export function availability(f: Facts, o: Options = {}) {
  const reserveMonths = o.reserveMonths ?? 1
  const hist = history(f).slice(-3)
  const avgMonthlyExpense = avg(hist.map((m) => n(m.exp_paid)))
  const reserve = r2(avgMonthlyExpense * reserveMonths)
  const ym = f.today.slice(0, 7)
  const budgetSoon = f.budget ? n(f.budget.pending_by_month[ym]) : 0
  const committedParts = {
    overduePayables: r2(n(f.open.payable_overdue)),
    payablesNext30: r2(n(f.open.payable_30)),
    budgetNotLaunched: r2(budgetSoon),
  }
  const committed = r2(committedParts.overduePayables + committedParts.payablesNext30 + committedParts.budgetNotLaunched)
  const cash = r2(n(f.cash.balance))
  const free = r2(cash - committed)
  const spendable = r2(Math.max(0, free - reserve))
  const spend = Math.max(0, n(o.spend))
  const afterSpend = spend ? { cash: r2(cash - spend), spendable: r2(Math.max(0, free - spend - reserve)), breaksReserve: free - spend < reserve, negative: cash - spend < 0 } : null
  const missing: string[] = []
  if (!f.cash.accounts) missing.push('Cadastre ao menos uma conta financeira com saldo inicial (Financeiro → Contas) para calcular o caixa.')
  if (f.cash.paid_without_account > 0) missing.push(`${f.cash.paid_without_account} lançamento(s) pago(s) sem conta informada não entram no saldo.`)
  if (hist.length < 3) missing.push('Menos de 3 meses de histórico: a reserva mínima usa a média disponível.')
  return {
    cash, committed, committedParts, receivableNext30: r2(n(f.open.receivable_30)), reserve, reserveMonths, avgMonthlyExpense: r2(avgMonthlyExpense),
    free, spendable, afterSpend, missing, orgWideCash: true,
    premises: [
      'Disponível = saldo das contas financeiras (saldo inicial + recebido − pago com conta informada).',
      'Comprometido = contas a pagar vencidas + a vencer em 30 dias + orçamento do mês ainda não lançado no Financeiro.',
      `Reserva = ${reserveMonths} mês(es) de despesa média paga nos últimos ${hist.length || 0} mês(es).`,
      'Pode gastar = disponível − comprometido − reserva. Contas a receber não entram até serem recebidas.',
    ],
  }
}

// ---------------------------------------------------------------------------
// 4. Projeções (12 meses, restante do mês, ano) e cenários
// ---------------------------------------------------------------------------
export const SCENARIOS = {
  conservador: { revenuePct: -10, costPct: 10 },
  realista: { revenuePct: 0, costPct: 0 },
  otimista: { revenuePct: 10, costPct: -5 },
} as const

function baseline(f: Facts, targetMonth: string) {
  const hist = history(f)
  const recent = hist.slice(-6)
  // sazonalidade: mesmo mês do ano anterior quando há 12+ meses de histórico
  const sameLastYear = hist.length >= 12 ? hist.find((m) => m.month === addMonths(targetMonth, -12)) : undefined
  const avgRec = avg(recent.map((m) => n(m.rec_paid))), avgExp = avg(recent.map((m) => n(m.exp_paid)))
  if (sameLastYear) {
    return { rec: (n(sameLastYear.rec_paid) + avgRec) / 2, exp: (n(sameLastYear.exp_paid) + avgExp) / 2, method: 'sazonal' as const }
  }
  return { rec: avgRec, exp: avgExp, method: 'media' as const }
}

export function projections(f: Facts, o: Options = {}) {
  const ym = f.today.slice(0, 7)
  const hist = history(f)
  const rf = 1 + n(o.revenuePct) / 100, cf = 1 + n(o.costPct) / 100
  const invest = Math.max(0, n(o.invest))
  const months: { month: string; revenue: number; expense: number; net: number; cumulativeCash: number; knownRevenue: number; knownExpense: number; method: string }[] = []
  let cash = n(f.cash.balance)
  const dayOfMonth = Number(f.today.slice(8, 10))
  const dim = daysInMonth(ym)
  const remFrac = Math.max(0, (dim - dayOfMonth + 1) / dim)
  const cur = f.monthly.find((m) => m.month === ym)

  for (let k = 0; k < 12; k++) {
    const m = addMonths(ym, k)
    const fm = f.monthly.find((x) => x.month === m)
    const b = baseline(f, m)
    const budgetExp = f.budget ? n(f.budget.pending_by_month[m]) : 0
    const budgetRev = f.budget ? n(f.budget.revenue_pending_by_month[m]) : 0
    const knownRev = n(fm?.rec_open) + budgetRev
    const knownExp = n(fm?.exp_open) + budgetExp
    // receitas: o que já está agendado/orçado; sem agenda, a média histórica (proporcional no mês corrente)
    const histRev = k === 0 ? b.rec * remFrac : b.rec
    const histExp = k === 0 ? b.exp * remFrac : b.exp
    const rev = (knownRev > 0 ? knownRev : histRev) * rf
    // despesas: o maior entre compromissos conhecidos e o custo recorrente histórico (prudência)
    const exp = Math.max(knownExp, histExp) * cf + (invest ? invest / 12 : 0)
    cash += rev - exp
    months.push({ month: m, revenue: r2(rev), expense: r2(exp), net: r2(rev - exp), cumulativeCash: r2(cash), knownRevenue: r2(knownRev), knownExpense: r2(knownExp), method: knownRev > 0 ? 'agendado' : b.method })
  }

  const year = f.today.slice(0, 4)
  const ytd = f.monthly.filter((m) => m.month.startsWith(year) && m.month < ym)
  const ytdRec = ytd.reduce((a, m) => a + n(m.rec_paid), 0) + n(cur?.rec_paid)
  const ytdExp = ytd.reduce((a, m) => a + n(m.exp_paid), 0) + n(cur?.exp_paid)
  const restOfYear = months.filter((m) => m.month.startsWith(year))
  const yearRev = ytdRec + restOfYear.reduce((a, m) => a + m.revenue, 0)
  const yearExp = ytdExp + restOfYear.reduce((a, m) => a + m.expense, 0)
  const restMonth = months[0]
  const monthRev = n(cur?.rec_paid) + restMonth.revenue
  const monthExp = n(cur?.exp_paid) + restMonth.expense
  const minCash = Math.min(n(f.cash.balance), ...months.map((m) => m.cumulativeCash))
  const total12 = months.reduce((a, m) => ({ rev: a.rev + m.revenue, exp: a.exp + m.expense }), { rev: 0, exp: 0 })

  const insufficient: string[] = []
  if (hist.length < 3) insufficient.push(`Apenas ${hist.length} mês(es) com movimento realizado: projeção pouco confiável. Registre os pagamentos e recebimentos no Financeiro.`)
  if (!f.budget || !f.budget.planned_revenue) insufficient.push('Sem receita prevista no Orçamento: o faturamento futuro usa apenas o histórico e o que já está a receber.')
  if (!f.cash.accounts) insufficient.push('Sem contas financeiras: o caixa acumulado parte de zero.')

  return {
    restOfMonth: { revenue: restMonth.revenue, expense: restMonth.expense },
    month: { revenue: r2(monthRev), expense: r2(monthExp), net: r2(monthRev - monthExp), marginPct: pct(monthRev - monthExp, monthRev) },
    year: { revenue: r2(yearRev), expense: r2(yearExp), net: r2(yearRev - yearExp), marginPct: pct(yearRev - yearExp, yearRev) },
    next12: { revenue: r2(total12.rev), expense: r2(total12.exp), net: r2(total12.rev - total12.exp), marginPct: pct(total12.rev - total12.exp, total12.rev) },
    months,
    workingCapitalNeed: r2(Math.max(0, -minCash)),
    lowestCash: r2(minCash),
    historyMonths: hist.length,
    insufficient,
    premises: [
      'Receita: valores já a receber no Financeiro e receitas previstas no Orçamento; meses sem agenda usam a média dos últimos 6 meses realizados (ou a média com o mesmo mês do ano anterior quando há 12+ meses).',
      'Despesa: o maior valor entre compromissos conhecidos (contas a pagar + orçamento não executado) e o custo médio histórico.',
      `Ajustes do cenário: faturamento ${n(o.revenuePct) >= 0 ? '+' : ''}${n(o.revenuePct)}%, custos ${n(o.costPct) >= 0 ? '+' : ''}${n(o.costPct)}%${invest ? `, investimento extra de R$ ${invest.toLocaleString('pt-BR')} diluído em 12 meses` : ''}.`,
      'Projeções são estimativas, não resultados garantidos.',
    ],
  }
}

export function scenarios(f: Facts, o: Options = {}) {
  return (Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[]).map((k) => {
    const p = projections(f, { ...o, revenuePct: SCENARIOS[k].revenuePct + n(o.revenuePct), costPct: SCENARIOS[k].costPct + n(o.costPct) })
    return { name: k, year: p.year, next12: p.next12, workingCapitalNeed: p.workingCapitalNeed }
  })
}

// ---------------------------------------------------------------------------
// 5. Orçamento
// ---------------------------------------------------------------------------
export function budgetStatus(f: Facts) {
  if (!f.budget || !f.budget.lines) return null
  const over = f.budget.categories.filter((c) => n(c.planned) > 0 && n(c.realized) > n(c.planned))
    .map((c) => ({ name: c.name, planned: r2(n(c.planned)), realized: r2(n(c.realized)), overPct: r2(((n(c.realized) - n(c.planned)) / n(c.planned)) * 100) }))
    .sort((a, b) => b.realized - b.planned - (a.realized - a.planned))
  const realized = f.budget.categories.reduce((a, c) => a + n(c.realized), 0)
  const pendingTotal = Object.values(f.budget.pending_by_month).reduce((a, v) => a + n(v), 0)
  return {
    plannedExpense: r2(n(f.budget.planned_expense)), realizedExpense: r2(realized), executionPct: pct(realized, n(f.budget.planned_expense)),
    remaining: r2(pendingTotal), plannedRevenue: r2(n(f.budget.planned_revenue)), pendingInvestment: r2(n(f.budget.pending_investment)),
    overBudget: over, topCrop: f.budget.crops[0] ?? null,
  }
}

// ---------------------------------------------------------------------------
// 5b. Manutenção, dívidas e mercado
// ---------------------------------------------------------------------------
const fmtN = (v: number) => Math.round(Math.abs(v)).toLocaleString('pt-BR')
/** "faltam 50 h" / "atrasada 2.400 km" — usa a medida mais crítica do item. */
export function maintenanceDue(m: MaintenanceFact) {
  const parts: string[] = []
  const late = m.situation === 'atrasada'
  if (m.remaining_hours !== null && m.remaining_hours !== undefined) parts.push(n(m.remaining_hours) <= 0 ? `passou ${fmtN(n(m.remaining_hours))} h` : `faltam ${fmtN(n(m.remaining_hours))} h`)
  if (m.remaining_km !== null && m.remaining_km !== undefined) parts.push(n(m.remaining_km) <= 0 ? `passou ${fmtN(n(m.remaining_km))} km` : `faltam ${fmtN(n(m.remaining_km))} km`)
  if (m.remaining_days !== null && m.remaining_days !== undefined) parts.push(n(m.remaining_days) < 0 ? `atrasada há ${fmtN(n(m.remaining_days))} dias` : `em ${fmtN(n(m.remaining_days))} dias`)
  return { late, text: parts.join(' · ') }
}

export function operations(f: Facts) {
  const list = (f.maintenance ?? []).filter((m) => m.situation !== 'em_dia')
  const order = { atrasada: 0, proxima: 1, em_dia: 2 }
  const items = [...list].sort((a, b) => order[a.situation] - order[b.situation]).map((m) => ({ ...m, due: maintenanceDue(m).text }))
  return { overdue: items.filter((m) => m.situation === 'atrasada').length, soon: items.filter((m) => m.situation === 'proxima').length, items: items.slice(0, 8) }
}

export function debt(f: Facts) {
  const loans = f.loans ?? []
  const open = loans.reduce((a, l) => a + n(l.open_amount), 0)
  const next = loans.filter((l) => l.next_due).sort((a, b) => String(a.next_due).localeCompare(String(b.next_due)))[0] ?? null
  return { count: loans.filter((l) => n(l.open_amount) > 0).length, open: r2(open), next: next ? { lender: next.lender, due: next.next_due, amount: r2(n(next.next_amount)) } : null,
    loans: loans.map((l) => ({ lender: l.lender, open: r2(n(l.open_amount)), installmentsLeft: n(l.open_count), next_due: l.next_due, next_amount: r2(n(l.next_amount)), rate_month_pct: n(l.rate_month_pct) })) }
}

// ---------------------------------------------------------------------------
// 6. Alertas e recomendações (sempre com a origem do número)
// ---------------------------------------------------------------------------
export interface Alert { tone: 'bad' | 'warn' | 'good' | 'info'; title: string; detail: string; source: string }

export function alerts(f: Facts, o: Options = {}): Alert[] {
  const out: Alert[] = []
  const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const av = availability(f, o)
  const y = yesterday(f)
  const p = periods(f)
  const b = budgetStatus(f)

  if (n(f.open.payable_overdue) > 0) out.push({ tone: 'bad', title: 'Contas a pagar vencidas', detail: `${brl(n(f.open.payable_overdue))} em contas vencidas e ainda não pagas.`, source: 'Financeiro → despesas pendentes com vencimento anterior a hoje' })
  if (f.cash.accounts && av.cash > 0 && av.committed / av.cash > 0.8) out.push({ tone: 'bad', title: 'Caixa muito comprometido', detail: `${Math.round((av.committed / av.cash) * 100)}% do saldo (${brl(av.cash)}) já está comprometido com ${brl(av.committed)} nos próximos 30 dias.`, source: 'Saldo das contas × contas a pagar e orçamento do mês' })
  if (f.cash.accounts && av.cash < 0) out.push({ tone: 'bad', title: 'Saldo negativo', detail: `O saldo das contas está em ${brl(av.cash)}.`, source: 'Contas financeiras' })
  if (y && av.avgMonthlyExpense > 0 && y.paid > 2 * Math.max(y.avg7Paid, av.avgMonthlyExpense / 30)) out.push({ tone: 'warn', title: 'Despesa de ontem acima da média', detail: `Pagamentos de ${brl(y.paid)} ontem, contra média diária de ${brl(Math.max(y.avg7Paid, av.avgMonthlyExpense / 30))}.`, source: 'Financeiro → despesas pagas por data de pagamento' })
  for (const c of f.categories.filter((c) => n(c.avg_prev3) > 0 && n(c.month_total) > 1.3 * n(c.avg_prev3)).slice(0, 3)) {
    out.push({ tone: 'warn', title: `${c.name}: custo subiu`, detail: `${brl(n(c.month_total))} neste mês, ${Math.round((n(c.month_total) / n(c.avg_prev3) - 1) * 100)}% acima da média dos 3 meses anteriores (${brl(n(c.avg_prev3))}).`, source: 'Financeiro → despesas por categoria (vencimento)' })
  }
  if (b) for (const c of b.overBudget.slice(0, 3)) out.push({ tone: 'bad', title: `${c.name} acima do orçamento`, detail: `Realizado ${brl(c.realized)} contra ${brl(c.planned)} orçados (+${c.overPct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%).`, source: 'Orçamento MICRO × Financeiro (mesma categoria, período do orçamento)' })
  if (p.previousMonth && p.previousMonth.marginPct !== null && p.month.marginPct !== null && p.month.marginPct < p.previousMonth.marginPct - 10 && Number(f.today.slice(8, 10)) >= 15) {
    out.push({ tone: 'warn', title: 'Margem em queda', detail: `Margem do mês em ${p.month.marginPct.toFixed(1)}% contra ${p.previousMonth.marginPct.toFixed(1)}% no mês anterior.`, source: 'Financeiro → recebido − pago (caixa)' })
  }
  const top = [...f.categories].sort((a, b2) => n(b2.month_total) - n(a.month_total))[0]
  if (top && n(top.month_total) > 0) out.push({ tone: 'info', title: `Maior gasto do mês: ${top.name}`, detail: `${brl(n(top.month_total))}. Uma redução de 5% nessa categoria libera ${brl(n(top.month_total) * 0.05)}.`, source: 'Financeiro → despesas do mês por categoria' })
  if (n(f.open.receivable_overdue) > 0) out.push({ tone: 'warn', title: 'Recebimentos atrasados', detail: `${brl(n(f.open.receivable_overdue))} deveriam ter entrado e ainda constam como pendentes.`, source: 'Financeiro → receitas pendentes vencidas' })
  for (const m of operations(f).items.slice(0, 3)) {
    out.push({ tone: m.situation === 'atrasada' ? 'bad' : 'warn', title: `${m.equipment_name}: ${m.item.toLowerCase()}`, detail: `Manutenção ${m.situation === 'atrasada' ? 'atrasada' : 'próxima'} (${m.due}).`, source: 'Máquinas → plano de manutenção × horímetro/hodômetro' })
  }
  const d = debt(f)
  if (d.next && d.next.due && d.next.due <= addDays(f.today, 7)) out.push({ tone: 'warn', title: 'Parcela de financiamento na semana', detail: `${brl(d.next.amount)} de ${d.next.lender} vence em ${d.next.due.split('-').reverse().join('/')}.`, source: 'Financeiro → financiamentos' })
  if (!out.some((a) => a.tone === 'bad') && f.cash.accounts && av.spendable > 0) out.push({ tone: 'good', title: 'Caixa saudável', detail: `Após compromissos e reserva, sobram ${brl(av.spendable)} livres.`, source: 'Cálculo “Quanto posso gastar”' })
  return out
}

// ---------------------------------------------------------------------------
// Visão completa (o que o painel e a IA recebem)
// ---------------------------------------------------------------------------
export function overview(f: Facts, o: Options = {}) {
  const proj = projections(f, o)
  return {
    today: f.today,
    farmFiltered: f.farm_filtered,
    yesterday: yesterday(f),
    periods: periods(f),
    availability: availability(f, o),
    open: f.open,
    projections: proj,
    scenarios: scenarios(f, o),
    budget: budgetStatus(f),
    budgetAccess: f.budget_access,
    alerts: alerts(f, o),
    pastMonths: f.monthly.filter((m) => m.month < f.today.slice(0, 7)).slice(-12).map((m) => ({ month: m.month, revenue: r2(n(m.rec_paid)), expense: r2(n(m.exp_paid)), net: r2(n(m.rec_paid) - n(m.exp_paid)) })),
    operations: operations(f),
    debt: debt(f),
    market: (f.market ?? []).slice(0, 6),
    news: (f.news ?? []).slice(0, 6),
    topExpenses: f.top_expenses.slice(0, 5),
    categories: f.categories.slice(0, 8),
    bestMonth: history(f).reduce<{ month: string; net: number } | null>((best, m) => {
      const net = n(m.rec_paid) - n(m.exp_paid)
      return !best || net > best.net ? { month: m.month, net: r2(net) } : best
    }, null),
  }
}
export type Overview = ReturnType<typeof overview>

/** Texto compacto de contexto para a IA: apenas números agregados e já calculados. */
export function contextForAI(ov: Overview) {
  const strip = { ...ov, news: ov.news.map(({ link: _link, ...x }) => ({ ...x, date: x.date.slice(0, 10) })), projections: { ...ov.projections, months: ov.projections.months.map((m) => ({ month: m.month, revenue: m.revenue, expense: m.expense, net: m.net, cash: m.cumulativeCash })) },
    yesterday: ov.yesterday ? { ...ov.yesterday, last14: undefined } : null }
  return JSON.stringify(strip)
}
