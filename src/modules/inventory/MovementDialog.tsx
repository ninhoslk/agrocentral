import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { ResourceFormDialog, type FieldDef } from '@/components/forms/ResourceForm'
import { toOptions, useLookups } from '@/hooks/useLookups'
import { formatNumber } from '@/lib/format'
import { ACTIONS, buildMovement, type Action, type Item } from './config'

export const STOCK_KEYS = [['inventory'], ['lk-items'], ['dashboard'], ['season-results'], ['ai-finance']]
export function MovementDialog({ items, itemId, action = 'entrada', onClose }: { items: Item[]; itemId?: string; action?: Action; onClose: () => void }) {
  const { orgId } = useCurrentOrg()
  const lk = useLookups(), depots = toOptions(lk.locations.data, (l) => l.name)
  const bal = useQuery({ queryKey: ['inventory', 'balances', itemId], enabled: !!itemId, queryFn: () => unwrap(supabase.from('stock_balances').select('location_id, quantity').eq('item_id', itemId!).gt('quantity', 0)) })
  const from = depots.map((d) => { const b = bal.data?.find((x) => x.location_id === d.value); return b ? { ...d, label: `${d.label} (${formatNumber(b.quantity)})` } : d })
  const save = useAppMutation(async (v: Record<string, unknown>) => {
    const r = buildMovement(v, items.find((i) => i.id === v.item_id))
    if ('error' in r) throw new Error(r.error)
    return unwrap(supabase.from('stock_movements').insert({ ...r.row, organization_id: orgId } as never))
  }, { invalidate: STOCK_KEYS, success: 'Estoque atualizado' })
  const is = (...a: Action[]) => (v: Record<string, unknown>) => a.includes(v.action as Action), out = is('uso', 'perda', 'vencimento', 'devolucao', 'outro', 'transferencia', 'contagem')
  const fields: FieldDef[] = [
    { name: 'item_id', label: 'Produto', type: 'select', required: true, options: items.map((i) => ({ value: i.id, label: `${i.name} (saldo ${formatNumber(i.current_quantity)} ${i.unit})` })), span: 3 },
    { name: 'action', label: 'O que aconteceu', type: 'select', required: true, options: Object.entries(ACTIONS).map(([value, a]) => ({ value, label: a.label })), span: 2 },
    { name: 'quantity', label: 'Quantidade', type: 'number', required: true, min: 0, span: 1, hint: 'Na contagem, informe o total encontrado' },
    { name: 'unit_cost', label: 'Custo por unidade', type: 'money', min: 0, span: 1, showIf: is('entrada') },
    { name: 'location_from_id', label: 'Depósito', type: 'select', options: from, span: 1, emptyOption: 'Automático', showIf: out },
    { name: 'location_to_id', label: 'Depósito de destino', type: 'select', options: depots, span: 1, showIf: is('entrada', 'transferencia') },
    { name: 'lot_code', label: 'Lote', type: 'text', maxLength: 60, span: 1, showIf: is('entrada') },
    { name: 'lot_expires_at', label: 'Validade', type: 'date', span: 1, showIf: (v) => v.action === 'entrada' && !!v.lot_code },
    { name: 'contact_id', label: 'Fornecedor', type: 'select', options: toOptions(lk.contacts.data, (c) => c.name), span: 2, showIf: is('entrada', 'devolucao') },
    { name: 'season_id', label: 'Safra', type: 'select', options: toOptions(lk.seasons.data, (s) => s.name), span: 1, showIf: is('uso') },
    { name: 'field_id', label: 'Talhão', type: 'select', options: toOptions(lk.fields.data, (f) => f.name), span: 1, showIf: is('uso') },
    { name: 'occurred_at', label: 'Quando', type: 'datetime', required: true, span: 2 },
    { name: 'document_number', label: 'Nota ou documento', type: 'text', maxLength: 60, span: 1, showIf: is('entrada', 'devolucao') },
    { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 1000, span: 3 },
  ]
  return <ResourceFormDialog open onOpenChange={(o) => !o && onClose()} title="Movimentar estoque" fields={fields} defaults={{ item_id: itemId, action, occurred_at: new Date().toISOString() }} onSubmit={(v) => save.mutateAsync(v)}
    refine={(v) => { const r = buildMovement(v, items.find((i) => i.id === v.item_id)); return 'error' in r ? r.error : null }} />
}
