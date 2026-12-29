import { digits, MODEL_BY_CODE, validAccessKey } from './codes'
import { emptyInvoice, emptyParty, type ParsedEvent, type ParsedInvoice, type Party } from './invoice'

/** Filho direto, por caminho de nomes (ignora o namespace). */
const at = (el: Element | null | undefined, path: string): Element | null => path.split('/').reduce<Element | null>((e, n) => (e ? [...e.children].find((c) => c.localName === n) ?? null : null), el ?? null)
const all = (el: Element | null | undefined, name: string) => (el ? [...el.children].filter((c) => c.localName === name) : [])
const deep = (el: Element | Document, ...names: string[]): Element | null => { for (const n of names) { const f = el.getElementsByTagNameNS('*', n)[0]; if (f) return f } return null }
const tx = (el: Element | null | undefined, path = '') => (path ? at(el, path) : el)?.textContent?.trim() ?? ''
const nm = (el: Element | null | undefined, path: string) => { const t = tx(el, path); const n = Number(t); return t && Number.isFinite(n) ? n : null }
const day = (s: string) => /^\d{4}-\d{2}-\d{2}/.exec(s)?.[0] ?? ''
const party = (el: Element | null, addr: string): Party => ({ ...emptyParty(), name: tx(el, 'xNome'), document: digits(tx(el, 'CNPJ') || tx(el, 'CPF')), city: tx(el, `${addr}/xMun`), uf: tx(el, `${addr}/UF`) })
const PAY: Record<string, string> = { '01': 'dinheiro', '02': 'cheque', '03': 'cartao', '04': 'cartao', '15': 'boleto', '16': 'transferencia', '17': 'pix', '18': 'transferencia', '20': 'pix' }

/** Lê NF-e, NFC-e, CT-e, MDF-e, NFS-e (padrão nacional e ABRASF) e eventos de cancelamento. */
export function parseFiscalXml(xml: string): ParsedInvoice | ParsedEvent {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Este XML tem uma estrutura não permitida e não foi aberto')
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, '').trim(), 'text/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('O arquivo não é um XML válido')
  const ev = deep(doc, 'infEvento')
  if (ev && !deep(doc, 'infMDFe', 'infCte', 'infNFe')) {
    const type = tx(ev, 'tpEvento'), ret = deep(doc, 'retEvento', 'retEventoNFe'), key = digits(tx(ev, 'chNFe') || tx(ev, 'chCTe') || tx(ev, 'chMDFe'))
    return { kind: 'evento', access_key: key, type: ['110111', '110112'].includes(type) ? 'cancelamento' : type === '110110' ? 'carta_correcao' : 'outro', message: tx(deep(ev, 'xJust')) || tx(deep(ev, 'xCorrecao')) || tx(deep(ev, 'descEvento', 'xEvento')), protocol: tx(ret ? deep(ret, 'nProt') : deep(ev, 'nProt')), at: tx(ev, 'dhEvento') }
  }
  const inf = deep(doc, 'infMDFe', 'infCte', 'infNFe')
  if (inf) {
    const n = inf.localName === 'infNFe' ? nfe(inf) : inf.localName === 'infCte' ? cte(inf) : mdfe(inf)
    const key = digits(inf.getAttribute('Id'))
    if (validAccessKey(key)) { n.access_key = key; n.model = MODEL_BY_CODE[key.slice(20, 22)] ?? n.model } else n.warnings.push('A chave de acesso do XML não confere. Verifique a origem do arquivo.')
    const prot = deep(doc, 'infProt')
    const st = tx(prot, 'cStat')
    if (['100', '150'].includes(st)) { n.sefaz_protocol = tx(prot, 'nProt'); n.sefaz_at = tx(prot, 'dhRecbto') }
    else n.warnings.push(st ? `A SEFAZ respondeu: ${tx(prot, 'xMotivo') || st}. Esta nota pode não ser válida.` : 'O XML não traz o protocolo de autorização da SEFAZ.')
    if (tx(inf, 'ide/tpAmb') === '2') n.warnings.push('Nota emitida em ambiente de teste, sem valor fiscal.')
    return n
  }
  const nac = deep(doc, 'infNFSe'), abr = deep(doc, 'InfNfse')
  if (nac) return nfseNacional(nac)
  if (abr) return nfseAbrasf(abr)
  throw new Error('Este XML não é de uma nota fiscal conhecida (NF-e, NFC-e, NFS-e, CT-e ou MDF-e)')
}

