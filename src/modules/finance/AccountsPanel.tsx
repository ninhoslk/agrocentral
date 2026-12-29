import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FileUp, Landmark, Link2, MoreVertical, Plus, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Button, Card, Skeleton } from '@/components/ui/primitives'
import { Dialog, Dropdown, useConfirm } from '@/components/ui/overlay'
import { ResourceFormDialog } from '@/components/forms/ResourceForm'
import { formatBRL, formatDate, relativeTime } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { ACCOUNT_KIND, banking, CONNECTION, FIN_KEYS, useAccounts, useBankStatus, type Account } from './banking'
import { StatementDialog } from './StatementDialog'

/** Contas bancárias ao lado do Financeiro: saldo pelos lançamentos e, quando existe, o saldo informado pelo banco. */
export function AccountsPanel({ onReconcile, className }: { onReconcile: (accountId: string) => void; className?: string }) {
  const { orgId, can, org } = useCurrentOrg()
  const qc = useQueryClient()
  const accounts = useAccounts(), status = useBankStatus()
  const { confirm, node } = useConfirm()
  const [edit, setEdit] = useState<Partial<Account> | null>(null), [statement, setStatement] = useState<string | null>(null), [connect, setConnect] = useState(false), [busy, setBusy] = useState(false)
  const inval = () => FIN_KEYS.concat([['lk-accounts']]).forEach((k) => qc.invalidateQueries({ queryKey: k }))
  const save = useAppMutation(async (v: Record<string, unknown>) => { await unwrap(edit?.id ? supabase.from('financial_accounts').update(v as never).eq('id', edit.id).select('id').single() : supabase.from('financial_accounts').insert({ ...v, organization_id: orgId } as never).select('id').single()) }, { invalidate: [...FIN_KEYS, ['lk-accounts']] })
  const list = accounts.data ?? [], total = list.reduce((s, a) => s + Number(a.balance ?? 0), 0)
  const owner = ['owner', 'admin'].includes(org?.role ?? '')

  const openConnect = async (connectionId?: string) => {
    if (!status.data?.configured) { setConnect(true); return }
    setBusy(true)
    try {
      const t = await banking<{ token: string; sandbox: boolean }>({ action: 'connect_token', organization_id: orgId, connection_id: connectionId })
      const { PluggyConnect } = await import('pluggy-connect-sdk')
      await new PluggyConnect({
        connectToken: t.token, includeSandbox: t.sandbox, language: 'pt', countries: ['BR'], updateItem: undefined,
        onSuccess: async ({ item }) => { try { await banking({ action: 'link', organization_id: orgId, item_id: item.id }); toast.success('Banco conectado'); inval() } catch (e) { toast.error(toUserMessage(e)) } },
        onError: (e) => { toast.error(`A conexão não foi concluída: ${e.message}`) },
      }).init()
    } catch (e) { toast.error(toUserMessage(e)) } finally { setBusy(false) }
  }
  const act = async (action: 'sync' | 'revoke', id: string) => {
    if (action === 'revoke' && !await confirm('Encerrar a conexão com o banco?', 'O AgroCentral deixa de receber saldo e extrato. O que já foi importado continua guardado.', 'Encerrar')) return
    setBusy(true)
    try { await banking({ action, connection_id: id }); toast.success(action === 'sync' ? 'Saldo e extrato atualizados' : 'Conexão encerrada'); inval() } catch (e) { toast.error(toUserMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Card className={className}>
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div><h2 className="text-sm font-semibold">Contas</h2><p className="text-lg font-semibold tabular">{accounts.isLoading ? '…' : formatBRL(total)}</p></div>
        {can('finance', 'create') && <Dropdown align="end" trigger={<Button size="icon" variant="ghost" aria-label="Adicionar conta ou extrato" loading={busy}><Plus className="h-4 w-4" /></Button>} items={[
          { label: 'Nova conta', icon: <Landmark className="h-4 w-4" />, onSelect: () => setEdit({ kind: 'conta_corrente', initial_balance: 0 }) }, { label: 'Importar extrato', icon: <FileUp className="h-4 w-4" />, onSelect: () => (list.length ? setStatement('') : toast.info('Cadastre a conta antes de importar o extrato')) },
          ...(owner ? [{ label: 'Conectar banco', icon: <Link2 className="h-4 w-4" />, onSelect: () => void openConnect() }] : [])]} />}
      </div>
      {accounts.isLoading ? <div className="space-y-2 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div> : (
        <ul className="divide-y divide-line">
          {list.map((a) => {
            const c = CONNECTION[a.connection_status ?? ''], diff = a.bank_balance !== null && Math.abs(Number(a.bank_balance) - Number(a.balance)) > 0.01
            return (
              <li key={a.id} className="px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-medium">{a.name}</p><p className="truncate text-xs text-muted">{[a.institution ?? a.bank, a.agency && `ag. ${a.agency}`, a.number_masked].filter(Boolean).join(' · ') || ACCOUNT_KIND[a.kind ?? '']}</p></div>
                  <div className="flex items-start gap-1"><span className={cn('font-semibold tabular', Number(a.balance) < 0 && 'text-danger')}>{formatBRL(a.balance)}</span>
                    {can('finance', 'edit') && <Dropdown align="end" trigger={<button type="button" className="-mr-2 -mt-1 rounded p-1.5 hover:bg-surface" aria-label={`Opções de ${a.name}`}><MoreVertical className="h-4 w-4" /></button>} items={[{ label: 'Importar extrato', onSelect: () => setStatement(a.id!) }, { label: 'Conciliar', onSelect: () => onReconcile(a.id!) }, { label: 'Editar conta', onSelect: () => setEdit(a) },
                      ...(a.connection_id && a.connection_status !== 'revogado' ? ['separator' as const, { label: 'Atualizar pelo banco', icon: <RefreshCw className="h-4 w-4" />, onSelect: () => void act('sync', a.connection_id!) }, ...(owner ? [{ label: 'Autorizar de novo', onSelect: () => void openConnect(a.connection_id!) }, { label: 'Encerrar conexão', danger: true, onSelect: () => void act('revoke', a.connection_id!) }] : [])] : [])]} />}</div>
                </div>
                {a.bank_balance !== null && <p className="mt-1 text-xs text-muted">No banco: <span className="tabular">{formatBRL(a.bank_balance)}</span> em {formatDate(a.bank_balance_at)}{a.bank_balance_source && a.bank_balance_source !== 'open_finance' && ' (extrato)'}{diff && <span className="text-amber-800">. Diferença de {formatBRL(Number(a.bank_balance) - Number(a.balance))}</span>}</p>}
                {a.environment === 'sandbox' && <p className="mt-1 text-xs font-medium text-amber-800">Banco de teste, sem dinheiro real</p>}
                {c && <p className={cn('mt-1 text-xs', c.bad ? 'text-danger' : 'text-muted')}>{c.label}{a.last_sync_at && `, ${relativeTime(a.last_sync_at)}`}</p>}
                {!!a.to_reconcile && <button type="button" onClick={() => onReconcile(a.id!)} className="mt-1 text-xs font-medium text-brand-800 underline">{a.to_reconcile} movimento(s) para conferir</button>}
              </li>)
          })}
          {!list.length && <li className="px-4 py-5 text-sm text-muted">Nenhuma conta. Cadastre a conta do banco ou o caixa da fazenda.</li>}
        </ul>)}
      <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Saldo calculado pelos lançamentos pagos e recebidos em cada conta.</p>
      {node}
      {statement !== null && <StatementDialog accountId={statement} accounts={list} onClose={() => setStatement(null)} onDone={(id) => { setStatement(null); onReconcile(id) }} />}
      <Dialog open={connect} onOpenChange={setConnect} size="md" title="Conexão com bancos ainda não ligada" footer={<Button onClick={() => setConnect(false)}>Entendi</Button>}>
        <div className="space-y-3 text-sm"><p>Para trazer saldo e extrato direto do banco, o AgroCentral usa uma empresa autorizada no Open Finance. A ligação está pronta no sistema, mas falta contratar e configurar essa empresa.</p>
          <p>Quando estiver ligada, você autoriza na tela do seu próprio banco. O AgroCentral nunca pede nem guarda a senha.</p><p>Enquanto isso, baixe o extrato no aplicativo do banco (OFX, CSV ou Excel) e use <strong>Importar extrato</strong>.</p></div>
      </Dialog>
      <ResourceFormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? 'Editar conta' : 'Nova conta'} size="md" initial={edit} onSubmit={(v) => save.mutateAsync(v)} fields={[
        { name: 'name', label: 'Nome', type: 'text', required: true, maxLength: 80, span: 2, placeholder: 'Ex.: Conta da fazenda' }, { name: 'kind', label: 'Tipo', type: 'select', required: true, options: Object.entries(ACCOUNT_KIND).map(([value, label]) => ({ value, label })), span: 1 },
        { name: 'bank', label: 'Banco', type: 'text', maxLength: 80, span: 2 }, { name: 'initial_balance', label: 'Saldo inicial', type: 'money', span: 1, hint: 'Saldo no dia em que começou a usar' }]} />
    </Card>
  )
}
