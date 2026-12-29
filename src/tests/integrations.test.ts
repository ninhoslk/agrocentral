import { describe, expect, it } from 'vitest'
import { mapAsset, mapCompany, mapCrop, mapHarvest, mapInstallment, mapStock, stockUnit, toHectares } from '../../supabase/functions/_shared/aegro-core'
import { bankRows, connectionStatus, paymentState } from '../../supabase/functions/_shared/pluggy-core'
import { hmacHex, verifySignature } from '../../supabase/functions/_shared/webhook'
import { convertUnit, dataKind, parseComex, parsePsd, pickJobs } from '../../supabase/functions/_shared/world-core'

describe('Mercado mundial', () => {
  const row = (attributeId: number, value: number, unitId = 8, countryCode = '00') => ({ countryCode, marketYear: '2026', calendarYear: '2026', month: '12', attributeId, unitId, value })
  it('lê o balanço do USDA e ignora o que não reconhece', () => {
    const r = parsePsd([row(28, 442824), row(176, 124059), row(9999, 1), row(28, 5, 8, 'ZZ')], 'soja', 2026, 'u')
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ metric: 'producao', value: 442824, unit: 'mil t', data_kind: 'projetado', release: '12/2026', country_name: 'Mundo' })
  })
  it('converte fardos de algodão e rejeita unidade desconhecida', () => {
    expect(convertUnit(1000, 27)).toEqual({ value: 217.724, unit: 'mil t' })
    expect(convertUnit(1, 99)).toBeNull()
  })
  it('separa projeção, estimativa e histórico', () => expect([2026, 2025, 2024].map((y) => dataKind(y, 2026))).toEqual(['projetado', 'estimado', 'historico']))
  it('marca o ano parcial do Comex Stat', () => {
    const r = parseComex([{ year: '2026', country: 'China', metricFOB: '10', metricKG: '20' }, { year: '2025', country: 'China', metricFOB: 'x', metricKG: '20' }], 'soja', 'exportacao', { year: 2026, month: 11 }, 'u')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ country: 'China', kg: 20, month: 0, partial_until: '2026-11-30' })
  })
  it('atualiza primeiro o que nunca foi buscado e respeita a espera após erro', () => {
    const now = Date.parse('2026-12-29T12:00:00Z')
    const st = new Map([['a', { ok: '2026-12-28T12:00:00Z', tried: null }], ['b', { ok: '2026-11-01T00:00:00Z', tried: '2026-11-01T00:00:00Z' }], ['d', { ok: null, tried: '2026-12-29T11:50:00Z' }]])
    expect(pickJobs(['a', 'b', 'c', 'd'].map((job) => ({ job, maxAgeDays: 7 })), st, now, 5)).toEqual(['c', 'b'])
  })
})

describe('Assinatura do webhook', () => {
  const body = '{"eventId":"1"}', now = 1_800_000_000_000, t = '1800000000'
  it('aceita a assinatura certa', async () => expect(await verifySignature(`t=${t},v1=${await hmacHex('whsec_x', `${t}.${body}`)}`, body, 'whsec_x', now)).toBe(true))
  it('recusa corpo alterado, segredo errado, aviso antigo e cabeçalho ausente', async () => {
    const sig = `t=${t},v1=${await hmacHex('whsec_x', `${t}.${body}`)}`
    expect(await verifySignature(sig, body + ' ', 'whsec_x', now)).toBe(false)
    expect(await verifySignature(sig, body, 'outro', now)).toBe(false)
    expect(await verifySignature(sig, body, 'whsec_x', now + 301_000)).toBe(false)
    expect(await verifySignature(null, body, 'whsec_x', now)).toBe(false)
    expect(await verifySignature(sig, body, '', now)).toBe(false)
  })
})

