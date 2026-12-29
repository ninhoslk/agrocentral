import { describe, expect, it } from 'vitest'
import { detectColumns, parseAmount, parseCSV, parseDay, parseOFX, rowsFromTable } from './statement'

describe('extrato bancário', () => {
  it('lê valores em vários formatos', () => { const v: [unknown, number | null][] = [['1.234,56', 1234.56], ['-1.234,56', -1234.56], ['1.234,56 D', -1234.56], ['1.234,56 C', 1234.56], ['(50,00)', -50], ['10,00-', -10], ['1,234.56', 1234.56], ['1234.5', 1234.5], ['1.234', 1234], ['R$ -10,00', -10], ['', null], ['abc', null], [12.3, 12.3]]; v.forEach(([a, b]) => expect(parseAmount(a), String(a)).toBe(b)) })
  it('lê datas e recusa inválidas', () => { expect(parseDay('05/12/2026')).toBe('2026-12-05'); expect(parseDay('05/12/26')).toBe('2026-12-05'); expect(parseDay('20261205120000[-3:BRT]')).toBe('2026-12-05'); expect(parseDay('31/02/2026')).toBeNull(); expect(parseDay(46361)).toBe('2026-12-05') })
  it('lê OFX sem fechamento de tags', () => {
    const s = parseOFX(`OFXHEADER:100\n<OFX><BANKTRANLIST>\n<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261205000000[-3:GMT]\n<TRNAMT>-150.25\n<FITID>A1\n<CHECKNUM>77\n<MEMO>PIX ENVIADO JOAO &amp; CIA\n</STMTTRN>\n<STMTTRN><DTPOSTED>20261206<TRNAMT>1000,00<FITID>A2<MEMO>TED</STMTTRN><STMTTRN><DTPOSTED>x<TRNAMT>1</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>5000.10<DTASOF>20261206</LEDGERBAL></OFX>`)
    expect(s.rows).toEqual([{ date: '2026-12-05', amount: -150.25, description: 'PIX ENVIADO JOAO & CIA', document: '77', fitid: 'A1' }, { date: '2026-12-06', amount: 1000, description: 'TED', document: undefined, fitid: 'A2' }])
    expect(s).toMatchObject({ balance: 5000.1, balance_at: '2026-12-06', skipped: 1 }); expect(() => parseOFX('oi')).toThrow(/OFX/)
  })
  it('lê CSV com cabeçalho no meio e colunas separadas de crédito e débito', () => {
    const t = parseCSV('Extrato conta;123\n\nData;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)\n01/12/2026;SALDO ANTERIOR;;;;100,00\n02/12/2026;"COMPRA; POSTO";9;;50,00;50,00\n03/12/2026;PIX RECEBIDO;10;1.200,00;;1.250,00\n'), m = detectColumns(t)
    expect(m).toMatchObject({ date: 0, description: 1, document: 2, credit: 3, debit: 4, balance: 5 })
    expect(rowsFromTable(t, m)).toMatchObject({ rows: [{ date: '2026-12-02', amount: -50, description: 'COMPRA; POSTO', document: '9' }, { amount: 1200 }], balance: 1250, balance_at: '2026-12-03', skipped: 1 })
  })
  it('usa a coluna de tipo quando o valor não tem sinal', () => { const t = parseCSV('Data,Descrição,Valor,Tipo\n02/12/2026,Conta de luz,"80,00",Débito'); expect(rowsFromTable(t, detectColumns(t)).rows[0].amount).toBe(-80) })
  it('sem cabeçalho reconhecível, pede o mapeamento', () => expect(detectColumns([['a', 'b'], ['1', '2']]).header).toBe(-1))
})
