import { digits, readAccessKey, readBoleto, readPix, validAccessKey, validDocument } from './codes'
import { emptyInvoice, type ParsedCharge, type ParsedInvoice } from './invoice'

/** Pedaço de texto com posição na página (vem do PDF ou da leitura de imagem). y cresce para baixo. */
export interface Token { text: string; x: number; y: number; w: number; h: number; page: number }
const MONEY = /(?<![\d.,])\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)|(?<![\d.,])\d+,\d{2}(?!\d)/
const DATE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/
const br = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))
const iso = (s: string) => { const m = DATE.exec(s); if (!m || +m[2] > 12 || +m[1] > 31 || +m[2] < 1 || +m[1] < 1) return ''; return `${m[3]}-${m[2]}-${m[1]}` }
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

/** Junta os pedaços em linhas, da esquerda para a direita. */
export function toLines(tokens: Token[]): string[] {
  const lines: { page: number; y: number; h: number; t: Token[] }[] = []
  for (const t of [...tokens].filter((x) => x.text.trim()).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)) {
    const l = lines.findLast((k) => k.page === t.page && Math.abs(k.y - t.y) <= Math.max(2, Math.min(k.h, t.h) * 0.5))
    if (l) l.t.push(t); else lines.push({ page: t.page, y: t.y, h: t.h, t: [t] })
  }
  return lines.map((l) => { let end = -1; return l.t.sort((a, b) => a.x - b.x).map((t) => { const gap = end >= 0 && t.x - end > t.h * 0.15; end = t.x + t.w; return (gap ? ' ' : '') + t.text }).join('').replace(/\s+/g, ' ').trim() })
}
/** Valor impresso logo abaixo (ou ao lado) de um rótulo, como nos quadros do DANFE. */
function under(tokens: Token[], label: RegExp, value: RegExp): string {
  for (const l of tokens.filter((t) => label.test(plain(t.text)))) {
    const same = value.exec(l.text.replace(/^.*?:/, '')); if (same && l.text.includes(':')) return same[0]
    const c = tokens.filter((t) => t.page === l.page && t !== l && t.y > l.y - l.h * 0.6 && t.y < l.y + Math.max(26, l.h * 4) && t.x < l.x + Math.max(l.w, 60) + 10 && t.x + t.w > l.x - 6 && value.test(t.text)).sort((a, b) => a.y - b.y || Math.abs(a.x - l.x) - Math.abs(b.x - l.x))
    if (c[0]) return value.exec(c[0].text)![0]
  }
  return ''
}

export function findCharges(text: string, qrs: string[] = [], today = new Date()): ParsedCharge[] {
  const out = new Map<string, ParsedCharge>()
  const addBoleto = (s: string) => { const b = readBoleto(s, today); if (b) out.set(b.line, { kind: 'boleto', digitable_line: b.line, amount: b.amount, due_date: b.due_date }) }
  for (const m of text.matchAll(/\d{5}[.\s]?\d{5}\s{0,3}\d{5}[.\s]?\d{6}\s{0,3}\d{5}[.\s]?\d{6}\s{0,3}\d\s{0,3}\d{14}/g)) addBoleto(m[0])
  for (const m of text.matchAll(/8\d{10}[-\s]?\d\s{0,3}\d{11}[-\s]?\d\s{0,3}\d{11}[-\s]?\d\s{0,3}\d{11}[-\s]?\d/g)) addBoleto(m[0])
  const joined = text.replace(/\r?\n/g, '')
  const pix = [...qrs, ...[...joined.matchAll(/000201(?:(?!000201).){40,900}?6304[0-9A-Fa-f]{4}/g)].map((m) => m[0])]
  for (const p of pix) { const r = readPix(p) ?? readPix(p.replace(/\s+(?=\S)/g, '')); if (r) out.set(r.payload, { kind: 'pix', pix_payload: r.payload, beneficiary_name: r.name ?? undefined, amount: r.amount, due_date: null }) }
  return [...out.values()]
}

