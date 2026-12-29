import type { BadgeTone } from '@/components/ui/primitives'

export const MODELS: Record<string, string> = { nfe: 'NF-e', nfce: 'NFC-e', nfse: 'NFS-e', cte: 'CT-e', mdfe: 'MDF-e', outro: 'Outro documento' }
export const DIRECTIONS: Record<string, string> = { entrada: 'Compra', saida: 'Venda' }
export const INVOICE_STATUS: Record<string, { label: string; tone: BadgeTone }> = { ativa: { label: 'Ativa', tone: 'green' }, cancelada: { label: 'Cancelada', tone: 'red' }, rejeitada: { label: 'Rejeitada', tone: 'red' } }
/** O que sabemos sobre a autorização, sem consultar a SEFAZ. */
export const SEFAZ_STATUS: Record<string, string> = {
  nao_consultada: 'Sem comprovante de autorização', autorizada_xml: 'Autorizada, conforme o protocolo do XML', autorizada: 'Autorizada pela SEFAZ', cancelada: 'Cancelada na SEFAZ', denegada: 'Denegada pela SEFAZ', rejeitada: 'Rejeitada pela SEFAZ',
}
export const TAX_LABEL: Record<string, string> = { icms: 'ICMS', icms_st: 'ICMS-ST', ipi: 'IPI', pis: 'PIS', cofins: 'COFINS', iss: 'ISS', ibs: 'IBS', cbs: 'CBS', ibs_cbs_base: 'Base IBS/CBS', tributos_aprox: 'Tributos aproximados (Lei 12.741)' }
export const EVENT_LABEL: Record<string, string> = { importada: 'Nota importada', financeiro: 'Enviada ao Financeiro', estoque: 'Entrada no estoque', vinculada: 'Vinculada a pedido', alterada: 'Dados alterados', cancelamento: 'Cancelada', rejeicao: 'Rejeitada' }

/** Livro Caixa do Produtor Rural: tipos de documento da tabela oficial do LCDPR. */
export const RURAL_DOC_TYPES: Record<number, string> = { 1: 'Nota fiscal', 2: 'Fatura', 3: 'Recibo', 4: 'Contrato', 5: 'Folha de pagamento', 6: 'Outros' }
/** Entradas e saídas de dinheiro que não são receita ou despesa da atividade rural. */
export const NOT_RURAL = ['financiamento', 'arrendamento_recebido']

export interface RuralTx { id: string; kind: string; description: string; amount: number; paid_date: string; farm_id: string | null; contact_id: string | null; document_number: string | null; category_name: string; category_slug: string | null; rural_book: string | null; rural_doc_type: number | null; invoice_id: string | null; installment_count?: number | null }
export const inRuralBook = (t: Pick<RuralTx, 'rural_book' | 'category_slug'>) => (t.rural_book ? t.rural_book === 'incluir' : !NOT_RURAL.includes(t.category_slug ?? ''))
export const ruralDocType = (t: Pick<RuralTx, 'rural_doc_type' | 'invoice_id' | 'category_slug'>) => t.rural_doc_type ?? (t.invoice_id ? 1 : ['mao_de_obra', 'salarios_encargos'].includes(t.category_slug ?? '') ? 5 : ['arrendamento'].includes(t.category_slug ?? '') ? 4 : 6)

/** Linhas do livro em ordem de pagamento, com saldo acumulado. */
export function ruralBook(txs: RuralTx[]) {
  let balance = 0
  const rows = txs.filter(inRuralBook).sort((a, b) => a.paid_date.localeCompare(b.paid_date) || a.id.localeCompare(b.id)).map((t) => {
    const income = t.kind === 'receita' ? Number(t.amount) : 0, expense = t.kind === 'despesa' ? Number(t.amount) : 0
    balance = Math.round((balance + income - expense) * 100) / 100
    return { ...t, income, expense, balance }
  })
  const income = rows.reduce((s, r) => s + r.income, 0), expense = rows.reduce((s, r) => s + r.expense, 0)
  return { rows, income, expense, result: Math.round((income - expense) * 100) / 100 }
}
