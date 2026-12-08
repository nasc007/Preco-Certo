import type {
  ShoppingList,
  ShoppingListDraft,
  ShoppingListFilters,
  ShoppingListItem,
  ShoppingListItemDraft,
} from '../../domain/entities/catalog'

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
}
