/** Conversão dos dados da API pública do Aegro para o formato de importação do AgroCentral. Sem rede: só interpretação. */
export type AegroEntity = 'contatos' | 'talhoes' | 'safras' | 'estoque' | 'contas' | 'maquinas' | 'colheitas' | 'lancamentos'
export interface ImportRow { external_id: string | null; label: string; data: Record<string, unknown> }
interface Quantity { unit?: string; magnitude?: number }
interface Money { amount?: number }

const CROP: Record<string, string> = { SOY: 'soja', CORN: 'milho', COFFEE: 'cafe_arabica', WHEAT: 'trigo', BEAN: 'feijao', RICE: 'arroz', COTTON: 'algodao', SUGARCANE: 'cana', SORGHUM: 'sorgo' }
const CATEGORY: Record<string, string> = { DEFENSIVE: 'defensivo', FERTILIZER: 'fertilizante', SEED: 'semente', ITEM: 'outro' }
const MACHINE: Record<string, string> = { TRACTOR: 'trator', HARVESTER: 'colheitadeira', PLANTER: 'plantadeira', SPRAYER: 'pulverizador', FERTILIZER: 'implemento', TILLER: 'implemento', WAGON: 'implemento' }

const text = (v: unknown, max = 160) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

/** Área em hectares. Alqueire muda de tamanho por estado, então não é convertido por conta própria. */
export function toHectares(q?: Quantity | null): number | null {
  const v = Number(q?.magnitude)
  if (!Number.isFinite(v) || v <= 0) return null
  const u = (q?.unit ?? 'ha').toLowerCase()
  if (u === 'ha') return v
  if (u === 'ac') return Math.round(v * 0.40468564224 * 1e4) / 1e4
  if (u === 'm²' || u === 'm2') return Math.round(v / 1e4 * 1e4) / 1e4
  return null
}
/** Unidades do estoque. Sacas com peso próprio ("sc 60Kg") viram quilos. */
export function stockUnit(unit?: string | null, quantity = 0, unitCost = 0): { unit: string; quantity: number; unit_cost: number } {
  const u = (unit ?? '').trim(), low = u.toLowerCase()
  const sack = /^(?:sc|cx)\s*([\d.,]+)\s*kg$/i.exec(u)
  if (sack) { const k = Number(sack[1].replace(',', '.')); return { unit: 'kg', quantity: quantity * k, unit_cost: unitCost / k } }
  if (low === '60l') return { unit: 'L', quantity: quantity * 60, unit_cost: unitCost / 60 }
  const map: Record<string, string> = { kg: 'kg', t: 't', g: 'g', l: 'L', ml: 'mL', un: 'un', sc: 'sc', cx: 'cx', m: 'm', bag: 'bag', fr: 'un' }
  return { unit: map[low] ?? 'un', quantity, unit_cost: unitCost }
}

type Any = Record<string, any>
export const mapCompany = (c: Any): ImportRow => {
  const types = (c.types ?? []) as string[], client = types.includes('CLIENT'), provider = types.includes('PROVIDER') || types.includes('TRANSPORTER')
  const name = text(c.tradeName) ?? text(c.name) ?? text(c.legalName) ?? 'Sem nome'
  return { external_id: c.key, label: name, data: {
    name, kind: client && provider ? 'ambos' : client ? 'cliente' : 'fornecedor', document: text(c.fiscalNumber?.code, 20),
    phone: text(c.contact?.cellPhone, 20) ?? text(c.contact?.phone, 20), email: text(c.contact?.email, 160), city: text(c.address?.city?.name, 100),
    state: /^(?:BR-)?([A-Z]{2})$/.exec(c.address?.countryDivision?.isoCode ?? '')?.[1] ?? null } }
}
export const mapGlebe = (g: Any): ImportRow => ({ external_id: g.key, label: g.name, data: { name: text(g.name, 120), area_ha: toHectares(g.totalArea) } })
export const mapCrop = (c: Any, glebes: Any[] = []): ImportRow => ({ external_id: c.key, label: c.name, data: {
  name: text(c.name, 120), crop: CROP[c.type] ?? 'outra', start_date: c.startDate, end_date: c.endDate ?? null,
  fields: glebes.map((g) => ({ external_id: g.glebeKey, name: g.name, area_ha: toHectares(g.totalArea) })) } })
