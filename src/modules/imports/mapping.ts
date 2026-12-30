import { parseAmount, parseDay } from '@/lib/bank/statement'
import { stockUnit } from '../../../supabase/functions/_shared/aegro-core.ts'

export type Entity = 'contatos' | 'contas' | 'talhoes' | 'safras' | 'estoque' | 'maquinas' | 'colheitas' | 'lancamentos'
export interface ImportRow { external_id: string | null; label: string; data: Record<string, unknown> }
export interface Checked extends ImportRow { error: string | null; exists: boolean }
type Kind = 'text' | 'number' | 'date' | 'choice'
interface Field { key: string; label: string; type: Kind; required?: boolean; match: RegExp; not?: RegExp; choice?: (v: string) => string | null }

export const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const pick = (list: [RegExp, string][], other: string | null = null) => (v: string) => list.find(([re]) => re.test(norm(v)))?.[1] ?? other
const category = pick([[/sement/, 'semente'], [/fertil|adub|corretiv|calcar/, 'fertilizante'], [/defens|herbic|fungic|insetic|adjuv/, 'defensivo'], [/combust|diesel|gasolina/, 'combustivel'], [/lubri|oleo/, 'lubrificante'], [/peca/, 'peca'], [/colhid|grao/, 'produto_colhido'], [/material|epi/, 'material']], 'outro')
const machine = pick([[/colheitad|colhedor/, 'colheitadeira'], [/trator/, 'trator'], [/pulveriz/, 'pulverizador'], [/plantad|semead/, 'plantadeira'], [/caminhonete|picape/, 'caminhonete'], [/caminh/, 'caminhao'], [/carro|veicul|moto/, 'veiculo'], [/pivo|irrig/, 'irrigacao'], [/grade|arado|implement|carreta|distribuid/, 'implemento']], 'outro')
const crop = pick([[/soja/, 'soja'], [/milho/, 'milho'], [/conil|robusta/, 'cafe_conilon'], [/cafe/, 'cafe_arabica'], [/trigo/, 'trigo'], [/feij/, 'feijao'], [/arroz/, 'arroz'], [/algod/, 'algodao'], [/cana/, 'cana'], [/sorgo/, 'sorgo']], 'outra')
const flow = pick([[/^(receit|entrad|receb|credit|r$|c$)/, 'receita'], [/^(despes|said|pag|debit|d$|custo)/, 'despesa']])
const contact = pick([[/ambos|cliente e forn|forn\w* e cli/, 'ambos'], [/client|compr/, 'cliente'], [/fornec|transport|prestad/, 'fornecedor']], 'fornecedor')
const account = pick([[/poup/, 'poupanca'], [/cartao/, 'cartao'], [/caixa|dinheiro/, 'caixa'], [/invest|aplic/, 'investimento']], 'conta_corrente')
const massUnit = pick([[/^(t|ton)/, 't'], [/^(sc|saca)/, 'sc'], [/^(kg|quil)/, 'kg'], [/^@|arrob/, '@']])

