import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Truck } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Badge, Button } from '@/components/ui/primitives'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { EmptyState } from '@/components/feedback/states'
import { ResourceFormDialog, type FieldDef } from '@/components/forms/ResourceForm'
import { toOptions, useLookups } from '@/hooks/useLookups'
import { formatBRL, formatDate, formatNumber, toISODate } from '@/lib/format'
import type { Tables } from '@/types/database'
import { HARVEST_UNITS } from './config'

type Contract = Tables<'sales_contracts_v'> & { id: string }
const KINDS = [{ value: 'preco_fixo', label: 'Preço fechado' }, { value: 'a_fixar', label: 'Preço a fixar' }, { value: 'barter', label: 'Troca por insumo (barter)' }, { value: 'a_vista', label: 'À vista' }]
const SIT: Record<string, { label: string; tone: 'green' | 'yellow' | 'red' | 'blue' | 'neutral' }> = { aberto: { label: 'Aberto', tone: 'blue' }, em_entrega: { label: 'Entregando', tone: 'yellow' }, atrasado: { label: 'Entrega atrasada', tone: 'red' }, concluido: { label: 'Concluído', tone: 'green' }, cancelado: { label: 'Cancelado', tone: 'neutral' } }
const KEYS = [['contracts'], ['inventory'], ['lk-items'], ['transactions'], ['accounts'], ['season-results'], ['dashboard'], ['ai-finance'], ['lk-contacts']]

