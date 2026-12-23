import {
  ChartColumn,
  ClipboardList,
  House,
  Package,
  ReceiptText,
  Scale,
  Settings,
  Store,
  Tags,
  type LucideIcon,
} from 'lucide-react'

export type PageId =
  | 'dashboard'
  | 'lists'
  | 'products'
  | 'categories'
  | 'stores'
  | 'comparator'
  | 'history'
  | 'reports'
  | 'settings'

export interface NavigationItem {
  id: PageId
  label: string
  icon: LucideIcon
}

export const navigationItems: NavigationItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: House },
  { id: 'lists', label: 'Minhas listas', icon: ClipboardList },
  { id: 'products', label: 'Produtos', icon: Package },
  { id: 'categories', label: 'Categorias', icon: Tags },
  { id: 'stores', label: 'Supermercados', icon: Store },
  { id: 'comparator', label: 'Comparador de preços', icon: Scale },
  { id: 'history', label: 'Histórico de compras', icon: ReceiptText },
  { id: 'reports', label: 'Relatórios', icon: ChartColumn },
  { id: 'settings', label: 'Configurações', icon: Settings },
]

export const mobileNavigationItems = navigationItems.filter(({ id }) =>
  ['dashboard', 'lists', 'comparator', 'history'].includes(id),
)
