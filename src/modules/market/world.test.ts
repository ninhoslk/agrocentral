import { describe, expect, it } from 'vitest'
import { destinations, marketYear, monthly, topCountries, worldByYear, type Balance, type Trade } from './world'
const b = (country_code: string, market_year: number, metric: string, value: number) => ({ commodity: 'soja', country_code, country_name: country_code, market_year, metric, value, unit: 'mil t', data_kind: 'projetado', release: '12/2026' }) as Balance
const t = (year: number, month: number, country: string, kg: number, partial_until: string | null = null) => ({ commodity: 'soja', flow: 'exportacao', year, month, country, kg, fob_usd: kg / 2, partial_until }) as Trade
describe('mercado mundial', () => {
  it('estoque/uso só com os dois dados', () => {
    const r = worldByYear([b('00', 2025, 'estoque_final', 120), b('00', 2025, 'consumo', 400), b('00', 2026, 'estoque_final', 100), b('BR', 2026, 'consumo', 50)])
    expect(r.map((x) => [x.year, x.stockUse])).toEqual([[2025, 30], [2026, null]]); expect(marketYear(2099)).toBe('2099/00')
  })
  it('países sem o total do mundo na lista', () => { const r = topCountries([b('00', 2026, 'producao', 400), b('BR', 2026, 'producao', 180), b('US', 2026, 'producao', 120)], 'producao'); expect(r.items.map((x) => x.name)).toEqual(['BR', 'US']); expect(r.items[0].share).toBe(45) })
  it('participação dos destinos e ano parcial', () => {
    const r = destinations([t(2025, 0, 'China', 70), t(2025, 0, 'Espanha', 30), t(2026, 0, 'China', 80, '2026-11-30'), t(2026, 0, 'Irã', 20, '2026-11-30'), t(2026, 1, 'Total', 9)], 'exportacao')
    expect(r).toMatchObject({ year: 2026, partial: '2026-11-30', total: 100 }); expect(r.items[0]).toMatchObject({ country: 'China', share: 80, prevShare: 70 }); expect(r.items[1].prevShare).toBeNull()
    expect(monthly([t(2026, 1, 'Total', 5e9)]).data[0]).toEqual({ name: 'jan', '2026': 5 })
  })
  it('sem dados não quebra', () => { expect(destinations([], 'exportacao').items).toEqual([]); expect(topCountries([], 'producao').items).toEqual([]) })
})
