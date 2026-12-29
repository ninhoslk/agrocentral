import { useMemo, useState } from 'react'
import { FileUp } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { Dialog } from '@/components/ui/overlay'
import { Button, FieldWrap, Select } from '@/components/ui/primitives'
import { detectColumns, parseCSV, parseOFX, rowsFromTable, type ColumnMap, type Statement } from '@/lib/bank/statement'
import { sha256 } from '@/lib/fiscal/readFile'
import { formatBRL, formatDate } from '@/lib/format'
import { cn } from '@/lib/cn'
import { toUserMessage } from '@/lib/errors'
import { FIN_KEYS, type Account } from './banking'

const COLS: [keyof ColumnMap, string][] = [['date', 'Data'], ['description', 'Descrição'], ['amount', 'Valor'], ['credit', 'Entradas'], ['debit', 'Saídas'], ['balance', 'Saldo'], ['document', 'Documento']]
/** Importa extrato OFX, CSV ou Excel. Linhas já importadas são reconhecidas e ignoradas pelo servidor. */
export function StatementDialog({ accountId, accounts, onClose, onDone }: { accountId: string; accounts: Account[]; onClose: () => void; onDone: (accountId: string) => void }) {
  const [acc, setAcc] = useState(accountId || (accounts.length === 1 ? accounts[0].id! : ''))
  const [file, setFile] = useState<{ name: string; hash: string; source: 'ofx' | 'csv' | 'xlsx' } | null>(null)
  const [ofx, setOfx] = useState<Statement | null>(null), [table, setTable] = useState<unknown[][] | null>(null), [map, setMap] = useState<ColumnMap | null>(null)
  const st = useMemo(() => ofx ?? (table && map && map.date >= 0 && (map.amount >= 0 || map.credit >= 0 || map.debit >= 0) ? rowsFromTable(table, map) : null), [ofx, table, map])
  const read = async (f?: File) => {
    if (!f) return
    try {
      if (f.size > 10 * 1024 * 1024) throw new Error('Arquivo maior que 10 MB')
      const buf = await f.arrayBuffer(), ext = f.name.split('.').pop()?.toLowerCase(), hash = await sha256(buf)
      const text = () => { const u = new TextDecoder('utf-8').decode(buf); return u.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : u }
      setOfx(null); setTable(null)
      if (ext === 'ofx' || ext === 'qfx') { setOfx(parseOFX(text())); setFile({ name: f.name, hash, source: 'ofx' }) }
      else if (['csv', 'txt'].includes(ext ?? '')) { const t = parseCSV(text()); setTable(t); setMap(detectColumns(t)); setFile({ name: f.name, hash, source: 'csv' }) }
      else if (['xls', 'xlsx'].includes(ext ?? '')) {
        const XLSX = await import('xlsx'), wb = XLSX.read(buf, { cellDates: false }), t = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' })
        setTable(t); setMap(detectColumns(t)); setFile({ name: f.name, hash, source: 'xlsx' })
      } else throw new Error('Use um arquivo OFX, CSV ou Excel')
    } catch (e) { toast.error(toUserMessage(e)) }
  }
  const save = useAppMutation(async () => unwrap(supabase.rpc('bank_import_statement', { p_account: acc, p: { source: file!.source, file_name: file!.name.slice(0, 200), file_hash: file!.hash, balance: st!.balance, balance_at: st!.balance_at && `${st!.balance_at}T15:00:00Z`, rows: st!.rows } as never })) as unknown as Promise<{ total: number; new: number; duplicates: number }>, {
    invalidate: FIN_KEYS, success: (r) => `${r.new} movimento(s) novo(s)${r.duplicates ? `, ${r.duplicates} já importado(s)` : ''}`, onSuccess: () => onDone(acc) })
  const heads = table ? (map && map.header >= 0 ? table[map.header] : table[0] ?? []).map((h, i) => String(h || `Coluna ${i + 1}`).slice(0, 40)) : []
  const sum = (s: number) => (st?.rows ?? []).filter((r) => Math.sign(r.amount) === s).reduce((a, r) => a + r.amount, 0)
  const tooMany = (st?.rows.length ?? 0) > 5000
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="lg" title="Importar extrato" footer={<><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!acc || !st?.rows.length || tooMany} loading={save.isPending} onClick={() => save.mutate(undefined)}>Importar{st?.rows.length ? ` ${st.rows.length} movimentos` : ''}</Button></>}>
      <div className="space-y-4">
        <FieldWrap label="Conta" htmlFor="st-acc" required><Select id="st-acc" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">Selecione…</option>{accounts.map((a) => <option key={a.id} value={a.id!}>{a.name}</option>)}</Select></FieldWrap>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-line px-4 py-5 focus-within:border-brand-600 hover:border-brand-400"><FileUp className="h-6 w-6 shrink-0 text-brand-700" /><span className="min-w-0"><span className="block truncate font-medium">{file?.name ?? 'Escolher extrato'}</span><span className="block text-sm text-muted">OFX é o mais seguro. Também aceita CSV e Excel.</span></span><input type="file" className="sr-only" aria-label="Escolher extrato" accept=".ofx,.qfx,.csv,.txt,.xls,.xlsx" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} /></label>
        {table && map && (
          <details open={!st?.rows.length} className="rounded-lg border border-line"><summary className="cursor-pointer px-4 py-3 text-sm font-medium">{map.date < 0 ? 'Diga o que é cada coluna' : 'Conferir colunas'}</summary>
            <div className="grid grid-cols-2 gap-3 border-t border-line p-4 sm:grid-cols-4">{COLS.map(([k, l]) => <FieldWrap key={k} label={l} htmlFor={`mp-${k}`}><Select id={`mp-${k}`} value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}><option value={-1}>Não tem</option>{heads.map((h, i) => <option key={i} value={i}>{h}</option>)}</Select></FieldWrap>)}</div></details>)}
        {tooMany && <p role="alert" className="text-sm text-danger">Mais de 5.000 movimentos. Baixe o extrato em períodos menores.</p>}
        {st && (st.rows.length ? <>
          <p className="text-sm">Entradas <strong className="tabular text-ok">{formatBRL(sum(1))}</strong>, saídas <strong className="tabular">{formatBRL(-sum(-1))}</strong>{st.balance !== null && <>, saldo no banco <strong className="tabular">{formatBRL(st.balance)}</strong> em {formatDate(st.balance_at)}</>}.{st.skipped > 0 && <span className="text-muted"> {st.skipped} linha(s) sem movimento foram ignoradas.</span>}</p>
          <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-lg border border-line text-sm">{st.rows.slice(0, 100).map((r, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2"><span className="min-w-0"><span className="mr-2 text-muted">{formatDate(r.date)}</span>{r.description}</span><span className={cn('shrink-0 tabular', r.amount > 0 && 'text-ok')}>{formatBRL(r.amount)}</span></li>)}{st.rows.length > 100 && <li className="px-3 py-2 text-muted">e mais {st.rows.length - 100}</li>}</ul>
        </> : <p role="alert" className="text-sm text-danger">Não encontrei movimentos neste arquivo.{table && ' Confira as colunas acima.'}</p>)}
      </div>
    </Dialog>
  )
}