/** Contratos de venda da produção. Cada entrega baixa o silo e cria a conta a receber. */
export function ContractsView() {
  const { orgId, farmId, farms, can } = useCurrentOrg()
  const lk = useLookups()
  const [edit, setEdit] = useState<Partial<Contract> | null>(null), [open, setOpen] = useState<Contract | null>(null), [deliver, setDeliver] = useState<{ c: Contract; key: string } | null>(null)
  const { confirm, node } = useConfirm()
  const q = useQuery({ queryKey: ['contracts', orgId, farmId], queryFn: () => { let b = supabase.from('sales_contracts_v').select('*').eq('organization_id', orgId).is('archived_at', null).order('signed_at', { ascending: false }).limit(500); if (farmId) b = b.eq('farm_id', farmId); return unwrap(b) as unknown as Promise<Contract[]> } })
  const dels = useQuery({ queryKey: ['contracts', 'deliveries', open?.id], enabled: !!open, queryFn: () => unwrap(supabase.from('sales_deliveries').select('*').eq('contract_id', open!.id).order('delivered_at', { ascending: false })) })
  const save = useAppMutation(async (v: Record<string, unknown>) => (edit?.id ? unwrap(supabase.from('sales_contracts').update(v as never).eq('id', edit.id).select('id').single()) : unwrap(supabase.from('sales_contracts').insert({ ...v, organization_id: orgId } as never).select('id').single())), { invalidate: KEYS })
  const cancel = useAppMutation(async (id: string) => unwrap(supabase.from('sales_contracts').update({ status: 'cancelado' }).eq('id', id).select('id').single()), { invalidate: KEYS, success: 'Contrato cancelado', onSuccess: () => setOpen(null) })
  const give = useAppMutation(async (v: Record<string, unknown>) => unwrap(supabase.rpc('contract_deliver', { p: { ...v, contract_id: deliver!.c.id, request_key: deliver!.key } as never })), { invalidate: KEYS, success: 'Entrega registrada', onSuccess: () => setOpen(null) })
  const locked = !!edit?.id && Number(edit.delivered) > 0
  const fields: FieldDef[] = [
    { name: 'contact_id', label: 'Comprador', type: 'select', required: true, options: toOptions(lk.contacts.data, (c) => c.name), span: 2, hint: 'Cadastre em Financeiro, Cadastros' }, { name: 'number', label: 'Número do contrato', type: 'text', maxLength: 60, span: 1 },
    { name: 'kind', label: 'Tipo', type: 'select', required: true, options: KINDS, span: 1 }, { name: 'crop_id', label: 'Produto', type: 'select', required: true, disabled: locked, options: toOptions(lk.crops.data, (c) => c.name), span: 1 }, { name: 'farm_id', label: 'Fazenda', type: 'select', disabled: locked, options: farms.map((f) => ({ value: f.id, label: f.name })), span: 1 },
    { name: 'quantity', label: 'Quantidade', type: 'number', required: true, min: 0.001, span: 1 }, { name: 'unit', label: 'Unidade', type: 'select', required: true, disabled: locked, options: HARVEST_UNITS, span: 1 }, { name: 'price', label: 'Preço por unidade', type: 'money', min: 0, span: 1, hint: 'Pode ficar vazio se for a fixar' },
    { name: 'season_id', label: 'Safra', type: 'select', options: toOptions((lk.seasons.data ?? []).filter((s) => !farmId || s.farm_id === farmId), (s) => s.name), span: 1 }, { name: 'field_id', label: 'Talhão', type: 'select', options: toOptions((lk.fields.data ?? []).filter((f) => !farmId || f.farm_id === farmId), (f) => f.name), span: 1 }, { name: 'signed_at', label: 'Data do contrato', type: 'date', required: true, span: 1 },
    { name: 'delivery_until', label: 'Entregar até', type: 'date', span: 1 }, { name: 'payment_due', label: 'Pagamento em', type: 'date', span: 1 }, { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 2000, span: 3 },
  ]
  const u = (v: unknown, c: Contract) => `${formatNumber(Number(v), 1)} ${c.unit}`
  const cols: Column<Contract>[] = [
    { key: 'c', header: 'Comprador', primary: true, sortable: true, value: (r) => r.contact_name, cell: (r) => <span className="font-medium">{r.contact_name}{r.number && <span className="font-normal text-muted"> nº {r.number}</span>}</span> }, { key: 'p', header: 'Produto', value: (r) => r.crop_name, cell: (r) => r.crop_name },
    { key: 'q', header: 'Contratado', align: 'right', value: (r) => Number(r.quantity), cell: (r) => u(r.quantity, r) }, { key: 'd', header: 'Falta entregar', align: 'right', value: (r) => Number(r.remaining), cell: (r) => u(r.remaining, r) },
    { key: 'pr', header: 'Preço', align: 'right', value: (r) => Number(r.price ?? 0), cell: (r) => (r.price ? `${formatBRL(r.price)}/${r.unit}` : 'A fixar') }, { key: 't', header: 'Valor', align: 'right', sortable: true, value: (r) => Number(r.total_value ?? 0), cell: (r) => (r.total_value ? formatBRL(r.total_value) : '') },
    { key: 'e', header: 'Entregar até', sortable: true, value: (r) => r.delivery_until, cell: (r) => formatDate(r.delivery_until) }, { key: 's', header: 'Situação', value: (r) => SIT[r.situation ?? '']?.label, cell: (r) => <Badge tone={SIT[r.situation ?? '']?.tone ?? 'neutral'}>{SIT[r.situation ?? '']?.label}</Badge> },
  ]
  return (
    <>
      <DataTable rows={q.data} columns={cols} loading={q.isLoading} error={q.error} onRowClick={setOpen} exportName="Contratos de venda" toolbar={can('finance', 'create') ? <Button size="sm" onClick={() => setEdit({})}><Plus className="h-4 w-4" />Novo contrato</Button> : undefined}
        empty={<EmptyState title="Nenhum contrato de venda" description="Registre a venda da produção. Cada entrega dá baixa no silo e entra em Contas a receber." />} />
      <ResourceFormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? 'Editar contrato' : 'Novo contrato de venda'} fields={fields} initial={edit} defaults={{ kind: 'preco_fixo', unit: 'sc', signed_at: toISODate(), farm_id: farmId ?? (farms.length === 1 ? farms[0].id : undefined) }} onSubmit={(v) => save.mutateAsync(v)} refine={(v) => (v.kind !== 'a_fixar' && !v.price ? 'Informe o preço ou escolha "Preço a fixar"' : null)} />
      {open && !deliver && !edit && <Dialog open onOpenChange={(o) => !o && setOpen(null)} size="md" title={`${open.contact_name}${open.number ? ` nº ${open.number}` : ''}`} footer={<>{can('finance', 'edit') && open.status === 'aberto' && <><Button variant="ghost" onClick={async () => { if (await confirm('Cancelar contrato?', 'As entregas já registradas continuam no histórico e no Financeiro.', 'Cancelar contrato')) cancel.mutate(open.id) }}>Cancelar contrato</Button><Button variant="outline" onClick={() => setEdit(open)}>Editar</Button></>}{can('finance', 'create') && open.status === 'aberto' && <Button onClick={() => setDeliver({ c: open, key: crypto.randomUUID() })}><Truck className="h-4 w-4" />Registrar entrega</Button>}</>}>
        <div className="space-y-4 text-sm"><p>{open.crop_name}, {u(open.quantity, open)}, {KINDS.find((k) => k.value === open.kind)?.label.toLowerCase()}{open.price ? ` a ${formatBRL(open.price)}` : ''}. {open.delivery_until && `Entrega até ${formatDate(open.delivery_until)}.`}</p>
          <div><div className="flex justify-between"><span>Entregue {u(open.delivered, open)}</span><span className="text-muted">falta {u(open.remaining, open)}</span></div><div className="mt-1 h-2 rounded-full bg-black/[0.06]"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${Math.min(100, (Number(open.delivered) / Number(open.quantity)) * 100)}%` }} /></div></div>
          <ul className="divide-y divide-line">{dels.data?.map((d) => <li key={d.id} className="flex justify-between gap-3 py-2"><span>{formatDate(d.delivered_at)}{d.ticket && <span className="text-muted"> romaneio {d.ticket}</span>}{d.plate && <span className="text-muted"> {d.plate}</span>}</span><span className="tabular">{u(d.quantity, open)}{d.amount ? `, ${formatBRL(d.amount)}` : ''}</span></li>)}{dels.data && !dels.data.length && <li className="py-2 text-muted">Nenhuma entrega ainda.</li>}</ul>{open.notes && <p className="whitespace-pre-wrap text-muted">{open.notes}</p>}</div>
      </Dialog>}
      <ResourceFormDialog open={!!deliver} onOpenChange={(o) => !o && setDeliver(null)} title="Registrar entrega" size="md" defaults={{ quantity: deliver ? Math.max(0, Number(deliver.c.remaining)) : undefined, delivered_at: toISODate(), price: deliver?.c.price, from_stock: true, payment_due: deliver?.c.payment_due }} onSubmit={(v) => give.mutateAsync(v)} fields={[
        { name: 'quantity', label: `Quantidade (${deliver?.c.unit ?? ''})`, type: 'number', required: true, min: 0.001, span: 1 }, { name: 'delivered_at', label: 'Data', type: 'date', required: true, span: 1 }, { name: 'price', label: 'Preço', type: 'money', min: 0, span: 1 },
        { name: 'ticket', label: 'Romaneio', type: 'text', maxLength: 60, span: 1 }, { name: 'plate', label: 'Placa', type: 'text', maxLength: 12, span: 1 }, { name: 'payment_due', label: 'Receber em', type: 'date', span: 1 },
        { name: 'from_stock', label: 'Dar baixa no estoque', type: 'checkbox', span: 3 }, { name: 'location_id', label: 'Saiu de', type: 'select', options: toOptions(lk.locations.data, (l) => l.name), emptyOption: 'Automático', span: 3, showIf: (v) => !!v.from_stock }, { name: 'notes', label: 'Observações', type: 'text', maxLength: 500, span: 3 }]} />
      {node}
    </>
  )
}
