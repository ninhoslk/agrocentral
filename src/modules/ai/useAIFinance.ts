import { useMutation, useQuery } from '@tanstack/react-query'
import { supabase } from '@/services/supabase/client'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import type { Overview, Options } from '../../../supabase/functions/_shared/finance-core'

export type { Overview }
export interface AIResponse { overview: Overview; suggestions: string[]; text?: string; cached?: boolean; generated_at?: string; error?: string; ai_status?: string; ai?: { configured: boolean; provider: string; model: string } }
export interface ChatMsg { role: 'user' | 'assistant'; content: string }

/** Chama a Edge Function ai-finance (a chave da IA fica só no servidor). */
export async function callAI(body: Record<string, unknown>): Promise<AIResponse> {
  const { data, error } = await supabase.functions.invoke<AIResponse>('ai-finance', { body })
  if (error) {
    // erros HTTP ainda trazem os números calculados no corpo
    const ctx = (error as { context?: Response }).context
    const parsed = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) as AIResponse | null : null
    if (parsed?.overview) return parsed
    throw new Error(parsed?.error ?? 'Não foi possível consultar a AgroCentral IA.')
  }
  return data!
}

export function useFinanceOverview(options: Options = {}) {
  const { orgId, farmId, can, moduleEnabled } = useCurrentOrg()
  const enabled = moduleEnabled('finance') && can('finance')
  return useQuery({
    queryKey: ['ai-finance', 'overview', orgId, farmId, options],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => callAI({ action: 'overview', organization_id: orgId, farm_id: farmId, options }),
  })
}

export function useDailyBrief(enabled: boolean) {
  const { orgId, farmId } = useCurrentOrg()
  return useQuery({
    queryKey: ['ai-finance', 'brief', orgId, farmId],
    enabled, staleTime: 60 * 60_000, retry: false,
    queryFn: () => callAI({ action: 'brief', organization_id: orgId, farm_id: farmId }),
  })
}

export function useAIChat() {
  const { orgId, farmId } = useCurrentOrg()
  return useMutation({
    mutationFn: ({ question, history, options }: { question: string; history: ChatMsg[]; options?: Options }) =>
      callAI({ action: 'chat', organization_id: orgId, farm_id: farmId, question, history, options }),
  })
}
