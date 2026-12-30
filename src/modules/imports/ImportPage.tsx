import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { fetchAll, unwrap } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader } from '@/components/ui/layout'
import { Badge, Button, Card, CardHeader, Checkbox, FieldWrap, Input, Select } from '@/components/ui/primitives'
import { Dialog } from '@/components/ui/overlay'
import { DataTable } from '@/components/tables/DataTable'
import { EmptyState } from '@/components/feedback/states'
import { parseCSV } from '@/lib/bank/statement'
import { toUserMessage } from '@/lib/errors'
import { formatBRL, formatDate, formatDateTime, formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Tables } from '@/types/database'
import { autoMap, bestSheet, check, chunks, ENTITIES, entityOf, norm, tableToRows, type Checked, type Entity, type ImportRow } from './mapping'

type Source = 'aegro_api' | 'aegro_arquivo' | 'planilha'
type Job = Tables<'import_jobs'>
interface Result { entity: Entity; job: string; created: number; duplicated: number; failed: number }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function aegro<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('aegro-import', { body })
  if (error) { const r = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null; throw new Error(r?.error ?? 'Não foi possível falar com o Aegro. Verifique a internet e tente de novo.') }
  return data as T
}
/** Nomes que já existem aqui, para avisar na prévia. A conferência que vale é a do servidor. */
async function knownNames(entity: Entity, org: string, farm: string): Promise<Set<string>> {
  const T = { contatos: 'contacts', contas: 'financial_accounts', talhoes: 'fields', safras: 'seasons', estoque: 'inventory_items', maquinas: 'equipment' } as const
  if (!(entity in T)) return new Set()
  const rows = await fetchAll<{ name: string }>((a, b) => { let q = supabase.from(T[entity as 'talhoes']).select('name').eq('organization_id', org).is('archived_at', null).order('id').range(a, b); if (farm && (entity === 'talhoes' || entity === 'safras')) q = q.eq('farm_id', farm); return q })
  return new Set(rows.map((r) => norm(r.name)))
}
const show = (v: unknown, k: string) => (v === null || v === undefined || v === '' ? '' : Array.isArray(v) ? v.map((x) => (x as { name?: string }).name).filter(Boolean).join(', ') : typeof v === 'number' ? (/amount|cost|value|balance/.test(k) ? formatBRL(v) : formatNumber(v, 2)) : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? formatDate(String(v)) : String(v).replace(/^\?/, ''))

