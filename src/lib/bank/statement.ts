/** Leitura de extratos bancários (OFX, CSV e Excel). Valores positivos entram, negativos saem. */
export interface StatementRow { date: string; amount: number; description: string; document?: string; fitid?: string }
export interface Statement { rows: StatementRow[]; balance: number | null; balance_at: string | null; bank?: string; account?: string; skipped: number }

export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v ?? '').trim()
  if (!s) return null
  // "1.234,56 D", "(1.234,56)", "1.234,56-", "R$ -10,00"
  const neg = /^\(.*\)$/.test(s) || /-\s*$/.test(s) || /^\D*-/.test(s) || /\bD(B|EB|ÉBITO)?\.?$/i.test(s)
  s = s.replace(/[^\d.,]/g, '')
  if (!/\d/.test(s)) return null
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.')
  if (c > p) s = s.replace(/\./g, '').replace(',', '.')
  else if (p > c && c >= 0) s = s.replace(/,/g, '')
  else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  return Number.isFinite(n) ? (neg ? -n : n) : null
}
export function parseDay(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10) // data do Excel
  const s = String(v ?? '').trim()
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/.exec(s), y: number, mo: number, d: number
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3] + (m[3].length === 2 ? 2000 : 0) } else { m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s); if (!m) return null; y = +m[1]; mo = +m[2]; d = +m[3] }
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null
}

export function parseOFX(text: string): Statement {
  if (!/<OFX>/i.test(text)) throw new Error('Este arquivo não é um extrato OFX')
  const tag = (b: string, n: string) => (new RegExp(`<${n}>([^<\\r\\n]*)`, 'i').exec(b)?.[1] ?? '').trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  const rows: StatementRow[] = []
  let skipped = 0
  for (const b of text.split(/<STMTTRN>/i).slice(1)) {
    const body = b.split(/<\/STMTTRN>/i)[0], date = parseDay(tag(body, 'DTPOSTED')), amount = parseAmount(tag(body, 'TRNAMT'))
    if (!date || !amount) { skipped++; continue }
    const memo = tag(body, 'MEMO'), name = tag(body, 'NAME')
    rows.push({ date, amount, description: (name && memo && !memo.includes(name) ? `${name} ${memo}` : memo || name || 'Sem descrição').slice(0, 300), document: tag(body, 'CHECKNUM') || tag(body, 'REFNUM') || undefined, fitid: tag(body, 'FITID') || undefined })
  }
  const led = /<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|$)/i.exec(text)?.[1] ?? ''
  return { rows, skipped, balance: led ? parseAmount(tag(led, 'BALAMT')) : null, balance_at: led ? parseDay(tag(led, 'DTASOF')) : null, bank: tag(text, 'ORG') || tag(text, 'BANKID') || undefined, account: tag(text, 'ACCTID') || undefined }
}

export function parseCSV(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, ''), head = t.split(/\r?\n/).slice(0, 15).join('\n')
  const count = (c: string) => head.split(c).length
  const sep = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0]
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch }
    else if (ch === '"' && !cell) q = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); out.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out.filter((r) => r.some((c) => c.trim()))
}

export interface ColumnMap { header: number; date: number; description: number; amount: number; credit: number; debit: number; document: number; balance: number }
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
/** Descobre em que linha está o cabeçalho e o que é cada coluna. -1 = não encontrada. */
export function detectColumns(table: unknown[][]): ColumnMap {
  const find = (r: unknown[], re: RegExp, not?: RegExp) => r.findIndex((c) => re.test(norm(c)) && !(not && not.test(norm(c))))
  for (let i = 0; i < Math.min(30, table.length); i++) {
    const r = table[i]
    const m = { header: i, date: find(r, /^(data|dt|date)\b/), description: find(r, /histor|descri|lancamento|memo|detalhe|estabelec/, /^(data|dt|valor|tipo)/), amount: find(r, /^valor|^amount|^quantia/, /saldo/), credit: find(r, /^credito|entrada/), debit: find(r, /^debito|saida/), document: find(r, /docto|documento|^doc\b|numero/), balance: find(r, /^saldo/) }
    if (m.date >= 0 && (m.amount >= 0 || (m.credit >= 0 && m.debit >= 0))) return m
  }
  return { header: -1, date: -1, description: -1, amount: -1, credit: -1, debit: -1, document: -1, balance: -1 }
}
export function rowsFromTable(table: unknown[][], m: ColumnMap): Statement {
  const rows: StatementRow[] = []
  let skipped = 0, balance: number | null = null, balance_at: string | null = null
  const type = m.header >= 0 ? table[m.header].findIndex((c) => /^(tipo|d\/c|natureza)/.test(norm(c))) : -1
  for (const r of table.slice(m.header + 1)) {
    const date = parseDay(r[m.date]), description = String(r[m.description] ?? '').replace(/\s+/g, ' ').trim()
    let amount = m.amount >= 0 ? parseAmount(r[m.amount]) : null
    if (amount === null && m.credit >= 0) { const c = parseAmount(r[m.credit]); if (c) amount = Math.abs(c) }
    if (amount === null && m.debit >= 0) { const d = parseAmount(r[m.debit]); if (d) amount = -Math.abs(d) }
    if (amount && amount > 0 && type >= 0 && /^d/.test(norm(r[type]))) amount = -amount
    if (date && m.balance >= 0) { const s = parseAmount(r[m.balance]); if (s !== null && (!balance_at || date >= balance_at)) { balance = s; balance_at = date } }
    // linhas de saldo não são movimentos
    if (!date || !amount || /^saldo\b/.test(norm(description))) { skipped++; continue }
    rows.push({ date, amount: Math.round(amount * 100) / 100, description: (description || 'Sem descrição').slice(0, 300), document: m.document >= 0 ? String(r[m.document] ?? '').trim().slice(0, 60) || undefined : undefined })
  }
  return { rows, skipped, balance, balance_at }
}
