import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, FileUp, Link2, MoreVertical } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Badge, Button, Card, FieldWrap, Input, Select } from '@/components/ui/primitives'
import { Dialog, Dropdown } from '@/components/ui/overlay'
import { EmptyState, ErrorState, LoadingRows } from '@/components/feedback/states'
import { ResourceFormDialog } from '@/components/forms/ResourceForm'
import { ReasonDialog } from '@/components/ui/ReasonDialog'
import { toOptions, useLookups } from '@/hooks/useLookups'
import { formatBRL, formatDate } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Tables } from '@/types/database'
import { FIN_KEYS, useAccounts } from './banking'
import { StatementDialog } from './StatementDialog'

type BankTx = Tables<'bank_transactions'> & { transactions: { description: string; due_date: string } | null }
/** Conciliação: cada movimento do extrato é ligado a um lançamento, vira um novo ou é ignorado. Nada é ligado sem a pessoa confirmar. */
export function ReconcileView({ accountId, onAccount }: { accountId: string; onAccount: (id: string) => void }) {
  const { orgId, can } = useCurrentOrg()
  const lk = useLookups(), accounts = useAccounts()
  const acc = accountId || accounts.data?.find((a) => a.to_reconcile)?.id || accounts.data?.[0]?.id || ''
  const [status, setStatus] = useState('pendente'), [limit, setLimit] = useState(50), [imp, setImp] = useState(false), [pick, setPick] = useState<BankTx | null>(null), [create, setCreate] = useState<BankTx | null>(null), [ignore, setIgnore] = useState<BankTx | null>(null)
  const q = useQuery({ queryKey: ['bank-tx', orgId, acc, status, limit], enabled: !!acc, queryFn: () => unwrap(supabase.from('bank_transactions').select('*, transactions(description, due_date)').eq('account_id', acc).eq('status', status).order('posted_at', { ascending: false }).order('id').limit(limit)) as unknown as Promise<BankTx[]> })
  const sug = useQuery({ queryKey: ['bank-tx', 'suggestions', acc], enabled: !!acc && status === 'pendente', queryFn: () => unwrap(supabase.rpc('bank_suggestions', { p_account: acc })) })
  const best = useMemo(() => { const m = new Map<string, NonNullable<typeof sug.data>[number]>(); for (const s of sug.data ?? []) if (!m.has(s.bank_transaction_id) || s.score > m.get(s.bank_transaction_id)!.score) m.set(s.bank_transaction_id, s); return m }, [sug])
  const run = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) throw error }
  const link = useAppMutation((v: { b: string; t: string }) => run(supabase.rpc('bank_reconcile', { p_bank: v.b, p_transaction: v.t })), { invalidate: FIN_KEYS, success: 'Movimento conferido', onSuccess: () => setPick(null) })
  const mark = useAppMutation((v: { b: string; a: 'ignorar' | 'reabrir'; note?: string }) => run(supabase.rpc('bank_set_status', { p_bank: v.b, p_action: v.a, p_note: v.note })), { invalidate: FIN_KEYS, onSuccess: () => setIgnore(null) })
  const add = useAppMutation(async (v: Record<string, unknown>) => unwrap(supabase.rpc('bank_create_entry', { p_bank: create!.id, p: v as never })), { invalidate: FIN_KEYS })
  const edit = can('finance', 'edit')
  if (accounts.data && !accounts.data.length) return <EmptyState title="Cadastre uma conta primeiro" description="Depois importe o extrato do banco para conferir os lançamentos." />
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <FieldWrap label="Conta" htmlFor="rc-acc" className="min-w-48"><Select id="rc-acc" value={acc} onChange={(e) => onAccount(e.target.value)}>{accounts.data?.map((a) => <option key={a.id} value={a.id!}>{a.name}{a.to_reconcile ? ` (${a.to_reconcile})` : ''}</option>)}</Select></FieldWrap>
        <FieldWrap label="Mostrar" htmlFor="rc-st"><Select id="rc-st" value={status} onChange={(e) => { setStatus(e.target.value); setLimit(50) }}><option value="pendente">Para conferir</option><option value="conciliado">Conferidos</option><option value="ignorado">Ignorados</option></Select></FieldWrap>
        {can('finance', 'create') && <Button variant="outline" onClick={() => setImp(true)}><FileUp className="h-4 w-4" />Importar extrato</Button>}
      </div>
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <LoadingRows /> : !q.data?.length ? <Card><EmptyState icon={<Check className="h-6 w-6" />} title={status === 'pendente' ? 'Tudo conferido nesta conta' : 'Nada aqui'} description={status === 'pendente' ? 'Importe um extrato novo para continuar.' : undefined} /></Card> : (
        <Card><ul className="divide-y divide-line">
          {q.data.map((b) => { const s = best.get(b.id), days = Number(s?.days ?? 0); return (
            <li key={b.id} className="grid items-center gap-x-4 gap-y-2 px-4 py-3 text-sm sm:grid-cols-[1fr_auto_1fr] sm:px-5">
              <div className="min-w-0"><p className="break-words font-medium">{b.description}</p><p className="text-xs text-muted">{formatDate(b.posted_at)}{b.document && ` · doc. ${b.document}`}{b.possible_duplicate && <Badge tone="yellow" className="ml-2">Possível repetido</Badge>}</p></div>
              <span className={cn('font-semibold tabular', Number(b.amount) > 0 && 'text-ok')}>{formatBRL(b.amount)}</span>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {b.status === 'pendente' ? <>
                  {s && <span className="min-w-0 basis-full text-xs sm:text-right"><span className="text-muted">Parece ser: </span><span className="font-medium">{s.description}</span>{s.contact_name && `, ${s.contact_name}`}<span className="text-muted"> ({s.status === 'pago' ? 'pago em' : 'vence'} {formatDate(s.ref_date)}{days > 3 && `, ${days} dias de diferença`})</span></span>}
                  {edit && <>{s ? <Button size="sm" loading={link.isPending && link.variables?.b === b.id} onClick={() => link.mutate({ b: b.id, t: s.transaction_id })}><Check className="h-4 w-4" />É este</Button> : <Button size="sm" variant="outline" onClick={() => setCreate(b)}>Criar lançamento</Button>}
                    <Dropdown trigger={<Button size="icon" variant="ghost" aria-label={`Mais opções de ${b.description}`}><MoreVertical className="h-4 w-4" /></Button>} items={[{ label: s ? 'Escolher outro lançamento' : 'Procurar lançamento', icon: <Link2 className="h-4 w-4" />, onSelect: () => setPick(b) }, ...(s ? [{ label: 'Criar lançamento', onSelect: () => setCreate(b) }] : []), { label: 'Ignorar', onSelect: () => setIgnore(b) }]} /></>}
                </> : <><span className="text-xs text-muted">{b.transactions?.description ?? b.note}</span>{edit && <Button size="sm" variant="ghost" onClick={() => mark.mutate({ b: b.id, a: 'reabrir' })}>Desfazer</Button>}</>}
              </div>
            </li>) })}
        </ul>{q.data.length === limit && <div className="border-t border-line p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 50)}>Mostrar mais</Button></div>}</Card>)}
      {imp && <StatementDialog accountId={acc} accounts={accounts.data ?? []} onClose={() => setImp(false)} onDone={(id) => { setImp(false); setStatus('pendente'); onAccount(id) }} />}
      {ignore && <ReasonDialog title="Ignorar movimento" description={`${ignore.description}, ${formatBRL(ignore.amount)}`} confirmLabel="Ignorar" tone="primary" initial="Transferência entre contas próprias" loading={mark.isPending} onClose={() => setIgnore(null)} onConfirm={(note) => mark.mutate({ b: ignore.id, a: 'ignorar', note })} />}
      {pick && <PickDialog b={pick} busy={link.isPending} onClose={() => setPick(null)} onPick={(t) => link.mutate({ b: pick.id, t })} />}
      <ResourceFormDialog open={!!create} onOpenChange={(o) => !o && setCreate(null)} title={Number(create?.amount) > 0 ? 'Criar receita' : 'Criar despesa'} description={create ? `${formatDate(create.posted_at)} · ${formatBRL(Math.abs(Number(create.amount)))}` : undefined} size="md" defaults={{ description: create?.description }} onSubmit={(v) => add.mutateAsync(v)} fields={[
        { name: 'description', label: 'Descrição', type: 'text', required: true, maxLength: 240, span: 3 }, { name: 'category_id', label: 'Categoria', type: 'select', required: true, span: 3, options: toOptions((lk.categories.data ?? []).filter((c) => c.kind === (Number(create?.amount) > 0 ? 'receita' : 'despesa')), (c) => c.name) },
        { name: 'contact_id', label: 'Fornecedor ou cliente', type: 'select', span: 3, options: toOptions(lk.contacts.data, (c) => c.name) }, { name: 'season_id', label: 'Safra', type: 'select', span: 3, options: toOptions(lk.seasons.data, (s) => s.name) }]} />
    </div>
  )
}
function PickDialog({ b, onPick, onClose, busy }: { b: BankTx; onPick: (id: string) => void; onClose: () => void; busy: boolean }) {
  const { orgId } = useCurrentOrg()
  const amount = Math.abs(Number(b.amount)), [term, setTerm] = useState('')
  const q = useQuery({ queryKey: ['bank-tx', 'pick', b.id, term], queryFn: () => {
    let qb = supabase.from('transactions_v').select('id, description, amount, due_date, status').eq('organization_id', orgId).eq('kind', Number(b.amount) > 0 ? 'receita' : 'despesa').neq('status', 'cancelado').is('archived_at', null)
    qb = term.trim().length > 1 ? qb.ilike('description', `%${term.trim().replace(/[%_,()]/g, ' ')}%`) : qb.eq('amount', amount)
    return unwrap(qb.order('due_date', { ascending: false }).limit(30))
  } })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="md" title="Escolher lançamento" description={`${b.description} · ${formatBRL(b.amount)}`}>
      <Input aria-label="Buscar lançamento" placeholder="Buscar pela descrição" value={term} onChange={(e) => setTerm(e.target.value)} />
      <ul className="mt-3 divide-y divide-line text-sm">{q.data?.map((t) => { const same = Number(t.amount) === amount; return <li key={t.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><span className="font-medium">{t.description}</span><span className="block text-xs text-muted">{t.status === 'pago' ? 'pago' : 'em aberto'} · vence {formatDate(t.due_date)} · {formatBRL(t.amount)}{!same && <span className="text-amber-800"> (valor diferente)</span>}</span></span><Button size="sm" variant="outline" disabled={!same || busy} onClick={() => onPick(t.id!)}>Escolher</Button></li> })}
        {q.data && !q.data.length && <li className="py-6 text-center text-muted">{term ? 'Nada encontrado.' : 'Nenhum lançamento com este valor. Busque pela descrição ou crie um lançamento.'}</li>}</ul>
    </Dialog>
  )
}
