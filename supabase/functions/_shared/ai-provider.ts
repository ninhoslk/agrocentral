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
  status: 'not_configured' | 'rate_limited' | 'error'
  httpStatus: number
  upstream: number
  constructor(message: string, status: AIError['status'], httpStatus = 502, upstream = 0) {
    super(message)
    this.status = status; this.httpStatus = httpStatus; this.upstream = upstream
  }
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

function httpError(status: number) {
  if (status === 429) return new AIError('Limite de uso do provedor de IA atingido. Tente novamente em alguns minutos.', 'rate_limited', 429, 429)
  if (status === 401 || status === 403) return new AIError('Chave do provedor de IA inválida ou sem permissão.', 'not_configured', 503, status)
  if (status === 404) return new AIError('Modelo de IA não encontrado: confira o segredo AI_MODEL.', 'error', 502, 404)
  if (TRANSIENT.includes(status)) return new AIError('O provedor de IA está sobrecarregado no momento. Tente novamente em instantes.', 'error', 503, status)
  return null
}

async function postOnce(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal })
    const known = httpError(res.status)
    if (known) throw known
    if (!res.ok) {
      // motivo curto devolvido pelo provedor (sem dados do usuário), para diagnóstico
      const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)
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

/** Modelo principal e reserva (AI_FALLBACK_MODEL). A cota do Google é por modelo, então o reserva também cobre o limite atingido (429). */
const geminiModels = (main: string) => [...new Set([main, env('AI_FALLBACK_MODEL') ?? 'gemini-flash-lite-latest'])]

const geminiBody = (input: GenerateInput) => ({
  systemInstruction: { parts: [{ text: input.system }] },
  contents: input.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
  // folga de tokens: modelos com raciocínio interno gastam parte do limite antes de responder
  generationConfig: { maxOutputTokens: Math.max(input.maxTokens ?? 900, 2048), temperature: input.temperature ?? 0.2 },
})

type GeminiChunk = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }
const geminiText = (r: GeminiChunk) => (r?.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('')

/**
 * Igual a generate(), mas entrega o texto aos poucos em onDelta, conforme o modelo escreve.
 * Se o modelo não começar a responder em `firstTokenMs`, passa para o reserva.
 * Provedores compatíveis com OpenAI entregam tudo de uma vez.
 */
export async function generateStream(input: GenerateInput, onDelta: (t: string) => void, firstTokenMs = 7000): Promise<GenerateResult> {
  const cfg = providerConfig()
  if (cfg.provider === 'gemini' && cfg.key) {
    for (const model of geminiModels(cfg.model)) {
      let text = ''
      const ctrl = new AbortController()
      let timer = setTimeout(() => ctrl.abort(), firstTokenMs)
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key }, body: JSON.stringify(geminiBody(input)), signal: ctrl.signal,
        })
        if (!res.ok || !res.body) continue
        const reader = res.body.getReader()
        const dec = new TextDecoder()
        let buf = ''
        for (;;) {
          const { done, value } = await reader.read()
          buf += done ? '\n' : dec.decode(value, { stream: true })
          const lines = buf.split(/\r?\n/)
          buf = lines.pop() ?? ''
          for (const line of lines) {
            if (!line.startsWith('data:')) continue
            const t = geminiText(JSON.parse(line.slice(5)) as GeminiChunk)
            if (!t) continue
            if (!text) { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(), 30_000) }
            text += t
            onDelta(t)
          }
          if (done) break
        }
        if (text.trim()) return { text: text.trim(), provider: 'gemini', model }
      } catch {
        // com parte do texto já na tela não dá para recomeçar em outro modelo
        if (text) throw new AIError('A resposta da IA foi interrompida. Tente novamente.', 'error')
      } finally { clearTimeout(timer) }
    }
  }
  // outros provedores, ou nenhum modelo respondeu em fluxo: caminho normal, com repetições e mensagens de erro
  const r = await generate(input)
  onDelta(r.text)
  return r
}

export async function generate(input: GenerateInput): Promise<GenerateResult> {
  const cfg = providerConfig()
  if (!cfg.key) throw new AIError('IA não configurada: defina o segredo AI_API_KEY na Edge Function.', 'not_configured', 503)
  const maxTokens = input.maxTokens ?? 900
  const temperature = input.temperature ?? 0.2

  if (cfg.provider === 'gemini') {
    const models = geminiModels(cfg.model)
    let last: unknown
    for (const model of models) {
      try {
        const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': cfg.key }, geminiBody(input))
        const text = geminiText(r).trim()
        if (!text) throw new AIError('O provedor de IA não retornou resposta.', 'error', 502, 503)
        return { text, provider: 'gemini', model }
      } catch (e) {
        last = e
        if (!(e instanceof AIError) || ![404, 429, ...TRANSIENT].includes(e.upstream)) throw e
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
