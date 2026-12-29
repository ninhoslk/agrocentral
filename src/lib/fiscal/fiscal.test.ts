import { describe, expect, it } from 'vitest'
import { barcodeToLine, dueFromFactor, readAccessKey, readBoleto, readPix, validAccessKey, validDocument } from './codes'
import { guessCategorySlug, guessDirection, stockUnit, type ParsedEvent, type ParsedInvoice } from './invoice'
import { parseFiscalXml } from './xml'
import { findCharges, parseInvoiceText, type Token } from './text'
import { accessKey, boletoLine, cancelXml, FARM, nfeXml, pixCode, SUPPLIER } from './fixtures'

const today = new Date('2026-12-29T12:00:00Z')
const nota = (x: string) => parseFiscalXml(x) as ParsedInvoice

describe('códigos', () => {
  it('confere CPF e CNPJ', () => { expect(validDocument('529.982.247-25')).toBe(true); expect(validDocument('529.982.247-24')).toBe(false); expect(validDocument('11111111111')).toBe(false); expect(validDocument('11.222.333/0001-81')).toBe(true); expect(validDocument(SUPPLIER)).toBe(true) })
  it('confere a chave de acesso e lê emitente, série e número', () => {
    const k = accessKey({ cnpj: SUPPLIER, number: 4321 })
    expect(validAccessKey(k)).toBe(true); expect(validAccessKey(k.slice(0, 43) + ((+k[43] + 1) % 10))).toBe(false)
    expect(readAccessKey(k)).toEqual({ month: '2026-12', issuer: SUPPLIER, model: 'nfe', series: '1', number: '4321' })
  })
  it('lê boleto e recusa dígito trocado', () => {
    const l = boletoLine(1515000, '2027-01-10')
    expect(readBoleto(l, today)).toEqual({ line: l, amount: 15150, due_date: '2027-01-10', utility: false })
    for (const i of [2, 15, 25, 40]) expect(readBoleto(l.slice(0, i) + ((+l[i] + 1) % 10) + l.slice(i + 1), today)).toBeNull()
    const bar = l.slice(0, 4) + l[32] + l.slice(33) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31)
    expect(barcodeToLine(bar)).toBe(l)
  })
  it('trata a virada do fator de vencimento em 2025', () => { expect(dueFromFactor(9999, new Date('2025-02-01'))).toBe('2025-02-21'); expect(dueFromFactor(1000, today)).toBe('2025-02-22'); expect(dueFromFactor(0, today)).toBeNull() })
  it('lê Pix copia e cola e recusa código alterado', () => {
    const p = pixCode('150.75')
    expect(readPix(p)).toMatchObject({ amount: 150.75, name: 'FERTIL TESTE LTDA', key: 'chave-teste@example.com', txid: 'TESTE123' })
    expect(readPix(p.replace('150.75', '950.75'))).toBeNull(); expect(readPix('texto qualquer')).toBeNull()
  })
})

