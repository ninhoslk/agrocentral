/** Contexto da operação para a IA: compras, estoque, contratos, safras, duplicidades e oferta mundial (RPC ai_farm_facts). Só interpretação, sem rede. */
import type { Alert } from './finance-core.ts'

export interface FarmFacts {
  purchases: { waiting_approval: number; waiting_quotes: number; approved_not_ordered: number; open_orders: { count: number; total: number; late: number } } | null
  payments_waiting: { count: number; total: number } | null
  suppliers: { supplier_name: string; orders: number; total_bought: number; delivered: number; on_time: number; avg_delivery_days: number | null; late_open: number }[]
  possible_duplicates: { description: string; amount: number; contact: string | null; due_1: string; due_2: string; status_1: string; status_2: string }[]
  stock: { value: number; items: number; low_count: number; divergent_count: number; idle_value: number; low: { name: string; unit: string; available: number; min_quantity: number }[]; expiring: { name: string; unit: string; expired_quantity: number; expiring_quantity: number; next_expiry: string | null }[]; harvest: { name: string; unit: string; current_quantity: number }[] } | null
  contracts: { contact_name: string; crop_name: string; number: string | null; remaining: number; unit: string; delivery_until: string | null; situation: string }[]
  seasons: { season_name: string; status: string; crop_name: string; total_cost: number; budget_cost: number | null; cost_per_ha: number | null; result: number; revenue: number }[]
  world: Record<string, unknown>[]
  exports: Record<string, unknown>[]
}
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const brl = (v: unknown) => `R$ ${n(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const q = (v: unknown) => n(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })

export function farmAlerts(f: FarmFacts | null): Alert[] {
  if (!f) return []
  const out: Alert[] = [], d = f.possible_duplicates[0], s = f.stock
  if (d) out.push({ tone: 'warn', title: 'Conta que pode estar repetida', detail: `${f.possible_duplicates.length > 1 ? `${f.possible_duplicates.length} casos. O maior: ` : ''}${d.contact ?? d.description}, ${brl(d.amount)}, com dois vencimentos próximos. Confira antes de pagar.`, source: 'Financeiro → mesmo fornecedor, mesmo valor e vencimentos a até 5 dias' })
  if (f.payments_waiting && n(f.payments_waiting.count) > 0) out.push({ tone: 'info', title: 'Pagamentos esperando autorização', detail: `${f.payments_waiting.count} pagamento(s), ${brl(f.payments_waiting.total)}.`, source: 'Financeiro → Aprovar' })
  if (f.purchases && n(f.purchases.waiting_approval) > 0) out.push({ tone: 'info', title: 'Compras esperando aprovação', detail: `${f.purchases.waiting_approval} compra(s) aguardando decisão.`, source: 'Compras → Aprovar' })
  if (f.purchases && n(f.purchases.open_orders.late) > 0) out.push({ tone: 'warn', title: 'Entrega de compra atrasada', detail: `${f.purchases.open_orders.late} pedido(s) passaram da data prevista.`, source: 'Compras → Entregas' })
  if (s && n(s.low_count) > 0) out.push({ tone: 'warn', title: 'Estoque baixo', detail: s.low.slice(0, 3).map((x) => `${x.name}: ${q(x.available)} ${x.unit} (mínimo ${q(x.min_quantity)})`).join('; ') + '.', source: 'Estoque → abaixo do mínimo' })
  const exp = s?.expiring.filter((x) => n(x.expired_quantity) > 0) ?? []
  if (exp.length) out.push({ tone: 'bad', title: 'Produto vencido no estoque', detail: exp.slice(0, 3).map((x) => `${x.name}: ${q(x.expired_quantity)} ${x.unit}`).join('; ') + '.', source: 'Estoque → Lotes e validade' })
  if (s && n(s.divergent_count) > 0) out.push({ tone: 'warn', title: 'Saldo de estoque não bate', detail: `${s.divergent_count} produto(s) precisam de contagem.`, source: 'Estoque → Saldo não bate' })
  for (const c of f.contracts.filter((x) => x.situation === 'atrasado').slice(0, 2)) out.push({ tone: 'bad', title: 'Contrato com entrega atrasada', detail: `${c.contact_name}: faltam ${q(c.remaining)} ${c.unit} de ${c.crop_name.toLowerCase()}.`, source: 'Safras → Contratos de venda' })
  for (const x of f.seasons.filter((x) => n(x.budget_cost) > 0 && n(x.total_cost) > n(x.budget_cost)).slice(0, 2)) out.push({ tone: 'warn', title: `${x.season_name}: custo passou do orçado`, detail: `${brl(x.total_cost)} contra ${brl(x.budget_cost)} previstos.`, source: 'Safras → Resultado' })
  return out
}
/** Só o que a pergunta precisa: a parte mundial entra quando o assunto é mercado. */
export function farmContext(f: FarmFacts | null, market: boolean) {
  if (!f) return ''
  const { world, exports, ...rest } = f
  return JSON.stringify(market ? { ...rest, world, exports } : rest, (_k, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : v))
}
export function farmSuggestions(f: FarmFacts | null): string[] {
  if (!f) return []
  const s: string[] = []
  if (f.possible_duplicates.length) s.push('Tem alguma conta repetida?')
  if (n(f.stock?.low_count) > 0) s.push('O que está acabando no estoque?')
  if (f.seasons.length > 1) s.push('Compare minhas safras')
  if (f.contracts.length) s.push('O que falta entregar dos contratos?')
  if (f.suppliers.length) s.push('Qual fornecedor atende melhor?')
  if (f.world.length) s.push('Como está o estoque mundial de grãos?')
  return s
}
