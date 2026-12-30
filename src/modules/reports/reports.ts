import { supabase } from '@/services/supabase/client'
import { fetchAll, unwrap } from '@/services/supabase/query'
import { monthlyCashflow, type TxLike } from '@/lib/finance'
import { round2 } from '@/lib/number'
import { toISODate } from '@/lib/format'
import { ITEM_CATEGORIES, REASON } from '@/modules/inventory/config'

export type Row = Record<string, string | number | null>
export interface Ctx { orgId: string; farmId: string | null; from: string; to: string; season: string; field: string; finance: boolean }
type Filter = 'period' | 'season' | 'field'
export interface Report { id: string; label: string; group: 'Lavoura' | 'Dinheiro' | 'Compras e estoque' | 'Operação'; module: string; filters: Filter[]; totals?: string[]; note?: string; load: (c: Ctx) => Promise<Row[]> }
type Named = { name: string } | null

/** Soma por chave, mantendo a ordem de chegada. */
export function groupSum<T>(rows: T[], key: (r: T) => string, base: (r: T) => Row, add: (r: T) => Record<string, number>): Row[] {
  const m = new Map<string, Row>()
  for (const r of rows) {
    const k = key(r), cur = m.get(k) ?? base(r)
    for (const [c, v] of Object.entries(add(r))) cur[c] = round2(Number(cur[c] ?? 0) + (Number.isFinite(v) ? v : 0))
    m.set(k, cur)
  }
  return [...m.values()]
}
type Q = { eq: (c: string, v: string) => Q; gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q }
const where = <T,>(qb: T, c: Ctx, o: { farm?: boolean; date?: string; ts?: boolean; season?: boolean; field?: boolean }) => {
  let q = qb as unknown as Q
  if (o.farm !== false && c.farmId) q = q.eq('farm_id', c.farmId)
  if (o.date) q = q.gte(o.date, o.ts ? `${c.from}T00:00:00-03:00` : c.from).lte(o.date, o.ts ? `${c.to}T23:59:59-03:00` : c.to)
  if (o.season && c.season) q = q.eq('season_id', c.season)
  if (o.field && c.field) q = q.eq('field_id', c.field)
  return q as unknown as T
}
const seasons = (c: Ctx) => unwrap(supabase.rpc('season_results', { p_org: c.orgId, p_farm: c.farmId ?? undefined, p_season: c.season || undefined }))
const n = (v: unknown) => (v === null || v === undefined ? null : round2(Number(v)))
const pctOf = (rows: Row[], col: string) => { const t = rows.reduce((s, r) => s + Number(r[col] ?? 0), 0); return rows.map((r): Row => ({ ...r, '% do total': t ? Math.round((Number(r[col] ?? 0) / t) * 1000) / 10 : 0 })).sort((a, b) => Number(b[col]) - Number(a[col])) }
const PF: Filter[] = ['period', 'season', 'field']

type Harvest = { quantity_kg: number | null; field_id: string; season_id: string; seasons: { name: string; crops: { name: string; sack_weight_kg: number | null } | null } | null; fields: { name: string; area_ha: number | null; manual_area_ha: number | null } | null }
type Tx = { category_name: string | null; amount: number; status: string; contact_id: string | null }
const byCategory = (kind: 'receita' | 'despesa') => async (c: Ctx) => {
  const [names, rows] = await Promise.all([kind === 'receita' ? fetchAll<{ id: string; name: string }>((a, b) => supabase.from('contacts').select('id, name').eq('organization_id', c.orgId).order('id').range(a, b)) : [], fetchAll<Tx>((a, b) => where(supabase.from('transactions_v').select('category_name, amount, status, contact_id').eq('organization_id', c.orgId).eq('kind', kind).neq('status', 'cancelado').is('archived_at', null), c, { date: 'due_date', season: true, field: true }).order('id').range(a, b))])
  const who = new Map(names.map((x) => [x.id, x.name]))
  const done = kind === 'receita' ? 'Recebido (R$)' : 'Pago (R$)'
  return pctOf(groupSum(rows, (r) => `${r.category_name}|${kind === 'receita' ? r.contact_id : ''}`, (r) => ({ Categoria: r.category_name ?? 'Sem categoria', ...(kind === 'receita' ? { Cliente: who.get(r.contact_id ?? '') ?? 'Sem cliente' } : {}) }), (r) => ({ Lançamentos: 1, 'Total (R$)': Number(r.amount), [done]: r.status === 'pago' ? Number(r.amount) : 0 })), 'Total (R$)')
}

