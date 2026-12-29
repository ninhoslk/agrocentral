import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/services/supabase/client'
import { unwrap } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import type { Tables } from '@/types/database'

export type Account = Tables<'account_balances'>
export const ACCOUNT_KIND: Record<string, string> = { conta_corrente: 'Conta corrente', caixa: 'Caixa', poupanca: 'Poupança', cartao: 'Cartão', investimento: 'Investimento', outro: 'Outro' }
export const CONNECTION: Record<string, { label: string; bad?: boolean }> = { conectado: { label: 'Conectada' }, atualizando: { label: 'Atualizando' }, erro: { label: 'Falha na atualização', bad: true }, login_necessario: { label: 'Precisa autorizar de novo', bad: true }, revogado: { label: 'Autorização encerrada', bad: true } }
export const PAY_METHODS = [{ value: 'pix', label: 'Pix' }, { value: 'boleto', label: 'Boleto' }, { value: 'transferencia', label: 'Transferência' }, { value: 'dinheiro', label: 'Dinheiro' }, { value: 'cartao', label: 'Cartão' }, { value: 'cheque', label: 'Cheque' }, { value: 'permuta', label: 'Permuta (barter)' }, { value: 'outro', label: 'Outro' }]
export const FIN_KEYS = [['transactions'], ['accounts'], ['payment-review'], ['payment-orders'], ['bank-tx'], ['dashboard'], ['finance'], ['ai-finance'], ['season-txs'], ['budget-lines'], ['budget-actuals'], ['charges'], ['invoice'], ['purchase']]

/** Chama o servidor de bancos. As chaves da parceira ficam só lá. */
export async function banking<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('banking', { body })
  if (error) {
    const r = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string; code?: string } | null
    throw Object.assign(new Error(r?.error ?? 'Não foi possível falar com o serviço de bancos.'), { bankCode: r?.code })
  }
  return data as T
}
export function useAccounts() {
  const { orgId, can } = useCurrentOrg()
  return useQuery({ queryKey: ['accounts', orgId], enabled: can('finance'), queryFn: () => unwrap(supabase.from('account_balances').select('*').eq('organization_id', orgId).is('archived_at', null).order('name')) })
}
export function useBankStatus() {
  const { orgId, can } = useCurrentOrg()
  return useQuery({ queryKey: ['banking-status', orgId], enabled: can('finance'), staleTime: 600_000, retry: false, queryFn: () => banking<{ configured: boolean; payments: boolean; environment: string | null }>({ action: 'status', organization_id: orgId }) })
}
export function useCanApprove() {
  const { orgId, can } = useCurrentOrg()
  return useQuery({ queryKey: ['can-approve-payment', orgId], enabled: can('finance'), staleTime: 60_000, queryFn: async () => (await supabase.rpc('can_approve_payment', { p_org: orgId })).data ?? false })
}
