import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Radar } from 'lucide-react'
import { supabase } from '@/services/supabase/client'
import { unwrap } from '@/services/supabase/query'
import { useCurrentOrg } from '@/app/providers/OrgProvider'
import { PageHeader } from '@/components/ui/layout'
import { Badge, Card, CardHeader } from '@/components/ui/primitives'
import { FarmMap } from '@/components/maps/FarmMap'
import { EmptyState } from '@/components/feedback/states'
import { relativeTime } from '@/lib/format'
import { useBankStatus } from '@/modules/finance/banking'
import { useFarm, useFarmFields } from '@/modules/farms/useFarmData'
import type { PolyGeom } from '@/utils/geo'

const SOURCES = [
  { provider: 'open-meteo', name: 'Open-Meteo', use: 'Previsão do tempo horária/diária e estimativa de chuva', status: 'ativo', note: 'Gratuito para uso não comercial (CC BY 4.0). Uso comercial exige plano/autorização.', url: 'https://open-meteo.com/en/terms' },
  { provider: 'bcb_sgs', name: 'Banco Central — SGS', use: 'Dólar e euro (séries oficiais diárias)', status: 'ativo', note: 'Dados abertos oficiais. Taxa de referência, não preço negociável.', url: 'https://www.bcb.gov.br/' },
  { provider: 'nominatim', name: 'Nominatim / OpenStreetMap', use: 'Geocodificação pontual de endereços', status: 'ativo', note: '1 req/s, cache e atribuição; sem autocomplete.', url: 'https://operations.osmfoundation.org/policies/nominatim/' },
  { provider: 'ibge', name: 'IBGE — Localidades', use: 'Lista oficial de UFs e municípios', status: 'ativo', note: 'API pública oficial consultada diretamente pelo navegador.', url: 'https://servicodados.ibge.gov.br/api/docs/localidades' },
  { provider: 'tiles', name: 'OpenStreetMap + Esri World Imagery', use: 'Mapa base e imagem de satélite de referência', status: 'ativo', note: 'Servidores públicos sem SLA; para produção, contratar provedor de tiles.', url: 'https://operations.osmfoundation.org/policies/tiles/' },
  { provider: 'usda_psd', name: 'USDA — PSD', use: 'Oferta, consumo e estoque mundial de commodities', status: 'ativo', note: 'Dados públicos. A chave de demonstração tem limite baixo; uma chave própria acelera a atualização.', url: 'https://apps.fas.usda.gov/psdonline/' },
  { provider: 'comexstat', name: 'Comex Stat — MDIC', use: 'Exportação e importação do Brasil por mês e país', status: 'ativo', note: 'Dados abertos oficiais, atualizados uma vez por mês.', url: 'https://comexstat.mdic.gov.br/' },
  { provider: 'aegro', name: 'Aegro', use: 'Trazer cadastros, safras, estoque e contas', status: 'sob pedido', note: 'Você gera a chave na sua conta do Aegro e usa em Importar dados. A chave não fica guardada.', url: 'https://aegro.com.br/' },
  { provider: 'inmet', name: 'INMET — avisos', use: 'Avisos meteorológicos oficiais', status: 'link', note: 'Exibido como link oficial até validação de endpoint e autorização.', url: 'https://alertas2.inmet.gov.br/' },
  { provider: 'cepea', name: 'CEPEA / CONAB', use: 'Cotações agrícolas por praça', status: 'não ligado', note: 'API comercial contratada (CEPEA) / restrição de uso comercial (CONAB). Use lançamento manual.', url: 'https://onetoone.cepea.org.br/termocontratacao-regulamentoapi/' },
  { provider: 'copernicus', name: 'Copernicus Data Space (Sentinel-2)', use: 'Imagens e índices de vegetação (NDVI)', status: 'não ligado', note: 'Precisa de conta no Copernicus e processamento das cenas.', url: 'https://documentation.dataspace.copernicus.eu/APIs.html' },
  { provider: 'push', name: 'Web Push (VAPID)', use: 'Notificações push no navegador/PWA', status: 'não ligado', note: 'Os avisos dentro do sistema já funcionam. O push precisa de chaves próprias e do consentimento de cada pessoa.', url: 'https://developer.mozilla.org/docs/Web/API/Push_API' },
]
const TONE: Record<string, 'green' | 'blue' | 'yellow' | 'neutral'> = { ativo: 'green', link: 'blue', 'sob pedido': 'blue', 'não ligado': 'neutral' }

