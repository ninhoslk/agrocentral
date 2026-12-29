/** Leitura dos dados oficiais de mercado: USDA FAS PSD e Comex Stat (MDIC). Sem rede: só interpretação, para poder testar. */
export type Commodity = 'soja' | 'milho' | 'trigo' | 'algodao' | 'cafe' | 'acucar'
export const COMMODITIES: { slug: Commodity; psd: string; heading: string }[] = [
  { slug: 'soja', psd: '2222000', heading: '1201' },
  { slug: 'milho', psd: '0440000', heading: '1005' },
  { slug: 'trigo', psd: '0410000', heading: '1001' },
  { slug: 'algodao', psd: '2631000', heading: '5201' },
  { slug: 'cafe', psd: '0711100', heading: '0901' },
  { slug: 'acucar', psd: '0612000', heading: '1701' },
]
/** Atributos do PSD. O consumo muda de código conforme o produto. */
const METRIC: Record<number, string> = { 28: 'producao', 125: 'consumo', 142: 'consumo', 126: 'consumo', 88: 'exportacao', 57: 'importacao', 20: 'estoque_inicial', 176: 'estoque_final', 4: 'area', 86: 'oferta_total' }
const COUNTRY: Record<string, string> = {
  '00': 'Mundo', BR: 'Brasil', US: 'Estados Unidos', AR: 'Argentina', CH: 'China', E4: 'União Europeia', RS: 'Rússia', UP: 'Ucrânia', IN: 'Índia', AS: 'Austrália', CA: 'Canadá', MX: 'México', PA: 'Paraguai',
  VM: 'Vietnã', CO: 'Colômbia', ID: 'Indonésia', ET: 'Etiópia', HO: 'Honduras', TH: 'Tailândia', PK: 'Paquistão', JA: 'Japão', KS: 'Coreia do Sul', EG: 'Egito', IR: 'Irã', TU: 'Turquia', SF: 'África do Sul',
}
export const PSD_SOURCE = 'USDA — Foreign Agricultural Service (PSD)'
export const COMEX_SOURCE = 'Comex Stat — MDIC/Secex'

export interface PsdRow { countryCode: string; marketYear: string | number; calendarYear: string | number; month: string | number; attributeId: number; unitId: number; value: number }
export interface BalanceRow { commodity: Commodity; country_code: string; country_name: string; market_year: number; metric: string; value: number; unit: string; data_kind: 'historico' | 'estimado' | 'projetado'; release: string; source: string; source_url: string }

/** Unidades: algodão chega em mil fardos de 480 lb e é convertido para mil toneladas; café fica em mil sacas de 60 kg. */
export function convertUnit(value: number, unitId: number): { value: number; unit: string } | null {
  if (unitId === 8) return { value, unit: 'mil t' }
  if (unitId === 4) return { value, unit: 'mil ha' }
  if (unitId === 2) return { value, unit: 'mil sacas de 60 kg' }
  if (unitId === 27) return { value: Math.round(value * 480 * 0.45359237) / 1000, unit: 'mil t' }
  return null
}
/** O ano-safra mais novo publicado é projeção; o anterior, estimativa; os demais, histórico (mesma convenção do WASDE). */
export function dataKind(marketYear: number, currentYear: number): BalanceRow['data_kind'] {
  return marketYear >= currentYear ? 'projetado' : marketYear === currentYear - 1 ? 'estimado' : 'historico'
}
export function parsePsd(rows: PsdRow[], commodity: Commodity, currentYear: number, url: string): BalanceRow[] {
  const out = new Map<string, BalanceRow>()
  for (const r of rows ?? []) {
    const metric = METRIC[r.attributeId], name = COUNTRY[r.countryCode]
    const c = metric && name ? convertUnit(Number(r.value), r.unitId) : null
    if (!metric || !name || !c || !Number.isFinite(c.value)) continue
    const year = Number(r.marketYear)
    out.set(`${r.countryCode}|${year}|${metric}`, {
      commodity, country_code: r.countryCode, country_name: name, market_year: year, metric, value: c.value, unit: c.unit,
      data_kind: dataKind(year, currentYear), release: `${String(r.month).padStart(2, '0')}/${r.calendarYear}`, source: PSD_SOURCE, source_url: url,
    })
  }
  return [...out.values()]
}

export interface ComexRow { year: string; monthNumber?: string; country?: string; metricFOB: string; metricKG: string }
export interface TradeRow { commodity: Commodity; flow: 'exportacao' | 'importacao'; year: number; month: number; country: string; kg: number; fob_usd: number; partial_until: string | null; source: string; source_url: string }
export function parseComex(rows: ComexRow[], commodity: Commodity, flow: TradeRow['flow'], lastData: { year: number; month: number }, url: string): TradeRow[] {
  const out: TradeRow[] = []
  for (const r of rows ?? []) {
    const year = Number(r.year), kg = Number(r.metricKG), fob = Number(r.metricFOB)
    if (!Number.isFinite(kg) || !Number.isFinite(fob) || !Number.isFinite(year)) continue
    const partial = year === lastData.year && lastData.month < 12 ? `${year}-${String(lastData.month).padStart(2, '0')}-${new Date(Date.UTC(year, lastData.month, 0)).getUTCDate()}` : null
    out.push({ commodity, flow, year, month: r.monthNumber ? Number(r.monthNumber) : 0, country: r.country?.trim() || 'Total', kg, fob_usd: fob, partial_until: partial, source: COMEX_SOURCE, source_url: url })
  }
  return out
}
/** Fila de atualização: o que nunca foi buscado primeiro, depois o mais antigo. */
export function pickJobs(all: { job: string; maxAgeDays: number }[], state: Map<string, { ok: string | null; tried: string | null }>, now: number, limit: number) {
  return all.map((j, i) => {
    const s = state.get(j.job)
    const ok = s?.ok ? Date.parse(s.ok) : 0, tried = s?.tried ? Date.parse(s.tried) : 0
    return { ...j, i, ok, due: now - ok > j.maxAgeDays * 86_400_000 && now - tried > 50 * 60_000 }
  }).filter((j) => j.due).sort((a, b) => (a.ok === 0 && b.ok === 0 ? a.i - b.i : a.ok - b.ok)).slice(0, limit).map((j) => j.job)
}
