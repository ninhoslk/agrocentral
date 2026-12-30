import {
  Banknote, PiggyBank, BookOpen, Bot, Boxes, Calculator, CloudSun, FileText, FileUp, House, LineChart,
  ListChecks, Map, MapPinned, MessagesSquare, Plug, Radar, ScrollText, Settings, Shield, ShoppingCart, ReceiptText, Sprout, Store, Tractor, Users, Grid3x3,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  /** módulo usado para habilitação e permissão de visualização */
  module?: string
}
/** Grupo sem rótulo fica sempre aberto; com rótulo pode ser recolhido. */
export interface NavGroup { id: string; label?: string; open?: boolean; items: NavItem[] }

export const NAV: NavGroup[] = [
  { id: 'principal', items: [
    { label: 'Início', to: '/', icon: House },
    { label: 'Financeiro', to: '/financeiro', icon: Banknote, module: 'finance' },
    { label: 'Compras', to: '/compras', icon: ShoppingCart, module: 'purchases' },
    { label: 'Estoque', to: '/estoque', icon: Boxes, module: 'inventory' },
    { label: 'Safras', to: '/safras', icon: Sprout, module: 'seasons' },
    { label: 'Fiscal', to: '/fiscal', icon: ReceiptText, module: 'fiscal' },
    { label: 'Máquinas', to: '/maquinas', icon: Tractor, module: 'equipment' },
    { label: 'Relatórios', to: '/relatorios', icon: ScrollText, module: 'reports' },
    { label: 'Mercado', to: '/mercado', icon: LineChart, module: 'market' },
  ] },
  { id: 'fazenda', label: 'Fazenda', open: true, items: [
    { label: 'Mapa', to: '/mapa', icon: Map, module: 'farms' },
    { label: 'Talhões', to: '/talhoes', icon: Grid3x3, module: 'fields' },
    { label: 'Diário de campo', to: '/diario', icon: BookOpen, module: 'activities' },
    { label: 'Tarefas', to: '/tarefas', icon: ListChecks, module: 'tasks' },
    { label: 'Clima', to: '/clima', icon: CloudSun, module: 'weather' },
    { label: 'Equipe', to: '/equipe', icon: Users, module: 'team' },
    { label: 'Propriedades', to: '/propriedades', icon: MapPinned, module: 'farms' },
  ] },
  { id: 'marketplace', label: 'Comprar e vender', open: true, items: [
    { label: 'Marketplace', to: '/marketplace', icon: Store, module: 'marketplace' },
    { label: 'Mensagens', to: '/marketplace/mensagens', icon: MessagesSquare, module: 'marketplace' },
  ] },
  { id: 'mais', label: 'Mais', items: [
    { label: 'AgroCentral IA', to: '/agroia', icon: Bot },
    { label: 'Orçamento', to: '/orcamento', icon: PiggyBank, module: 'budget' },
    { label: 'Documentos', to: '/documentos', icon: FileText, module: 'documents' },
    { label: 'Calculadoras', to: '/calculadoras', icon: Calculator },
    { label: 'Importar dados', to: '/importar', icon: FileUp },
    { label: 'Satélite', to: '/satelite', icon: Radar },
    { label: 'Integrações', to: '/integracoes', icon: Plug },
  ] },
  { id: 'conta', items: [
    { label: 'Configurações', to: '/configuracoes', icon: Settings },
    { label: 'Moderação', to: '/marketplace/moderacao', icon: Shield, module: '__platform_admin' },
  ] },
]