function nfe(inf: Element): ParsedInvoice {
  const n = emptyInvoice('xml'), ide = at(inf, 'ide'), tot = at(inf, 'total/ICMSTot'), rt = at(inf, 'total/IBSCBSTot')
  Object.assign(n, { model: tx(ide, 'mod') === '65' ? 'nfce' : 'nfe', number: tx(ide, 'nNF'), series: tx(ide, 'serie'), issue_date: day(tx(ide, 'dhEmi') || tx(ide, 'dEmi')), entryNote: tx(ide, 'tpNF') === '0', operation: tx(ide, 'natOp'),
    issuer: party(at(inf, 'emit'), 'enderEmit'), recipient: party(at(inf, 'dest'), 'enderDest'), products_total: nm(tot, 'vProd'), freight: nm(tot, 'vFrete'), discount: nm(tot, 'vDesc'), total: nm(tot, 'vNF') })
  const tax: [string, number | null][] = [['icms', nm(tot, 'vICMS')], ['icms_st', nm(tot, 'vST')], ['ipi', nm(tot, 'vIPI')], ['pis', nm(tot, 'vPIS')], ['cofins', nm(tot, 'vCOFINS')], ['ibs_cbs_base', nm(rt, 'vBCIBSCBS')], ['ibs', nm(rt, 'gIBS/vIBS')], ['cbs', nm(rt, 'gCBS/vCBS')], ['tributos_aprox', nm(tot, 'vTotTrib')]]
  tax.forEach(([k, v]) => { if (v) n.taxes[k] = v })
  n.items = all(inf, 'det').map((d) => {
    const p = at(d, 'prod'), imp = at(d, 'imposto'), icms = at(imp, 'ICMS')?.children[0], t: Record<string, number | string> = {}
    const put = (k: string, v: number | null) => { if (v) t[k] = v }
    if (icms) { const cst = tx(icms, 'CST') || tx(icms, 'CSOSN'); if (cst) t.icms_cst = cst; put('icms', nm(icms, 'vICMS')) }
    put('ipi', nm(at(imp, 'IPI/IPITrib'), 'vIPI')); put('pis', nm(at(imp, 'PIS')?.children[0], 'vPIS')); put('cofins', nm(at(imp, 'COFINS')?.children[0], 'vCOFINS'))
    const g = at(imp, 'IBSCBS'); if (g) { const c = tx(g, 'cClassTrib'); if (c) t.ibs_cbs_class = c; put('ibs', nm(g, 'gIBSCBS/vIBS')); put('cbs', nm(g, 'gIBSCBS/gCBS/vCBS')) }
    return { code: tx(p, 'cProd'), description: tx(p, 'xProd'), ncm: tx(p, 'NCM'), cfop: tx(p, 'CFOP'), quantity: nm(p, 'qCom'), unit: tx(p, 'uCom'), unit_price: nm(p, 'vUnCom'), total: nm(p, 'vProd') ?? 0, taxes: t }
  })
  n.dues = all(at(inf, 'cobr'), 'dup').map((d) => ({ due_date: day(tx(d, 'dVenc')), amount: nm(d, 'vDup') ?? 0 })).filter((d) => d.due_date && d.amount > 0)
  const pays = all(at(inf, 'pag'), 'detPag').map((d) => tx(d, 'tPag'))
  n.payment_method = pays.map((c) => PAY[c]).find(Boolean) ?? ''
  n.payment_terms = n.dues.length ? `${n.dues.length} parcela(s)` : pays.includes('90') ? 'Sem pagamento' : all(at(inf, 'pag'), 'detPag').some((d) => tx(d, 'indPag') === '0') ? 'À vista' : ''
  const plate = tx(inf, 'transp/veicTransp/placa'), carrier = tx(inf, 'transp/transporta/xNome')
  if (plate || carrier) n.transport = { transportadora: carrier, placa: plate }
  n.notes = tx(inf, 'infAdic/infCpl').slice(0, 1500)
  return n
}

function cte(inf: Element): ParsedInvoice {
  const n = emptyInvoice('xml'), ide = at(inf, 'ide'), norm = at(inf, 'infCTeNorm') ?? at(inf, 'infCteNorm')
  const who = tx(ide, 'toma3/toma') || tx(ide, 'toma03/toma') || tx(ide, 'toma/toma')
  const t4 = at(ide, 'toma4')
  const taker = t4 ? party(t4, 'enderToma') : ({ '0': party(at(inf, 'rem'), 'enderReme'), '1': party(at(inf, 'exped'), 'enderExped'), '2': party(at(inf, 'receb'), 'enderReceb') } as Record<string, Party>)[who] ?? party(at(inf, 'dest'), 'enderDest')
  const total = nm(inf, 'vPrest/vTPrest')
  Object.assign(n, { model: 'cte', number: tx(ide, 'nCT'), series: tx(ide, 'serie'), issue_date: day(tx(ide, 'dhEmi')), operation: tx(ide, 'natOp'), issuer: party(at(inf, 'emit'), 'enderEmit'), recipient: taker, products_total: total, total })
  n.items = [{ code: '', description: `Frete ${tx(ide, 'xMunIni')}/${tx(ide, 'UFIni')} para ${tx(ide, 'xMunFim')}/${tx(ide, 'UFFim')}`, ncm: '', cfop: tx(ide, 'CFOP'), quantity: 1, unit: 'UN', unit_price: total, total: total ?? 0, taxes: {} }]
  n.transport = { origem: `${tx(ide, 'xMunIni')}/${tx(ide, 'UFIni')}`, destino: `${tx(ide, 'xMunFim')}/${tx(ide, 'UFFim')}`, remetente: tx(inf, 'rem/xNome'), destinatario: tx(inf, 'dest/xNome'), notas: norm ? [...norm.getElementsByTagNameNS('*', 'chave')].map((c) => c.textContent).slice(0, 100) : [] }
  const icms = deep(inf, 'vICMS'); if (icms && Number(tx(icms))) n.taxes.icms = Number(tx(icms))
  n.dues = norm ? [...norm.getElementsByTagNameNS('*', 'dup')].map((d) => ({ due_date: day(tx(d, 'dVenc')), amount: nm(d, 'vDup') ?? 0 })).filter((d) => d.due_date && d.amount) : []
  return n
}

