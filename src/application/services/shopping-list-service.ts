import type {
  ShoppingList,
  ShoppingListDraft,
  ShoppingListFilters,
  ShoppingListItem,
  ShoppingListItemDraft,
} from '../../domain/entities/catalog'
import {
  validateShoppingListDraft,
  validateShoppingListItemDraft,
} from '../../domain/validation/catalog'
import type { ShoppingListRepository } from '../ports/list-repositories'

export class ShoppingListService {
  private readonly repository: ShoppingListRepository

  constructor(repository: ShoppingListRepository) {
    this.repository = repository
  }

  list(filters?: ShoppingListFilters): Promise<ShoppingList[]> {
    return this.repository.list(filters)
  }

  getById(id: string) {
    return this.repository.getById(id)
  }

  create(draft: ShoppingListDraft): Promise<ShoppingList> {
    return this.repository.create(validateShoppingListDraft(draft))
  }

  update(id: string, draft: ShoppingListDraft): Promise<ShoppingList> {
    return this.repository.update(id, validateShoppingListDraft(draft))
  }

  archive(id: string, archived: boolean): Promise<ShoppingList> {
    return this.repository.setArchived(id, archived)
  }

  markUsed(id: string): Promise<ShoppingList> {
    return this.repository.markUsed(id)
  }

  addItem(listId: string, draft: ShoppingListItemDraft): Promise<ShoppingListItem> {
    return this.repository.addItem(listId, validateShoppingListItemDraft(draft))
  }

  updateItem(
    listId: string,
    itemId: string,
    draft: ShoppingListItemDraft,
  ): Promise<ShoppingListItem> {
    return this.repository.updateItem(listId, itemId, validateShoppingListItemDraft(draft))
  }

  setItemChecked(listId: string, itemId: string, checked: boolean): Promise<ShoppingListItem> {
    return this.repository.setItemChecked(listId, itemId, checked)
  }

  removeItem(listId: string, itemId: string): Promise<void> {
    return this.repository.removeItem(listId, itemId)
  }

  moveItem(listId: string, itemId: string, direction: 'up' | 'down'): Promise<void> {
    return this.repository.moveItem(listId, itemId, direction)
  }

  createFromPurchase(purchaseId: string, name: string) {
    return this.repository.createFromPurchase(
      purchaseId,
      validateShoppingListDraft({ name }).name,
    )
  }
}
