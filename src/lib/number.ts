/** Lê número digitado no padrão brasileiro ("1.234,56") ou com ponto decimal ("1234.56"). Retorna null se vazio ou inválido. */
export function parseNum(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = v.replace(/[^\d.,-]/g, '')
  if (!/\d/.test(s)) return null
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3}){2,}$/.test(s) ? s.replace(/\./g, '') : s)
  return Number.isFinite(n) ? n : null
}
/** Número para preencher um campo de texto (vírgula decimal, sem separador de milhar). */
export const numInput = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','))
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
/** Dinheiro para preencher um campo de texto: "30.300,00". */
export const moneyInput = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