export function IntegrationsPage() {
  const status = useQuery({ queryKey: ['integration-status'], refetchInterval: 60_000, queryFn: () => unwrap(supabase.from('integration_status').select('*')) })
  const byProvider = new Map((status.data ?? []).map((s) => [s.provider, s]))
  return (
    <>
      <PageHeader title="Integrações" />
      <Card>
        <CardHeader title="Fontes de dados" />
        <ul className="divide-y divide-line">
          <BankSource />
          {SOURCES.map((s) => {
            const st = byProvider.get(s.provider)
            return (
              <li key={s.provider} className="grid gap-2 px-5 py-3 text-sm md:grid-cols-[220px_1fr_220px]">
                <div><div className="font-medium">{s.name}</div><Badge tone={TONE[s.status]}>{s.status}</Badge></div>
                <div><div>{s.use}</div><div className="text-xs text-muted">{s.note} <a href={s.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 underline">termos/documentação<ExternalLink className="h-3 w-3" /></a></div></div>
                <div className="text-xs text-muted">
                  {st ? <>Última chamada: <Badge tone={st.status === 'error' ? 'red' : 'green'}>{st.status === 'cache_hit' ? 'cache' : st.status}</Badge> {relativeTime(st.at)}{st.duration_ms ? ` · ${st.duration_ms} ms` : ''}{st.error && <div className="text-danger">{st.error}</div>}</> : 'Sem chamadas registradas'}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
      <Card className="mt-5">
        <CardHeader title="Sensores, estações e máquinas conectadas" />
        <EmptyState icon={<Radar className="h-6 w-6" />} title="Nenhum sensor conectado" description="Estações meteorológicas, sondas de umidade e telemetria de máquinas ainda não têm conexão." />
      </Card>
    </>
  )
}

/** Situação real da conexão com bancos, perguntada ao servidor. */
function BankSource() {
  const st = useBankStatus(), { can } = useCurrentOrg()
  const label = !can('finance') ? 'sem acesso' : st.isLoading ? 'conferindo' : st.data?.configured ? 'ativo' : 'não ligado'
  return (
    <li className="grid gap-2 px-5 py-3 text-sm md:grid-cols-[220px_1fr_220px]">
      <div><div className="font-medium">Open Finance (Pluggy)</div><Badge tone={TONE[label] ?? 'neutral'}>{label}</Badge></div>
      <div><div>Saldos, extratos e envio de pagamentos com autorização no banco</div><div className="text-xs text-muted">{st.data?.configured ? `Pagamentos ${st.data.payments ? 'liberados' : 'não liberados'}.` : 'Falta contratar a Pluggy e cadastrar as credenciais no servidor. Até lá, importe o extrato em Financeiro.'} <a href="https://docs.pluggy.ai/" target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 underline">termos/documentação<ExternalLink className="h-3 w-3" /></a></div></div>
      <div className="text-xs text-muted">O AgroCentral nunca pede a senha do banco.</div>
    </li>
  )
}

export function SatellitePage() {
  const { farmId, farms } = useCurrentOrg()
  const id = farmId ?? farms[0]?.id
  const farm = useFarm(id)
  const fields = useFarmFields(id)
  return (
    <>
      <PageHeader title="Satélite" badge={<Badge tone="yellow">Vegetação não ligada</Badge>}
        description="A imagem abaixo serve só de referência e não tem data. O acompanhamento da vegetação (NDVI) ainda não está ligado." />
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        {id ? <FarmMap boundary={farm.data?.boundary_geojson as PolyGeom | null} fields={(fields.data ?? []).map((f) => ({ id: f.id, name: f.name, geometry: f.geojson as PolyGeom | null, color: f.color }))} height={460} fitKey={id} /> : <div className="card"><EmptyState title="Cadastre uma propriedade" /></div>}
        <Card>
          <CardHeader title="Pronto" />
          <ul className="list-disc space-y-2 p-5 pl-9 text-sm">
            <li>Limites da fazenda e dos talhões, com área calculada.</li>
            <li>Imagem de referência para desenhar os limites.</li>
          </ul>
          <CardHeader title="O que falta para ligar" className="border-t" />
          <ul className="list-disc space-y-2 p-5 pl-9 text-sm text-muted">
            <li>Uma conta no Copernicus Data Space, com credenciais no servidor.</li>
            <li>O cálculo por talhão, com data da imagem e descarte de nuvens.</li>
          </ul>
        </Card>
      </div>
    </>
  )
}
