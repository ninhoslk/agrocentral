import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Plus, Wrench } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/services/supabase/client'
import { unwrap, useAppMutation } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { Badge, Button, Card, CardHeader } from '@/components/ui/primitives'
import { ResourceFormDialog, type FieldDef } from '@/components/forms/ResourceForm'
import { useLookups, toOptions } from '@/hooks/useLookups'
import { cn } from '@/lib/cn'
import { formatDate, formatNumber, toISODate } from '@/lib/format'

/** Tabelas novas (maintenance_plans, loans) ainda fora dos tipos gerados: cliente sem tipagem só aqui. */
export const db = supabase as unknown as SupabaseClient

export interface Plan {
  id: string; equipment_id: string; equipment_name: string; item: string; farm_id: string | null
  every_hours: number | null; every_km: number | null; every_days: number | null
  last_done_date: string | null; hour_meter: number; odometer_km: number
  next_hours: number | null; next_km: number | null; next_date: string | null
  remaining_hours: number | null; remaining_km: number | null; remaining_days: number | null
  situation: 'atrasada' | 'proxima' | 'em_dia'; is_demo: boolean
}

export const SITUATION = {
  atrasada: { label: 'Atrasada', tone: 'red' },
  proxima: { label: 'Próxima', tone: 'yellow' },
  em_dia: { label: 'Em dia', tone: 'green' },
} as const

const n0 = (v: number) => formatNumber(Math.abs(Number(v)), 0)
/** Texto curto e direto: "faltam 50 h" · "passou 2.400 km" · "em 12 dias". */
export function dueText(p: Plan) {
  const parts: string[] = []
  if (p.remaining_hours !== null) parts.push(Number(p.remaining_hours) <= 0 ? `passou ${n0(p.remaining_hours)} h` : `faltam ${n0(p.remaining_hours)} h`)
  if (p.remaining_km !== null) parts.push(Number(p.remaining_km) <= 0 ? `passou ${n0(p.remaining_km)} km` : `faltam ${n0(p.remaining_km)} km`)
  if (p.remaining_days !== null) parts.push(Number(p.remaining_days) < 0 ? `atrasada há ${n0(p.remaining_days)} dias` : `até ${formatDate(p.next_date)}`)
  return parts.join(' · ')
}

export function usePlans(equipmentId?: string) {
  const { orgId, farmId } = useCurrentOrg()
  return useQuery({
    queryKey: ['maintenance-plans', orgId, farmId, equipmentId ?? 'all'],
    queryFn: () => {
      let q = db.from('maintenance_plans_v').select('*').eq('organization_id', orgId)
      if (equipmentId) q = q.eq('equipment_id', equipmentId)
      else if (farmId) q = q.or(`farm_id.eq.${farmId},farm_id.is.null`)
      return unwrap(q) as Promise<Plan[]>
    },
    select: (rows) => [...rows].sort((a, b) => ({ atrasada: 0, proxima: 1, em_dia: 2 })[a.situation] - ({ atrasada: 0, proxima: 1, em_dia: 2 })[b.situation]),
  })
}

const INVALIDATE = [['maintenance-plans'], ['equipment'], ['finance'], ['transactions'], ['ai-finance'], ['dashboard']]

