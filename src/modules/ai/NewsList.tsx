import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Newspaper } from 'lucide-react'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { formatDate } from '@/lib/format'
import { callAI } from './useAIFinance'

export interface NewsItem { title: string; source: string; date: string; link: string; topic: string }

export function useAgroNews() {
  const { orgId } = useCurrentOrg()
  return useQuery({
    queryKey: ['agro-news'], staleTime: 60 * 60_000, retry: false,
    queryFn: async () => ((await callAI({ action: 'news', organization_id: orgId })) as unknown as { news: NewsItem[] }).news ?? [],
  })
}

/** Manchetes reais com veículo e data (fato). A interpretação fica com a IA, marcada como análise. */
export function NewsList({ limit = 6, compact }: { limit?: number; compact?: boolean }) {
  const q = useAgroNews()
  if (q.isLoading) return <p className="text-xs text-muted">Buscando notícias…</p>
  if (!q.data?.length) return <p className="text-xs text-muted">Notícias indisponíveis no momento.</p>
  return (
    <ul className="space-y-2.5">
      {q.data.slice(0, limit).map((n) => (
        <li key={n.link} className="min-w-0">
          <a href={n.link} target="_blank" rel="noopener noreferrer" className="group flex gap-2">
            <Newspaper className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
            <span className="min-w-0">
              <span className={compact ? 'line-clamp-2 text-xs font-medium group-hover:underline' : 'text-sm font-medium group-hover:underline'}>{n.title}<ExternalLink className="ml-1 inline h-3 w-3 text-muted" /></span>
              <span className="block text-[10px] text-muted">{n.topic} · {n.source}{n.date ? ` · ${formatDate(n.date.slice(0, 10))}` : ''}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  )
}
