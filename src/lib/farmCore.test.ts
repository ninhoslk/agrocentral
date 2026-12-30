import { describe, expect, it } from 'vitest'
import { farmAlerts, farmContext, farmSuggestions, type FarmFacts } from '../../supabase/functions/_shared/farm-core.ts'
const base: FarmFacts = { purchases: { waiting_approval: 0, waiting_quotes: 0, approved_not_ordered: 0, open_orders: { count: 0, total: 0, late: 0 } }, payments_waiting: { count: 0, total: 0 }, suppliers: [], possible_duplicates: [], stock: { value: 0, items: 0, low_count: 0, divergent_count: 0, idle_value: 0, low: [], expiring: [], harvest: [] }, contracts: [], seasons: [], world: [{ commodity: 'soja' }], exports: [] }
describe('AgroCentral IA — operação', () => {
  it('sem problema não há alerta; sem acesso não quebra', () => { expect(farmAlerts(base)).toEqual([]); expect(farmAlerts(null)).toEqual([]); expect(farmContext(null, true)).toBe('') })
  it('alerta duplicidade, estoque, contrato e orçamento', () => {
    const t = farmAlerts({ ...base, possible_duplicates: [{ description: 'x', amount: 1500, contact: 'Agro Sul', due_1: '2026-12-01', due_2: '2026-12-03', status_1: 'pendente', status_2: 'pendente' }],
      stock: { ...base.stock!, low_count: 1, low: [{ name: 'Ureia', unit: 'kg', available: 10, min_quantity: 50 }], expiring: [{ name: 'Herbicida', unit: 'L', expired_quantity: 5, expiring_quantity: 0, next_expiry: null }] },
      contracts: [{ contact_name: 'Trading', crop_name: 'Soja', number: null, remaining: 40, unit: 'sc', delivery_until: '2026-12-01', situation: 'atrasado' }],
      seasons: [{ season_name: 'Soja', status: 'x', crop_name: 'Soja', total_cost: 200, budget_cost: 100, cost_per_ha: 1, result: 0, revenue: 0 }] })
    expect(t.map((x) => x.title)).toEqual(['Conta que pode estar repetida', 'Estoque baixo', 'Produto vencido no estoque', 'Contrato com entrega atrasada', 'Soja: custo passou do orçado'])
    expect(t.every((x) => x.source)).toBe(true)
  })
  it('oferta mundial só em pergunta de mercado', () => { expect(farmContext(base, false)).not.toContain('world'); expect(farmContext(base, true)).toContain('soja'); expect(farmSuggestions(base)).toContain('Como está o estoque mundial de grãos?') })
})