/** Melhor leitura possível de um DANFE, nota de serviço ou boleto em PDF/foto. O que não for encontrado fica em branco para a pessoa preencher. */
export function parseInvoiceText(tokens: Token[], qrs: string[] = [], today = new Date()): ParsedInvoice {
  const n = emptyInvoice('pdf'), lines = toLines(tokens), text = lines.join('\n'), P = plain(text)
  n.charges = findCharges(text, qrs, today)
  const keys = [...text.matchAll(/(?:\d[\s.\-/]{0,2}){44}/g)].map((m) => digits(m[0])), qrKeys = qrs.map((q) => /(?:p=|chNFe=|chCTe=)?(\d{44})/.exec(q)?.[1] ?? '')
  const key = [...keys, ...qrKeys].find((k) => validAccessKey(k) && ['55', '57', '58', '65', '67'].includes(k.slice(20, 22)))
  if (key) { const k = readAccessKey(key); Object.assign(n, { access_key: key, model: k.model, series: k.series, number: k.number }); n.issuer.document = k.issuer }
  else if (/NFS-?E|NOTA FISCAL DE SERVICO|PRESTADOR (DE|DO) SERVICO/.test(P)) n.model = 'nfse'
  else n.model = 'outro'

  if (!n.number) n.number = (/(?:N[ºO°.]?|NUMERO)(?: DA)?(?: NOTA| NFS-?E)?\s*[:.]?\s*(\d[\d.]{0,14})\b/.exec(P)?.[1] ?? under(tokens, /NUMERO DA (NOTA|NFS)/, /\d[\d.]*/)).replace(/\./g, '').replace(/^0+(?=\d)/, '')
  n.issue_date = iso(under(tokens, /DATA (DA|DE|E HORA DA|E HORA DE) (EMISSAO|GERACAO)|^EMISSAO$|DT\.? ?EMISSAO/, DATE)) || iso(/EMISSAO[^\d]{0,20}(\d{2}\/\d{2}\/\d{4})/.exec(P)?.[1] ?? '')
  if (key && n.issue_date && !n.issue_date.startsWith(readAccessKey(key).month)) n.issue_date = ''
  const total = under(tokens, /V(ALOR|\.|LR)? ?TOTAL (DA|DE) (NOTA|NF)|VALOR LIQUIDO DA (NOTA|NFS)|VALOR TOTAL DO SERVICO|VALOR TOTAL DA PRESTACAO/, MONEY) || MONEY.exec(/(?:VALOR TOTAL DA NOTA|TOTAL DA NOTA|VALOR TOTAL|VALOR LIQUIDO)[^\n]{0,60}/.exec(P)?.[0] ?? '')?.[0]
  if (total) n.total = br(total)
  const money = (re: RegExp) => { const v = under(tokens, re, MONEY); return v ? br(v) : null }
  n.products_total = money(/V(ALOR|\.)? ?TOTAL DOS PRODUTOS/); n.freight = money(/^(VALOR DO FRETE|V\. ?FRETE)/); n.discount = money(/^DESCONTO$|^VALOR DO DESCONTO/)
  const icms = money(/^V(ALOR|\.)? ?DO ICMS$/); if (icms) n.taxes.icms = icms

  const docs = [...new Set([...text.matchAll(/\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2}/g)].map((m) => digits(m[0])).filter(validDocument))]
  if (!n.issuer.document) n.issuer.document = docs[0] ?? ''
  n.recipient.document = docs.find((d) => d !== n.issuer.document) ?? ''
  n.issuer.name = (/RECEBEMOS DE\s+(.+?)\s+(?:OS|AS)\s+(?:PRODUTOS|MERCADORIAS)/i.exec(text.replace(/\n/g, ' '))?.[1] ?? '').slice(0, 160)
  if (!n.issuer.name && n.charges[0]?.beneficiary_name) n.issuer.name = n.charges[0].beneficiary_name
  if (!n.issuer.name) n.issuer.name = (/(?:BENEFICIARIO|CEDENTE|PRESTADOR)[^\n]*\n\s*([^\n]{3,90})/.exec(P)?.[1] ?? '').replace(/\s*\d{2}\.\d{3}\.\d{3}.*$/, '').trim()

  // quadro FATURA/DUPLICATA: número, vencimento e valor de cada parcela
  const from = lines.findIndex((l) => /FATURA|DUPLICATA/.test(plain(l))), to = lines.findIndex((l, i) => i > from && /CALCULO DO IMPOSTO|TRANSPORTADOR/.test(plain(l)))
  if (from >= 0) {
    const block = lines.slice(from, to > from ? to : from + 14).join(' ')
    const pairs = [...block.matchAll(/(\d{2}\/\d{2}\/\d{4})[^\d/]{0,14}?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/g)].map((m) => ({ due_date: iso(m[1]), amount: br(m[2]) }))
    n.dues = pairs.filter((d) => d.due_date && d.amount > 0)
    const sum = n.dues.reduce((s, d) => s + d.amount, 0)
    if (n.total && sum > n.total + 0.05) n.dues = []
  }
  if (!n.dues.length) {
    const dated = n.charges.filter((c) => c.due_date && c.amount)
    if (dated.length) n.dues = dated.map((c) => ({ due_date: c.due_date!, amount: c.amount! }))
  }
  if (!n.total && !key && n.charges.length === 1 && n.charges[0].amount) n.total = n.charges[0].amount

  for (const l of lines) {
    const m = /^(\S{1,30})\s+(.{3,}?)\s+(\d{8})\s+(\d{3,4})\s+(\d[.,]?\d{3})\s+([A-Za-z]{1,6}\d?)\s+(\d[\d.]*(?:,\d+)?)\s+(\d[\d.]*,\d+)\s+(?:\d[\d.]*,\d+\s+)??(\d[\d.]*,\d{2})\b/.exec(l)
    if (m) n.items.push({ code: m[1], description: m[2], ncm: m[3], cfop: m[5].replace(/\D/g, ''), unit: m[6], quantity: br(m[7]), unit_price: br(m[8]), total: br(m[9]), taxes: {} })
  }
  const sum = n.items.reduce((s, i) => s + i.total, 0)
  if (n.items.length && n.products_total && Math.abs(sum - n.products_total) > 0.05) { n.warnings.push('A lista de produtos lida do PDF não fecha com o total. Confira os itens ou importe o XML.') }
  n.payment_method = n.charges.some((c) => c.kind === 'boleto') ? 'boleto' : n.charges.length ? 'pix' : ''
  n.warnings.unshift(key ? 'Dados lidos do PDF. Confira antes de salvar; o XML é mais confiável.' : 'Não encontrei a chave de acesso. Confira todos os campos antes de salvar.')
  return n
}
