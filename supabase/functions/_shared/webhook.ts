/** Assinatura de webhook "t=…,v1=…" (HMAC-SHA256 de "<t>.<corpo>"), com tolerância de tempo e comparação em tempo constante. */
export async function hmacHex(secret: string, payload: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
export async function verifySignature(header: string | null, rawBody: string, secret: string, nowMs = Date.now(), toleranceSec = 300) {
  if (!header || !secret) return false
  const parts = header.split(',').map((p) => p.trim().split('='))
  const t = parts.find(([k]) => k === 't')?.[1]
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v ?? '')
  if (!t || !/^\d+$/.test(t) || !sigs.length) return false
  const sec = Number(t) > 1e12 ? Number(t) / 1000 : Number(t)
  if (Math.abs(nowMs / 1000 - sec) > toleranceSec) return false
  const expected = await hmacHex(secret, `${t}.${rawBody}`)
  return sigs.some((s) => safeEqual(s.toLowerCase(), expected))
}
