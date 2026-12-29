import type { BadgeTone } from '@/components/ui/primitives'

export const PURCHASE_CATEGORIES = [
  { value: 'fertilizante', label: 'Fertilizantes', stock: 'fertilizante' }, { value: 'semente', label: 'Sementes', stock: 'semente' }, { value: 'defensivo', label: 'Defensivos', stock: 'defensivo' },
  { value: 'combustivel', label: 'Combustíveis', stock: 'combustivel' }, { value: 'peca', label: 'Peças e equipamentos', stock: 'peca' }, { value: 'manutencao', label: 'Material de manutenção', stock: 'material' },
  { value: 'escritorio', label: 'Escritório', stock: 'outro' }, { value: 'outro', label: 'Outros', stock: 'outro' },
]
export const categoryLabel = (v: string) => PURCHASE_CATEGORIES.find((c) => c.value === v)?.label ?? v
export const UNITS = ['kg', 't', 'g', 'L', 'mL', 'un', 'sc', 'cx', 'm', 'bag']

export const URGENCY: Record<string, { label: string; tone: BadgeTone }> = {
  baixa: { label: 'Baixa', tone: 'neutral' }, normal: { label: 'Normal', tone: 'neutral' }, alta: { label: 'Alta', tone: 'yellow' }, urgente: { label: 'Urgente', tone: 'red' },
}
export const REQUEST_STATUS: Record<string, { label: string; tone: BadgeTone; hint: string }> = {
  solicitada: { label: 'Solicitada', tone: 'blue', hint: 'O escritório precisa registrar as cotações.' },
  em_cotacao: { label: 'Em cotação', tone: 'blue', hint: 'Compare os fornecedores e envie para aprovação.' },
  aguardando_aprovacao: { label: 'Aguardando aprovação', tone: 'yellow', hint: 'Quem aprova precisa decidir. Nada pode ser comprado antes disso.' },
  ajuste_solicitado: { label: 'Ajuste pedido', tone: 'orange', hint: 'Revise as cotações conforme o pedido de quem aprova e envie de novo.' },
  aprovada: { label: 'Aprovada', tone: 'green', hint: 'Faça o pedido ao fornecedor escolhido.' },
  recusada: { label: 'Recusada', tone: 'red', hint: 'A compra não foi autorizada.' },
  comprada: { label: 'Comprada', tone: 'brand', hint: 'Aguardando a entrega.' },
  entregue_parcial: { label: 'Entrega parcial', tone: 'yellow', hint: 'Ainda falta receber parte do pedido.' },
  entregue: { label: 'Entregue', tone: 'green', hint: 'Tudo recebido.' },
  cancelada: { label: 'Cancelada', tone: 'neutral', hint: 'Solicitação cancelada.' },
}
export const CLOSED = ['recusada', 'entregue', 'cancelada']

/** Etapas da compra, na ordem em que acontecem. */
export const STEPS = ['Solicitação', 'Cotação', 'Aprovação', 'Compra', 'Entrega', 'Nota fiscal', 'Contas a pagar'] as const
export type StepState = 'feito' | 'atual' | 'pendente' | 'parado'

export function purchaseSteps(p: { status: string; hasInvoice: boolean; hasPayables: boolean }): StepState[] {
  const rank: Record<string, number> = { solicitada: 1, em_cotacao: 1, ajuste_solicitado: 1, aguardando_aprovacao: 2, aprovada: 3, comprada: 4, entregue_parcial: 4, entregue: 5, recusada: 2, cancelada: 0 }
  const at = rank[p.status] ?? 0
  const s = STEPS.map((_, i): StepState => (i < at ? 'feito' : i === at ? 'atual' : 'pendente'))
  if (p.status === 'recusada') s[2] = 'parado'
  if (p.status === 'cancelada') return s.map((_, i) => (i === 0 ? 'parado' : 'pendente'))
  // nota e contas a pagar podem ser registradas antes ou depois da entrega
  if (at >= 3) { s[5] = p.hasInvoice ? 'feito' : at >= 5 ? 'atual' : 'pendente'; s[6] = p.hasPayables ? 'feito' : at >= 4 ? 'atual' : 'pendente' }
  return s
}

export const EVENT_LABEL: Record<string, string> = {
  solicitada: 'Solicitação criada', editada: 'Solicitação alterada', cotacao: 'Cotação registrada', cotacao_removida: 'Cotação removida', enviada: 'Enviada para aprovação', aprovada: 'Compra aprovada',
  recusada: 'Compra recusada', ajuste_solicitado: 'Ajuste pedido', pedido: 'Pedido feito ao fornecedor', recebimento: 'Recebimento registrado', financeiro: 'Parcelas enviadas ao contas a pagar', nota: 'Nota fiscal vinculada', cancelada: 'Cancelada',
}
export const PAYMENT_METHODS = [
  { value: 'boleto', label: 'Boleto' }, { value: 'pix', label: 'Pix' }, { value: 'transferencia', label: 'Transferência' }, { value: 'cartao', label: 'Cartão' }, { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'cheque', label: 'Cheque' }, { value: 'permuta', label: 'Permuta (barter)' }, { value: 'outro', label: 'Outro' },
]

export interface QuoteLite { id: string; total: number; delivery_days: number | null; valid_until: string | null; items: { request_item_id: string; unit_price: number }[] }
/** Menor preço, entrega mais rápida e validade de cada cotação completa. */
export function compareQuotes(quotes: QuoteLite[], itemIds: string[], today: string) {
  const complete = quotes.filter((q) => itemIds.every((i) => q.items.some((x) => x.request_item_id === i)))
  const cheapest = complete.length ? Math.min(...complete.map((q) => Number(q.total))) : null
  const days = complete.map((q) => q.delivery_days).filter((d): d is number => d !== null)
  const fastest = days.length ? Math.min(...days) : null
  return new Map(quotes.map((q) => [q.id, {
    complete: complete.includes(q), cheapest: complete.length > 1 && complete.includes(q) && Number(q.total) === cheapest, fastest: complete.length > 1 && complete.includes(q) && q.delivery_days !== null && q.delivery_days === fastest,
    expired: !!q.valid_until && q.valid_until < today, diff: cheapest !== null && complete.includes(q) ? Number(q.total) - cheapest : null,
  }]))
}
