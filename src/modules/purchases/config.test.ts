import { describe, expect, it } from 'vitest'
import { compareQuotes, purchaseSteps } from './config'
import { numInput, parseNum } from '@/lib/number'

describe('números digitados', () => {
  it('aceita o padrão brasileiro e o ponto decimal', () => {
    expect(parseNum('1.234,56')).toBe(1234.56); expect(parseNum('1234.56')).toBe(1234.56); expect(parseNum('R$ 1.000,5')).toBe(1000.5)
    expect(parseNum('1.234.567')).toBe(1234567); expect(parseNum('-12,5')).toBe(-12.5); expect(parseNum('')).toBeNull(); expect(parseNum('abc')).toBeNull(); expect(numInput(12.5)).toBe('12,5')
  })
})
describe('comparação de cotações', () => {
  const q = (id: string, total: number, days: number | null, items = ['a', 'b'], valid: string | null = null) => ({ id, total, delivery_days: days, valid_until: valid, items: items.map((i) => ({ request_item_id: i, unit_price: 1 })) })
  it('ignora cotação incompleta ao apontar o menor preço', () => {
    const m = compareQuotes([q('x', 10, 1, ['a']), q('y', 100, 5), q('z', 90, 9, ['a', 'b'], '2026-01-01')], ['a', 'b'], '2026-02-01')
    expect(m.get('x')).toMatchObject({ complete: false, cheapest: false, fastest: false, diff: null })
    expect(m.get('y')).toMatchObject({ complete: true, cheapest: false, fastest: true, diff: 10 })
    expect(m.get('z')).toMatchObject({ cheapest: true, expired: true })
  })
  it('não destaca nada quando só existe uma cotação', () => expect(compareQuotes([q('y', 100, 5)], ['a', 'b'], '2026-02-01').get('y')).toMatchObject({ cheapest: false, fastest: false }))
})
describe('etapas', () => {
  const s = (status: string, i = false, p = false) => purchaseSteps({ status, hasInvoice: i, hasPayables: p }).join()
  it('aprovação não marca compra nem pagamento', () => expect(s('aprovada')).toBe('feito,feito,feito,atual,pendente,pendente,pendente'))
  it('recusada para na aprovação', () => expect(s('recusada')).toBe('feito,feito,parado,pendente,pendente,pendente,pendente'))
  it('nota e contas a pagar são independentes da entrega', () => expect(s('entregue_parcial', false, true)).toBe('feito,feito,feito,feito,atual,pendente,feito'))
})
