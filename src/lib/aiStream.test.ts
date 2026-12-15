import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateStream } from '../../supabase/functions/_shared/ai-provider.ts'

const env: Record<string, string> = { AI_PROVIDER: 'gemini', AI_API_KEY: 'teste', AI_MODEL: 'principal', AI_FALLBACK_MODEL: 'reserva' }
const input = { system: 's', messages: [{ role: 'user' as const, content: 'oi' }] }
const chunk = (text: string, thought = false) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text, thought }] } }] })}\r\n\r\n`

/** Corta o corpo em pedaços de 7 bytes para simular a rede (inclusive no meio de acentos). */
const sse = (body: string) => new Response(new ReadableStream({
  start(c) { const b = new TextEncoder().encode(body); for (let i = 0; i < b.length; i += 7) c.enqueue(b.slice(i, i + 7)); c.close() },
}))

describe('resposta da IA em fluxo', () => {
  beforeEach(() => { vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] } }) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('entrega o texto em partes, com acentos e sem o raciocínio', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(chunk('pensando', true) + chunk('Você pode ') + chunk('gastar **R$ 10**'))))
    const parts: string[] = []
    const r = await generateStream(input, (t) => parts.push(t))
    expect(parts).toEqual(['Você pode ', 'gastar **R$ 10**'])
    expect(r).toMatchObject({ text: 'Você pode gastar **R$ 10**', model: 'principal' })
  })

  it.each([429, 503])('usa o modelo reserva quando o principal responde %i', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('/principal:') ? new Response('', { status }) : sse(chunk('ok'))))
    expect(await generateStream(input, () => {})).toMatchObject({ text: 'ok', model: 'reserva' })
  })

  it('troca de modelo quando o principal demora para começar', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string, o: RequestInit) => url.includes('/principal:')
      ? new Promise((_, rej) => o.signal!.addEventListener('abort', () => rej(new Error('abort')))) : Promise.resolve(sse(chunk('ok')))))
    expect(await generateStream(input, () => {}, 20)).toMatchObject({ model: 'reserva' })
  })

  it('informa o limite quando os dois modelos estão esgotados', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })))
    await expect(generateStream(input, () => {})).rejects.toMatchObject({ status: 'rate_limited' })
  })
})
