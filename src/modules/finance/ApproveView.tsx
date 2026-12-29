import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, Copy, FileText, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { openDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Badge, Button, Card, CardHeader, FieldWrap, Input, Select } from '@/components/ui/primitives'
import { Dialog } from '@/components/ui/overlay'
import { ReasonDialog } from '@/components/ui/ReasonDialog'
import { EmptyState, ErrorState, LoadingRows } from '@/components/feedback/states'
import { ChargeDialog } from '@/modules/fiscal/ChargeDialog'
import { moneyInput, parseNum } from '@/lib/number'
import { formatBRL, formatDate, formatDateTime } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import { cn } from '@/lib/cn'
import type { Tables } from '@/types/database'
import { banking, FIN_KEYS, useBankStatus, useCanApprove } from './banking'
import { SettleDialog, type Settle } from './SettleDialog'

type Row = Awaited<ReturnType<typeof loadReview>>[number]
const loadReview = async (org: string, farm: string | null) => unwrap(supabase.rpc('payment_review', { p_org: org, p_farm: farm ?? undefined }))
export const PAY_STATUS: Record<string, { label: string; tone: 'yellow' | 'blue' | 'green' | 'red' | 'neutral' }> = {
  aguardando_autorizacao: { label: 'Aguardando autorização', tone: 'yellow' }, autorizado: { label: 'Autorizado', tone: 'blue' }, processando: { label: 'Processando', tone: 'blue' },
  concluido: { label: 'Concluído', tone: 'green' }, recusado: { label: 'Recusado', tone: 'red' }, cancelado: { label: 'Cancelado', tone: 'neutral' }, estornado: { label: 'Estornado', tone: 'neutral' },
}
const DOW = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const when = (d: number) => (d < 0 ? `venceu há ${-d} dia${d === -1 ? '' : 's'}` : d === 0 ? 'vence hoje' : d === 1 ? 'vence amanhã' : `vence em ${d} dias`)

