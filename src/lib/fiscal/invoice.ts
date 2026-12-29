import type { InvoiceModel } from './codes'

export interface Party { name: string; document: string; city: string; uf: string }
export interface ParsedItem { code: string; description: string; ncm: string; cfop: string; quantity: number | null; unit: string; unit_price: number | null; total: number; taxes: Record<string, number | string> }
export interface ParsedDue { amount: number; due_date: string }
export interface ParsedCharge { kind: 'boleto' | 'pix'; digitable_line?: string; pix_payload?: string; beneficiary_name?: string; amount: number | null; due_date: string | null }
export interface ParsedInvoice {
  kind: 'nota'; source: 'xml' | 'pdf' | 'manual'; model: InvoiceModel; number: string; series: string; access_key: string; issue_date: string
  issuer: Party; recipient: Party; entryNote: boolean
  operation: string; products_total: number | null; freight: number | null; discount: number | null; total: number | null; taxes: Record<string, number>; transport: Record<string, unknown> | null
  payment_terms: string; payment_method: string; sefaz_protocol: string; sefaz_at: string; notes: string; items: ParsedItem[]; dues: ParsedDue[]; charges: ParsedCharge[]; warnings: string[]
}
/** Evento da SEFAZ (ex.: cancelamento) sobre uma nota já emitida. */
export interface ParsedEvent { kind: 'evento'; access_key: string; type: 'cancelamento' | 'carta_correcao' | 'outro'; message: string; protocol: string; at: string }

export const emptyParty = (): Party => ({ name: '', document: '', city: '', uf: '' })
export const emptyInvoice = (source: ParsedInvoice['source']): ParsedInvoice => ({
  kind: 'nota', source, model: 'nfe', number: '', series: '', access_key: '', issue_date: '', issuer: emptyParty(), recipient: emptyParty(), entryNote: false, operation: '', products_total: null, freight: null, discount: null, total: null,
  taxes: {}, transport: null, payment_terms: '', payment_method: '', sefaz_protocol: '', sefaz_at: '', notes: '', items: [], dues: [], charges: [], warnings: [],
})

/**
 * Compra ou venda? Compara os documentos da nota com os da fazenda.
 * Nota de entrada emitida pelo comprador (cooperativa, cerealista) contra o produtor é uma VENDA do produtor.
 */
export function guessDirection(n: Pick<ParsedInvoice, 'issuer' | 'recipient' | 'entryNote'>, own: string[]): { direction: 'entrada' | 'saida'; sure: boolean } {
  if (own.includes(n.issuer.document)) return { direction: n.entryNote ? 'entrada' : 'saida', sure: true }
  if (own.includes(n.recipient.document)) return { direction: n.entryNote ? 'saida' : 'entrada', sure: true }
  return { direction: 'entrada', sure: false }
}
/** Categoria provável, pelos produtos da nota. */
export function guessCategorySlug(n: ParsedInvoice, direction: 'entrada' | 'saida'): string {
  if (direction === 'saida') return n.items.some((i) => /^1201|^1005|^1001/.test(i.ncm) || /\b(soja|milho|trigo)\b/i.test(i.description)) ? 'venda_graos' : n.items.some((i) => /^0901/.test(i.ncm) || /caf[eé]/i.test(i.description)) ? 'venda_cafe' : 'outras_receitas'
  if (n.model === 'cte') return 'transporte'
  if (n.model === 'nfse') return 'servicos_terceiros'
  const slug = (i: ParsedItem) => (/^31/.test(i.ncm) ? 'fertilizantes' : /^3808/.test(i.ncm) ? 'defensivos' : /^2710|^2207|^3826/.test(i.ncm) ? (/lubrif|graxa|[oó]leo (motor|hidr)/i.test(i.description) ? 'lubrificantes' : 'combustivel') : /^3403/.test(i.ncm) ? 'lubrificantes' : /^2521|^2530/.test(i.ncm) ? 'corretivos' : /^1209/.test(i.ncm) || /semente/i.test(i.description) ? 'sementes' : /^(84|87|40|73|85)/.test(i.ncm) ? 'pecas_servicos' : 'despesas_diversas')
  const sum = new Map<string, number>()
  n.items.forEach((i) => sum.set(slug(i), (sum.get(slug(i)) ?? 0) + i.total))
  return [...sum].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'despesas_diversas'
}
export const STOCK_BY_SLUG: Record<string, string> = { fertilizantes: 'fertilizante', corretivos: 'fertilizante', defensivos: 'defensivo', combustivel: 'combustivel', lubrificantes: 'lubrificante', sementes: 'semente', pecas_servicos: 'peca' }
/** Unidade da nota (kg, TON, LT, SC...) → unidade do estoque. */
export function stockUnit(u: string): string | null {
  const k = u.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return ({ KG: 'kg', KGS: 'kg', KILO: 'kg', QUILO: 'kg', T: 't', TN: 't', TON: 't', TL: 't', G: 'g', GR: 'g', L: 'L', LT: 'L', LTS: 'L', LITRO: 'L', ML: 'mL', UN: 'un', UND: 'un', UNID: 'un', UNI: 'un', PC: 'un', PCA: 'un', PCS: 'un', SC: 'sc', SACA: 'sc', SACO: 'sc', SCS: 'sc', CX: 'cx', CAIXA: 'cx', M: 'm', MT: 'm', BAG: 'bag', BB: 'bag', BG: 'bag' } as Record<string, string>)[k] ?? null
}
