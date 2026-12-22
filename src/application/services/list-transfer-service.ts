import type { ListImportResult } from '../../domain/entities/catalog'
import {
  buildListExportData,
  parseMercadoFile,
  type ListExportData,
  type ParsedMercadoFile,
} from '../../domain/services/list-export'
import { ShoppingListNotFoundError } from '../../domain/validation/catalog'
import type { ShoppingListRepository } from '../ports/list-repositories'
import type { PriceRepository } from '../ports/price-repository'

/**
 * Etapa 5 — exportação/compartilhamento e importação de listas.
 * Reúne lista + itens + preços observados para exportar e valida o arquivo
 * .mercado antes de importar (a gravação transacional é do repositório).
 */
export class ListTransferService {
  private readonly lists: ShoppingListRepository
  private readonly prices: PriceRepository

  constructor(lists: ShoppingListRepository, prices: PriceRepository) {
    this.lists = lists
    this.prices = prices
  }

  async getExportData(listId: string): Promise<ListExportData> {
    const opened = await this.lists.getById(listId)
    if (!opened) throw new ShoppingListNotFoundError()
    const observations = await this.prices.list()
    return buildListExportData(opened.list, opened.items, observations)
  }

  /** Valida o conteúdo do arquivo e devolve a prévia para confirmação. */
  parseMercado(text: string): ParsedMercadoFile {
    return parseMercadoFile(text)
  }

  importMercado(parsed: ParsedMercadoFile): Promise<ListImportResult> {
    return this.lists.importMercadoList(parsed)
  }
}