describe('Pagamentos e contas (Pluggy)', () => {
  it('só conclui com PAYMENT_COMPLETED', () => {
    expect(paymentState('PAYMENT_COMPLETED')).toBe('concluido')
    expect(paymentState('PAYMENT_REJECTED')).toBe('falhou')
    for (const s of ['PAYMENT_PARTIALLY_ACCEPTED', 'CONSENT_AUTHORIZED', 'NOVO_ESTADO', undefined]) expect(paymentState(s)).toBe('aguardando')
  })
  it('traduz a situação da conexão', () => expect(['UPDATED', 'UPDATING', 'LOGIN_ERROR', 'OUTDATED'].map((s) => connectionStatus(s))).toEqual(['conectado', 'atualizando', 'login_necessario', 'erro']))
  it('acerta o sinal e ignora lançamentos pendentes', () => {
    const r = bankRows([{ id: '1', date: '2026-12-01T03:00:00Z', amount: 50, type: 'DEBIT', description: 'Boleto' }, { id: '2', date: '2026-12-01T03:00:00Z', amount: 80, type: 'CREDIT' }, { id: '3', date: '2026-12-01T03:00:00Z', amount: 1, status: 'PENDING' }])
    expect(r.map((x) => x.amount)).toEqual([-50, 80])
  })
})

describe('Dados do Aegro', () => {
  it('converte áreas e não adivinha alqueire', () => {
    expect(toHectares({ unit: 'ha', magnitude: 12.5 })).toBe(12.5)
    expect(toHectares({ unit: 'ac', magnitude: 100 })).toBe(40.4686)
    expect(toHectares({ unit: 'alq', magnitude: 10 })).toBeNull()
  })
  it('transforma sacas com peso em quilos', () => expect(stockUnit('sc 60Kg', 10, 120)).toEqual({ unit: 'kg', quantity: 600, unit_cost: 2 }))
  it('lê empresas, safras e máquinas', () => {
    expect(mapCompany({ key: 'company::1', name: 'Coop', types: ['CLIENT', 'PROVIDER'], fiscalNumber: { code: '12345678000190' }, address: { city: { name: 'Sorriso' }, countryDivision: { isoCode: 'BR-MT' } } }).data).toMatchObject({ kind: 'ambos', state: 'MT', city: 'Sorriso' })
    expect(mapCrop({ key: 'crop::1', name: 'Soja 25/26', type: 'SOY', startDate: '2025-10-01' }, [{ glebeKey: 'glebe::1', name: 'T1', totalArea: { unit: 'ha', magnitude: 50 } }]).data).toMatchObject({ crop: 'soja', fields: [{ external_id: 'glebe::1', area_ha: 50 }] })
    expect(mapAsset({ key: 'asset::1', name: 'T7', type: 'MACHINE', machineType: 'TRACTOR', currentHourmeter: 1500.5 })?.data).toMatchObject({ kind: 'trator', hour_meter: 1500.5 })
    expect(mapAsset({ key: 'asset::2', name: 'Silo', type: 'GARNER' })).toBeNull()
  })
  it('soma o mesmo produto de vários locais com custo médio', () => {
    const r = mapStock([{ elementKey: 'e1', quantity: { magnitude: 10 }, amount: { amount: 100 } }, { elementKey: 'e1', quantity: { magnitude: 30 }, amount: { amount: 700 } }, { elementKey: 'x', quantity: { magnitude: 1 } }], new Map([['e1', { name: 'Glifosato', category: 'DEFENSIVE', measuringUnit: 'L' }]]))
    expect(r).toHaveLength(1)
    expect(r[0].data).toEqual({ name: 'Glifosato', category: 'defensivo', unit: 'L', quantity: 40, unit_cost: 20 })
  })
  it('divide a colheita entre os talhões', () => {
    const r = mapHarvest({ key: 'h1', cropKey: 'c1', date: '2026-02-01', totalNetWeight: { unit: 'kg', magnitude: 900 }, glebeShares: [{ glebeKey: 'g1', productWeight: { magnitude: 600 } }, { glebeKey: 'g2', productWeight: { magnitude: 400 } }] })
    expect(r.map((x) => [x.external_id, x.data.quantity])).toEqual([['h1#g1', 540], ['h1#g2', 360]])
  })
  it('usa o valor realmente pago nas parcelas quitadas', () => {
    expect(mapInstallment({ key: 'i', number: 2, financialFlowType: 'OUTFLOW', status: 'PAID', dueDate: '2026-01-10', realizedDate: '2026-01-12', amount: { amount: 100 }, realizedAmount: { amount: 103 } }, { description: 'Ureia', installmentsCount: 3 }).data).toMatchObject({ kind: 'despesa', description: 'Ureia (2/3)', amount: 103, paid_date: '2026-01-12' })
  })
})