function mdfe(inf: Element): ParsedInvoice {
  const n = emptyInvoice('xml'), ide = at(inf, 'ide'), modal = at(inf, 'infModal')
  Object.assign(n, { model: 'mdfe', number: tx(ide, 'nMDF'), series: tx(ide, 'serie'), issue_date: day(tx(ide, 'dhEmi')), operation: 'Manifesto de carga', issuer: party(at(inf, 'emit'), 'enderEmit'), total: nm(inf, 'tot/vCarga') })
  n.transport = {
    origem: `${all(ide, 'infMunCarrega').map((m) => tx(m, 'xMunCarrega')).join(', ')} ${tx(ide, 'UFIni')}`.trim(), destino: `${[...inf.getElementsByTagNameNS('*', 'infMunDescarga')].map((m) => tx(m, 'xMunDescarga')).join(', ')} ${tx(ide, 'UFFim')}`.trim(),
    placa: modal ? tx(deep(modal, 'placa')) : '', motorista: modal ? tx(deep(modal, 'condutor'), 'xNome') : '', peso_kg: nm(inf, 'tot/qCarga'), notas: [...inf.getElementsByTagNameNS('*', 'chNFe')].map((c) => c.textContent).slice(0, 100),
  }
  return n
}

function nfseNacional(inf: Element): ParsedInvoice {
  const n = emptyInvoice('xml'), dps = deep(inf, 'infDPS'), serv = nm(dps, 'valores/vServPrest/vServ'), val = at(inf, 'valores')
  const emit = at(inf, 'emit') ?? at(dps, 'prest')
  Object.assign(n, { model: 'nfse', number: tx(inf, 'nNFSe') || tx(dps, 'nDPS'), series: tx(dps, 'serie').slice(0, 10), issue_date: day(tx(dps, 'dhEmi') || tx(inf, 'dhProc')), operation: 'Prestação de serviço', issuer: party(emit, 'enderNac'), recipient: party(at(dps, 'toma'), 'end'),
    products_total: serv, total: nm(val, 'vLiq') ?? serv, sefaz_protocol: tx(inf, 'nDFSe'), sefaz_at: tx(inf, 'dhProc') })
  if (nm(val, 'vISSQN')) n.taxes.iss = nm(val, 'vISSQN')!
  const ibs = nm(inf, 'IBSCBS/totCIBS/gIBS/vIBSTot'), cbs = nm(inf, 'IBSCBS/totCIBS/gCBS/vCBS'); if (ibs) n.taxes.ibs = ibs; if (cbs) n.taxes.cbs = cbs
  n.items = [{ code: tx(dps, 'serv/cServ/cTribNac'), description: tx(dps, 'serv/cServ/xDescServ') || 'Serviço', ncm: '', cfop: '', quantity: 1, unit: 'UN', unit_price: serv, total: serv ?? 0, taxes: {} }]
  const id = digits(inf.getAttribute('Id')); if (id) n.notes = `Chave da NFS-e: ${id}`
  return n
}

function nfseAbrasf(inf: Element): ParsedInvoice {
  const n = emptyInvoice('xml'), v = deep(inf, 'Valores'), prest = deep(inf, 'PrestadorServico', 'Prestador'), toma = deep(inf, 'TomadorServico', 'Tomador')
  const pt = (e: Element | null): Party => ({ ...emptyParty(), name: e ? tx(deep(e, 'RazaoSocial')) : '', document: e ? digits(tx(deep(e, 'Cnpj', 'Cpf'))) : '', uf: e ? tx(deep(e, 'Uf')) : '' })
  const serv = nm(v, 'ValorServicos'), liq = Number(tx(deep(inf, 'ValorLiquidoNfse'))) || null
  Object.assign(n, { model: 'nfse', number: tx(inf, 'Numero'), issue_date: day(tx(inf, 'DataEmissao')), operation: 'Prestação de serviço', issuer: pt(prest), recipient: pt(toma), products_total: serv, total: liq ?? serv, sefaz_protocol: tx(inf, 'CodigoVerificacao') })
  if (nm(v, 'ValorIss')) n.taxes.iss = nm(v, 'ValorIss')!
  n.items = [{ code: '', description: (tx(deep(inf, 'Discriminacao')) || 'Serviço').slice(0, 300), ncm: '', cfop: '', quantity: 1, unit: 'UN', unit_price: serv, total: serv ?? 0, taxes: {} }]
  return n
}
