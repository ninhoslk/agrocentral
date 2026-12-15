import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/app/providers/AuthProvider'
import { functionsUrl, supabase } from '@/services/supabase/client'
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

/** Chat em fluxo: onText recebe o texto acumulado enquanto a IA escreve. */
async function streamChat(body: Record<string, unknown>, onText?: (text: string) => void): Promise<{ text?: string; error?: string }> {
  const token = (await supabase.auth.getSession()).data.session?.access_token
  const res = await fetch(`${functionsUrl}/ai-finance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string },
    body: JSON.stringify({ ...body, action: 'chat', stream: true }),
  }).catch(() => { throw new Error('Não foi possível consultar a AgroCentral IA. Confira sua conexão.') })
  // limites e erros (e versões antigas da função) respondem em JSON comum
  if (!res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
    const r = await res.json().catch(() => null) as AIResponse | null
    return { text: r?.text, error: r?.error ?? (r?.text ? undefined : 'Não foi possível consultar a AgroCentral IA.') }
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = '', text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += value
    const events = buf.split('\n\n')
    buf = events.pop() ?? ''
    for (const ev of events) {
      if (!ev.startsWith('data:')) continue
      const d = JSON.parse(ev.slice(5)) as { delta?: string; done?: boolean; text?: string; error?: string }
      if (d.error) return { error: d.error }
      if (d.done) return { text: d.text ?? text }
      if (d.delta) { text += d.delta; onText?.(text) }
    }
  }
  return { error: 'A resposta da IA foi interrompida. Tente novamente.' }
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
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ question, history, onText }: { question: string; history: ChatMsg[]; onText?: (text: string) => void }) =>
      streamChat({ organization_id: orgId, farm_id: farmId, question, history }, onText),
    // a resposta já foi gravada no servidor: acrescenta ao histórico em tela sem nova consulta
    onSuccess: (r, v) => {
      if (r.text) qc.setQueriesData<ChatMsg[]>({ queryKey: ['ai-chat-history', orgId] }, (h) => [...(h ?? []), { role: 'user', content: v.question }, { role: 'assistant', content: r.text! }])
    },
  })
}