/** Concluir manutenção: um formulário curto que grava histórico, renova o intervalo e (opcional) lança a despesa. */
export function CompleteDialog({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const { can } = useCurrentOrg()
  const lk = useLookups()
  const done = useAppMutation(async (v: Record<string, unknown>) => unwrap(db.rpc('complete_maintenance', {
    p_plan: plan!.id, p_date: v.date, p_hours: v.hours ?? null, p_km: v.km ?? null, p_parts: v.parts ?? 0, p_labor: v.labor ?? 0,
    p_provider: v.provider ?? null, p_notes: v.notes ?? null, p_expense: !!v.expense, p_paid: !!v.paid, p_account: v.account ?? null,
  })), { invalidate: INVALIDATE, success: 'Manutenção registrada. Próximo aviso atualizado.' })
  if (!plan) return null
  const fin = can('finance', 'create')
  const fields: FieldDef[] = [
    { name: 'date', label: 'Feita em', type: 'date', required: true, span: 1 },
    ...(plan.every_hours ? [{ name: 'hours', label: 'Horímetro na hora', type: 'number', min: 0, suffix: 'h', span: 1 } as FieldDef] : []),
    ...(plan.every_km ? [{ name: 'km', label: 'Hodômetro na hora', type: 'number', min: 0, suffix: 'km', span: 1 } as FieldDef] : []),
    { name: 'parts', label: 'Peças', type: 'money', min: 0, span: 1 },
    { name: 'labor', label: 'Mão de obra', type: 'money', min: 0, span: 1 },
    { name: 'provider', label: 'Oficina', type: 'text', maxLength: 120, span: 1 },
    ...(fin ? [
      { name: 'expense', label: 'Lançar o custo no Financeiro', type: 'checkbox', span: 3 } as FieldDef,
      { name: 'paid', label: 'Já foi pago', type: 'checkbox', span: 1, showIf: (v: Record<string, unknown>) => !!v.expense } as FieldDef,
      { name: 'account', label: 'Conta', type: 'select', options: toOptions(lk.accounts.data, (x) => x.name), span: 2, showIf: (v: Record<string, unknown>) => !!v.expense && !!v.paid } as FieldDef,
    ] : []),
    { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 1000, span: 3 },
  ]
  return (
    <ResourceFormDialog open onOpenChange={(o) => !o && onClose()} title={`Concluir: ${plan.item}`} fields={fields}
      defaults={{ date: toISODate(), hours: plan.every_hours ? plan.hour_meter : undefined, km: plan.every_km ? plan.odometer_km : undefined, parts: 0, labor: 0, expense: fin, paid: true, account: lk.accounts.data?.[0]?.id }}
      onSubmit={async (v) => { await done.mutateAsync(v); onClose() }} />
  )
}

export function planFields(): FieldDef[] {
  return [
    { name: 'item', label: 'O que fazer', type: 'text', required: true, maxLength: 120, span: 3, placeholder: 'Ex.: Troca de óleo do motor' },
    { name: 'every_hours', label: 'A cada (horas)', type: 'number', min: 1, suffix: 'h', span: 1 },
    { name: 'every_km', label: 'ou a cada (km)', type: 'number', min: 1, suffix: 'km', span: 1 },
    { name: 'every_days', label: 'ou a cada (dias)', type: 'number', min: 1, suffix: 'dias', span: 1 },
    { name: 'last_done_date', label: 'Última vez feita', type: 'date', span: 1 },
    { name: 'last_done_hours', label: 'Horímetro na última vez', type: 'number', min: 0, suffix: 'h', span: 1 },
    { name: 'last_done_km', label: 'Km na última vez', type: 'number', min: 0, suffix: 'km', span: 1 },
  ]
}
export const PLAN_PRESETS = ['Troca de óleo do motor e filtro', 'Filtro de ar e combustível', 'Revisão geral', 'Engraxar / lubrificação', 'Calibragem e pneus']

/** Lista de lembretes (todas as máquinas ou uma só), com "Feito" em um toque. */
export function MaintenanceList({ equipmentId, onlyAttention, title }: { equipmentId?: string; onlyAttention?: boolean; title: string }) {
  const { orgId, can } = useCurrentOrg()
  const plans = usePlans(equipmentId)
  const [doing, setDoing] = useState<Plan | null>(null)
  const [adding, setAdding] = useState(false)
  const add = useAppMutation(async (v: Record<string, unknown>) => unwrap(db.from('maintenance_plans').insert({ ...v, organization_id: orgId, equipment_id: equipmentId })),
    { invalidate: INVALIDATE, success: 'Lembrete criado.' })
  const rows = (plans.data ?? []).filter((p) => !onlyAttention || p.situation !== 'em_dia')
  return (
    <Card className="min-w-0">
      <CardHeader title={title} actions={equipmentId && can('equipment', 'create') && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Novo lembrete</Button>} />
      <ul className="divide-y divide-line">
        {plans.isLoading && <li className="p-4 text-sm text-muted">Carregando…</li>}
        {!plans.isLoading && !rows.length && (
          <li className="flex items-center gap-2 p-4 text-sm text-muted"><CheckCircle2 className="h-4 w-4 text-ok" />
            {onlyAttention ? 'Nenhuma manutenção atrasada ou próxima.' : 'Nenhum lembrete. Crie um para receber avisos por horas, km ou data.'}</li>
        )}
        {rows.map((p) => {
          const s = SITUATION[p.situation]
          return (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <Wrench className={cn('h-4 w-4 shrink-0', p.situation === 'atrasada' ? 'text-danger' : p.situation === 'proxima' ? 'text-warn' : 'text-muted')} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{equipmentId ? p.item : <><Link to={`/maquinas/${p.equipment_id}`} className="hover:underline">{p.equipment_name}</Link> · {p.item}</>}</div>
                <div className="text-xs text-muted">{dueText(p) || '—'}</div>
              </div>
              <Badge tone={s.tone}>{s.label}</Badge>
              {can('equipment', 'create') && <Button size="sm" variant={p.situation === 'em_dia' ? 'ghost' : 'outline'} onClick={() => setDoing(p)}>Feito</Button>}
            </li>
          )
        })}
      </ul>
      <CompleteDialog plan={doing} onClose={() => setDoing(null)} />
      {equipmentId && (
        <ResourceFormDialog open={adding} onOpenChange={setAdding} title="Novo lembrete de manutenção" fields={planFields()}
          defaults={{ item: PLAN_PRESETS[0], last_done_date: toISODate() }}
          refine={(v) => (!v.every_hours && !v.every_km && !v.every_days ? 'Informe ao menos um intervalo: horas, km ou dias.' : null)}
          onSubmit={(v) => add.mutateAsync(v)} />
      )}
    </Card>
  )
}

/** Atualizar horímetro/hodômetro: o que faz os avisos andarem. */
export function MetersDialog({ equipment, open, onOpenChange }: { equipment: { id: string; hour_meter: number | string; odometer_km: number | string }; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useAppMutation(async (v: Record<string, unknown>) => unwrap(db.rpc('update_equipment_meters', { p_equipment: equipment.id, p_hours: v.hours ?? null, p_km: v.km ?? null })),
    { invalidate: INVALIDATE, success: 'Medidores atualizados.' })
  return (
    <ResourceFormDialog open={open} onOpenChange={onOpenChange} title="Atualizar horímetro / km" fields={[
      { name: 'hours', label: 'Horímetro atual', type: 'number', min: Number(equipment.hour_meter), suffix: 'h', span: 1, hint: `Antes: ${formatNumber(equipment.hour_meter, 0)} h` },
      { name: 'km', label: 'Hodômetro atual', type: 'number', min: Number(equipment.odometer_km), suffix: 'km', span: 1, hint: `Antes: ${formatNumber(equipment.odometer_km, 0)} km` },
    ]} defaults={{ hours: Number(equipment.hour_meter), km: Number(equipment.odometer_km) }} onSubmit={(v) => save.mutateAsync(v)} />
  )
}
