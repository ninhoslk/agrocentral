import { describe, expect, it } from 'vitest'
import { alerts, availability, contextForAI, overview, periods, projections, scenarios, yesterday, type Facts } from '../../supabase/functions/_shared/finance-core.ts'

const month = (m: string, o: Partial<Facts['monthly'][number]> = {}) => ({ month: m, rec_paid: 0, exp_paid: 0, rec_open: 0, exp_open: 0, rec_accrual: 0, exp_accrual: 0, ...o })

function facts(o: Partial<Facts> = {}): Facts {
  const monthly = [
    month('2026-09', { rec_paid: 100000, exp_paid: 60000 }),
    month('2026-10', { rec_paid: 80000, exp_paid: 60000 }),
    month('2026-11', { rec_paid: 120000, exp_paid: 60000 }),
    month('2026-12', { rec_paid: 30000, exp_paid: 20000, exp_open: 15000, rec_open: 0 }),
    ...['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11'].map((m) => month(m)),
  ]
  const daily = Array.from({ length: 9 }, (_, i) => ({ day: `2026-12-0${i + 1}`, rec_paid: 1000, exp_paid: 500, rec_issued: 0, exp_issued: 0 }))
  daily[8] = { day: '2026-12-09', rec_paid: 5000, exp_paid: 2000, rec_issued: 7000, exp_issued: 0 }
  return {
    today: '2026-12-10', farm_filtered: false, daily, monthly,
    open: { payable: 25000, payable_overdue: 5000, payable_7: 3000, payable_30: 10000, receivable: 40000, receivable_overdue: 0, receivable_30: 20000, payable_count: 4, receivable_count: 2 },
    categories: [{ name: 'Combustível', month_total: 9000, avg_prev3: 5000 }, { name: 'Sementes', month_total: 4000, avg_prev3: 4000 }],
    top_expenses: [{ description: 'Diesel', category: 'Combustível', amount: 9000, status: 'pago', due_date: '2026-12-05' }],
    cash: { accounts: 2, balance: 100000, paid_without_account: 0 },
    budget: { lines: 3, planned_expense: 50000, planned_revenue: 0, planned_investment: 0, realized_linked: 0, pending_investment: 0,
      pending_by_month: { '2026-12': 5000, '2027-01': 8000 }, revenue_pending_by_month: {},
      categories: [{ name: 'Fertilizantes', planned: 20000, realized: 26000 }, { name: 'Sementes', planned: 30000, realized: 10000 }], crops: [{ name: 'Soja', planned: 50000 }] },
    budget_access: true,
    ...o,
  }
}

