import { useState } from 'react'
import { Upload } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { discardDocument, uploadDocument } from '@/services/documents'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Button, FieldWrap, Input, Textarea } from '@/components/ui/primitives'
import { formatLine, readBoleto, readPix } from '@/lib/fiscal/codes'
import type { ParsedCharge } from '@/lib/fiscal/invoice'
import { READABLE, readInvoiceFile } from '@/lib/fiscal/readFile'
import { formatBRL, formatDate } from '@/lib/format'

/** Reconhece o código colado: boleto (linha digitável ou código de barras) ou Pix copia e cola. */
export function recognizeCode(code: string): ParsedCharge | null {
  const p = readPix(code)
  if (p) return { kind: 'pix', pix_payload: p.payload, beneficiary_name: p.name ?? undefined, amount: p.amount, due_date: null }
  const b = readBoleto(code)
  return b ? { kind: 'boleto', digitable_line: b.line, amount: b.amount, due_date: b.due_date } : null
}
export function ChargeSummary({ c }: { c: Pick<ParsedCharge, 'kind' | 'digitable_line' | 'pix_payload' | 'beneficiary_name' | 'amount' | 'due_date'> }) {
  return (
    <div className="text-sm">
      <p className="font-medium">{c.kind === 'boleto' ? 'Boleto' : 'Pix'}{c.amount ? ` de ${formatBRL(c.amount)}` : ' sem valor definido'}{c.due_date && `, vence ${formatDate(c.due_date)}`}</p>
      {c.beneficiary_name && <p>Para {c.beneficiary_name}</p>}
      <p className="break-all text-xs text-muted">{c.digitable_line ? formatLine(c.digitable_line) : c.pix_payload}</p>
    </div>
  )
}
/** Campo que lê código colado ou arquivo (PDF/foto do boleto ou do QR Code). */
export function ChargeInput({ onFound }: { onFound: (c: ParsedCharge, file?: File) => void }) {
  const [code, setCode] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const paste = (v: string) => { setCode(v); setMsg(''); const c = recognizeCode(v); if (c) { onFound(c); setCode('') } else if (v.replace(/\D/g, '').length >= 47 || /^000201/.test(v.trim())) setMsg('O código não confere. Verifique se copiou todos os números.') }
  const file = async (f?: File) => {
    if (!f) return
    setBusy(true); setMsg('Lendo o arquivo…')
    const r = await readInvoiceFile(f, setMsg)
    const found = r.result?.kind === 'nota' ? r.result.charges : []
    setBusy(false)
    if (found.length) { setMsg(''); found.forEach((c) => onFound(c, f)) } else setMsg(r.error ?? 'Não encontrei boleto nem Pix neste arquivo. Cole o código abaixo.')
  }
  return (
    <div className="space-y-2">
      <FieldWrap label="Cole a linha digitável ou o Pix copia e cola" htmlFor="chg-code"><Textarea id="chg-code" rows={2} value={code} onChange={(e) => paste(e.target.value)} /></FieldWrap>
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-brand-800 focus-within:underline hover:underline"><Upload className="h-4 w-4" />{busy ? 'Lendo…' : 'Ou envie o PDF ou a foto'}<input type="file" className="sr-only" disabled={busy} accept={READABLE.replace('.xml,', '').replace(',.zip', '')} onChange={(e) => { void file(e.target.files?.[0]); e.target.value = '' }} /></label>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </div>
  )
}

/** Informar boleto ou Pix de uma conta a pagar ou nota já cadastrada. */
export function ChargeDialog({ transactionId, invoiceId, amount, onClose }: { transactionId?: string; invoiceId?: string; amount?: number; onClose: () => void }) {
  const { orgId } = useCurrentOrg()
  const [c, setC] = useState<ParsedCharge | null>(null), [file, setFile] = useState<File | undefined>(), [due, setDue] = useState(''), [name, setName] = useState('')
  const save = useAppMutation(async () => {
    const document_id = file ? await uploadDocument(orgId, file, { doc_type: 'comprovante', name: `Cobrança: ${file.name}`.slice(0, 200) }) : null
    try { return await unwrap(supabase.rpc('charge_save', { p: { ...c, beneficiary_name: c?.beneficiary_name ?? (name.trim() || null), due_date: c?.due_date ?? (due || null), amount: c?.amount ?? amount ?? null, organization_id: orgId, transaction_id: transactionId ?? null, invoice_id: invoiceId ?? null, document_id } as never })) } catch (e) { if (document_id) await discardDocument(document_id); throw e }
  }, { invalidate: [['charges'], ['invoice'], ['payment-review'], ['transactions'], ['documents']], success: 'Cobrança salva', onSuccess: onClose })
  const diff = c?.amount && amount ? Math.abs(c.amount - amount) > 0.01 : false
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="md" title="Informar boleto ou Pix" footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button disabled={!c} loading={save.isPending} onClick={() => save.mutate(undefined)}>Salvar cobrança</Button></>}>
      {!c ? <ChargeInput onFound={(x, f) => { setC(x); setFile(f) }} /> : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-line p-3"><ChargeSummary c={c} /><Button size="sm" variant="ghost" onClick={() => { setC(null); setFile(undefined) }}>Trocar</Button></div>
          {diff && <p role="alert" className="text-sm text-amber-800">O valor da cobrança ({formatBRL(c.amount)}) é diferente da conta ({formatBRL(amount)}). Confira antes de pagar.</p>}
          {!c.beneficiary_name && <FieldWrap label="Quem recebe" htmlFor="chg-n"><Input id="chg-n" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></FieldWrap>}
          {!c.due_date && <FieldWrap label="Vencimento" htmlFor="chg-d"><Input id="chg-d" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></FieldWrap>}
        </div>)}
    </Dialog>
  )
}
