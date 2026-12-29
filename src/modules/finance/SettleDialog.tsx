import { useState } from 'react'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { discardDocument, uploadDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Button, FieldWrap, Input, Select } from '@/components/ui/primitives'
import { formatBRL, toISODate } from '@/lib/format'
import { ACCOUNT_KIND, FIN_KEYS, PAY_METHODS, useAccounts } from './banking'

export interface Settle { id: string; kind: string; description: string; amount: number; account_id?: string | null; payment_method?: string | null; payment_id?: string | null }
/** Registra que o dinheiro entrou ou saiu. Com autorização aberta, a confirmação passa pelo servidor. */
export function SettleDialog({ t, onClose }: { t: Settle; onClose: () => void }) {
  const { orgId } = useCurrentOrg()
  const accounts = useAccounts(), inn = t.kind === 'receita'
  const [date, setDate] = useState(toISODate()), [acc, setAcc] = useState<string | null>(null), [method, setMethod] = useState(t.payment_method ?? ''), [file, setFile] = useState<File | null>(null)
  const account = acc ?? t.account_id ?? accounts.data?.find((a) => a.kind === 'conta_corrente')?.id ?? accounts.data?.[0]?.id ?? ''
  const save = useAppMutation(async () => {
    const doc = file ? await uploadDocument(orgId, file, { doc_type: 'comprovante', name: `Comprovante: ${t.description}`.slice(0, 200) }) : null
    try {
      if (t.payment_id) { const { error } = await supabase.rpc('payment_confirm', { p_id: t.payment_id, p_date: date, p_account: account || undefined, p_document: doc ?? undefined }); if (error) throw error }
      else await unwrap(supabase.from('transactions').update({ status: 'pago', paid_date: date, account_id: account || null, ...(method ? { payment_method: method } : {}) }).eq('id', t.id).eq('status', 'pendente').select('id').single())
    } catch (e) { if (doc) await discardDocument(doc); throw e }
  }, { invalidate: [...FIN_KEYS, ['documents']], success: inn ? 'Recebimento registrado' : 'Pagamento registrado', onSuccess: onClose })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title={inn ? 'Registrar recebimento' : 'Registrar pagamento'} footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button disabled={!date || date > toISODate()} loading={save.isPending} onClick={() => save.mutate(undefined)}>Confirmar</Button></>}>
      <div className="space-y-4">
        <div><p className="text-sm">{t.description}</p><p className="text-xl font-semibold tabular">{formatBRL(t.amount)}</p></div>
        <FieldWrap label={inn ? 'Recebido em' : 'Pago em'} htmlFor="sd-d" required><Input id="sd-d" type="date" max={toISODate()} value={date} onChange={(e) => setDate(e.target.value)} /></FieldWrap>
        <FieldWrap label="Conta" htmlFor="sd-a" hint={accounts.data && !accounts.data.length ? 'Cadastre uma conta para acompanhar o saldo.' : undefined}><Select id="sd-a" value={account} onChange={(e) => setAcc(e.target.value)}><option value="">Não informar</option>{accounts.data?.map((a) => <option key={a.id} value={a.id!}>{a.name} ({ACCOUNT_KIND[a.kind ?? '']})</option>)}</Select></FieldWrap>
        {!t.payment_id && <FieldWrap label="Forma" htmlFor="sd-m"><Select id="sd-m" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Não informar</option>{PAY_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></FieldWrap>}
        {t.payment_id && <FieldWrap label="Comprovante (opcional)" htmlFor="sd-f"><input id="sd-f" type="file" accept=".pdf,image/*" className="block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></FieldWrap>}
        {!inn && <p className="text-xs text-muted">Confirme só depois de pagar no banco. O AgroCentral não movimenta dinheiro por aqui.</p>}
      </div>
    </Dialog>
  )
}
