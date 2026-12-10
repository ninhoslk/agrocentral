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
  constructor(message: string, public status: 'not_configured' | 'rate_limited' | 'error', public httpStatus = 502, public upstream = 0) { super(message) }
}

const env = (k: string) => (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(k)

export function providerConfig() {
  const provider = (env('AI_PROVIDER') ?? 'gemini').toLowerCase()
  const key = env('AI_API_KEY') ?? env('GEMINI_API_KEY') ?? ''
  const model = env('AI_MODEL') ?? (provider === 'gemini' ? 'gemini-2.5-flash' : 'meta/llama-3.3-70b-instruct')
  const baseUrl = (env('AI_BASE_URL') ?? 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '')
  return { provider, key, model, baseUrl }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const TRANSIENT = [500, 502, 503, 504]

async function postOnce(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal })
    if (res.status === 429) throw new AIError('Limite de uso do provedor de IA atingido. Tente novamente em alguns minutos.', 'rate_limited', 429, 429)
    if (res.status === 401 || res.status === 403) throw new AIError('Chave do provedor de IA inválida ou sem permissão.', 'not_configured', 503, res.status)
    if (res.status === 404) throw new AIError('Modelo de IA não encontrado: confira o segredo AI_MODEL.', 'error', 502, 404)
    if (TRANSIENT.includes(res.status)) throw new AIError('O provedor de IA está sobrecarregado no momento. Tente novamente em instantes.', 'error', 503, res.status)
    if (!res.ok) {
      // motivo curto devolvido pelo provedor (sem dados do usuário), para diagnóstico
      const detail = (await res.text().catch(() => '')).replace(/s+/g, ' ').slice(0, 200)
      throw new AIError(`Provedor de IA respondeu HTTP ${res.status}${detail ? `: ${detail}` : ''}`, 'error', 502, res.status)
    }
    return await res.json()
  } catch (e) {
    if (e instanceof AIError) throw e
    throw new AIError((e as Error).name === 'AbortError' ? 'O provedor de IA demorou demais para responder.' : 'Falha de conexão com o provedor de IA.', 'error')
  } finally { clearTimeout(t) }
}

/** Repete chamadas que falham por sobrecarga temporária (500/502/503/504), com espera crescente. */
async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 30_000, retries = 2) {
  for (let i = 0; ; i++) {
    try { return await postOnce(url, headers, body, timeoutMs) } catch (e) {
      if (!(e instanceof AIError) || !TRANSIENT.includes(e.upstream) || i >= retries) throw e
      await sleep(800 * 2 ** i)
    }
  }
}

export async function generate(input: GenerateInput): Promise<GenerateResult> {
  const cfg = providerConfig()
  if (!cfg.key) throw new AIError('IA não configurada: defina o segredo AI_API_KEY na Edge Function.', 'not_configured', 503)
  const maxTokens = input.maxTokens ?? 900
  const temperature = input.temperature ?? 0.2

  if (cfg.provider === 'gemini') {
    // modelo principal e reserva (AI_FALLBACK_MODEL) para quando o principal estiver sobrecarregado ou indisponível
    const models = [...new Set([cfg.model, env('AI_FALLBACK_MODEL') ?? 'gemini-flash-lite-latest'])]
    let last: unknown
    for (const model of models) {
      try {
        const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': cfg.key }, {
          systemInstruction: { parts: [{ text: input.system }] },
          contents: input.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          // folga de tokens: modelos com raciocínio interno gastam parte do limite antes de responder
          generationConfig: { maxOutputTokens: Math.max(maxTokens, 2048), temperature },
        })
        const text = (r?.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('').trim()
        if (!text) throw new AIError('O provedor de IA não retornou resposta.', 'error', 502, 503)
        return { text, provider: 'gemini', model }
      } catch (e) {
        last = e
        if (!(e instanceof AIError) || ![404, ...TRANSIENT].includes(e.upstream)) throw e
      }
    }
    throw last
  }

  // AI_FALLBACK_MODEL aceita vários modelos separados por vírgula; tentados em ordem quando o anterior
  // está congestionado (429/5xx) ou não existe (404). Útil com modelos ":free" do OpenRouter.
  const models = [...new Set([cfg.model, ...(env('AI_FALLBACK_MODEL') ?? '').split(',').map((x) => x.trim()).filter(Boolean)])]
  let last: unknown
  for (const model of models) {
    try {
      const call = (messages: unknown[]) => post(`${cfg.baseUrl}/chat/completions`, { Authorization: `Bearer ${cfg.key}`, 'X-Title': 'AgroCentral' }, {
        model, max_tokens: Math.max(maxTokens, 1500), temperature, messages,
      }, 30_000, 1)
      let r
      try {
        r = await call([{ role: 'system', content: input.system }, ...input.messages])
      } catch (e) {
        // alguns modelos (ex.: Gemma) não aceitam mensagem de sistema: envia as regras junto da primeira mensagem
        if (!(e instanceof AIError) || e.upstream !== 400) throw e
        const [first, ...rest] = input.messages
        r = await call([{ role: 'user', content: `${input.system}

${first?.content ?? ''}` }, ...rest])
      }
      // modelos de raciocínio (DeepSeek-R1, Nemotron, Qwen3…) podem devolver <think>…</think> antes da resposta
      const text = String(r?.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
      if (!text) throw new AIError('O provedor de IA não retornou resposta.', 'error', 502, 503)
      return { text, provider: cfg.provider, model }
    } catch (e) {
      last = e
      if (!(e instanceof AIError) || ![400, 404, 429, ...TRANSIENT].includes(e.upstream)) throw e
    }
  }
  throw last
}