export const REPORTS: Report[] = [
  { id: 'producao', label: 'Produção e produtividade por talhão', group: 'Lavoura', module: 'seasons', filters: PF, totals: ['Produção (t)'], load: async (c) => {
    const rows = await fetchAll<Harvest>((a, b) => where(supabase.from('harvest_records').select('quantity_kg, field_id, season_id, seasons(name, crops(name, sack_weight_kg)), fields(name, area_ha, manual_area_ha)').eq('organization_id', c.orgId), c, { date: 'harvest_date', season: true, field: true }).order('id').range(a, b))
    const meta = new Map(rows.map((r) => [`${r.seasons?.name}|${r.fields?.name}`, { area: Number(r.fields?.area_ha ?? r.fields?.manual_area_ha ?? 0), sk: Number(r.seasons?.crops?.sack_weight_kg ?? 0) }]))
    return groupSum(rows, (r) => `${r.season_id}|${r.field_id}`, (r) => ({ Safra: r.seasons?.name ?? '', Categoria: r.seasons?.crops?.name ?? '', Talhão: r.fields?.name ?? '' }), (r) => ({ kg: Number(r.quantity_kg ?? 0) })).map(({ kg, ...r }) => {
      const m = meta.get(`${r.Safra}|${r.Talhão}`)!, sc = m.sk ? Number(kg) / m.sk : null
      return { ...r, 'Área (ha)': round2(m.area), 'Produção (t)': round2(Number(kg) / 1000), 'Produção (sc)': sc === null ? null : Math.round(sc), 'Produtividade (sc/ha)': sc !== null && m.area ? round2(sc / m.area) : null }
    }) } },
  { id: 'safras', label: 'Resultado por safra', group: 'Lavoura', module: 'finance', filters: ['season'], totals: ['Receita (R$)', 'Custo (R$)', 'Resultado (R$)'], load: async (c) => (await seasons(c)).map((r) => ({ Safra: r.season_name, Categoria: r.crop_name, 'Área (ha)': n(r.area_ha), 'Receita (R$)': n(r.revenue), 'Custo (R$)': n(r.total_cost), 'Orçado (R$)': n(r.budget_cost), 'Resultado (R$)': n(r.result), 'Custo por ha (R$)': n(r.cost_per_ha), 'Custo por saca (R$)': n(r.cost_per_sack), 'Rentabilidade (%)': Number(r.total_cost) > 0 && Number(r.revenue) > 0 ? round2((Number(r.result) / Number(r.total_cost)) * 100) : null })) },
  { id: 'custos', label: 'Custos da safra por tipo', group: 'Lavoura', module: 'seasons', filters: ['season'], totals: ['Total (R$)'], load: async (c) => (await seasons(c)).map((r) => ({ Safra: r.season_name, Categoria: r.crop_name, 'Insumos (R$)': n(r.inputs_cost), 'Mão de obra (R$)': n(r.labor_cost), 'Máquinas (R$)': n(r.machine_cost), ...(c.finance ? { 'Outras (R$)': n(r.other_cost) } : {}), 'Total (R$)': n(r.total_cost), 'Por ha (R$)': n(r.cost_per_ha) })) },
  { id: 'talhoes', label: 'Custo por talhão', group: 'Lavoura', module: 'seasons', filters: ['season', 'field'], totals: ['Custo (R$)'], load: async (c) => {
    const ss = await seasons(c)
    const all = await Promise.all(ss.map(async (s) => (await unwrap(supabase.rpc('field_results', { p_org: c.orgId, p_season: s.season_id }))).filter((f) => !c.field || f.field_id === c.field).map((f): Row => ({ Safra: s.season_name, Categoria: s.crop_name, Talhão: f.field_name, 'Área (ha)': n(f.area_ha), 'Custo (R$)': n(f.total_cost), 'Custo por ha (R$)': n(f.cost_per_ha), [`Produtividade (${s.sack_kg ? 'sc' : 't'}/ha)`]: n(f.yield_per_ha) }))))
    return all.flat() } },
  { id: 'despesas', label: 'Despesas por categoria', group: 'Dinheiro', module: 'finance', filters: PF, totals: ['Total (R$)', 'Pago (R$)'], load: byCategory('despesa') },
  { id: 'receitas', label: 'Receitas por categoria e cliente', group: 'Dinheiro', module: 'finance', filters: PF, totals: ['Total (R$)', 'Recebido (R$)'], load: byCategory('receita') },
  { id: 'fluxo', label: 'Entradas e saídas por mês', group: 'Dinheiro', module: 'finance', filters: PF, totals: ['Receitas (R$)', 'Despesas (R$)'], load: async (c) => {
    const rows = await fetchAll<TxLike>((a, b) => where(supabase.from('transactions').select('kind, amount, status, due_date, paid_date').eq('organization_id', c.orgId).is('archived_at', null), c, { date: 'due_date', season: true, field: true }).order('id').range(a, b))
    let acc = 0
    return monthlyCashflow(rows).map((m) => { acc += m.saldo; return { Mês: m.month, 'Receitas (R$)': round2(m.receitas), 'Despesas (R$)': round2(m.despesas), 'Saldo (R$)': round2(m.saldo), 'Acumulado (R$)': round2(acc) } }) } },
  { id: 'contratos', label: 'Vendas e contratos', group: 'Dinheiro', module: 'finance', filters: PF, totals: ['Valor (R$)', 'Faturado (R$)'], note: 'Período pela data do contrato.', load: async (c) => {
    const rows = await unwrap(where(supabase.from('sales_contracts_v').select('*').eq('organization_id', c.orgId).is('archived_at', null), c, { date: 'signed_at', season: true, field: true }).order('signed_at', { ascending: false }).limit(1000))
    const S: Record<string, string> = { aberto: 'Aberto', atrasado: 'Entrega atrasada', em_entrega: 'Entregando', concluido: 'Concluído', cancelado: 'Cancelado' }
    return rows.map((r) => ({ Contrato: r.number ?? 'Sem número', Comprador: r.contact_name, Categoria: r.crop_name, Unidade: r.unit, Contratado: n(r.quantity), Entregue: n(r.delivered), Falta: n(r.remaining), 'Preço (R$)': n(r.price), 'Valor (R$)': n(r.total_value), 'Faturado (R$)': n(r.billed), Situação: S[r.situation ?? ''] ?? '' })) } },
  { id: 'estoque', label: 'Posição do estoque', group: 'Compras e estoque', module: 'inventory', filters: [], totals: ['Valor (R$)'], note: 'Saldo de hoje.', load: async (c) => {
    const rows = await fetchAll<{ name: string; category: string; unit: string; current_quantity: number; reserved: number; available: number; min_quantity: number | null; average_cost: number; stock_value: number; is_low: boolean }>((a, b) => { let q = supabase.from('inventory_items_v').select('name, category, unit, current_quantity, reserved, available, min_quantity, average_cost, stock_value, is_low').eq('organization_id', c.orgId).is('archived_at', null); if (c.farmId) q = q.or(`farm_id.eq.${c.farmId},farm_id.is.null`); return q.order('name').order('id').range(a, b) })
    return rows.map((r) => ({ Produto: r.name, Categoria: ITEM_CATEGORIES.find((x) => x.value === r.category)?.label ?? r.category, Unidade: r.unit, Saldo: n(r.current_quantity), Reservado: n(r.reserved), Livre: n(r.available), Mínimo: n(r.min_quantity), 'Custo médio (R$)': n(r.average_cost), 'Valor (R$)': n(r.stock_value), Aviso: r.is_low ? 'Abaixo do mínimo' : '' })) } },
  { id: 'insumos', label: 'Saídas do estoque por safra', group: 'Compras e estoque', module: 'inventory', filters: PF, totals: ['Custo (R$)'], load: async (c) => {
    type M = { reason: string | null; quantity: number; total_cost: number | null; inventory_items: { name: string; unit: string; category: string } | null; seasons: Named }
    const rows = await fetchAll<M>((a, b) => where(supabase.from('stock_movements').select('reason, quantity, total_cost, inventory_items(name, unit, category), seasons(name)').eq('organization_id', c.orgId).eq('kind', 'saida'), c, { date: 'occurred_at', ts: true, season: true, field: true }).order('id').range(a, b))
    return groupSum(rows, (r) => `${r.inventory_items?.name}|${r.seasons?.name}|${r.reason}`, (r) => ({ Produto: r.inventory_items?.name ?? '', Categoria: ITEM_CATEGORIES.find((x) => x.value === r.inventory_items?.category)?.label ?? '', Safra: r.seasons?.name ?? 'Sem safra', Motivo: REASON[r.reason ?? ''] ?? 'Saída', Unidade: r.inventory_items?.unit ?? '' }), (r) => ({ Quantidade: Number(r.quantity), 'Custo (R$)': Number(r.total_cost ?? 0) })) } },
  { id: 'compras', label: 'Compras por fornecedor no período', group: 'Compras e estoque', module: 'purchases', filters: PF, totals: ['Comprado (R$)'], load: async (c) => {
    const rows = await fetchAll<{ total: number; category: string; contacts: Named }>((a, b) => where(supabase.from('purchase_orders').select('total, category, contacts:supplier_id(name)').eq('organization_id', c.orgId).neq('status', 'cancelada'), c, { date: 'ordered_at', season: true, field: true }).order('id').range(a, b))
    return pctOf(groupSum(rows, (r) => `${r.contacts?.name}|${r.category}`, (r) => ({ Fornecedor: r.contacts?.name ?? '', Categoria: ITEM_CATEGORIES.find((x) => x.value === r.category)?.label ?? r.category }), (r) => ({ Pedidos: 1, 'Comprado (R$)': Number(r.total) })), 'Comprado (R$)') } },
  { id: 'fornecedores', label: 'Desempenho dos fornecedores', group: 'Compras e estoque', module: 'purchases', filters: [], totals: ['Comprado (R$)'], note: 'Todo o histórico, todas as fazendas.', load: async (c) => (await unwrap(supabase.from('supplier_performance').select('*').eq('organization_id', c.orgId).order('total_bought', { ascending: false }).limit(1000))).map((r) => ({ Fornecedor: r.supplier_name, Pedidos: n(r.orders), 'Comprado (R$)': n(r.total_bought), Entregues: n(r.delivered), 'No prazo (%)': r.delivered ? Math.round((Number(r.on_time) / Number(r.delivered)) * 100) : null, 'Dias para entregar': n(r.avg_delivery_days), 'Atrasados agora': n(r.late_open) })) },
  { id: 'maquinas', label: 'Custo das máquinas', group: 'Operação', module: 'equipment', filters: ['period'], totals: ['Total (R$)'], load: async (c) => (await unwrap(supabase.rpc('equipment_costs', { p_org: c.orgId, p_from: c.from, p_to: c.to, p_farm: c.farmId ?? undefined }))).map((r) => ({ Máquina: r.name, Horas: n(r.hours), 'Diesel (L)': n(r.fuel_liters), 'L por hora': n(r.liters_per_hour), 'Combustível (R$)': n(r.fuel_cost), 'Manutenção (R$)': n(r.maintenance_cost), 'Desgaste (R$)': n(r.depreciation), 'Outras (R$)': n(r.other_cost), 'Total (R$)': n(r.total), 'Por hora (R$)': n(r.cost_per_hour) })) },
  { id: 'tarefas', label: 'Tarefas por responsável', group: 'Operação', module: 'tasks', filters: ['period'], load: async (c) => {
    const today = toISODate()
    type T = { status: string; due_date: string | null; completed_at: string | null; employees: { full_name: string } | null }
    const rows = await fetchAll<T>((a, b) => where(supabase.from('tasks').select('status, due_date, completed_at, employees(full_name)').eq('organization_id', c.orgId).neq('status', 'cancelada'), c, { date: 'created_at', ts: true }).order('id').range(a, b))
    return groupSum(rows, (r) => r.employees?.full_name ?? '', (r) => ({ Responsável: r.employees?.full_name ?? 'Sem responsável' }), (r) => ({ Tarefas: 1, Concluídas: r.status === 'concluida' ? 1 : 0, 'Em aberto': r.status === 'concluida' ? 0 : 1, 'Com atraso': r.due_date && (r.status === 'concluida' ? (r.completed_at ?? '').slice(0, 10) > r.due_date : r.due_date < today) ? 1 : 0 })) } },
]