describe('XML', () => {
  it('lê a NF-e completa', () => {
    const n = nota(nfeXml({ number: 77 }))
    expect(n).toMatchObject({ model: 'nfe', number: '77', series: '1', issue_date: '2026-12-10', products_total: 30000, freight: 500, discount: 200, total: 30300, sefaz_protocol: '135260000000001', payment_method: 'boleto', warnings: [], taxes: { pis: 10, ibs: 12, cbs: 108, ibs_cbs_base: 30000 } })
    expect(n.issuer).toEqual({ name: 'FERTIL TESTE LTDA', document: SUPPLIER, city: 'Campinas', uf: 'SP' })
    expect(n.dues).toEqual([{ due_date: '2027-01-10', amount: 15150 }, { due_date: '2027-02-10', amount: 15150 }])
    expect(n.items[1].description).toBe('HERBICIDA & ADJUVANTE 20L'); expect(n.items[0]).toMatchObject({ ncm: '31021010', quantity: 10, unit: 'TON', unit_price: 2800, total: 28000, taxes: { icms_cst: '41', ibs_cbs_class: '200038', ibs: 11.2, cbs: 100.8 } })
    expect(guessCategorySlug(n, 'entrada')).toBe('fertilizantes'); expect(stockUnit('TON')).toBe('t'); expect(stockUnit('PÇ')).toBeNull()
  })
  it('avisa quando falta autorização ou a chave não confere', () => {
    expect(nota(nfeXml({ number: 1, authorized: false })).warnings.join()).toMatch(/protocolo/)
    expect(nota(nfeXml({ number: 1, key: '1'.repeat(44) }))).toMatchObject({ access_key: '' })
  })
  it('lê o cancelamento', () => { const k = accessKey({ cnpj: SUPPLIER, number: 9 }); expect(parseFiscalXml(cancelXml(k)) as ParsedEvent).toMatchObject({ kind: 'evento', type: 'cancelamento', access_key: k, message: 'Pedido errado do cliente', protocol: '135260000000099' }) })
  it('recusa DOCTYPE, XML quebrado e XML de outra coisa', () => {
    expect(() => parseFiscalXml('<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>')).toThrow(/não permitida/); expect(() => parseFiscalXml('<a><b></a>')).toThrow(/XML válido/); expect(() => parseFiscalXml('<pedido/>')).toThrow(/não é de uma nota/)
  })
  it('lê CT-e pelo tomador, MDF-e e NFS-e', () => {
    const kc = accessKey({ cnpj: SUPPLIER, number: 5, model: '57' }), km = accessKey({ cnpj: SUPPLIER, number: 6, model: '58' })
    const c = nota(`<cteProc xmlns="http://www.portalfiscal.inf.br/cte"><CTe><infCte Id="CTe${kc}"><ide><CFOP>5353</CFOP><natOp>TRANSPORTE</natOp><serie>1</serie><nCT>5</nCT><dhEmi>2026-12-01T08:00:00-03:00</dhEmi><xMunIni>Franca</xMunIni><UFIni>SP</UFIni><xMunFim>Santos</xMunFim><UFFim>SP</UFFim><toma3><toma>0</toma></toma3></ide><emit><CNPJ>${SUPPLIER}</CNPJ><xNome>TRANSP</xNome></emit><rem><CNPJ>${FARM}</CNPJ><xNome>FAZENDA</xNome></rem><dest><CNPJ>11222333000181</CNPJ><xNome>PORTO</xNome></dest><vPrest><vTPrest>1500.00</vTPrest></vPrest><infCTeNorm><infDoc><infNFe><chave>${accessKey({ cnpj: FARM, number: 1 })}</chave></infNFe></infDoc></infCTeNorm></infCte></CTe><protCTe><infProt><cStat>100</cStat><nProt>1</nProt></infProt></protCTe></cteProc>`)
    expect(c).toMatchObject({ model: 'cte', total: 1500, recipient: { document: FARM }, transport: { origem: 'Franca/SP', destino: 'Santos/SP' } }); expect(guessCategorySlug(c, 'entrada')).toBe('transporte')
    const m = nota(`<mdfeProc xmlns="http://www.portalfiscal.inf.br/mdfe"><MDFe><infMDFe Id="MDFe${km}"><ide><serie>1</serie><nMDF>6</nMDF><dhEmi>2026-12-01T08:00:00-03:00</dhEmi><UFIni>SP</UFIni><UFFim>PR</UFFim><infMunCarrega><xMunCarrega>Franca</xMunCarrega></infMunCarrega></ide><infModal><rodo><veicTracao><placa>ABC1D23</placa><condutor><xNome>JOSE</xNome></condutor></veicTracao></rodo></infModal><emit><CNPJ>${FARM}</CNPJ></emit><infDoc><infMunDescarga><xMunDescarga>Londrina</xMunDescarga></infMunDescarga></infDoc><tot><vCarga>90000.00</vCarga><qCarga>30000.0000</qCarga></tot></infMDFe></MDFe></mdfeProc>`)
    expect(m).toMatchObject({ model: 'mdfe', total: 90000, transport: { placa: 'ABC1D23', motorista: 'JOSE', origem: 'Franca SP', destino: 'Londrina PR', peso_kg: 30000 } })
    const s = nota(`<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS35"><nNFSe>12</nNFSe><dhProc>2026-12-02T10:00:00-03:00</dhProc><emit><CNPJ>${SUPPLIER}</CNPJ><xNome>AGRONOMIA SA</xNome></emit><valores><vISSQN>20.00</vISSQN><vLiq>980.00</vLiq></valores><DPS><infDPS><dhEmi>2026-12-02T09:00:00-03:00</dhEmi><serie>1</serie><toma><CNPJ>${FARM}</CNPJ><xNome>FAZENDA</xNome></toma><serv><cServ><xDescServ>Consultoria</xDescServ></cServ></serv><valores><vServPrest><vServ>1000.00</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>`)
    expect(s).toMatchObject({ model: 'nfse', number: '12', total: 980, products_total: 1000, taxes: { iss: 20 }, recipient: { document: FARM } })
    const a = nota(`<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd"><Nfse><InfNfse><Numero>99</Numero><DataEmissao>2026-12-03T10:00:00</DataEmissao><ValoresNfse><ValorLiquidoNfse>450.00</ValorLiquidoNfse></ValoresNfse><PrestadorServico><IdentificacaoPrestador><CpfCnpj><Cnpj>${SUPPLIER}</Cnpj></CpfCnpj></IdentificacaoPrestador><RazaoSocial>OFICINA</RazaoSocial></PrestadorServico><Servico><Valores><ValorServicos>500.00</ValorServicos></Valores><Discriminacao>Conserto</Discriminacao></Servico></InfNfse></Nfse></CompNfse>`)
    expect(a).toMatchObject({ number: '99', total: 450, issuer: { name: 'OFICINA', document: SUPPLIER } })
  })
  it('descobre se é compra ou venda, inclusive na nota de entrada do comprador', () => {
    const n = nota(nfeXml({ number: 1 }))
    expect(guessDirection(n, [FARM])).toEqual({ direction: 'entrada', sure: true }); expect(guessDirection(n, [SUPPLIER])).toEqual({ direction: 'saida', sure: true }); expect(guessDirection(n, [])).toEqual({ direction: 'entrada', sure: false })
    expect(guessDirection(nota(nfeXml({ number: 1, entry: true })), [FARM]).direction).toBe('saida')
  })
})

