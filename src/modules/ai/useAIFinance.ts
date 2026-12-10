import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/app/providers/AuthProvider'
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

export const CHAT_HOURS = 24
const resetKey = (org: string, user: string) => `agro.aiChatReset.${org}.${user}`

/** Conversas das últimas 24 h, lidas do registro de consultas (ai_requests; o RLS mostra só as do próprio usuário). */
export function useChatHistory() {
  const { orgId } = useCurrentOrg()
  const { user } = useAuth()
  return useQuery({
    queryKey: ['ai-chat-history', orgId, user?.id],
    enabled: !!user,
    staleTime: 0,
    queryFn: async () => {
      let since = new Date(Date.now() - CHAT_HOURS * 3_600_000).toISOString()
      try { const r = localStorage.getItem(resetKey(orgId, user!.id)); if (r && r > since) since = r } catch { /* sem armazenamento */ }
      const db = supabase as unknown as SupabaseClient
      const { data, error } = await db.from('ai_requests').select('question, answer, created_at')
        .eq('organization_id', orgId).eq('user_id', user!.id).eq('kind', 'chat').eq('status', 'ok')
        .gt('created_at', since).order('created_at', { ascending: true }).limit(100)
      if (error) throw error
      return (data as { question: string | null; answer: string | null }[]).flatMap((r) => [
        ...(r.question ? [{ role: 'user' as const, content: r.question }] : []),
        ...(r.answer ? [{ role: 'assistant' as const, content: r.answer }] : []),
      ])
    },
  })
}

/** "Nova conversa": esconde o histórico anterior neste aparelho (o registro de auditoria continua). */
export function useResetChat() {
  const { orgId } = useCurrentOrg()
  const { user } = useAuth()
  const qc = useQueryClient()
  return () => {
    try { localStorage.setItem(resetKey(orgId, user!.id), new Date().toISOString()) } catch { /* sem armazenamento */ }
    void qc.invalidateQueries({ queryKey: ['ai-chat-history'] })
  }
}

export function useAIChat() {
  const { orgId, farmId } = useCurrentOrg()
  return useMutation({
    mutationFn: ({ question, history, options }: { question: string; history: ChatMsg[]; options?: Options }) =>
      callAI({ action: 'chat', organization_id: orgId, farm_id: farmId, question, history, options }),
  })
}
