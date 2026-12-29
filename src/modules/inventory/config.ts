import type { Tables } from '@/types/database'

export const ITEM_CATEGORIES = [
  { value: 'semente', label: 'Sementes' }, { value: 'fertilizante', label: 'Fertilizantes' }, { value: 'defensivo', label: 'Defensivos' },
  { value: 'combustivel', label: 'Combustível' }, { value: 'lubrificante', label: 'Lubrificantes' }, { value: 'peca', label: 'Peças' },
  { value: 'material', label: 'Materiais' }, { value: 'produto_colhido', label: 'Produção armazenada' }, { value: 'outro', label: 'Outros' },
]
export const UNITS = ['kg', 't', 'g', 'L', 'mL', 'un', 'sc', 'cx', 'm', 'bag'].map((u) => ({ value: u, label: u }))
export const KIND = { entrada: { label: 'Entrada', tone: 'green' }, saida: { label: 'Saída', tone: 'red' }, ajuste: { label: 'Ajuste', tone: 'yellow' }, transferencia: { label: 'Transferência', tone: 'blue' } } as const
export const REASON: Record<string, string> = { compra: 'Compra', consumo: 'Uso na lavoura', perda: 'Perda', vencimento: 'Descarte por vencimento', devolucao: 'Devolução', venda: 'Venda', colheita: 'Colheita', inventario: 'Contagem', maquina: 'Abastecimento', outro: 'Outro' }

/** O que a pessoa conta que aconteceu, e como isso vira movimento. */
export const ACTIONS = {
  entrada: { label: 'Entrada (compra ou doação)', kind: 'entrada', reason: 'compra' },
  uso: { label: 'Uso na lavoura', kind: 'saida', reason: 'consumo' },
  transferencia: { label: 'Mudança de depósito', kind: 'transferencia', reason: null },
  contagem: { label: 'Contagem do estoque', kind: 'ajuste', reason: 'inventario' },
  perda: { label: 'Perda ou quebra', kind: 'saida', reason: 'perda' },
  vencimento: { label: 'Descarte por vencimento', kind: 'saida', reason: 'vencimento' },
  devolucao: { label: 'Devolução ao fornecedor', kind: 'saida', reason: 'devolucao' },
  outro: { label: 'Outra saída', kind: 'saida', reason: 'outro' },
} as const
export type Action = keyof typeof ACTIONS

export type Item = Tables<'inventory_items_v'> & { id: string; name: string; unit: string }
export type Attention = 'baixo' | 'vencendo' | 'parado' | 'divergente'
export const ATTENTION: Record<Attention, { label: string; test: (i: Item) => boolean }> = {
  baixo: { label: 'Abaixo do mínimo', test: (i) => !!i.is_low },
  vencendo: { label: 'Vencido ou vence em 60 dias', test: (i) => Number(i.expired_quantity) > 0 || Number(i.expiring_quantity) > 0 },
  parado: { label: 'Parado há 90 dias', test: (i) => !!i.is_idle },
  divergente: { label: 'Saldo não bate', test: (i) => !!i.is_divergent },
}

/** Monta o movimento a gravar. Contagem vira a diferença entre o contado e o saldo. */
export function buildMovement(v: Record<string, unknown>, item: { current_quantity: number | null } | undefined): { row: Record<string, unknown> } | { error: string } {
  const a = ACTIONS[v.action as Action], q = Number(v.quantity)
  if (!a || !item) return { error: 'Escolha o produto e o que aconteceu' }
  if (v.quantity === null || v.quantity === undefined || !Number.isFinite(q) || q < 0) return { error: 'Informe a quantidade' }
  const base = { item_id: v.item_id, kind: a.kind, reason: a.reason, occurred_at: v.occurred_at, notes: v.notes ?? null, document_number: v.document_number ?? null }
  if (v.action === 'contagem') {
    const diff = Math.round((q - Number(item.current_quantity)) * 1000) / 1000
    if (!diff) return { error: 'A contagem é igual ao saldo. Não há o que ajustar.' }
    return { row: { ...base, quantity: diff, ...(diff < 0 ? { location_from_id: v.location_from_id ?? null } : { location_to_id: v.location_from_id ?? null }) } }
  }
  if (q === 0) return { error: 'A quantidade precisa ser maior que zero' }
  if (a.kind === 'entrada') return { row: { ...base, quantity: q, unit_cost: v.unit_cost ?? null, lot_code: v.lot_code ?? null, lot_expires_at: v.lot_code ? v.lot_expires_at ?? null : null, location_to_id: v.location_to_id ?? null, contact_id: v.contact_id ?? null } }
  if (a.kind === 'transferencia') return v.location_to_id ? { row: { ...base, quantity: q, location_from_id: v.location_from_id ?? null, location_to_id: v.location_to_id } } : { error: 'Escolha o depósito de destino' }
  return { row: { ...base, quantity: q, location_from_id: v.location_from_id ?? null, ...(v.action === 'uso' ? { season_id: v.season_id ?? null, field_id: v.field_id ?? null } : {}), ...(v.action === 'devolucao' ? { contact_id: v.contact_id ?? null } : {}) } }
}
