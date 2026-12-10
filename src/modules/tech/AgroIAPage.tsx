import { useSearchParams } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader } from '@/components/ui/layout'
import { Badge, Card } from '@/components/ui/primitives'
import { formatBRL } from '@/lib/format'
import { AIChat } from '@/modules/ai/AIChat'
import { useFinanceOverview } from '@/modules/ai/useAIFinance'

/** AgroCentral IA: assistente conversacional sobre os dados financeiros reais da organização. */
export function AgroIAPage() {
  const { can } = useCurrentOrg()
  const [params] = useSearchParams()
  const ov = useFinanceOverview()
  const o = ov.data?.overview
  return (
    <>
      <PageHeader title="AgroCentral IA" crumbs={[{ label: 'Tecnologia' }, { label: 'AgroCentral IA' }]}
        badge={<Badge tone={ov.data?.ai?.configured ? 'green' : 'yellow'}>{ov.data?.ai?.configured ? 'IA ativa' : 'IA não configurada'}</Badge>}
        description="Pergunte sobre caixa, lucro, orçamento e projeções. Os números vêm do Financeiro e do Orçamento, calculados pelo sistema; a IA explica e recomenda." />
      {!can('finance') ? <Card className="p-6 text-sm text-muted">Seu papel não tem acesso ao Financeiro.</Card> : (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="min-w-0 p-3 sm:p-4"><AIChat suggestions={ov.data?.suggestions ?? ['Quanto posso gastar hoje?', 'Como fechamos ontem?']} initialQuestion={params.get('q') ?? undefined} /></Card>
          {o && (
            <Card className="h-fit space-y-3 p-4 text-sm">
              <div className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-brand-700" />Base da análise</div>
              <div><div className="text-xs text-muted">Pode gastar hoje</div><div className="text-xl font-bold text-brand-800">{formatBRL(o.availability.spendable)}</div></div>
              <div><div className="text-xs text-muted">Caixa · comprometido</div><div>{formatBRL(o.availability.cash)} · {formatBRL(o.availability.committed)}</div></div>
              <div><div className="text-xs text-muted">Projeção 12 meses (lucro)</div><div>{formatBRL(o.projections.next12.net)}</div></div>
              <ul className="space-y-1 border-t border-line pt-2 text-[11px] text-muted">{[...o.availability.premises, ...o.projections.insufficient].map((p) => <li key={p}>• {p}</li>)}</ul>
            </Card>
          )}
        </div>
      )}
    </>
  )
}