export const ENTITIES: { id: Entity; label: string; module: string; needsFarm?: boolean; hint?: string; fields: Field[] }[] = [
  { id: 'contatos', label: 'Fornecedores e clientes', module: 'finance', fields: [
    { key: 'name', label: 'Nome', type: 'text', required: true, match: /^(nome|razao|fornecedor|cliente|empresa|contato)/ }, { key: 'kind', label: 'Tipo', type: 'choice', match: /^tipo|classific/, choice: contact }, { key: 'document', label: 'CPF ou CNPJ', type: 'text', match: /cpf|cnpj|documento/ }, { key: 'phone', label: 'Telefone', type: 'text', match: /telef|celular|fone/ }, { key: 'email', label: 'E-mail', type: 'text', match: /e-?mail/ }, { key: 'city', label: 'Cidade', type: 'text', match: /cidade|municip/ }, { key: 'state', label: 'UF', type: 'text', match: /^(uf|estado)/ }] },
  { id: 'contas', label: 'Contas bancárias', module: 'finance', fields: [
    { key: 'name', label: 'Nome da conta', type: 'text', required: true, match: /^(nome|conta|descri)/ }, { key: 'kind', label: 'Tipo', type: 'choice', match: /^tipo/, choice: account }, { key: 'bank', label: 'Banco', type: 'text', match: /banco|instituic/ }, { key: 'initial_balance', label: 'Saldo inicial', type: 'number', match: /saldo/ }] },
  { id: 'talhoes', label: 'Talhões', module: 'fields', needsFarm: true, fields: [
    { key: 'name', label: 'Nome do talhão', type: 'text', required: true, match: /^(nome|talhao|gleba|identific)/ }, { key: 'area_ha', label: 'Área em hectares', type: 'number', match: /area|hectar|^ha$/ }] },
  { id: 'safras', label: 'Safras', module: 'seasons', needsFarm: true, fields: [
    { key: 'name', label: 'Nome da safra', type: 'text', required: true, match: /^(nome|safra)/ }, { key: 'crop', label: 'Cultura', type: 'choice', required: true, match: /cultura|cultivo/, choice: crop }, { key: 'start_date', label: 'Início', type: 'date', required: true, match: /inici|data de plantio/ }, { key: 'end_date', label: 'Fim', type: 'date', match: /^(fim|termin|data final|encerr)|data de colheita/ }, { key: 'fields', label: 'Talhões (separados por vírgula)', type: 'text', match: /talho|gleba/ }] },
  { id: 'estoque', label: 'Estoque', module: 'inventory', fields: [
    { key: 'name', label: 'Produto', type: 'text', required: true, match: /^(nome|produto|item|insumo|descri)/ }, { key: 'category', label: 'Categoria', type: 'choice', match: /categor|tipo|grupo/, choice: category }, { key: 'unit', label: 'Unidade', type: 'text', match: /unidade|^un\.?$|medida/, not: /custo|valor|preco/ }, { key: 'quantity', label: 'Quantidade', type: 'number', match: /quant|saldo|^qtd/, not: /minim/ }, { key: 'unit_cost', label: 'Custo por unidade', type: 'number', match: /custo|preco|valor unit/, not: /total/ }, { key: 'min_quantity', label: 'Estoque mínimo', type: 'number', match: /minim/ }] },
  { id: 'maquinas', label: 'Máquinas', module: 'equipment', fields: [
    { key: 'name', label: 'Nome', type: 'text', required: true, match: /^(nome|maquina|equipament|patrimon|descri)/ }, { key: 'kind', label: 'Tipo', type: 'choice', match: /^tipo|categor/, choice: machine }, { key: 'brand', label: 'Marca', type: 'text', match: /marca|fabricante/ }, { key: 'model', label: 'Modelo', type: 'text', match: /modelo/ }, { key: 'year', label: 'Ano', type: 'number', match: /^ano/ }, { key: 'hour_meter', label: 'Horímetro', type: 'number', match: /horim|^horas/ }, { key: 'odometer_km', label: 'Quilometragem', type: 'number', match: /odom|quilom|^km/ }, { key: 'acquisition_date', label: 'Data da compra', type: 'date', match: /data.*(aquis|compra)/ }, { key: 'acquisition_value', label: 'Valor de compra', type: 'number', match: /valor/ }] },
  { id: 'colheitas', label: 'Colheitas', module: 'seasons', needsFarm: true, hint: 'Importe antes os talhões e as safras.', fields: [
    { key: 'season', label: 'Safra', type: 'text', required: true, match: /safra/ }, { key: 'field', label: 'Talhão', type: 'text', required: true, match: /talhao|gleba/ }, { key: 'date', label: 'Data', type: 'date', required: true, match: /^data/ }, { key: 'quantity', label: 'Quantidade', type: 'number', required: true, match: /quant|peso|produc|volume/ }, { key: 'unit', label: 'Unidade', type: 'choice', match: /unidade|medida/, choice: massUnit }] },
  { id: 'lancamentos', label: 'Contas a pagar e a receber', module: 'finance', fields: [
    { key: 'kind', label: 'Receita ou despesa', type: 'choice', match: /^(tipo|natureza|operacao)/, choice: flow }, { key: 'description', label: 'Descrição', type: 'text', required: true, match: /descri|histor/ }, { key: 'amount', label: 'Valor', type: 'number', required: true, match: /^valor|total/ }, { key: 'due_date', label: 'Vencimento', type: 'date', required: true, match: /venc/ }, { key: 'issue_date', label: 'Emissão', type: 'date', match: /emiss|compet|lancamento/ }, { key: 'paid_date', label: 'Pago em', type: 'date', match: /pagament|pago|baixa|realiz/, not: /forma|valor/ }, { key: 'contact', label: 'Fornecedor ou cliente', type: 'text', match: /fornec|client|empresa|favorec|contato/ }, { key: 'category', label: 'Categoria', type: 'text', match: /categor|plano de conta/ }, { key: 'document_number', label: 'Documento', type: 'text', match: /documento|nota|numero/ }, { key: 'notes', label: 'Observações', type: 'text', match: /observ/ }] },
]
export const entityOf = (id: Entity) => ENTITIES.find((e) => e.id === id)!

