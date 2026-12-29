import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Dialog } from '@/components/ui/overlay'
import { Button, FieldWrap, Input, Select, Textarea } from '@/components/ui/primitives'
import { useLookups } from '@/hooks/useLookups'
import { numInput, parseNum } from '@/lib/number'
import { formatNumber } from '@/lib/format'
import { PURCHASE_CATEGORIES, UNITS } from './config'

export interface RequestItemForm { id?: string; item_id: string; description: string; quantity: string; unit: string }
export interface RequestForm { id?: string; farm_id: string; season_id: string; field_id: string; category: string; purpose: string; urgency: string; needed_by: string; notes: string; items: RequestItemForm[] }
const emptyItem = (): RequestItemForm => ({ item_id: '', description: '', quantity: '', unit: 'kg' })

export function RequestDialog({ open, onOpenChange, initial, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; initial?: Partial<RequestForm>; onSaved?: (id: string) => void }) {
  const { orgId, farmId, farms } = useCurrentOrg()
  const lk = useLookups()
  const [f, setF] = useState<RequestForm>(() => blank())
  function blank(): RequestForm {
    return { farm_id: farmId ?? (farms.length === 1 ? farms[0].id : ''), season_id: '', field_id: '', category: '', purpose: '', urgency: 'normal', needed_by: '', notes: '', items: [emptyItem()], ...initial }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setF(blank()) }, [open])
  const set = (p: Partial<RequestForm>) => setF((x) => ({ ...x, ...p }))
  const setItem = (i: number, p: Partial<RequestItemForm>) => setF((x) => ({ ...x, items: x.items.map((it, k) => (k === i ? { ...it, ...p } : it)) }))

  const stockCat = PURCHASE_CATEGORIES.find((c) => c.value === f.category)?.stock
  const stock = (lk.items.data ?? []).filter((i) => (!f.farm_id || !i.farm_id || i.farm_id === f.farm_id) && (!stockCat || stockCat === 'outro' || i.category === stockCat))
  const seasons = (lk.seasons.data ?? []).filter((s) => (!f.farm_id || s.farm_id === f.farm_id) && ['planejada', 'em_andamento', 'colhida'].includes(s.status))
  const inSeason = new Set((lk.seasonFields.data ?? []).filter((x) => x.season_id === f.season_id).map((x) => x.field_id))
  const fields = (lk.fields.data ?? []).filter((x) => (!f.farm_id || x.farm_id === f.farm_id) && (!f.season_id || inSeason.has(x.id)))

  const save = useAppMutation(async () => unwrap(supabase.rpc('purchase_save_request', { p: {
    organization_id: orgId, id: f.id ?? null, farm_id: f.farm_id || null, season_id: f.season_id || null, field_id: f.field_id || null, category: f.category, purpose: f.purpose.trim(), urgency: f.urgency, needed_by: f.needed_by || null, notes: f.notes.trim() || null,
    items: f.items.map((i) => ({ id: i.id ?? null, item_id: i.item_id || null, description: i.description.trim(), quantity: parseNum(i.quantity), unit: i.unit })),
  } as never })), { invalidate: [['purchases'], ['purchase']], success: f.id ? 'Solicitação atualizada' : 'Solicitação enviada ao escritório', onSuccess: (id) => { onOpenChange(false); onSaved?.(id as string) } })

  const submit = () => {
    if (!f.category) return toast.error('Escolha o tipo de produto')
    if (f.items.some((i) => i.description.trim().length < 2 || !(parseNum(i.quantity)! > 0))) return toast.error('Preencha o produto e a quantidade de cada linha')
    if (f.purpose.trim().length < 2) return toast.error('Escreva para que é a compra')
    save.mutate(undefined)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title={f.id ? 'Editar solicitação' : 'Pedir uma compra'} description="O escritório recebe na hora e cuida das cotações."
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button onClick={submit} loading={save.isPending}>{f.id ? 'Salvar' : 'Enviar solicitação'}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldWrap label="Tipo de produto" htmlFor="pr-cat" required><Select id="pr-cat" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">Selecione…</option>{PURCHASE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></FieldWrap>
          <FieldWrap label="Urgência" htmlFor="pr-urg"><Select id="pr-urg" value={f.urgency} onChange={(e) => set({ urgency: e.target.value })}><option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></Select></FieldWrap>
          <FieldWrap label="Precisa até" htmlFor="pr-need"><Input id="pr-need" type="date" value={f.needed_by} onChange={(e) => set({ needed_by: e.target.value })} /></FieldWrap>
        </div>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Produtos</legend>
          {f.items.map((it, i) => {
            const st = stock.find((s) => s.id === it.item_id)
            return (
              <div key={i} className="grid grid-cols-[1fr_92px_auto] items-end gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_120px_92px_auto]">
                <FieldWrap label="Produto" htmlFor={`pr-i-${i}`} className="col-span-3 sm:col-span-1" hint={st ? `Em estoque: ${formatNumber(st.current_quantity)} ${st.unit}` : undefined}>
                  <Input id={`pr-i-${i}`} list={`pr-stock-${i}`} value={it.description} maxLength={160} placeholder="Digite ou escolha do estoque" autoComplete="off"
                    onChange={(e) => { const m = stock.find((s) => s.name.toLowerCase() === e.target.value.trim().toLowerCase()); setItem(i, { description: e.target.value, item_id: m?.id ?? '', ...(m ? { unit: m.unit } : {}) }) }} />
                  <datalist id={`pr-stock-${i}`}>{stock.slice(0, 200).map((s) => <option key={s.id} value={s.name} />)}</datalist>
                </FieldWrap>
                <FieldWrap label="Quantidade" htmlFor={`pr-q-${i}`}><Input id={`pr-q-${i}`} inputMode="decimal" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} /></FieldWrap>
                <FieldWrap label="Unidade" htmlFor={`pr-u-${i}`}><Select id={`pr-u-${i}`} value={it.unit} disabled={!!it.item_id} onChange={(e) => setItem(i, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select></FieldWrap>
                <Button variant="ghost" size="icon" aria-label={`Remover produto ${i + 1}`} disabled={f.items.length === 1} onClick={() => set({ items: f.items.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" /></Button>
              </div>
            )
          })}
          <Button variant="outline" size="sm" onClick={() => set({ items: [...f.items, emptyItem()] })} disabled={f.items.length >= 50}><Plus className="h-4 w-4" />Outro produto</Button>
        </fieldset>
        <FieldWrap label="Para que é" htmlFor="pr-purpose" required><Input id="pr-purpose" value={f.purpose} maxLength={500} placeholder="Ex.: adubação de cobertura do milho" onChange={(e) => set({ purpose: e.target.value })} /></FieldWrap>
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldWrap label="Fazenda" htmlFor="pr-farm"><Select id="pr-farm" value={f.farm_id} onChange={(e) => set({ farm_id: e.target.value, season_id: '', field_id: '' })}><option value="">Todas / escritório</option>{farms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
          <FieldWrap label="Safra" htmlFor="pr-season"><Select id="pr-season" value={f.season_id} onChange={(e) => { const s = seasons.find((x) => x.id === e.target.value); set({ season_id: e.target.value, field_id: '', ...(s ? { farm_id: s.farm_id } : {}) }) }}><option value="">Não se aplica</option>{seasons.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
          <FieldWrap label="Talhão" htmlFor="pr-field"><Select id="pr-field" value={f.field_id} onChange={(e) => { const x = fields.find((y) => y.id === e.target.value); set({ field_id: e.target.value, ...(x ? { farm_id: x.farm_id } : {}) }) }}><option value="">Todos / não se aplica</option>{fields.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></FieldWrap>
        </div>
        <FieldWrap label="Observações" htmlFor="pr-notes"><Textarea id="pr-notes" value={f.notes} maxLength={2000} onChange={(e) => set({ notes: e.target.value })} /></FieldWrap>
      </div>
    </Dialog>
  )
}
export const itemToForm = (i: { id: string; item_id: string | null; description: string; quantity: number; unit: string }): RequestItemForm => ({ id: i.id, item_id: i.item_id ?? '', description: i.description, quantity: numInput(i.quantity), unit: i.unit })
