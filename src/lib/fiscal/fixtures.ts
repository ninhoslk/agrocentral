/** Documentos fictícios só para testes (CNPJs e chaves inventados, com dígitos válidos). */
import { barcodeToLine, crc16 } from './codes'

const m11 = (t: string) => { let s = 0, w = 2; for (let i = t.length - 1; i >= 0; i--) { s += +t[i] * w; w = w === 9 ? 2 : w + 1 } return s % 11 }
const dv = (t: string) => { const r = m11(t); return r < 2 ? 0 : 11 - r }
export const cnpj = (base12: string) => { const a = base12 + dv(base12); return a + dv(a) }
export const accessKey = (o: { cnpj: string; number: number; model?: string; month?: string }) => { const b = `35${o.month ?? '2612'}${o.cnpj}${o.model ?? '55'}001${String(o.number).padStart(9, '0')}112345678`; return b + dv(b) }
export const SUPPLIER = cnpj('112223330001'), FARM = cnpj('998887770001')
export function boletoLine(cents: number, due: string, free = '1234567890123456789012345') {
  const f = Math.round((Date.parse(due) - Date.UTC(2025, 1, 22)) / 86_400_000) + 1000
  const x = `0019${String(f).padStart(4, '0')}${String(cents).padStart(10, '0')}${free}`
  let r = 11 - m11(x); if (r === 0 || r >= 10) r = 1
  return barcodeToLine(`0019${r}${x.slice(4)}`)!
}
export function pixCode(amount: string, name = 'FERTIL TESTE LTDA') {
  const t = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v
  const p = `${t('00', '01')}${t('26', t('00', 'br.gov.bcb.pix') + t('01', 'chave-teste@example.com'))}${t('52', '0000')}${t('53', '986')}${t('54', amount)}${t('58', 'BR')}${t('59', name)}${t('60', 'SAO PAULO')}${t('62', t('05', 'TESTE123'))}6304`
  return p + crc16(p)
}
export function nfeXml(o: { number: number; key?: string; total?: string; authorized?: boolean; entry?: boolean; issuer?: string; dest?: string }) {
  const key = o.key ?? accessKey({ cnpj: o.issuer ?? SUPPLIER, number: o.number })
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe versao="4.00" Id="NFe${key}">
<ide><cUF>35</cUF><natOp>VENDA DE MERCADORIA</natOp><mod>55</mod><serie>1</serie><nNF>${o.number}</nNF><dhEmi>2026-12-10T09:30:00-03:00</dhEmi><tpNF>${o.entry ? 0 : 1}</tpNF><tpAmb>1</tpAmb></ide>
<emit><CNPJ>${o.issuer ?? SUPPLIER}</CNPJ><xNome>FERTIL TESTE LTDA</xNome><enderEmit><xMun>Campinas</xMun><UF>SP</UF></enderEmit></emit>
<dest><CNPJ>${o.dest ?? FARM}</CNPJ><xNome>FAZENDA TESTE</xNome><enderDest><xMun>Franca</xMun><UF>SP</UF></enderDest></dest>
<det nItem="1"><prod><cProd>U45</cProd><xProd>UREIA GRANULADA 45-00-00</xProd><NCM>31021010</NCM><CFOP>5102</CFOP><uCom>TON</uCom><qCom>10.0000</qCom><vUnCom>2800.0000</vUnCom><vProd>28000.00</vProd></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISAliq><vPIS>10.00</vPIS></PISAliq></PIS><IBSCBS><CST>200</CST><cClassTrib>200038</cClassTrib><gIBSCBS><vIBS>11.20</vIBS><gCBS><vCBS>100.80</vCBS></gCBS></gIBSCBS></IBSCBS></imposto></det>
<det nItem="2"><prod><cProd>H1</cProd><xProd>HERBICIDA &amp; ADJUVANTE 20L</xProd><NCM>38089324</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>4.0000</qCom><vUnCom>500.0000</vUnCom><vProd>2000.00</vProd></prod><imposto/></det>
<total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vST>0.00</vST><vProd>30000.00</vProd><vFrete>500.00</vFrete><vDesc>200.00</vDesc><vIPI>0.00</vIPI><vPIS>10.00</vPIS><vCOFINS>0.00</vCOFINS><vNF>${o.total ?? '30300.00'}</vNF></ICMSTot><IBSCBSTot><vBCIBSCBS>30000.00</vBCIBSCBS><gIBS><vIBS>12.00</vIBS></gIBS><gCBS><vCBS>108.00</vCBS></gCBS></IBSCBSTot></total>
<transp><veicTransp><placa>ABC1D23</placa></veicTransp></transp>
<cobr><dup><nDup>001</nDup><dVenc>2027-01-10</dVenc><vDup>15150.00</vDup></dup><dup><nDup>002</nDup><dVenc>2027-02-10</dVenc><vDup>15150.00</vDup></dup></cobr>
<pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>30300.00</vPag></detPag></pag><infAdic><infCpl>Pedido 123</infCpl></infAdic></infNFe></NFe>
${o.authorized === false ? '' : `<protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><chNFe>${key}</chNFe><dhRecbto>2026-12-10T09:31:00-03:00</dhRecbto><nProt>135260000000001</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>`}</nfeProc>`
}
export const cancelXml = (key: string) => `<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><evento><infEvento Id="ID1"><chNFe>${key}</chNFe><dhEvento>2026-12-11T10:00:00-03:00</dhEvento><tpEvento>110111</tpEvento><detEvento><descEvento>Cancelamento</descEvento><nProt>135260000000001</nProt><xJust>Pedido errado do cliente</xJust></detEvento></infEvento></evento><retEvento><infEvento><cStat>135</cStat><nProt>135260000000099</nProt></infEvento></retEvento></procEventoNFe>`
