/**
 * Notícias de economia e geopolítica que afetam o agro, via RSS público do Google Notícias.
 * Cada item mantém título, veículo, data e link originais: nada é escrito pela IA aqui.
 */
import type { NewsFact } from './finance-core.ts'

export const NEWS_TOPICS: { topic: string; q: string }[] = [
  { topic: 'Câmbio e economia', q: 'dólar câmbio agronegócio' },
  { topic: 'Comércio exterior', q: 'tarifas exportação soja China Estados Unidos' },
  { topic: 'Fertilizantes', q: 'preço fertilizantes Brasil importação' },
  { topic: 'Combustíveis', q: 'preço diesel Petrobras' },
  { topic: 'Commodities', q: 'cotação soja milho Chicago' },
  { topic: 'Geopolítica', q: 'guerra sanções comércio agrícola' },
]

let cache: { at: number; items: NewsFact[] } | null = null
const TTL = 60 * 60_000

const decode = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
const tag = (xml: string, t: string) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : '' }

async function fetchTopic(topic: string, q: string): Promise<NewsFact[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:7d`)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'AgroCentral/1.0 (+news reader)' } })
    if (!res.ok) return []
    const xml = await res.text()
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 4).map((m) => {
      const source = tag(m[1], 'source')
      const rawTitle = tag(m[1], 'title')
      const title = source && rawTitle.endsWith(` - ${source}`) ? rawTitle.slice(0, -(source.length + 3)) : rawTitle
      const pub = new Date(tag(m[1], 'pubDate'))
      return { topic, title, source: source || 'Google Notícias', link: tag(m[1], 'link'), date: Number.isNaN(pub.getTime()) ? '' : pub.toISOString() }
    }).filter((x) => x.title && x.link)
  } catch { return [] } finally { clearTimeout(t) }
}

export async function agroNews(): Promise<NewsFact[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.items
  const groups = await Promise.all(NEWS_TOPICS.map((x) => fetchTopic(x.topic, x.q)))
  const seen = new Set<string>()
  // intercala os temas e evita títulos repetidos
  const items: NewsFact[] = []
  for (let i = 0; i < 4; i++) for (const g of groups) { const it = g[i]; if (it && !seen.has(it.title)) { seen.add(it.title); items.push(it) } }
  if (items.length) cache = { at: Date.now(), items }
  return items
}