/** Acha a linha do cabeçalho: a que reconhece mais campos entre as 20 primeiras. */
export function autoMap(table: unknown[][], entity: Entity): { header: number; map: Record<string, number>; hits: number } {
  let best = { header: 0, map: {} as Record<string, number>, hits: 0 }
  for (let i = 0; i < Math.min(20, table.length); i++) {
    const used = new Set<number>(), map: Record<string, number> = {}
    for (const f of entityOf(entity).fields) {
      const c = (table[i] ?? []).findIndex((h, k) => !used.has(k) && f.match.test(norm(h)) && !f.not?.test(norm(h)))
      if (c >= 0) { map[f.key] = c; used.add(c) }
    }
    const hits = Object.keys(map).length
    if (hits > best.hits) best = { header: i, map, hits }
  }
  return best
}
/** Aba da planilha que melhor combina com o tipo de dado escolhido. */
export const bestSheet = (sheets: { name: string; rows: unknown[][] }[], entity: Entity) => sheets.map((s) => ({ s, n: autoMap(s.rows, entity).hits + (norm(s.name).includes(norm(entityOf(entity).label).split(' ')[0].slice(0, 5)) ? 1 : 0) })).sort((a, b) => b.n - a.n)[0]?.s

export function tableToRows(table: unknown[][], header: number, map: Record<string, number>, entity: Entity): ImportRow[] {
  const def = entityOf(entity)
  return table.slice(header + 1).filter((r) => r.some((c) => String(c ?? '').trim())).map((r) => {
    const d: Record<string, unknown> = {}
    for (const f of def.fields) {
      const raw = map[f.key] >= 0 ? r[map[f.key]] : undefined, txt = String(raw ?? '').replace(/\s+/g, ' ').trim()
      if (!txt) { if (f.choice && f.key !== 'kind' && f.key !== 'unit' && f.key !== 'crop') d[f.key] = f.choice(''); continue }
      if (f.type === 'number') { const v = parseAmount(raw); d[f.key] = v === null ? `?${txt}` : v }
      else if (f.type === 'date') d[f.key] = parseDay(raw) ?? `?${txt}`
      else if (f.choice) d[f.key] = f.choice(txt) ?? `?${txt}`
      else d[f.key] = txt.slice(0, 240)
    }
    if (entity === 'contatos') d.kind ??= 'fornecedor'
    if (entity === 'contas') d.kind ??= 'conta_corrente'
    if (entity === 'maquinas') d.kind ??= machine(String(d.name ?? ''))
    if (entity === 'colheitas') d.unit ??= 'kg'
    if (entity === 'safras' && typeof d.fields === 'string') d.fields = d.fields.split(/[,;]/).map((x) => ({ name: x.trim() })).filter((x) => x.name)
    if (entity === 'estoque') { const u = stockUnit(d.unit as string, Number(d.quantity) || 0, Number(d.unit_cost) || 0); Object.assign(d, typeof d.quantity === 'string' ? { unit: u.unit } : u) }
    if (entity === 'lancamentos') { if (!d.kind && typeof d.amount === 'number') d.kind = d.amount < 0 ? 'despesa' : null; if (typeof d.amount === 'number') d.amount = Math.abs(d.amount) }
    return { external_id: null, label: String(d.name ?? d.description ?? d.field ?? '').slice(0, 200), data: d }
  })
}
/** Confere cada linha antes de gravar e marca o que já existe pelo nome. */
export function check(rows: ImportRow[], entity: Entity, known: Set<string>): Checked[] {
  const def = entityOf(entity), seen = new Set<string>()
  return rows.map((r) => {
    const d = r.data, bad = def.fields.find((f) => typeof d[f.key] === 'string' && (d[f.key] as string).startsWith('?'))
    const missing = def.fields.find((f) => f.required && (d[f.key] === undefined || d[f.key] === null || d[f.key] === '') && !(entity === 'colheitas' && ((f.key === 'season' && d.season_external_id) || (f.key === 'field' && d.field_external_id))))
    const key = r.external_id ?? (entity === 'lancamentos' || entity === 'colheitas' ? '' : norm(d.name))
    let error = bad ? `${bad.label}: "${String(d[bad.key]).slice(1)}" não foi entendido` : missing ? `Falta ${missing.label.toLowerCase()}` : null
    if (!error && entity === 'lancamentos' && !d.kind) error = 'Não dá para saber se é receita ou despesa'
    if (!error && ['lancamentos', 'colheitas'].includes(entity) && Number(d.amount ?? d.quantity) <= 0) error = 'Valor precisa ser maior que zero'
    if (!error && Number(d.quantity) < 0) error = 'Quantidade negativa'
    if (!error && key && seen.has(key)) error = 'Repetido neste arquivo'
    if (key) seen.add(key)
    return { ...r, error, exists: !error && known.has(norm(d.name)) }
  })
}
export const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))