describe('texto de PDF', () => {
  const t = (text: string, x: number, y: number, w = text.length * 4): Token => ({ text, x, y, w, h: 8, page: 1 })
  const key = accessKey({ cnpj: SUPPLIER, number: 888 })
  const danfe = [
    t('RECEBEMOS DE FERTIL TESTE LTDA OS PRODUTOS CONSTANTES DA NOTA FISCAL', 20, 20), t('CHAVE DE ACESSO', 300, 60), t(key.replace(/(\d{4})/g, '$1 ').trim(), 300, 72), t('DATA DA EMISSÃO', 480, 120), t('10/12/2026', 480, 132),
    t('CNPJ / CPF', 380, 120), t(FARM.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'), 380, 132), t('FATURA / DUPLICATA', 20, 160), t('001 10/01/2027 R$ 1.000,00', 20, 172), t('002 10/02/2027 R$ 1.500,50', 200, 172), t('CÁLCULO DO IMPOSTO', 20, 200),
    t('VALOR TOTAL DOS PRODUTOS', 480, 212), t('2.500,50', 520, 224), t('VALOR DO FRETE', 20, 236), t('0,00', 40, 248), t('VALOR TOTAL DA NOTA', 480, 236), t('2.500,50', 520, 248),
    t('U45', 20, 300), t('UREIA GRANULADA', 60, 300), t('31021010', 200, 300), t('041', 250, 300), t('5102', 280, 300), t('KG', 310, 300), t('1.000,0000', 340, 300), t('2,5005', 400, 300), t('2.500,50', 460, 300), t('0,00', 520, 300),
  ]
  it('lê o DANFE pela posição dos campos', () => {
    const n = parseInvoiceText(danfe, [], today)
    expect(n).toMatchObject({ access_key: key, number: '888', series: '1', model: 'nfe', issue_date: '2026-12-10', total: 2500.5, products_total: 2500.5, issuer: { name: 'FERTIL TESTE LTDA', document: SUPPLIER }, recipient: { document: FARM } })
    expect(n.dues).toEqual([{ due_date: '2027-01-10', amount: 1000 }, { due_date: '2027-02-10', amount: 1500.5 }])
    expect(n.items).toEqual([expect.objectContaining({ code: 'U45', description: 'UREIA GRANULADA', ncm: '31021010', cfop: '5102', quantity: 1000, unit: 'KG', total: 2500.5 })])
  })
  it('não inventa: sem dados reconhecíveis, deixa em branco', () => { const n = parseInvoiceText([t('Foto borrada 123', 10, 10)], [], today); expect(n).toMatchObject({ number: '', total: null, access_key: '', issue_date: '', dues: [], charges: [] }); expect(n.warnings[0]).toMatch(/Confira todos/) })
  it('encontra boleto formatado e Pix quebrado em duas linhas', () => {
    const l = boletoLine(250050, '2027-01-10'), p = pixCode('2500.50'), f = l.replace(/^(\d{5})(\d{5})(\d{5})(\d{6})(\d{5})(\d{6})(\d)(\d{14})$/, '$1.$2 $3.$4 $5.$6 $7 $8')
    expect(findCharges(`Pague ${f}\n${p.slice(0, 60)}\n${p.slice(60)}`, [], today)).toEqual([{ kind: 'boleto', digitable_line: l, amount: 2500.5, due_date: '2027-01-10' }, expect.objectContaining({ kind: 'pix', pix_payload: p, amount: 2500.5 })])
    expect(findCharges('', [p, p], today)).toHaveLength(1)
  })
})
