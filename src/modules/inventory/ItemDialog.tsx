import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Badge, Button } from '@/components/ui/primitives'
import { formatBRL, formatDate, formatDateTime, formatNumber, toISODate } from '@/lib/format'
import { cn } from '@/lib/cn'
import { KIND, REASON, type Action, type Item } from './config'
import { STOCK_KEYS } from './MovementDialog'

/** Ficha do produto: saldo livre, reservas, depósitos, lotes e últimos movimentos. */
export function ItemDialog({ item, onClose, onEdit, onMove, onReserve, onHistory }: { item: Item; onClose: () => void; onEdit: () => void; onMove: (a: Action) => void; onReserve: () => void; onHistory: () => void }) {
  const { can } = useCurrentOrg()
  const q = useQuery({ queryKey: ['inventory', 'item', item.id], queryFn: async () => {
    const [balances, lots, reservations, movs] = await Promise.all([
      unwrap(supabase.from('stock_balances').select('quantity, inventory_locations(name)').eq('item_id', item.id).gt('quantity', 0).order('quantity', { ascending: false })),
      unwrap(supabase.from('stock_lots').select('id, lot_code, expires_at, quantity').eq('item_id', item.id).gt('quantity', 0).order('expires_at', { nullsFirst: false }).limit(50)),
      unwrap(supabase.from('stock_reservations').select('id, quantity, consumed, seasons(name), fields(name)').eq('item_id', item.id).eq('status', 'ativa')),
      unwrap(supabase.from('stock_movements').select('id, kind, reason, quantity, occurred_at, notes, seasons(name), fields(name)').eq('item_id', item.id).order('occurred_at', { ascending: false }).limit(8)),
    ])
    return { balances, lots, reservations, movs }
  } })
  const release = useAppMutation(async (id: string) => unwrap(supabase.from('stock_reservations').update({ status: 'cancelada' }).eq('id', id).select('id').single()), { invalidate: STOCK_KEYS, success: 'Reserva cancelada' })
  const n = (v: unknown) => `${formatNumber(Number(v), 3)} ${item.unit}`, d = q.data, today = toISODate()
  const inDepots = (d?.balances ?? []).reduce((s, b) => s + Number(b.quantity), 0), loose = Number(item.current_quantity) - inDepots
  const H = ({ children }: { children: string }) => <h3 className="mb-1 text-sm font-semibold">{children}</h3>
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="lg" title={item.name} footer={<>{can('inventory', 'edit') && <Button variant="outline" onClick={onEdit}>Editar</Button>}{can('inventory', 'create') && <><Button variant="outline" onClick={onReserve}>Reservar</Button><Button onClick={() => onMove(item.is_divergent ? 'contagem' : 'uso')}>Movimentar</Button></>}</>}>
      <div className="space-y-5 text-sm">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[['Saldo', n(item.current_quantity)], ['Reservado', n(item.reserved)], ['Livre', n(item.available)], ['Valor', formatBRL(item.stock_value)]].map(([l, v]) => <div key={l}><dt className="text-xs text-muted">{l}</dt><dd className="text-base font-semibold tabular">{v}</dd></div>)}</dl>
        {item.is_divergent && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">O saldo não bate com reservas, lotes ou depósitos. Conte o produto e registre em Movimentar, Contagem do estoque.</p>}
        {item.is_low && <p className="text-danger">Abaixo do mínimo de {n(item.min_quantity)}.</p>}
        <section><H>Onde está</H><ul className="divide-y divide-line">{d?.balances.map((b, i) => <li key={i} className="flex justify-between py-1.5"><span>{b.inventory_locations?.name}</span><span className="tabular">{n(b.quantity)}</span></li>)}{loose > 0.0005 && <li className="flex justify-between py-1.5 text-muted"><span>Sem depósito informado</span><span className="tabular">{n(loose)}</span></li>}{d && !d.balances.length && loose <= 0 && <li className="py-1.5 text-muted">Sem saldo.</li>}</ul></section>
        {!!d?.reservations.length && <section><H>Reservado para</H><ul className="divide-y divide-line">{d.reservations.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-1"><span>{[r.seasons?.name, r.fields?.name].filter(Boolean).join(', ')}</span><span className="flex items-center gap-1 tabular">{n(Number(r.quantity) - Number(r.consumed))}{can('inventory', 'edit') && <Button size="icon" variant="ghost" aria-label="Cancelar reserva" loading={release.isPending} onClick={() => release.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button>}</span></li>)}</ul></section>}
        {!!d?.lots.length && <section><H>Lotes</H><ul className="divide-y divide-line">{d.lots.map((l) => <li key={l.id} className="flex justify-between py-1.5"><span>{l.lot_code}{l.expires_at && <span className={cn('ml-2 text-xs', l.expires_at < today ? 'font-medium text-danger' : 'text-muted')}>{l.expires_at < today ? 'venceu' : 'vence'} {formatDate(l.expires_at)}</span>}</span><span className="tabular">{n(l.quantity)}</span></li>)}</ul></section>}
        <section><H>Últimos movimentos</H><ul className="divide-y divide-line">{d?.movs.map((m) => <li key={m.id} className="flex items-start justify-between gap-3 py-1.5"><span className="min-w-0"><Badge tone={KIND[m.kind as keyof typeof KIND].tone}>{REASON[m.reason ?? ''] ?? KIND[m.kind as keyof typeof KIND].label}</Badge><span className="ml-2 text-xs text-muted">{formatDateTime(m.occurred_at)}{[m.seasons?.name, m.fields?.name].filter(Boolean).map((x) => `, ${x}`).join('')}</span></span><span className="shrink-0 tabular">{m.kind === 'saida' ? '-' : ''}{n(m.quantity)}</span></li>)}{d && !d.movs.length && <li className="py-1.5 text-muted">Nenhum movimento.</li>}</ul>
          {!!d?.movs.length && <button type="button" className="mt-2 font-medium text-brand-800 underline" onClick={onHistory}>Ver todos</button>}</section>
      </div>
    </Dialog>
  )
}
