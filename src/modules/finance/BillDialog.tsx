import { useState } from 'react'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { discardDocument, uploadDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Button, FieldWrap, Input, Select } from '@/components/ui/primitives'
import { useLookups } from '@/hooks/useLookups'
import type { ParsedCharge } from '@/lib/fiscal/invoice'
import { ChargeInput, ChargeSummary } from '@/modules/fiscal/ChargeDialog'
import { moneyInput, parseNum } from '@/lib/number'
import { toISODate } from '@/lib/format'
import { FIN_KEYS } from './banking'

/** Conta a pagar criada a partir de um boleto ou Pix avulso, sem nota. */
export function BillDialog({ onClose }: { onClose: () => void }) {
  const { orgId, farmId, farms } = useCurrentOrg()
  const lk = useLookups()
  const [c, setC] = useState<ParsedCharge | null>(null), [file, setFile] = useState<File>()
  const [v, setV] = useState({ description: '', amount: '', due: '', category: '', contact: '', farm: farmId ?? (farms.length === 1 ? farms[0].id : '') })
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p }), amount = parseNum(v.amount)
  const found = (x: ParsedCharge, f?: File) => { setC(x); setFile(f); set({ amount: moneyInput(x.amount), due: x.due_date ?? '', description: x.beneficiary_name ?? '' }) }
  const save = useAppMutation(async () => {
    const doc = file ? await uploadDocument(orgId, file, { doc_type: 'comprovante', name: `Cobrança: ${file.name}`.slice(0, 200) }) : null
    let tx: string | null = null
    try {
      tx = (await unwrap(supabase.from('transactions').insert({ organization_id: orgId, farm_id: v.farm || null, kind: 'despesa', description: v.description.trim(), amount: amount!, issue_date: toISODate(), due_date: v.due, status: 'pendente', category_id: v.category, contact_id: v.contact || null, payment_method: c!.kind }).select('id').single())).id
      await unwrap(supabase.rpc('charge_save', { p: { ...c, amount: c!.amount ?? amount, due_date: c!.due_date ?? v.due, organization_id: orgId, transaction_id: tx, invoice_id: null, document_id: doc } as never }))
    } catch (e) {
      // sem a cobrança a conta ficaria pela metade: arquiva e devolve o erro (ex.: boleto já cadastrado)
      if (tx) await supabase.from('transactions').update({ status: 'cancelado', archived_at: new Date().toISOString() }).eq('id', tx)
      if (doc) await discardDocument(doc)
      throw e
    }
  }, { invalidate: [...FIN_KEYS, ['documents']], success: 'Conta a pagar criada', onSuccess: onClose })
  const ok = c && v.description.trim().length > 1 && amount && amount > 0 && v.due && v.category && (!c.amount || Math.abs(c.amount - amount) < 0.01)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="md" title="Lançar boleto ou Pix" footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button disabled={!ok} loading={save.isPending} onClick={() => save.mutate(undefined)}>Criar conta a pagar</Button></>}>
      {!c ? <ChargeInput onFound={found} /> : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-line p-3"><ChargeSummary c={c} /><Button size="sm" variant="ghost" onClick={() => { setC(null); setFile(undefined) }}>Trocar</Button></div>
          <FieldWrap label="Descrição" htmlFor="bl-d" required><Input id="bl-d" maxLength={240} placeholder="Ex.: Conta de energia" value={v.description} onChange={(e) => set({ description: e.target.value })} /></FieldWrap>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldWrap label="Valor" htmlFor="bl-v" required><Input id="bl-v" inputMode="decimal" disabled={!!c.amount} value={v.amount} onChange={(e) => set({ amount: e.target.value })} /></FieldWrap>
            <FieldWrap label="Vencimento" htmlFor="bl-e" required><Input id="bl-e" type="date" value={v.due} onChange={(e) => set({ due: e.target.value })} /></FieldWrap>
            <FieldWrap label="Categoria" htmlFor="bl-c" required><Select id="bl-c" value={v.category} onChange={(e) => set({ category: e.target.value })}><option value="">Selecione…</option>{lk.categories.data?.filter((x) => x.kind === 'despesa').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
            <FieldWrap label="Fornecedor" htmlFor="bl-f"><Select id="bl-f" value={v.contact} onChange={(e) => set({ contact: e.target.value })}><option value="">Não informar</option>{lk.contacts.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
            <FieldWrap label="Fazenda" htmlFor="bl-p"><Select id="bl-p" value={v.farm} onChange={(e) => set({ farm: e.target.value })}><option value="">Todas</option>{farms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
          </div>
        </div>)}
    </Dialog>
  )
}
