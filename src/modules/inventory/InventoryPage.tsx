import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine, Boxes, Plus } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { fetchAll, unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader, StatCard } from '@/components/ui/layout'
import { Badge, Button, Select, Tabs } from '@/components/ui/primitives'
import { DataTable, type Column } from '@/components/tables/DataTable'
import { DemoBadge, EmptyState } from '@/components/feedback/states'
import { ResourceFormDialog, type FieldDef } from '@/components/forms/ResourceForm'
import { useLookups, toOptions } from '@/hooks/useLookups'
import { formatBRL, formatDate, formatDateTime, formatNumber, toISODate } from '@/lib/format'
import { ContactsTable } from '@/modules/finance/ContactsTable'
import type { Tables } from '@/types/database'
import { ATTENTION, ITEM_CATEGORIES, KIND, REASON, UNITS, type Action, type Attention, type Item } from './config'
import { ItemDialog } from './ItemDialog'
import { MovementDialog, STOCK_KEYS } from './MovementDialog'

type Mov = Tables<'stock_movements'> & { inventory_items: { name: string; unit: string } | null; fields: { name: string } | null; seasons: { name: string } | null; activities: { title: string | null } | null }
type Lot = Tables<'stock_lots'> & { inventory_items: { name: string; unit: string } | null }
const TABS = ['itens', 'movimentos', 'depositos', 'reservas', 'lotes', 'fornecedores'] as const
type Tab = (typeof TABS)[number]
const none = <span className="text-muted">não informado</span>