export const mapAccount = (a: Any): ImportRow => ({ external_id: a.key, label: a.name, data: { name: text(a.name, 80), bank: text(a.bankCode, 20), kind: 'conta_corrente', initial_balance: Number(a.initialBalance?.amount ?? 0) } })
export const mapAsset = (a: Any): ImportRow | null => {
  if (!['MACHINE', 'VEHICLE', 'PIVOT'].includes(a.type)) return null
  return { external_id: a.key, label: a.name, data: {
    name: text(a.name, 120), kind: a.type === 'PIVOT' ? 'irrigacao' : a.type === 'VEHICLE' ? 'veiculo' : MACHINE[a.machineType] ?? 'outro', brand: text(a.manufacturer, 80), model: text(a.model, 80),
    year: a.manufactureYear ?? null, hour_meter: a.currentHourmeter ?? null, odometer_km: a.currentOdometerInKilometers ?? null,
    acquisition_date: a.acquisitionDate ?? null, acquisition_value: (a.value as Money | undefined)?.amount ?? null } }
}
/** Soma o mesmo produto em locais diferentes: o saldo inicial entra num item só, com custo médio. */
export function mapStock(items: Any[], elements: Map<string, Any>): ImportRow[] {
  const by = new Map<string, { q: number; amount: number }>()
  for (const i of items) {
    const cur = by.get(i.elementKey) ?? { q: 0, amount: 0 }
    cur.q += Number(i.quantity?.magnitude ?? 0); cur.amount += Number(i.amount?.amount ?? 0); by.set(i.elementKey, cur)
  }
  return [...by].flatMap(([key, v]) => {
    const e = elements.get(key)
    if (!e || !['DEFENSIVE', 'FERTILIZER', 'SEED', 'ITEM'].includes(e.category)) return []
    const c = stockUnit(e.measuringUnit, v.q, v.q > 0 ? v.amount / v.q : 0)
    const category = e.category === 'ITEM' ? ({ FUEL: 'combustivel', MACHINE_INPUTS: 'peca' } as Any)[e.itemType] ?? 'outro' : CATEGORY[e.category]
    return [{ external_id: key, label: e.name, data: { name: text(e.name), category, unit: c.unit, quantity: Math.round(c.quantity * 1e3) / 1e3, unit_cost: Math.round(c.unit_cost * 1e4) / 1e4 } }]
  })
}
/** Uma colheita pode cobrir vários talhões: vira um registro por talhão quando o Aegro informa a divisão. */
export function mapHarvest(h: Any): ImportRow[] {
  const total = Number(h.totalNetWeight?.magnitude ?? h.productWeight?.magnitude ?? 0)
  const unit = (h.totalNetWeight?.unit ?? h.productWeight?.unit ?? 'kg').toLowerCase()
  const shares = (h.glebeShares ?? []) as Any[], refs = (h.cropGlebes ?? []) as Any[]
  const base = { season_external_id: h.cropKey, date: h.date, unit: unit === 't' ? 't' : 'kg' }
  if (shares.length > 1) {
    const sum = shares.reduce((s, x) => s + Number(x.productWeight?.magnitude ?? 0), 0)
    return shares.map((x) => ({ external_id: `${h.key}#${x.glebeKey}`, label: `Colheita ${h.date}`, data: { ...base, field_external_id: x.glebeKey, quantity: sum > 0 ? Math.round(total * Number(x.productWeight.magnitude) / sum * 1e3) / 1e3 : 0 } }))
  }
  return [{ external_id: h.key, label: `Colheita ${h.date}`, data: { ...base, field_external_id: shares[0]?.glebeKey ?? refs[0]?.glebeKey ?? null, quantity: total } }]
}
export function mapInstallment(i: Any, bill?: Any): ImportRow {
  const n = Number(bill?.installmentsCount ?? 1), desc = text(bill?.description, 200) ?? text(bill?.company?.name, 200) ?? 'Lançamento importado do Aegro'
  const description = n > 1 ? `${desc} (${i.number}/${n})` : desc
  return { external_id: i.key, label: description, data: {
    kind: i.financialFlowType === 'INFLOW' ? 'receita' : 'despesa', description, amount: Number((i.status === 'PAID' ? i.realizedAmount?.amount : null) ?? i.amount?.amount ?? 0),
    issue_date: bill?.entryDate ?? null, due_date: i.dueDate, paid_date: i.status === 'PAID' ? i.realizedDate ?? i.effectiveDate ?? i.dueDate : null,
    contact_external_id: bill?.company?.key ?? null, contact: text(bill?.company?.tradeName) ?? text(bill?.company?.name), document_number: text(bill?.receipt, 60) } }
}
