/**
 * Provedores de IA intercambiáveis. Trocar de modelo = mudar variáveis de ambiente:
 *   AI_PROVIDER = gemini (padrão) | openai   (openai = qualquer API compatível: NVIDIA NIM, Groq, OpenRouter, OpenAI…)
 *   AI_API_KEY  = chave do provedor (somente no servidor)
 *   AI_MODEL    = ex.: gemini-2.5-flash | meta/llama-3.3-70b-instruct
 *   AI_BASE_URL = só para "openai": ex.: https://integrate.api.nvidia.com/v1
 */
export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface GenerateInput { system: string; messages: ChatMessage[]; maxTokens?: number; temperature?: number }
export interface GenerateResult { text: string; provider: string; model: string }

export class AIError extends Error {
  constructor(message: string, public status: 'not_configured' | 'rate_limited' | 'error', public httpStatus = 502) { super(message) }
}

const env = (k: string) => (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(k)

export function providerConfig() {
  const provider = (env('AI_PROVIDER') ?? 'gemini').toLowerCase()
  const key = env('AI_API_KEY') ?? env('GEMINI_API_KEY') ?? ''
  const model = env('AI_MODEL') ?? (provider === 'gemini' ? 'gemini-2.5-flash' : 'meta/llama-3.3-70b-instruct')
  const baseUrl = (env('AI_BASE_URL') ?? 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '')
  return { provider, key, model, baseUrl }
}

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 30_000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal })
    if (res.status === 429) throw new AIError('Limite de uso do provedor de IA atingido. Tente novamente em alguns minutos.', 'rate_limited', 429)
    if (res.status === 401 || res.status === 403) throw new AIError('Chave do provedor de IA inválida ou sem permissão.', 'not_configured', 503)
    if (!res.ok) throw new AIError(`Provedor de IA respondeu HTTP ${res.status}`, 'error')
    return await res.json()
  } catch (e) {
    if (e instanceof AIError) throw e
    throw new AIError((e as Error).name === 'AbortError' ? 'O provedor de IA demorou demais para responder.' : 'Falha de conexão com o provedor de IA.', 'error')
  } finally { clearTimeout(t) }
}

export async function generate(input: GenerateInput): Promise<GenerateResult> {
  const cfg = providerConfig()
  if (!cfg.key) throw new AIError('IA não configurada: defina o segredo AI_API_KEY na Edge Function.', 'not_configured', 503)
  const maxTokens = input.maxTokens ?? 900
  const temperature = input.temperature ?? 0.2

  if (cfg.provider === 'gemini') {
    const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, { 'x-goog-api-key': cfg.key }, {
      systemInstruction: { parts: [{ text: input.system }] },
      contents: input.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: maxTokens, temperature, ...(cfg.model.includes('2.5-flash') ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
    })
    const text = (r?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim()
    if (!text) throw new AIError('O provedor de IA não retornou resposta.', 'error')
    return { text, provider: 'gemini', model: cfg.model }
  }

  const r = await post(`${cfg.baseUrl}/chat/completions`, { Authorization: `Bearer ${cfg.key}` }, {
    model: cfg.model, max_tokens: maxTokens, temperature,
    messages: [{ role: 'system', content: input.system }, ...input.messages],
  })
  // modelos de raciocínio (DeepSeek-R1, Nemotron, Qwen3…) podem devolver <think>…</think> antes da resposta
  const text = String(r?.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (!text) throw new AIError('O provedor de IA não retornou resposta.', 'error')
  return { text, provider: cfg.provider, model: cfg.model }
}