describe('AgroCentral IA — núcleo financeiro', () => {
  it('ontem: recebido, pago, líquido e média de 7 dias', () => {
    const y = yesterday(facts())!
    expect(y.date).toBe('2026-12-09')
    expect(y.net).toBe(3000)
    expect(y.invoiced).toBe(7000)
    expect(y.avg7Net).toBe(500)
  })

  it('mês e ano usam o realizado (caixa) e separam o previsto', () => {
    const p = periods(facts())
    expect(p.month.revenue).toBe(30000)
    expect(p.month.net).toBe(10000)
    expect(p.month.payableOpen).toBe(15000)
    expect(p.year.revenue).toBe(330000) // set + out + nov + dez/2026
    expect(p.previousMonth!.net).toBe(60000)
  })

  it('quanto posso gastar: disponível − comprometido − reserva (não confunde com lucro)', () => {
    const a = availability(facts())
    // comprometido = 5.000 vencido + 10.000 em 30 dias + 5.000 orçamento do mês
    expect(a.committed).toBe(20000)
    expect(a.reserve).toBe(60000) // 1 mês de despesa média (60k)
    expect(a.free).toBe(80000)
    expect(a.spendable).toBe(20000)
    const s = availability(facts(), { spend: 25000 })
    expect(s.afterSpend!.cash).toBe(75000)
    expect(s.afterSpend!.breaksReserve).toBe(true)
    expect(s.afterSpend!.spendable).toBe(0)
  })

  it('sem contas financeiras avisa o que falta', () => {
    const a = availability(facts({ cash: { accounts: 0, balance: 0, paid_without_account: 3 } }))
    expect(a.missing.some((m) => m.includes('conta financeira'))).toBe(true)
    expect(a.missing.some((m) => m.includes('3 lançamento'))).toBe(true)
  })

  it('projeção usa compromissos conhecidos, média histórica e cenários', () => {
    const p = projections(facts())
    expect(p.months).toHaveLength(12)
    // janeiro: despesa = max(8.000 orçado, média 60.000) ; receita = média 100.000
    const jan = p.months.find((m) => m.month === '2027-01')!
    expect(jan.expense).toBe(60000)
    expect(jan.revenue).toBe(100000)
    const [cons, , oti] = scenarios(facts())
    expect(cons.next12.net).toBeLessThan(oti.next12.net)
    const inv = projections(facts(), { invest: 120000 })
    expect(inv.next12.expense - p.next12.expense).toBeCloseTo(120000)
  })

  it('pouco histórico marca a projeção como insuficiente', () => {
    const f = facts({ monthly: [month('2026-12', { rec_paid: 1000 })] })
    const p = projections(f)
    expect(p.historyMonths).toBe(0)
    expect(p.insufficient.length).toBeGreaterThan(0)
  })

  it('alertas trazem a fonte: vencidos, categoria em alta e estouro de orçamento', () => {
    const al = alerts(facts())
    expect(al.some((a) => a.title === 'Contas a pagar vencidas')).toBe(true)
    expect(al.some((a) => a.title.startsWith('Combustível'))).toBe(true)
    expect(al.some((a) => a.title.startsWith('Fertilizantes acima'))).toBe(true)
    expect(al.every((a) => a.source.length > 0)).toBe(true)
  })

  it('contexto para a IA contém só agregados', () => {
    const ctx = contextForAI(overview(facts()))
    expect(ctx).toContain('"spendable"')
    expect(ctx).not.toContain('last14')
    expect(overview(facts()).bestMonth).toEqual({ month: '2026-11', net: 60000 })
  })
})

describe('AgroCentral IA — manutenção e financiamentos', () => {
  const extra = {
    maintenance: [
      { item: 'Troca de óleo', equipment_name: 'Trator JD', situation: 'proxima' as const, remaining_hours: 50, remaining_km: null, remaining_days: 118, next_date: '2027-04-07' },
      { item: 'Revisão', equipment_name: 'Caminhão', situation: 'atrasada' as const, remaining_hours: null, remaining_km: -2400, remaining_days: null, next_date: null },
      { item: 'Filtros', equipment_name: 'Pulverizador', situation: 'em_dia' as const, remaining_hours: 200, remaining_km: null, remaining_days: null, next_date: null },
    ],
    loans: [{ lender: 'Sicredi', principal: 380000, open_amount: 120000, open_count: 12, next_due: '2026-12-14', next_amount: 9800, rate_month_pct: 0.85 }],
  }
  it('lista primeiro o atrasado e descreve quanto falta', async () => {
    const { operations } = await import('../../supabase/functions/_shared/finance-core.ts')
    const ops = operations(facts(extra))
    expect(ops.overdue).toBe(1)
    expect(ops.soon).toBe(1)
    expect(ops.items[0].equipment_name).toBe('Caminhão')
    expect(ops.items[0].due).toContain('passou 2.400 km')
    expect(ops.items[1].due).toContain('faltam 50 h')
  })
  it('dívida em aberto e alerta de parcela na semana', async () => {
    const { debt } = await import('../../supabase/functions/_shared/finance-core.ts')
    expect(debt(facts(extra)).open).toBe(120000)
    const al = alerts(facts(extra))
    expect(al.some((a) => a.title === 'Parcela de financiamento na semana')).toBe(true)
    expect(al.some((a) => a.title.startsWith('Caminhão') && a.tone === 'bad')).toBe(true)
  })
})