export function ImportPage() {
  const { orgId, farmId, farms, can, org } = useCurrentOrg()
  const qc = useQueryClient()
  const allowed = ENTITIES.filter((e) => can(e.module, 'create'))
  const [mode, setMode] = useState<'chave' | 'arquivo' | null>(null), [farm, setFarm] = useState(farmId ?? (farms.length === 1 ? farms[0].id : ''))
  const [key, setKey] = useState(''), [remote, setRemote] = useState<{ name: string; area_ha: number | null } | null>(null), [chosen, setChosen] = useState<Entity[]>(allowed.map((e) => e.id)), [start, setStart] = useState(`${new Date().getFullYear() - 1}-01-01`)
  const [entity, setEntity] = useState<Entity>(allowed[0]?.id ?? 'contatos'), [fromAegro, setFromAegro] = useState(true), [file, setFile] = useState<{ name: string; sheets: { name: string; rows: unknown[][] }[] } | null>(null), [sheet, setSheet] = useState(''), [map, setMap] = useState<Record<string, number>>({}), [header, setHeader] = useState(0)
  const [sets, setSets] = useState<{ entity: Entity; rows: Checked[] }[]>([]), [tab, setTab] = useState<Entity | null>(null), [busy, setBusy] = useState(''), [results, setResults] = useState<Result[] | null>(null), [errorsOf, setErrorsOf] = useState<{ id: string; label: string } | null>(null)
  const stop = useRef(false)
  const canSee = ['owner', 'admin', 'manager', 'finance'].includes(org.role)
  const jobs = useQuery({ queryKey: ['import-jobs', orgId], enabled: canSee, queryFn: () => unwrap(supabase.from('import_jobs').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100)) as Promise<Job[]> })
  const errors = useQuery({ queryKey: ['import-rows', errorsOf?.id], enabled: !!errorsOf, queryFn: () => fetchAll<Tables<'import_rows'>>((a, b) => supabase.from('import_rows').select('*').eq('job_id', errorsOf!.id).or('status.neq.criado,message.not.is.null').order('row_no').range(a, b)) })
  const reset = () => { setSets([]); setTab(null); setResults(null); setRemote(null); setFile(null); setKey('') }
  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); stop.current = false; try { await fn() } catch (e) { toast.error(toUserMessage(e)) } finally { setBusy('') } }

  const connect = () => run('Conferindo a chave…', async () => { const r = await aegro<{ farm: { name: string; area_ha: number | null } | null }>({ action: 'test', organization_id: orgId, key: key.trim() }); if (!r.farm) throw new Error('A chave funcionou, mas o Aegro não informou a fazenda.'); setRemote(r.farm) })
  const readAll = () => run('Lendo do Aegro…', async () => {
    const out: { entity: Entity; rows: Checked[] }[] = []
    let crops: string[] | undefined
    for (const e of ENTITIES.filter((x) => chosen.includes(x.id))) {
      const rows: ImportRow[] = []
      for (let page = 1, pages = 1; page <= pages && !stop.current; page++) {
        setBusy(`Lendo ${e.label.toLowerCase()}${pages > 1 ? `, parte ${page} de ${pages}` : ''}…`)
        await wait(450) // ritmo aceito pelo Aegro
        const r = await aegro<{ rows: ImportRow[]; pages: number }>({ action: 'read', organization_id: orgId, key: key.trim(), entity: e.id, page, crops, start: e.id === 'lancamentos' ? start : undefined })
        rows.push(...r.rows); pages = r.pages
      }
      if (stop.current) throw new Error('Leitura interrompida. Nada foi gravado.')
      if (e.id === 'safras') crops = rows.map((r) => r.external_id!).filter(Boolean)
      out.push({ entity: e.id, rows: check(rows, e.id, await knownNames(e.id, orgId, farm)) })
    }
    setSets(out); setTab(out.find((s) => s.rows.length)?.entity ?? null)
  })
  const pick = (f?: File) => f && run('Lendo o arquivo…', async () => {
    if (f.size > 20 * 1024 * 1024) throw new Error('Arquivo maior que 20 MB')
    const ext = f.name.split('.').pop()?.toLowerCase(), buf = await f.arrayBuffer()
    let sheets: { name: string; rows: unknown[][] }[]
    if (['csv', 'txt'].includes(ext ?? '')) { const u = new TextDecoder('utf-8').decode(buf); sheets = [{ name: 'Arquivo', rows: parseCSV(u.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : u) }] }
    else if (['xls', 'xlsx'].includes(ext ?? '')) { const X = await import('xlsx'), wb = X.read(buf, { cellDates: false }); sheets = wb.SheetNames.slice(0, 30).map((name) => ({ name, rows: X.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' }) })) }
    else throw new Error('Use um arquivo Excel ou CSV')
    if (sheets.every((s) => s.rows.length < 2)) throw new Error('O arquivo está vazio')
    const data = { name: f.name, sheets }; setFile(data); choose(data, entity)
  })
  const choose = (f: NonNullable<typeof file>, e: Entity, name?: string) => { const s = f.sheets.find((x) => x.name === name) ?? bestSheet(f.sheets, e) ?? f.sheets[0], m = autoMap(s.rows, e); setSheet(s.name); setMap(m.map); setHeader(m.header) }
  const table = file?.sheets.find((s) => s.name === sheet)?.rows ?? [], heads = (table[header] ?? []).map((h, i) => String(h || `Coluna ${i + 1}`).slice(0, 40))
  const preview = () => run('Conferindo…', async () => {
    const rows = tableToRows(table, header, map, entity)
    if (rows.length > 20_000) throw new Error('Mais de 20.000 linhas. Divida o arquivo.')
    setSets([{ entity, rows: check(rows, entity, await knownNames(entity, orgId, farm)) }]); setTab(entity)
  })
  const save = () => run('Gravando…', async () => {
    const source: Source = mode === 'chave' ? 'aegro_api' : fromAegro ? 'aegro_arquivo' : 'planilha', out: Result[] = []
    try {
      for (const s of sets) {
        const ok = s.rows.filter((r) => !r.error)
        if (!ok.length) continue
        const total: Result = { entity: s.entity, job: '', created: 0, duplicated: 0, failed: 0 }; out.push(total)
        for (const [i, part] of chunks(ok, 200).entries()) {
          setBusy(`Gravando ${entityOf(s.entity).label.toLowerCase()}, ${Math.min(ok.length, (i + 1) * 200)} de ${ok.length}…`)
          const r = await unwrap(supabase.rpc('import_apply', { p: { organization_id: orgId, farm_id: farm || null, source, entity: s.entity, file_name: file?.name ?? null, job_id: total.job || null, rows: part.map(({ external_id, label, data }) => ({ external_id, label, data })) } as never })) as unknown as { job_id: string; created: number; duplicated: number; failed: number }
          total.job = r.job_id; total.created += r.created; total.duplicated += r.duplicated; total.failed += r.failed
        }
      }
    } finally { if (out.some((x) => x.job)) { setResults(out.filter((x) => x.job)); setSets([]); void qc.invalidateQueries() } }
  })

  const cur = sets.find((s) => s.entity === tab), valid = sets.reduce((n, s) => n + s.rows.filter((r) => !r.error).length, 0), needsFarm = (mode === 'chave' ? chosen : [entity]).some((e) => entityOf(e).needsFarm)
  const missing = entityOf(entity).fields.filter((f) => f.required && !(map[f.key] >= 0) && !(entity === 'lancamentos' && f.key === 'kind'))
  const cols = useMemo(() => (cur ? entityOf(cur.entity).fields.filter((f) => cur.rows.some((r) => r.data[f.key] !== undefined && r.data[f.key] !== null && r.data[f.key] !== '')) : []), [cur])
  const FarmSelect = <FieldWrap label="Fazenda de destino" htmlFor="im-farm" required={needsFarm}><Select id="im-farm" value={farm} onChange={(e) => setFarm(e.target.value)}><option value="">{needsFarm ? 'Escolha…' : 'Todas'}</option>{farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></FieldWrap>
  if (!allowed.length) return <><PageHeader title="Importar dados" /><EmptyState title="Sem permissão para importar" description="Peça a quem administra a conta." /></>
  return (
    <>
      <PageHeader title="Importar dados" />
      {results ? (
        <Card><CardHeader title="Importação terminada" actions={<Button size="sm" onClick={() => { reset(); setMode(null) }}>Importar mais</Button>} />
          <ul className="divide-y divide-line text-sm">{results.map((r) => <li key={r.entity} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><span className="font-medium">{entityOf(r.entity).label}</span><span className="flex flex-wrap items-center gap-2"><Badge tone="green">{r.created} novo(s)</Badge>{r.duplicated > 0 && <Badge tone="neutral">{r.duplicated} já existia(m)</Badge>}{r.failed > 0 && <Badge tone="red">{r.failed} com erro</Badge>}{r.duplicated + r.failed > 0 && canSee && <Button size="sm" variant="ghost" onClick={() => setErrorsOf({ id: r.job, label: entityOf(r.entity).label })}>Ver detalhes</Button>}</span></li>)}</ul></Card>
      ) : sets.length ? (
        <div className="space-y-4">
          <Card><CardHeader title="Confira antes de gravar" description="Nada foi gravado ainda. O que já existe aqui não será alterado." />
            <div className="flex flex-wrap gap-2 p-4">{sets.map((s) => { const bad = s.rows.filter((r) => r.error).length, old = s.rows.filter((r) => r.exists).length; return <button key={s.entity} type="button" aria-pressed={tab === s.entity} onClick={() => setTab(s.entity)} className={cn('rounded-lg border px-3 py-2 text-left text-sm', tab === s.entity ? 'border-brand-700 bg-brand-50' : 'border-line hover:border-brand-400')}><span className="block font-medium">{entityOf(s.entity).label}</span><span className="text-xs text-muted">{s.rows.length} linha(s){old > 0 && `, ${old} já existe(m)`}{bad > 0 && <span className="text-danger">, {bad} com problema</span>}</span></button> })}</div></Card>
          {cur && <DataTable key={cur.entity} rows={cur.rows.map((r, i) => ({ ...r, id: String(i) }))} pageSize={20} columns={[
            { key: '_s', header: 'Situação', value: (r) => r.error ?? (r.exists ? 'Já existe' : 'Novo'), sortable: true, cell: (r) => (r.error ? <span className="text-danger">{r.error}</span> : <Badge tone={r.exists ? 'neutral' : 'green'}>{r.exists ? 'Já existe' : 'Novo'}</Badge>) },
            ...cols.map((f, i) => ({ key: f.key, header: f.label.replace(/ \(.*/, ''), primary: i === 0, align: f.type === 'number' ? 'right' as const : 'left' as const, value: (r: Checked) => show(r.data[f.key], f.key), cell: (r: Checked) => show(r.data[f.key], f.key) }))]} />}
          <div className="flex flex-wrap items-center gap-2"><Button disabled={!valid} loading={!!busy} onClick={save}>{busy || `Gravar ${valid} linha(s)`}</Button><Button variant="outline" disabled={!!busy} onClick={() => setSets([])}>Voltar</Button></div>
        </div>
      ) : !mode ? (
        <div className="grid gap-4 md:grid-cols-2">
          {([['chave', KeyRound, 'Trazer do Aegro pela chave', 'Usa a conexão oficial do Aegro. Você gera a chave na sua conta e escolhe o que trazer.'], ['arquivo', FileSpreadsheet, 'Importar de um arquivo', 'Planilha Excel ou CSV, exportada do Aegro ou de outro sistema.']] as const).map(([m, Icon, t, d]) => <button key={m} type="button" onClick={() => setMode(m)} className="card flex items-start gap-4 p-5 text-left hover:border-brand-400"><Icon className="mt-0.5 h-6 w-6 shrink-0 text-brand-700" /><span><span className="block font-semibold">{t}</span><span className="mt-1 block text-sm text-muted">{d}</span></span></button>)}
        </div>
      ) : mode === 'chave' ? (
        <Card><CardHeader title="Trazer do Aegro" actions={<Button size="sm" variant="ghost" onClick={() => { reset(); setMode(null) }}>Trocar forma</Button>} />
          <div className="space-y-5 p-5">
            {!remote ? <form className="max-w-xl space-y-4" onSubmit={(e) => { e.preventDefault(); void connect() }}>
              <ol className="list-decimal space-y-1 pl-5 text-sm"><li>No Aegro, abra Propriedades e escolha a fazenda.</li><li>Entre em API de integração e clique em Nova chave de API.</li><li>Marque só as permissões de leitura e copie a chave.</li></ol>
              <FieldWrap label="Chave de API do Aegro" htmlFor="im-key" required hint="Usada só agora. O AgroCentral não guarda a chave. Nunca informe sua senha do Aegro."><Input id="im-key" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} /></FieldWrap>
              <Button type="submit" disabled={key.trim().length < 10} loading={!!busy}>Conectar</Button></form>
            : <><p className="text-sm">Conectado à fazenda <strong>{remote.name}</strong> no Aegro{remote.area_ha ? `, ${formatNumber(remote.area_ha, 1)} ha` : ''}.</p>
              <div className="grid max-w-2xl gap-4 sm:grid-cols-2">{FarmSelect}{chosen.includes('lancamentos') && <FieldWrap label="Contas a partir de" htmlFor="im-start"><Input id="im-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></FieldWrap>}</div>
              <fieldset><legend className="mb-2 text-sm font-medium">O que trazer</legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{allowed.map((e) => <Checkbox key={e.id} label={e.label} checked={chosen.includes(e.id)} onChange={(x) => setChosen(x.target.checked ? [...chosen, e.id] : chosen.filter((c) => c !== e.id))} />)}</div></fieldset>
              <div className="flex flex-wrap items-center gap-2"><Button loading={!!busy} disabled={!chosen.length || (needsFarm && !farm)} onClick={readAll}>{busy || 'Ler e conferir'}</Button>{busy && <Button variant="outline" onClick={() => { stop.current = true }}>Parar</Button>}</div></>}
          </div></Card>
      ) : (
        <Card><CardHeader title="Importar de um arquivo" actions={<Button size="sm" variant="ghost" onClick={() => { reset(); setMode(null) }}>Trocar forma</Button>} />
          <div className="space-y-5 p-5">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2"><FieldWrap label="O que tem no arquivo" htmlFor="im-ent" hint={entityOf(entity).hint}><Select id="im-ent" value={entity} onChange={(e) => { const v = e.target.value as Entity; setEntity(v); if (file) choose(file, v) }}>{allowed.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</Select></FieldWrap>{FarmSelect}</div>
            <label className="flex max-w-3xl cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-line px-4 py-5 focus-within:border-brand-600 hover:border-brand-400"><FileSpreadsheet className="h-6 w-6 shrink-0 text-brand-700" /><span className="min-w-0"><span className="block truncate font-medium">{busy || file?.name || 'Escolher arquivo'}</span><span className="block text-sm text-muted">Excel ou CSV, até 20 MB</span></span><input type="file" className="sr-only" aria-label="Escolher arquivo" accept=".xls,.xlsx,.csv,.txt" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label>
            <Checkbox label="Este arquivo veio do Aegro" checked={fromAegro} onChange={(e) => setFromAegro(e.target.checked)} />
            {file && <>
              {file.sheets.length > 1 && <FieldWrap label="Aba da planilha" htmlFor="im-sheet" className="max-w-xs"><Select id="im-sheet" value={sheet} onChange={(e) => choose(file, entity, e.target.value)}>{file.sheets.map((s) => <option key={s.name}>{s.name}</option>)}</Select></FieldWrap>}
              <fieldset><legend className="mb-2 text-sm font-medium">Qual coluna é cada informação</legend><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{entityOf(entity).fields.map((f) => <FieldWrap key={f.key} label={f.label} required={f.required} htmlFor={`im-${f.key}`}><Select id={`im-${f.key}`} value={map[f.key] ?? -1} onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })}><option value={-1}>Não tem</option>{heads.map((h, i) => <option key={i} value={i}>{h}</option>)}</Select></FieldWrap>)}</div></fieldset>
              {missing.length > 0 && <p role="alert" className="text-sm text-danger">Escolha a coluna de: {missing.map((f) => f.label.toLowerCase()).join(', ')}.</p>}
              <Button loading={!!busy} disabled={!!missing.length || (needsFarm && !farm)} onClick={preview}>Conferir</Button></>}
          </div></Card>
      )}
      {canSee && !!jobs.data?.length && <section className="mt-8"><h2 className="mb-2 font-semibold">Importações anteriores</h2>
        <DataTable rows={jobs.data} pageSize={10} onRowClick={(r) => setErrorsOf({ id: r.id, label: entityOf(r.entity as Entity).label })} columns={[
          { key: 'd', header: 'Data', value: (r) => r.created_at, sortable: true, cell: (r) => formatDateTime(r.created_at) }, { key: 'e', header: 'Dados', primary: true, value: (r) => entityOf(r.entity as Entity).label, cell: (r) => <span className="font-medium">{entityOf(r.entity as Entity).label}</span> },
          { key: 's', header: 'Origem', value: (r) => r.source, cell: (r) => ({ aegro_api: 'Aegro, pela chave', aegro_arquivo: 'Arquivo do Aegro', planilha: 'Planilha' })[r.source] ?? '' }, { key: 'c', header: 'Novos', align: 'right', value: (r) => r.created, cell: (r) => r.created }, { key: 'u', header: 'Já existiam', align: 'right', value: (r) => r.duplicated, cell: (r) => r.duplicated }, { key: 'f', header: 'Erros', align: 'right', value: (r) => r.failed, cell: (r) => (r.failed ? <span className="text-danger">{r.failed}</span> : 0) }]} /></section>}
      {errorsOf && <Dialog open onOpenChange={(o) => !o && setErrorsOf(null)} size="lg" title={`Detalhes: ${errorsOf.label.toLowerCase()}`}><DataTable rows={(errors.data ?? []).map((r) => ({ ...r, id: String(r.id) }))} loading={errors.isLoading} error={errors.error} exportName={`Importação ${errorsOf.label}`} pageSize={20} columns={[{ key: 'n', header: 'Linha', value: (r) => r.row_no, cell: (r) => r.row_no }, { key: 'l', header: 'Registro', primary: true, value: (r) => r.label, cell: (r) => r.label }, { key: 'm', header: 'O que houve', value: (r) => r.message, cell: (r) => <span className={r.status === 'erro' ? 'text-danger' : ''}>{r.message}</span> }]} empty={<EmptyState title="Tudo entrou sem problema" />} /></Dialog>}
    </>
  )
}
