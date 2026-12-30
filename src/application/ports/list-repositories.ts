import type {
  ListFromPurchaseResult,
  ListImportResult,
  ShoppingList,
  ShoppingListDraft,
  ShoppingListFilters,
  ShoppingListItem,
  ShoppingListItemDraft,
} from '../../domain/entities/catalog'
import type { ParsedMercadoFile } from '../../domain/services/list-export'

export interface ShoppingListRepository {
  list(filters?: ShoppingListFilters): Promise<ShoppingList[]>
  getById(id: string): Promise<{ list: ShoppingList; items: ShoppingListItem[] } | undefined>
  create(draft: ShoppingListDraft): Promise<ShoppingList>
  update(id: string, draft: ShoppingListDraft): Promise<ShoppingList>
  setArchived(id: string, archived: boolean): Promise<ShoppingList>
  markUsed(id: string): Promise<ShoppingList>
  addItem(listId: string, draft: ShoppingListItemDraft): Promise<ShoppingListItem>
  updateItem(listId: string, itemId: string, draft: ShoppingListItemDraft): Promise<ShoppingListItem>
  setItemChecked(listId: string, itemId: string, checked: boolean): Promise<ShoppingListItem>
  removeItem(listId: string, itemId: string): Promise<void>
  moveItem(listId: string, itemId: string, direction: 'up' | 'down'): Promise<void>
  /**
   * Importa uma lista .mercado já validada: cria sempre uma lista nova
   * (nunca sobrescreve), reutiliza produto/apresentação equivalentes do
   * catálogo e cria os que faltarem, tudo em uma transação.
   */
  importMercadoList(parsed: ParsedMercadoFile): Promise<ListImportResult>
  /**
   * Cria uma lista nova com os itens/quantidades de uma compra do
   * histórico (ex.: compra importada da nota, para repetir no mês
   * seguinte). Toque repetido com o mesmo nome não duplica a lista.
   */
  createFromPurchase(purchaseId: string, name: string): Promise<ListFromPurchaseResult>
}