export function InventoryPage() {
  const { orgId, farmId, farms, can } = useCurrentOrg()
  const lk = useLookups()
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.includes(params.get('aba') as Tab) ? (params.get('aba') as Tab) : 'itens', openId = params.get('item'), only = params.get('produto')
  const set = (v: Record<string, string | null>) => { const p = new URLSearchParams(params); Object.entries(v).forEach(([k, x]) => (x ? p.set(k, x) : p.delete(k))); setParams(p, { replace: true }) }
  const [edit, setEdit] = useState<Partial<Item> | null>(null), [mov, setMov] = useState<{ id?: string; action?: Action } | null>(null), [reserve, setReserve] = useState<{ id?: string } | null>(null), [loc, setLoc] = useState<{ id?: string; name?: string; farm_id?: string | null } | null>(null)
  const [cat, setCat] = useState(''), [att, setAtt] = useState<Attention | ''>('')

  const items = useQuery({ queryKey: ['inventory', 'items', orgId, farmId], queryFn: () => fetchAll<Item>((a, b) => { let q = supabase.from('inventory_items_v').select('*').eq('organization_id', orgId).is('archived_at', null).order('name').order('id').range(a, b); if (farmId) q = q.or(`farm_id.eq.${farmId},farm_id.is.null`); return q }) })
  const [limit, setLimit] = useState(200)
  const movs = useQuery({ queryKey: ['inventory', 'movs', orgId, farmId, only, limit], enabled: tab === 'movimentos', queryFn: () => { let q = supabase.from('stock_movements').select('*, inventory_items(name, unit), fields(name), seasons(name), activities(title)').eq('organization_id', orgId).order('occurred_at', { ascending: false }).limit(limit); if (only) q = q.eq('item_id', only); if (farmId) q = q.or(`farm_id.eq.${farmId},farm_id.is.null`); return unwrap(q) as unknown as Promise<Mov[]> } })
  const lots = useQuery({ queryKey: ['inventory', 'lots', orgId, farmId], enabled: tab === 'lotes', queryFn: () => { let q = supabase.from('stock_lots').select('*, inventory_items(name, unit)').eq('organization_id', orgId).gt('quantity', 0).order('expires_at', { ascending: true, nullsFirst: false }).limit(1000); if (farmId) q = q.or(`farm_id.eq.${farmId},farm_id.is.null`); return unwrap(q) as unknown as Promise<Lot[]> } })
  const balances = useQuery({ queryKey: ['inventory', 'balances-all', orgId], enabled: tab === 'depositos', queryFn: () => fetchAll<{ item_id: string; location_id: string; quantity: number }>((a, b) => supabase.from('stock_balances').select('item_id, location_id, quantity').eq('organization_id', orgId).gt('quantity', 0).order('item_id').order('location_id').range(a, b)) })
  const reservations = useQuery({ queryKey: ['inventory', 'reservations', orgId, farmId], enabled: tab === 'reservas', queryFn: () => { let q = supabase.from('stock_reservations').select('*, seasons(name), fields(name), inventory_items(name, unit)').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(500); if (farmId) q = q.eq('farm_id', farmId); return unwrap(q) } })

  const data = useMemo(() => items.data ?? [], [items.data]), byId = useMemo(() => new Map(data.map((i) => [i.id, i])), [data])
  const rows = data.filter((i) => (!cat || i.category === cat) && (!att || ATTENTION[att].test(i))), open = openId ? byId.get(openId) : undefined
  const count = (a: Attention) => data.filter(ATTENTION[a].test).length
  const inval = [...STOCK_KEYS, ['lk-locations']]
  const saveItem = useAppMutation(async (v: Record<string, unknown>) => {
    const { initial_quantity, initial_cost, ...rest } = v as Record<string, unknown> & { initial_quantity?: number; initial_cost?: number }
    if (edit?.id) return unwrap(supabase.from('inventory_items').update(rest as never).eq('id', edit.id))
    const created = await unwrap(supabase.from('inventory_items').insert({ ...rest, organization_id: orgId } as never).select('id, farm_id').single())
    if (initial_quantity && initial_quantity > 0) await unwrap(supabase.from('stock_movements').insert({ organization_id: orgId, item_id: created.id, farm_id: created.farm_id, kind: 'entrada', reason: 'inventario', quantity: initial_quantity, unit_cost: initial_cost ?? 0, notes: 'Saldo inicial' }))
    return created
  }, { invalidate: inval })
  const archive = useAppMutation(async (id: string) => unwrap(supabase.from('inventory_items').update({ archived_at: new Date().toISOString() }).eq('id', id)), { invalidate: inval, success: 'Produto arquivado', onSuccess: () => { setEdit(null); set({ item: null }) } })
  const saveLoc = useAppMutation(async (v: Record<string, unknown>) => (loc?.id ? unwrap(supabase.from('inventory_locations').update(v as never).eq('id', loc.id)) : unwrap(supabase.from('inventory_locations').insert({ ...v, organization_id: orgId } as never))), { invalidate: inval })
  const saveRes = useAppMutation(async (v: Record<string, unknown>) => unwrap(supabase.from('stock_reservations').insert({ ...v, organization_id: orgId, farm_id: lk.seasons.data?.find((s) => s.id === v.season_id)?.farm_id } as never)), { invalidate: inval, success: 'Reserva feita' })

  const itemFields: FieldDef[] = [
    { name: 'name', label: 'Nome do produto', type: 'text', required: true, maxLength: 160, span: 3 },
    { name: 'category', label: 'Categoria', type: 'select', required: true, options: ITEM_CATEGORIES, span: 1 },
    { name: 'unit', label: 'Unidade', type: 'select', required: true, options: UNITS, span: 1, disabled: !!edit?.id, hint: edit?.id ? 'Não muda depois de criado' : undefined },
    { name: 'min_quantity', label: 'Avisar quando tiver menos de', type: 'number', min: 0, span: 1 },
    { name: 'farm_id', label: 'Fazenda', type: 'select', options: farms.map((f) => ({ value: f.id, label: f.name })), emptyOption: 'Todas', span: 1 },
    { name: 'location_id', label: 'Depósito principal', type: 'select', options: toOptions(lk.locations.data, (l) => l.name), span: 1 },
    { name: 'supplier_id', label: 'Fornecedor', type: 'select', options: toOptions(lk.contacts.data, (c) => c.name), span: 1 },
    { name: 'crop_id', label: 'Cultura', type: 'select', options: toOptions(lk.crops.data, (c) => c.name), span: 1, showIf: (v) => ['produto_colhido', 'semente'].includes(v.category) },
    { name: 'active_ingredient', label: 'Ingrediente ativo', type: 'text', maxLength: 160, span: 2, showIf: (v) => v.category === 'defensivo' },
    { name: 'registration_number', label: 'Registro MAPA', type: 'text', maxLength: 60, span: 1, showIf: (v) => ['defensivo', 'fertilizante', 'semente'].includes(v.category) },
    ...(edit?.id ? [] : [{ name: 'initial_quantity', label: 'Quantidade que já tem', type: 'number' as const, min: 0, span: 1 as const }, { name: 'initial_cost', label: 'Custo por unidade', type: 'money' as const, min: 0, span: 1 as const }]),
    { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 1000, span: 3 },
  ]
  const warnings = (r: Item) => <span className="flex flex-wrap gap-1">{r.is_low && <Badge tone="red">Baixo</Badge>}{Number(r.expired_quantity) > 0 ? <Badge tone="red">Vencido</Badge> : Number(r.expiring_quantity) > 0 && <Badge tone="yellow">Vence {formatDate(r.next_expiry)}</Badge>}{r.is_idle && <Badge tone="neutral">Parado</Badge>}{r.is_divergent && <Badge tone="yellow">Saldo não bate</Badge>}</span>
  const itemCols: Column<Item>[] = [
    { key: 'name', header: 'Produto', primary: true, sortable: true, value: (r) => r.name, cell: (r) => <span className="flex items-center gap-2 font-medium">{r.name}<DemoBadge show={!!r.is_demo} /></span> },
    { key: 'cat', header: 'Categoria', sortable: true, value: (r) => ITEM_CATEGORIES.find((c) => c.value === r.category)?.label, cell: (r) => ITEM_CATEGORIES.find((c) => c.value === r.category)?.label },
    { key: 'qty', header: 'Saldo', align: 'right', sortable: true, value: (r) => Number(r.current_quantity), cell: (r) => <span className={r.is_low ? 'font-semibold text-danger' : ''}>{formatNumber(r.current_quantity, 3)} {r.unit}</span> },
    { key: 'free', header: 'Livre', align: 'right', sortable: true, value: (r) => Number(r.available), cell: (r) => `${formatNumber(r.available, 3)} ${r.unit}` },
    { key: 'avg', header: 'Custo médio', align: 'right', value: (r) => Number(r.average_cost), cell: (r) => `${formatBRL(r.average_cost)}/${r.unit}` },
    { key: 'value', header: 'Valor', align: 'right', sortable: true, value: (r) => Number(r.stock_value), cell: (r) => formatBRL(r.stock_value) },
    { key: 'loc', header: 'Depósito', hidden: true, value: (r) => lk.locations.data?.find((l) => l.id === r.location_id)?.name, cell: (r) => lk.locations.data?.find((l) => l.id === r.location_id)?.name ?? none },
    { key: 'warn', header: 'Avisos', value: (r) => (Object.keys(ATTENTION) as Attention[]).filter((a) => ATTENTION[a].test(r)).map((a) => ATTENTION[a].label).join(', '), cell: (r) => warnings(r) },
  ]
  const movCols: Column<Mov>[] = [
    { key: 'date', header: 'Data', sortable: true, value: (r) => r.occurred_at, cell: (r) => formatDateTime(r.occurred_at) },
    { key: 'item', header: 'Produto', primary: true, value: (r) => r.inventory_items?.name, cell: (r) => <span className="font-medium">{r.inventory_items?.name}</span> },
    { key: 'kind', header: 'Movimento', value: (r) => REASON[r.reason ?? ''] ?? KIND[r.kind as keyof typeof KIND].label, cell: (r) => <Badge tone={KIND[r.kind as keyof typeof KIND].tone}>{REASON[r.reason ?? ''] ?? KIND[r.kind as keyof typeof KIND].label}</Badge> },
    { key: 'qty', header: 'Quantidade', align: 'right', value: (r) => (r.kind === 'saida' ? -1 : 1) * Number(r.quantity), cell: (r) => `${r.kind === 'saida' ? '-' : ''}${formatNumber(r.quantity, 3)} ${r.inventory_items?.unit}` },
    { key: 'bal', header: 'Saldo depois', align: 'right', value: (r) => Number(r.balance_after), cell: (r) => formatNumber(r.balance_after, 3) },
    { key: 'cost', header: 'Valor', align: 'right', value: (r) => Number(r.total_cost), cell: (r) => formatBRL(r.total_cost) },
    { key: 'link', header: 'Usado em', value: (r) => [r.seasons?.name, r.fields?.name, r.activities?.title].filter(Boolean).join(', '), cell: (r) => [r.seasons?.name, r.fields?.name, r.activities?.title].filter(Boolean).join(', ') || r.notes || '' },
    { key: 'lot', header: 'Lote', hidden: true, value: (r) => r.lot_code, cell: (r) => r.lot_code ?? '' },
  ]
  const lotCols: Column<Lot>[] = [
    { key: 'item', header: 'Produto', primary: true, value: (r) => r.inventory_items?.name, cell: (r) => <span className="font-medium">{r.inventory_items?.name}</span> },
    { key: 'code', header: 'Lote', value: (r) => r.lot_code, cell: (r) => r.lot_code },
    { key: 'exp', header: 'Validade', sortable: true, value: (r) => r.expires_at, cell: (r) => <span className={r.expires_at && r.expires_at < toISODate() ? 'font-medium text-danger' : ''}>{r.expires_at ? formatDate(r.expires_at) : none}</span> },
    { key: 'qty', header: 'Quantidade', align: 'right', value: (r) => Number(r.quantity), cell: (r) => `${formatNumber(r.quantity, 3)} ${r.inventory_items?.unit}` },
  ]
  const depots = (lk.locations.data ?? []).filter((l) => !farmId || !l.farm_id || l.farm_id === farmId)
  return (
    <>
      <PageHeader title="Estoque" actions={can('inventory', 'create') && <>
        <Button variant="outline" onClick={() => setMov({})}><ArrowDownToLine className="h-4 w-4" />Movimentar</Button>
        <Button onClick={() => setEdit({})}><Plus className="h-4 w-4" />Novo produto</Button></>} />
      <Tabs value={tab} onChange={(t) => set({ aba: t === 'itens' ? null : t, produto: null })} className="mb-4" items={[{ value: 'itens', label: 'Produtos' }, { value: 'movimentos', label: 'Movimentos' }, { value: 'depositos', label: 'Depósitos' }, { value: 'reservas', label: 'Reservas' }, { value: 'lotes', label: 'Lotes e validade' }, { value: 'fornecedores', label: 'Fornecedores' }]} />
      {tab === 'itens' && <>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Valor em estoque" value={formatBRL(data.reduce((s, i) => s + Number(i.stock_value), 0))} />
          {(['baixo', 'vencendo', 'parado'] as const).map((a) => <button key={a} type="button" className="text-left" aria-pressed={att === a} onClick={() => setAtt(att === a ? '' : a)}><StatCard label={ATTENTION[a].label} value={count(a)} tone={count(a) && a !== 'parado' ? 'bad' : 'default'} className={att === a ? 'ring-2 ring-brand-700' : 'hover:border-brand-400'} /></button>)}
        </div>
        <DataTable rows={rows} columns={itemCols} loading={items.isLoading} error={items.error} onRetry={() => items.refetch()} onRowClick={(r) => set({ item: r.id })} exportName="Estoque"
          toolbar={<div className="grid grid-cols-2 gap-2"><Select aria-label="Categoria" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{ITEM_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select><Select aria-label="Avisos" value={att} onChange={(e) => setAtt(e.target.value as Attention | '')}><option value="">Todos</option>{Object.entries(ATTENTION).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</Select></div>}
          empty={<EmptyState icon={<Boxes className="h-6 w-6" />} title={data.length ? 'Nenhum produto com este filtro' : 'Nenhum produto'} description={data.length ? undefined : 'Cadastre sementes, adubos, defensivos, combustível e peças. Notas fiscais importadas também dão entrada aqui.'} />} /></>}
      {tab === 'movimentos' && <>
        {only && <div className="mb-2 flex items-center gap-2 text-sm">Só <Badge tone="brand">{byId.get(only)?.name ?? 'produto'}</Badge><Button variant="ghost" size="sm" onClick={() => set({ produto: null })}>Ver todos</Button></div>}
        <DataTable rows={movs.data} columns={movCols} loading={movs.isLoading} error={movs.error} exportName="Movimentos de estoque" />
        {(movs.data?.length ?? 0) === limit && limit < 1000 && <div className="mt-3 text-center"><Button variant="outline" size="sm" onClick={() => setLimit(1000)}>Carregar movimentos mais antigos</Button></div>}</>}
      {tab === 'depositos' && <div className="space-y-4">
        {can('inventory', 'create') && <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setLoc({ farm_id: farmId })}><Plus className="h-4 w-4" />Novo depósito</Button><Button variant="outline" onClick={() => setMov({ action: 'transferencia' })}>Mudar produto de depósito</Button></div>}
        <div className="grid items-start gap-4 lg:grid-cols-2">{depots.map((l) => { const b = (balances.data ?? []).filter((x) => x.location_id === l.id).map((x) => ({ ...x, i: byId.get(x.item_id) })).filter((x) => x.i); return (
          <section key={l.id} className="rounded-xl border border-line bg-white"><header className="flex items-start justify-between gap-2 border-b border-line px-4 py-3"><div><h2 className="font-semibold">{l.name}</h2><p className="text-xs text-muted">{farms.find((f) => f.id === l.farm_id)?.name ?? 'Todas as fazendas'}</p></div><div className="text-right"><p className="font-semibold tabular">{formatBRL(b.reduce((s, x) => s + Number(x.quantity) * Number(x.i!.average_cost), 0))}</p>{can('inventory', 'edit') && <button type="button" className="text-xs font-medium text-brand-800 underline" onClick={() => setLoc(l)}>Editar</button>}</div></header>
            <ul className="divide-y divide-line text-sm">{b.map((x) => <li key={x.item_id}><button type="button" onClick={() => set({ item: x.item_id })} className="flex w-full justify-between gap-3 px-4 py-2.5 text-left hover:bg-surface"><span className="min-w-0 break-words">{x.i!.name}</span><span className="shrink-0 tabular">{formatNumber(x.quantity, 3)} {x.i!.unit}</span></button></li>)}{!b.length && !balances.isLoading && <li className="px-4 py-4 text-muted">Vazio.</li>}</ul></section>) })}</div>
        {!depots.length && <EmptyState title="Nenhum depósito" description="Cadastre galpões, silos, tanques ou almoxarifados para saber onde está cada produto." />}</div>}
      {tab === 'reservas' && <DataTable rows={reservations.data} loading={reservations.isLoading} error={reservations.error} exportName="Reservas de estoque" onRowClick={(r) => set({ item: r.item_id })}
        toolbar={can('inventory', 'create') ? <Button size="sm" onClick={() => setReserve({})}><Plus className="h-4 w-4" />Reservar produto</Button> : undefined}
        columns={[{ key: 'i', header: 'Produto', primary: true, value: (r) => r.inventory_items?.name, cell: (r) => <span className="font-medium">{r.inventory_items?.name}</span> }, { key: 's', header: 'Safra', value: (r) => r.seasons?.name, cell: (r) => [r.seasons?.name, r.fields?.name].filter(Boolean).join(', ') }, { key: 'q', header: 'Reservado', align: 'right', value: (r) => Number(r.quantity), cell: (r) => `${formatNumber(r.quantity, 3)} ${r.inventory_items?.unit}` }, { key: 'u', header: 'Já usado', align: 'right', value: (r) => Number(r.consumed), cell: (r) => `${formatNumber(r.consumed, 3)} ${r.inventory_items?.unit}` }, { key: 'st', header: 'Situação', value: (r) => r.status, cell: (r) => <Badge tone={r.status === 'ativa' ? 'green' : 'neutral'}>{r.status === 'ativa' ? 'Ativa' : r.status === 'consumida' ? 'Usada' : 'Cancelada'}</Badge> }]}
        empty={<EmptyState title="Nenhuma reserva" description="Separe produtos para uma safra. O uso na lavoura desconta da reserva sozinho." />} />}
      {tab === 'lotes' && <DataTable rows={lots.data} columns={lotCols} loading={lots.isLoading} error={lots.error} exportName="Lotes" onRowClick={(r) => set({ item: r.item_id })} empty={<EmptyState title="Nenhum lote" description="Informe o lote e a validade na entrada do produto." />} />}
      {tab === 'fornecedores' && <ContactsTable module="inventory" />}

      {open && !edit && !mov && !reserve && <ItemDialog item={open} onClose={() => set({ item: null })} onEdit={() => setEdit(open)} onMove={(action) => setMov({ id: open.id, action })} onReserve={() => setReserve({ id: open.id })} onHistory={() => set({ item: null, aba: 'movimentos', produto: open.id })} />}
      {mov && <MovementDialog items={data} itemId={mov.id} action={mov.action} onClose={() => setMov(null)} />}
      <ResourceFormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? 'Editar produto' : 'Novo produto'} fields={itemFields} initial={edit} defaults={{ farm_id: farmId, unit: 'kg', category: 'fertilizante' }} onSubmit={(v) => saveItem.mutateAsync(v)}
        extra={() => edit?.id && can('inventory', 'delete') ? <Button variant="outline" className="text-danger" onClick={() => archive.mutate(edit.id!)}>Arquivar</Button> : null} />
      <ResourceFormDialog open={!!reserve} onOpenChange={(o) => !o && setReserve(null)} title="Reservar para uma safra" size="md" defaults={{ item_id: reserve?.id }} onSubmit={(v) => saveRes.mutateAsync(v)} fields={[
        { name: 'item_id', label: 'Produto', type: 'select', required: true, span: 3, options: data.filter((i) => Number(i.available) > 0).map((i) => ({ value: i.id, label: `${i.name} (${formatNumber(i.available, 3)} ${i.unit} livres)` })) },
        { name: 'season_id', label: 'Safra', type: 'select', required: true, span: 3, options: toOptions((lk.seasons.data ?? []).filter((s) => !farmId || s.farm_id === farmId), (s) => s.name) },
        { name: 'quantity', label: 'Quantidade', type: 'number', required: true, min: 0.001, span: 1 }, { name: 'field_id', label: 'Talhão', type: 'select', span: 2, options: toOptions((lk.fields.data ?? []).filter((f) => !farmId || f.farm_id === farmId), (f) => f.name) }, { name: 'notes', label: 'Observações', type: 'text', maxLength: 500, span: 3 }]} />
      <ResourceFormDialog open={!!loc} onOpenChange={(o) => !o && setLoc(null)} title={loc?.id ? 'Editar depósito' : 'Novo depósito'} size="md" initial={loc} onSubmit={(v) => saveLoc.mutateAsync(v)}
        fields={[{ name: 'name', label: 'Nome', type: 'text', required: true, maxLength: 80, span: 2 }, { name: 'farm_id', label: 'Fazenda', type: 'select', options: farms.map((f) => ({ value: f.id, label: f.name })), emptyOption: 'Todas', span: 1 }]} />
    </>
  )
}
