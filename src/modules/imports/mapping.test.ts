import { describe, expect, it } from 'vitest'
import { autoMap, bestSheet, check, chunks, tableToRows, type Entity } from './mapping'
const run = (e: Entity, t: unknown[][], known: string[] = []) => { const m = autoMap(t, e); return check(tableToRows(t, m.header, m.map, e), e, new Set(known)) }
describe('importação por planilha', () => {
  it('estoque: acha o cabeçalho, números brasileiros e saca com peso', () => {
    const r = run('estoque', [['Relatório de estoque'], [], ['Produto', 'Categoria', 'Unidade', 'Quantidade', 'Custo unitário', 'Estoque mínimo'], ['Ureia', 'Fertilizantes', 'sc 50Kg', '1.200,5', 'R$ 125,00', '100'], ['Glifosato', 'Defensivo', 'L', 'muito', '20', '']])
    expect(r[0].data).toMatchObject({ name: 'Ureia', category: 'fertilizante', unit: 'kg', quantity: 60025, unit_cost: 2.5, min_quantity: 100 }); expect(r[0].error).toBeNull()
    expect(r[1].error).toMatch(/muito/)
  })
  it('lançamentos: sinal define despesa, data e vencimento', () => {
    const r = run('lancamentos', [['Descrição', 'Valor', 'Vencimento', 'Pago em', 'Fornecedor'], ['Diesel', '-1.500,00', '05/01/2027', '', 'Posto'], ['Venda', '900', '05/01/2027', '', ''], ['Sem data', '-10', '', '', '']])
    expect(r[0].data).toMatchObject({ kind: 'despesa', amount: 1500, due_date: '2027-01-05', contact: 'Posto' }); expect(r[1].error).toMatch(/receita ou despesa/); expect(r[2].error).toBe('Falta vencimento')
  })
  it('marca o que já existe e o repetido', () => { const r = run('talhoes', [['Talhão', 'Área (ha)'], ['T1', '10'], ['t1', '12'], ['São João', '5']], ['sao joao']); expect(r.map((x) => [x.error, x.exists])).toEqual([[null, false], ['Repetido neste arquivo', false], [null, true]]) })
  it('safra: cultura e talhões', () => { const r = run('safras', [['Safra', 'Cultura', 'Início', 'Fim', 'Talhões'], ['Verão', 'Soja RR', '01/10/2026', '10/02/2027', 'T1, T2']]); expect(r[0].data).toMatchObject({ crop: 'soja', start_date: '2026-10-01', fields: [{ name: 'T1' }, { name: 'T2' }] }) })
  it('escolhe a aba certa e divide em partes', () => { expect(bestSheet([{ name: 'Capa', rows: [['x']] }, { name: 'Máquinas', rows: [['Nome', 'Marca', 'Horímetro']] }], 'maquinas')?.name).toBe('Máquinas'); expect(chunks([1, 2, 3], 2)).toEqual([[1, 2], [3]]) })
})
