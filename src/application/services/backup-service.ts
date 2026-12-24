import type { PriceCertoDatabase } from '../../infrastructure/db/database'

/**
 * Backup completo e restauração (Etapa 6).
 *
 * O backup é um JSON versionado com TODAS as tabelas locais — incluindo
 * compras e gastos. É privado: diferente do arquivo `.mercado` (Etapa 5),
 * que leva só uma lista e pode ser compartilhado.
 *
 * Restauração: validação completa antes de gravar (formato, versão,
 * estrutura, IDs únicos e relacionamentos) e gravação em uma única
 * transação que substitui os dados atuais — tudo ou nada; se algo
 * falhar, os dados atuais ficam intactos. IDs e relacionamentos são
 * preservados exatamente como estavam no backup.
 */
export const BACKUP_FORMAT = 'preco-certo.backup'
export const BACKUP_VERSION = 1
/** Versão atual do schema Dexie (database.ts). */
export const BACKUP_SCHEMA_VERSION = 5
export const BACKUP_MAX_BYTES = 20 * 1024 * 1024
const BACKUP_MAX_RECORDS = 100_000

export const BACKUP_TABLES = [
  'categories',
  'products',
  'productPresentations',
  'stores',
  'shoppingLists',
  'shoppingListItems',
  'priceObservations',
  'purchases',
  'purchaseItems',
] as const

export type BackupTable = (typeof BACKUP_TABLES)[number]
export type BackupData = Record<BackupTable, Array<Record<string, unknown>>>

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  schemaVersion: number
  exportedAt: string
  data: BackupData
}

export interface BackupSummary {
  exportedAt: string
  counts: Record<BackupTable, number>
  totalRecords: number
}

export const BACKUP_TABLE_LABELS: Record<BackupTable, string> = {
  categories: 'Categorias',
  products: 'Produtos',
  productPresentations: 'Apresentações',
  stores: 'Supermercados',
  shoppingLists: 'Listas',
  shoppingListItems: 'Itens de lista',
  priceObservations: 'Preços observados',
  purchases: 'Compras',
  purchaseItems: 'Itens comprados',
}

