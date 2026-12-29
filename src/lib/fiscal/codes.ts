/** Validação e leitura dos códigos brasileiros: CPF/CNPJ, chave de acesso, boleto e Pix. O servidor confere tudo de novo ao salvar. */
export const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

const mod11Sum = (t: string) => { let s = 0, w = 2; for (let i = t.length - 1; i >= 0; i--) { s += +t[i] * w; w = w === 9 ? 2 : w + 1 } return s }
const mod10 = (t: string) => { let s = 0, w = 2; for (let i = t.length - 1; i >= 0; i--) { const p = +t[i] * w; s += Math.floor(p / 10) + (p % 10); w = 3 - w } return (10 - (s % 10)) % 10 }

export function validDocument(v: string): boolean {
  const d = digits(v)
  if (/^(\d)\1+$/.test(d)) return false
  if (d.length === 11) return [9, 10].every((n) => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); return ((s * 10) % 11) % 10 === +d[n] })
  if (d.length === 14) return [12, 13].every((n) => { const r = mod11Sum(d.slice(0, n)) % 11; return (r < 2 ? 0 : 11 - r) === +d[n] })
  return false
}
export const formatDocument = (v: string | null | undefined) => { const d = digits(v); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : v || '—' }

export type InvoiceModel = 'nfe' | 'nfce' | 'nfse' | 'cte' | 'mdfe' | 'outro'
export const MODEL_BY_CODE: Record<string, InvoiceModel> = { '55': 'nfe', '65': 'nfce', '57': 'cte', '67': 'cte', '58': 'mdfe' }
export function validAccessKey(k: string): boolean {
  if (!/^\d{44}$/.test(k)) return false
  const r = mod11Sum(k.slice(0, 43)) % 11
  return (r < 2 ? 0 : 11 - r) === +k[43]
}
export const readAccessKey = (k: string) => ({ month: `20${k.slice(2, 4)}-${k.slice(4, 6)}`, issuer: k.slice(6, 9) === '000' && validDocument(k.slice(9, 20)) ? k.slice(9, 20) : k.slice(6, 20), model: MODEL_BY_CODE[k.slice(20, 22)] ?? 'outro' as InvoiceModel, series: String(+k.slice(22, 25)), number: String(+k.slice(25, 34)) })

export interface Boleto { line: string; amount: number | null; due_date: string | null; utility: boolean }
const DAY = 86_400_000
/** O fator de vencimento voltou a 1000 em 22/02/2025; entre as duas leituras possíveis vale a mais próxima de hoje. */
export function dueFromFactor(f: number, today = new Date()): string | null {
  if (f < 1000) return null
  const a = Date.UTC(1997, 9, 7) + f * DAY, b = Date.UTC(2025, 1, 22) + (f - 1000) * DAY
  return new Date(Math.abs(a - today.getTime()) <= Math.abs(b - today.getTime()) ? a : b).toISOString().slice(0, 10)
}
export function readBoleto(input: string, today = new Date()): Boleto | null {
  let l = digits(input)
  if (l.length === 44) l = barcodeToLine(l) ?? ''
  if (/^\d{47}$/.test(l)) {
    if (mod10(l.slice(0, 9)) !== +l[9] || mod10(l.slice(10, 20)) !== +l[20] || mod10(l.slice(21, 31)) !== +l[31]) return null
    let r = 11 - (mod11Sum(l.slice(0, 4) + l.slice(33) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31)) % 11)
    if (r === 0 || r >= 10) r = 1
    if (r !== +l[32]) return null
    const v = +l.slice(37) / 100
    return { line: l, amount: v || null, due_date: dueFromFactor(+l.slice(33, 37), today), utility: false }
  }
  if (/^8\d{47}$/.test(l)) {
    for (let i = 0; i < 4; i++) {
      const b = l.slice(i * 12, i * 12 + 11)
      let dv = '67'.includes(l[2]) ? mod10(b) : 11 - (mod11Sum(b) % 11)
      if (dv >= 10) dv = 0
      if (dv !== +l[i * 12 + 11]) return null
    }
    const bar = [0, 1, 2, 3].map((i) => l.slice(i * 12, i * 12 + 11)).join('')
    return { line: l, amount: '68'.includes(l[2]) ? +bar.slice(4, 15) / 100 || null : null, due_date: null, utility: true }
  }
  return null
}
/** Código de barras (44) → linha digitável. */
export function barcodeToLine(b: string): string | null {
  if (!/^\d{44}$/.test(b)) return null
  if (b[0] === '8') return [0, 1, 2, 3].map((i) => { const x = b.slice(i * 11, i * 11 + 11); let dv = '67'.includes(b[2]) ? mod10(x) : 11 - (mod11Sum(x) % 11); if (dv >= 10) dv = 0; return x + dv }).join('')
  const f1 = b.slice(0, 4) + b.slice(19, 24), f2 = b.slice(24, 34), f3 = b.slice(34, 44)
  return f1 + mod10(f1) + f2 + mod10(f2) + f3 + mod10(f3) + b[4] + b.slice(5, 19)
}
export const formatLine = (l: string) => (l.length === 47 ? l.replace(/^(\d{5})(\d{5})(\d{5})(\d{6})(\d{5})(\d{6})(\d)(\d{14})$/, '$1.$2 $3.$4 $5.$6 $7 $8') : l.replace(/(\d{11})(\d)/g, '$1-$2 ').trim())

export interface Pix { payload: string; key: string | null; url: string | null; amount: number | null; name: string | null; txid: string | null }
function tlv(s: string): Map<string, string> | null {
  const m = new Map<string, string>()
  for (let i = 0; i < s.length;) { const id = s.slice(i, i + 2), n = Number(s.slice(i + 2, i + 4)); if (!/^\d{2}$/.test(id) || !Number.isInteger(n) || i + 4 + n > s.length) return null; m.set(id, s.slice(i + 4, i + 4 + n)); i += 4 + n }
  return m
}
export function crc16(s: string): string {
  let c = 0xffff
  for (const b of new TextEncoder().encode(s)) { c ^= b << 8; for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff }
  return c.toString(16).toUpperCase().padStart(4, '0')
}
export function readPix(input: string): Pix | null {
  const p = input.trim()
  if (!/^000201/.test(p) || p.length > 1000 || !/6304[0-9A-Fa-f]{4}$/.test(p) || crc16(p.slice(0, -4)) !== p.slice(-4).toUpperCase()) return null
  const m = tlv(p)
  if (!m) return null
  const acc = [...m].filter(([k]) => +k >= 26 && +k <= 51).map(([, v]) => tlv(v)).find((x) => /br\.gov\.bcb\.pix/i.test(x?.get('00') ?? ''))
  if (!acc) return null
  const amt = Number(m.get('54'))
  return { payload: p, key: acc.get('01') ?? null, url: acc.get('25') ?? null, amount: amt > 0 ? amt : null, name: m.get('59') ?? null, txid: tlv(m.get('62') ?? '')?.get('05') ?? null }
}