/** Centro de aprovação: aprovar aqui é a decisão da empresa. O pagamento no banco é uma etapa separada. */
export function ApproveView() {
  const { orgId, farmId, can, org } = useCurrentOrg()
  const q = useQuery({ queryKey: ['payment-review', orgId, farmId], queryFn: () => loadReview(orgId, farmId) })
  const canApprove = useCanApprove().data === true, bank = useBankStatus().data, edit = can('finance', 'edit')
  const settings = useQuery({ queryKey: ['approval-settings', orgId], queryFn: () => unwrap(supabase.from('approval_settings').select('*').eq('organization_id', orgId).single()) })
  const [sel, setSel] = useState<Set<string>>(new Set()), [refuse, setRefuse] = useState(false), [cancel, setCancel] = useState<string | null>(null), [refund, setRefund] = useState<string | null>(null)
  const [settle, setSettle] = useState<Settle | null>(null), [charge, setCharge] = useState<Row | null>(null), [rules, setRules] = useState(false)
  const rows = q.data ?? [], pending = rows.filter((r) => !r.payment_id || r.payment_status === 'aguardando_autorizacao'), approved = rows.filter((r) => r.payment_status === 'autorizado' || r.payment_status === 'processando')
  const chargeIds = rows.map((r) => r.charge_id).filter(Boolean) as string[]
  const charges = useQuery({ queryKey: ['charges', 'review', chargeIds], enabled: chargeIds.length > 0, queryFn: () => unwrap(supabase.from('invoice_charges').select('id, kind, digitable_line, pix_payload, beneficiary_name, amount').in('id', chargeIds)) })
  const chargeOf = useMemo(() => new Map((charges.data ?? []).map((c) => [c.id, c])), [charges.data])
  const chosen = pending.filter((r) => sel.has(r.transaction_id)), total = chosen.reduce((s, r) => s + Number(r.amount), 0)

  const decide = useAppMutation(async (v: { action: 'aprovar' | 'recusar' | 'enviar'; note?: string }) => {
    const fresh = chosen.filter((r) => !r.payment_id)
    if (fresh.length) await unwrap(supabase.rpc('payment_request', { p_org: orgId, p_items: fresh.map((r) => ({ transaction_id: r.transaction_id, charge_id: r.charge_id })) }))
    if (v.action === 'enviar') return fresh.length
    const orders = await unwrap(supabase.from('payment_orders').select('id').eq('organization_id', orgId).eq('status', 'aguardando_autorizacao').in('transaction_id', chosen.map((r) => r.transaction_id)))
    return unwrap(supabase.rpc('payment_decide', { p_ids: orders.map((o) => o.id), p_action: v.action, p_note: v.note }))
  }, { invalidate: FIN_KEYS, success: (n, v) => `${n} ${v.action === 'aprovar' ? 'aprovada(s). Falta pagar no banco' : v.action === 'recusar' ? 'recusada(s)' : 'enviada(s) para aprovação'}`, onSuccess: () => { setSel(new Set()); setRefuse(false) } })
  const run = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) throw error }
  const doCancel = useAppMutation((note: string) => run(supabase.rpc('payment_cancel', { p_id: cancel!, p_note: note })), { invalidate: FIN_KEYS, success: 'Autorização cancelada', onSuccess: () => setCancel(null) })
  const doRefund = useAppMutation((note: string) => run(supabase.rpc('payment_refund', { p_id: refund!, p_note: note })), { invalidate: FIN_KEYS, success: 'Estorno registrado. A conta voltou a ficar em aberto', onSuccess: () => setRefund(null) })
  const pay = useAppMutation(async (id: string) => banking<{ url: string }>({ action: 'pay', payment_id: id }), { invalidate: FIN_KEYS, onSuccess: (r) => { if (/^https:\/\//.test(r.url)) window.open(r.url, '_blank', 'noopener,noreferrer') } })
  const check = useAppMutation(async (id: string) => banking<{ state: string }>({ action: 'payment_status', payment_id: id }), { invalidate: FIN_KEYS, success: 'Situação atualizada' })
  const toggle = (ids: string[], on: boolean) => { const n = new Set(sel); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); setSel(n) }
  const open = (id: string) => openDocument(id).catch((e) => toast.error(toUserMessage(e)))
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success('Código copiado'), () => toast.error('Não foi possível copiar'))

  const info = (r: Row) => { const c = r.charge_id ? chargeOf.get(r.charge_id) : undefined; const code = c?.digitable_line ?? c?.pix_payload; return (
    <div className="min-w-0 flex-1">
      <p className="break-words font-medium">{r.description}</p>
      <p className="text-xs text-muted">{[r.contact_name, r.category_name].filter(Boolean).join(' · ')}</p>
      <p className={cn('text-xs', r.overdue ? 'font-medium text-danger' : r.highlight ? 'font-medium text-amber-800' : 'text-muted')}>{formatDate(r.due_date)}, {when(r.days)}</p>
      {r.possible_duplicate && <Badge tone="yellow" className="mt-1">Possível conta repetida</Badge>}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-brand-800">
        {r.invoice_id ? <Link to={`/fiscal/${r.invoice_id}`} className="underline">Nota {r.invoice_number}</Link> : <span className="font-normal text-muted">Sem nota</span>}
        {r.purchase_request_id && <Link to={`/compras/${r.purchase_request_id}`} className="underline">Compra</Link>}
        {r.invoice_document_id && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => void open(r.invoice_document_id!)}><FileText className="h-3.5 w-3.5" />Abrir nota</button>}
        {r.charge_document_id && <button type="button" className="underline" onClick={() => void open(r.charge_document_id!)}>Abrir cobrança</button>}
        {code ? <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => void copy(code)}><Copy className="h-3.5 w-3.5" />Copiar {c!.kind === 'pix' ? 'Pix' : 'boleto'}</button> : edit && <button type="button" className="underline" onClick={() => setCharge(r)}>Informar boleto ou Pix</button>}
      </div>
    </div>) }
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (q.isLoading) return <LoadingRows />
  const groups = [{ t: 'Vencidas', r: pending.filter((r) => r.overdue) }, { t: `Vencem em até ${settings.data?.highlight_days ?? 2} dias`, r: pending.filter((r) => !r.overdue && r.highlight) }, { t: 'Próximas', r: pending.filter((r) => !r.highlight && !r.overdue) }].filter((g) => g.r.length)
  const s = settings.data
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p>{s?.weekly_review_enabled ? `Contas dos próximos ${s.review_horizon_days} dias. Aviso toda ${DOW[s.weekly_review_dow]}.` : 'Aviso semanal desligado.'}</p>
        {org?.role === 'owner' && s && <Button variant="ghost" size="sm" onClick={() => setRules(true)}><Settings2 className="h-4 w-4" />Regras de aprovação</Button>}
      </div>
      {groups.map((g) => { const ids = g.r.map((r) => r.transaction_id), all = ids.every((i) => sel.has(i)); return (
        <Card key={g.t}>
          <label className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-3 text-sm font-semibold sm:px-5"><input type="checkbox" className="h-5 w-5 accent-brand-700" checked={all} onChange={() => toggle(ids, !all)} aria-label={`Selecionar todas: ${g.t}`} />{g.t}<span className="ml-auto tabular">{formatBRL(g.r.reduce((a, r) => a + Number(r.amount), 0))}</span></label>
          <ul className="divide-y divide-line">{g.r.map((r) => (
            <li key={r.transaction_id} className="flex items-start gap-3 px-4 py-3 text-sm sm:px-5"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-700" checked={sel.has(r.transaction_id)} onChange={(e) => toggle([r.transaction_id], e.target.checked)} aria-label={`Selecionar ${r.description}`} />{info(r)}
              <div className="shrink-0 text-right"><p className="font-semibold tabular">{formatBRL(r.amount)}</p>{r.payment_id && <Badge tone="yellow" className="mt-1">Em análise</Badge>}</div></li>))}</ul>
        </Card>) })}
      {!groups.length && <Card><EmptyState icon={<Check className="h-6 w-6" />} title="Nenhuma conta esperando aprovação" /></Card>}
      {chosen.length > 0 && edit && (
        <div className="sticky bottom-20 z-30 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white p-3 shadow-lg lg:bottom-4">
          <p className="mr-auto text-sm"><strong>{chosen.length}</strong> selecionada(s), <strong className="tabular">{formatBRL(total)}</strong></p>
          {canApprove ? <><Button variant="outline" onClick={() => setRefuse(true)}>Recusar</Button><Button loading={decide.isPending} onClick={() => decide.mutate({ action: 'aprovar' })}><Check className="h-4 w-4" />Aprovar</Button></>
            : <Button disabled={!chosen.some((r) => !r.payment_id)} loading={decide.isPending} onClick={() => decide.mutate({ action: 'enviar' })}>Pedir aprovação</Button>}
        </div>)}
      {approved.length > 0 && (
        <Card><CardHeader title="Aprovadas, falta pagar" description="Pague no banco e registre aqui. Aprovar não movimenta dinheiro." />
          <ul className="divide-y divide-line">{approved.map((r) => (
            <li key={r.transaction_id} className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm sm:px-5">{info(r)}
              <div className="flex shrink-0 flex-col items-end gap-2"><p className="font-semibold tabular">{formatBRL(r.amount)}</p>
                {r.payment_status === 'processando' ? <><Badge tone="blue">Processando no banco</Badge>{edit && <Button size="sm" variant="outline" loading={check.isPending} onClick={() => check.mutate(r.payment_id!)}>Atualizar</Button>}</> : edit && <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setCancel(r.payment_id!)}>Cancelar</Button>
                  {bank?.payments && r.charge_kind === 'pix' && <Button size="sm" variant="outline" loading={pay.isPending} onClick={() => pay.mutate(r.payment_id!)}>Pagar pelo banco</Button>}
                  <Button size="sm" onClick={() => setSettle({ id: r.transaction_id, kind: 'despesa', description: r.description, amount: Number(r.amount), payment_id: r.payment_id })}>Já paguei</Button></div>}</div>
            </li>))}</ul></Card>)}
      <History onRefund={canApprove ? setRefund : undefined} />
      {refuse && <ReasonDialog title={`Recusar ${chosen.length} conta(s)`} description="A conta continua em aberto e quem pediu recebe o motivo." confirmLabel="Recusar" loading={decide.isPending} onClose={() => setRefuse(false)} onConfirm={(note) => decide.mutate({ action: 'recusar', note })} />}
      {cancel && <ReasonDialog title="Cancelar autorização" description="A conta volta para a lista de contas em aberto." confirmLabel="Cancelar autorização" loading={doCancel.isPending} onClose={() => setCancel(null)} onConfirm={(n) => doCancel.mutate(n)} />}
      {refund && <ReasonDialog title="Registrar estorno" description="Use quando o banco devolveu o dinheiro. A conta volta a ficar em aberto." confirmLabel="Registrar estorno" loading={doRefund.isPending} onClose={() => setRefund(null)} onConfirm={(n) => doRefund.mutate(n)} />}
      {settle && <SettleDialog t={settle} onClose={() => setSettle(null)} />}
      {charge && <ChargeDialog transactionId={charge.transaction_id} amount={Number(charge.amount)} onClose={() => setCharge(null)} />}
      {rules && s && <RulesDialog s={s} onClose={() => setRules(false)} />}
    </div>
  )
}
function History({ onRefund }: { onRefund?: (id: string) => void }) {
  const { orgId, farmId } = useCurrentOrg()
  const [n, setN] = useState(10)
  const q = useQuery({ queryKey: ['payment-orders', orgId, farmId, n], queryFn: () => { let b = supabase.from('payment_orders').select('id, amount, status, bank_status, decided_at, paid_at, updated_at, decision_note, error, transactions!inner(description)').eq('organization_id', orgId).in('status', ['concluido', 'recusado', 'cancelado', 'estornado']); if (farmId) b = b.eq('farm_id', farmId); return unwrap(b.order('updated_at', { ascending: false }).limit(n)) as unknown as Promise<(Tables<'payment_orders'> & { transactions: { description: string } })[]> } })
  if (!q.data?.length) return null
  return (
    <Card><CardHeader title="Histórico" /><ul className="divide-y divide-line">{q.data.map((p) => (
      <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm sm:px-5"><div className="min-w-0"><p className="break-words">{p.transactions.description}</p><p className="text-xs text-muted">{formatDateTime(p.updated_at)}{p.status === 'concluido' && `, pago em ${formatDate(p.paid_at)}${p.bank_status === 'confirmado_extrato' ? ', confirmado pelo extrato' : ''}`}{p.decision_note && `. ${p.decision_note}`}{p.error && `. ${p.error}`}</p></div>
        <div className="flex shrink-0 flex-col items-end gap-1"><span className="tabular">{formatBRL(p.amount)}</span><Badge tone={PAY_STATUS[p.status].tone}>{PAY_STATUS[p.status].label}</Badge>{onRefund && p.status === 'concluido' && <button type="button" className="text-xs font-medium text-brand-800 underline" onClick={() => onRefund(p.id)}>Registrar estorno</button>}</div></li>))}</ul>
      {q.data.length === n && <div className="border-t border-line p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setN(n + 20)}>Mostrar mais</Button></div>}</Card>
  )
}
const ROLES = [['owner', 'Proprietário'], ['admin', 'Administrador'], ['manager', 'Gerente'], ['finance', 'Financeiro']] as const
function RulesDialog({ s, onClose }: { s: Tables<'approval_settings'>; onClose: () => void }) {
  const [v, setV] = useState({ ...s, min: moneyInput(s.payment_approval_min), lim: moneyInput(s.purchase_manager_limit) })
  const min = parseNum(v.min || '0'), lim = parseNum(v.lim || '0')
  const save = useAppMutation(async () => unwrap(supabase.from('approval_settings').update({ payment_approver_roles: v.payment_approver_roles, purchase_approver_roles: v.purchase_approver_roles, payment_approval_min: min!, purchase_manager_limit: lim!, weekly_review_enabled: v.weekly_review_enabled, weekly_review_dow: v.weekly_review_dow, review_horizon_days: v.review_horizon_days, highlight_days: v.highlight_days }).eq('organization_id', s.organization_id).select('organization_id').single()), { invalidate: [['approval-settings'], ['payment-review'], ['can-approve-payment'], ['can-approve-purchase']], success: 'Regras salvas', onSuccess: onClose })
  const roles = (key: 'payment_approver_roles' | 'purchase_approver_roles', legend: string) => (
    <fieldset><legend className="mb-1.5 text-sm font-medium">{legend}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{ROLES.map(([r, l]) => <label key={r} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-700" disabled={r === 'owner'} checked={v[key].includes(r)} onChange={(e) => setV({ ...v, [key]: e.target.checked ? [...v[key], r] : v[key].filter((x) => x !== r) })} />{l}</label>)}</div></fieldset>)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="md" title="Regras de aprovação" footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button disabled={min === null || lim === null || min < 0 || lim < 0} loading={save.isPending} onClick={() => save.mutate(undefined)}>Salvar</Button></>}>
      <div className="space-y-5">
        {roles('payment_approver_roles', 'Quem aprova pagamentos')}
        <FieldWrap label="Exigir aprovação a partir de" htmlFor="ru-min" hint="Zero: todo pagamento precisa de aprovação."><Input id="ru-min" inputMode="decimal" value={v.min} onChange={(e) => setV({ ...v, min: e.target.value })} /></FieldWrap>
        {roles('purchase_approver_roles', 'Quem aprova compras')}
        <FieldWrap label="Gerente aprova compras até" htmlFor="ru-lim" hint="Zero: gerente não aprova sozinho."><Input id="ru-lim" inputMode="decimal" value={v.lim} onChange={(e) => setV({ ...v, lim: e.target.value })} /></FieldWrap>
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={v.weekly_review_enabled} onChange={(e) => setV({ ...v, weekly_review_enabled: e.target.checked })} />Avisar toda semana as contas a vencer</label>
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldWrap label="Dia do aviso" htmlFor="ru-dow"><Select id="ru-dow" value={v.weekly_review_dow} onChange={(e) => setV({ ...v, weekly_review_dow: Number(e.target.value) })}>{DOW.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></FieldWrap>
          <FieldWrap label="Mostrar contas de" htmlFor="ru-h"><Select id="ru-h" value={v.review_horizon_days} onChange={(e) => setV({ ...v, review_horizon_days: Number(e.target.value) })}>{[...new Set([7, 15, 30, s.review_horizon_days])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} dias</option>)}</Select></FieldWrap>
          <FieldWrap label="Destacar até" htmlFor="ru-hl"><Select id="ru-hl" value={v.highlight_days} onChange={(e) => setV({ ...v, highlight_days: Number(e.target.value) })}>{[...new Set([1, 2, 3, 5, s.highlight_days])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} dia{d > 1 ? 's' : ''}</option>)}</Select></FieldWrap>
        </div>
      </div>
    </Dialog>
  )
}