export function backupFileName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}`
  return `preco-certo-backup-${day}-${time}.json`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(message: string): never {
  throw new Error(message)
}

/** Valida um objeto já lido do arquivo e devolve o backup tipado. */
export function parseBackup(value: unknown): BackupFile {
  if (!isRecord(value)) fail('Este arquivo não é um backup do Preço Certo.')
  if (value.format !== BACKUP_FORMAT) {
    fail(
      'Este arquivo não é um backup completo do Preço Certo. ' +
        'Arquivos .mercado servem para importar uma lista, em Minhas listas.',
    )
  }
  if (typeof value.version !== 'number' || !Number.isInteger(value.version) || value.version < 1) {
    fail('Backup com versão inválida. Gere um novo backup no aplicativo.')
  }
  if (value.version > BACKUP_VERSION) {
    fail('Este backup foi gerado por uma versão mais nova do Preço Certo. Atualize o aplicativo e tente de novo.')
  }
  if (typeof value.exportedAt !== 'string' || Number.isNaN(Date.parse(value.exportedAt))) {
    fail('Backup sem data de exportação válida.')
  }
  if (!isRecord(value.data)) fail('Backup sem os dados. O arquivo pode estar incompleto.')

  const data = {} as BackupData
  let total = 0
  for (const table of BACKUP_TABLES) {
    const rows = value.data[table]
    if (!Array.isArray(rows)) fail(`Backup incompleto: falta a parte de ${BACKUP_TABLE_LABELS[table].toLowerCase()}.`)
    const ids = new Set<string>()
    for (const row of rows) {
      if (!isRecord(row) || typeof row.id !== 'string' || row.id.length === 0) {
        fail(`Backup com registro inválido em ${BACKUP_TABLE_LABELS[table].toLowerCase()}.`)
      }
      if (ids.has(row.id)) fail(`Backup com registro repetido em ${BACKUP_TABLE_LABELS[table].toLowerCase()}.`)
      ids.add(row.id)
    }
    total += rows.length
    data[table] = rows as Array<Record<string, unknown>>
  }
  if (total > BACKUP_MAX_RECORDS) fail('Este backup é grande demais para restaurar aqui.')

  validateRelationships(data)

  return {
    format: BACKUP_FORMAT,
    version: value.version,
    schemaVersion: typeof value.schemaVersion === 'number' ? value.schemaVersion : BACKUP_SCHEMA_VERSION,
    exportedAt: value.exportedAt,
    data,
  }
}

function validateRelationships(data: BackupData): void {
  const ids = (table: BackupTable) => new Set(data[table].map((row) => row.id as string))
  const categories = ids('categories')
  const products = ids('products')
  const presentations = ids('productPresentations')
  const stores = ids('stores')
  const lists = ids('shoppingLists')
  const purchases = ids('purchases')

  const check = (table: BackupTable, field: string, known: Set<string>, required: boolean) => {
    for (const row of data[table]) {
      const reference = row[field]
      if (reference === undefined || reference === null) {
        if (required) fail(`Backup com registro sem vínculo em ${BACKUP_TABLE_LABELS[table].toLowerCase()}.`)
        continue
      }
      if (typeof reference !== 'string' || !known.has(reference)) {
        fail(`Backup com vínculo quebrado em ${BACKUP_TABLE_LABELS[table].toLowerCase()}. O arquivo pode estar incompleto.`)
      }
    }
  }

  check('products', 'categoryId', categories, false)
  check('productPresentations', 'productId', products, true)
  check('shoppingListItems', 'listId', lists, true)
  check('shoppingListItems', 'productId', products, false)
  check('shoppingListItems', 'presentationId', presentations, false)
  check('priceObservations', 'productId', products, true)
  check('priceObservations', 'presentationId', presentations, true)
  check('priceObservations', 'storeId', stores, true)
  check('purchases', 'storeId', stores, true)
  check('purchases', 'sourceListId', lists, false)
  check('purchaseItems', 'purchaseId', purchases, true)
  check('purchaseItems', 'productId', products, false)
  check('purchaseItems', 'presentationId', presentations, false)
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  const counts = {} as Record<BackupTable, number>
  let totalRecords = 0
  for (const table of BACKUP_TABLES) {
    counts[table] = backup.data[table].length
    totalRecords += counts[table]
  }
  return { exportedAt: backup.exportedAt, counts, totalRecords }
}

export class BackupService {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase) {
    this.db = db
  }

  private tables() {
    return BACKUP_TABLES.map((table) => this.db[table])
  }

  async exportBackup(now = new Date()): Promise<BackupFile> {
    const data = {} as BackupData
    await this.db.transaction('r', this.tables(), async () => {
      for (const table of BACKUP_TABLES) {
        data[table] = (await this.db[table].toArray()) as unknown as Array<Record<string, unknown>>
      }
    })
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      data,
    }
  }

  /**
   * Substitui todos os dados atuais pelos do backup, em uma única
   * transação: qualquer falha desfaz tudo e os dados atuais permanecem.
   */
  async restoreBackup(backup: BackupFile): Promise<BackupSummary> {
    // Revalida mesmo que a interface já tenha validado na prévia.
    const validated = parseBackup(backup)
    await this.db.transaction('rw', this.tables(), async () => {
      for (const table of BACKUP_TABLES) {
        await this.db[table].clear()
      }
      for (const table of BACKUP_TABLES) {
        const rows = validated.data[table]
        if (rows.length > 0) {
          const tableRef = this.db[table] as unknown as {
            bulkAdd: (items: Array<Record<string, unknown>>) => Promise<unknown>
          }
          await tableRef.bulkAdd(rows)
        }
      }
    })
    return summarizeBackup(validated)
  }

  /** Apaga todos os registros guardados neste aparelho/navegador. */
  eraseAllData(): Promise<void> {
    return this.db.eraseAllData()
  }
}
