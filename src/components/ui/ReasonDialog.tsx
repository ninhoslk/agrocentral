import { useState } from 'react'
import { Dialog } from './overlay'
import { Button, FieldWrap, Textarea } from './primitives'

/** Pede um motivo antes de recusar, cancelar, ignorar etc. */
export function ReasonDialog({ title, description, label = 'Motivo', confirmLabel, tone = 'danger', initial = '', loading, onConfirm, onClose }: {
  title: string; description?: string; label?: string; confirmLabel: string; tone?: 'danger' | 'primary'; initial?: string; loading?: boolean; onConfirm: (reason: string) => void; onClose: () => void
}) {
  const [v, setV] = useState(initial)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="sm" title={title} footer={<><Button variant="outline" onClick={onClose}>Voltar</Button><Button variant={tone} disabled={v.trim().length < 3} loading={loading} onClick={() => onConfirm(v.trim())}>{confirmLabel}</Button></>}>
      <div className="space-y-3">{description && <p className="text-sm">{description}</p>}<FieldWrap label={label} htmlFor="reason" required><Textarea id="reason" rows={2} maxLength={500} value={v} onChange={(e) => setV(e.target.value)} /></FieldWrap></div>
    </Dialog>
  )
}
