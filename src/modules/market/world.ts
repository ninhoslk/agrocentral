import type { Tables } from '@/types/database'

export type Balance = Tables<'commodity_balances'>
export type Trade = Tables<'trade_flows'>
export const COMMODITIES = [{ value: 'soja', label: 'Soja' }, { value: 'milho', label: 'Milho' }, { value: 'trigo', label: 'Trigo' }, { value: 'algodao', label: 'Algodão' }, { value: 'cafe', label: 'Café' }, { value: 'acucar', label: 'Açúcar' }]
export const METRICS = [['producao', 'Produção'], ['consumo', 'Consumo'], ['exportacao', 'Exportação'], ['importacao', 'Importação'], ['estoque_final', 'Estoque no fim da safra']] as const
export const KIND_LABEL: Record<string, string> = { historico: 'Histórico', estimado: 'Estimado', projetado: 'Projetado' }
/** Safra 2026 no padrão do USDA vai de 2026 a 2027. */
export const marketYear = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`

export interface YearRow { year: number; kind: string; unit: string; release: string; values: Partial<Record<string, number>>; stockUse: number | null }
/** Uma linha por safra. Relação estoque/uso = estoque final dividido pelo consumo mundial; só aparece com os dois dados. */
export function worldByYear(rows: Balance[]): YearRow[] {
  const m = new Map<number, YearRow>()
  for (const r of rows) {
    if (r.country_code !== '00') continue
    const y = m.get(r.market_year) ?? { year: r.market_year, kind: r.data_kind, unit: '', release: r.release ?? '', values: {}, stockUse: null }
    y.values[r.metric] = Number(r.value)
    if (r.metric === 'producao') y.unit = r.unit
    m.set(r.market_year, y)
  }
  for (const y of m.values()) { const { estoque_final: e, consumo: c } = y.values; y.stockUse = e !== undefined && c ? (e / c) * 100 : null; if (!y.unit) y.unit = rows.find((r) => r.metric !== 'area')?.unit ?? '' }
  return [...m.values()].sort((a, b) => a.year - b.year)
}
export function topCountries(rows: Balance[], metric: string, n = 6) {
  const list = rows.filter((r) => r.country_code !== '00' && r.metric === metric)
  const year = Math.max(...list.map((r) => r.market_year), 0), world = rows.find((r) => r.country_code === '00' && r.metric === metric && r.market_year === year)
  return { year, items: list.filter((r) => r.market_year === year && Number(r.value) > 0).sort((a, b) => Number(b.value) - Number(a.value)).slice(0, n).map((r) => ({ name: r.country_name, value: Number(r.value), unit: r.unit, share: world && Number(world.value) ? (Number(r.value) / Number(world.value)) * 100 : null })) }
}
/** Destinos no último ano fechado ou parcial. A variação só compara dois anos completos. */
export function destinations(rows: Trade[], flow: 'exportacao' | 'importacao') {
  const list = rows.filter((r) => r.flow === flow && r.month === 0)
  const year = Math.max(...list.map((r) => r.year), 0), cur = list.filter((r) => r.year === year), partial = cur[0]?.partial_until ?? null
  const total = cur.reduce((s, r) => s + Number(r.kg), 0), base = year - 1
  const prevTotal = list.filter((r) => r.year === base).reduce((s, r) => s + Number(r.kg), 0), prev = new Map(list.filter((r) => r.year === base).map((r) => [r.country, Number(r.kg)]))
  return {
    year, partial, total, usd: cur.reduce((s, r) => s + Number(r.fob_usd), 0), base,
    items: cur.map((r) => { const p = prev.get(r.country); return { country: r.country, kg: Number(r.kg), usd: Number(r.fob_usd), share: total ? (Number(r.kg) / total) * 100 : 0, prevShare: prevTotal && p !== undefined ? (p / prevTotal) * 100 : null } }).sort((a, b) => b.kg - a.kg),
    byYear: [...new Set(list.map((r) => r.year))].sort().map((y) => { const l = list.filter((r) => r.year === y); return { year: y, t: l.reduce((s, r) => s + Number(r.kg), 0) / 1000, usd: l.reduce((s, r) => s + Number(r.fob_usd), 0), partial: l[0].partial_until } }),
  }
}
export function monthly(rows: Trade[]) {
  const list = rows.filter((r) => r.flow === 'exportacao' && r.month > 0), years = [...new Set(list.map((r) => r.year))].sort().slice(-2)
  const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  return { years, data: names.map((name, i) => ({ name, ...Object.fromEntries(years.map((y) => { const r = list.find((x) => x.year === y && x.month === i + 1); return [String(y), r ? Number(r.kg) / 1e9 : null] })) })) }
}
