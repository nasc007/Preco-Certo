import type { PageId } from '../../app/navigation'

/**
 * Primeiros passos de quem está começando, em linguagem simples.
 * A decisão do que já foi feito é pura e testável: o checklist do
 * painel marca sozinho conforme os dados reais do aparelho.
 */
export interface GettingStartedData {
  storeCount: number
  listCount: number
  purchaseCount: number
}

export interface GettingStartedStep {
  id: 'store' | 'list' | 'purchase'
  title: string
  description: string
  actionLabel: string
  page: PageId
  done: boolean
}

export function gettingStartedSteps(data: GettingStartedData): GettingStartedStep[] {
  return [
    {
      id: 'store',
      title: 'Cadastre seu primeiro supermercado',
      description: 'É só o nome do mercado onde você costuma comprar.',
      actionLabel: 'Cadastrar supermercado',
      page: 'stores',
      done: data.storeCount > 0,
    },
    {
      id: 'list',
      title: 'Crie sua primeira lista',
      description: 'Monte a lista do que precisa comprar. Já deixamos produtos comuns prontos para escolher.',
      actionLabel: 'Criar lista',
      page: 'lists',
      done: data.listCount > 0,
    },
    {
      id: 'purchase',
      title: 'Registre sua primeira compra',
      description: 'No mercado, abra a lista, toque em “Iniciar compra” e marque o que pegou, com o preço.',
      actionLabel: 'Ver minhas listas',
      page: 'lists',
      done: data.purchaseCount > 0,
    },
  ]
}

/** Checklist só aparece enquanto falta algum passo e não foi dispensado. */
export function shouldShowChecklist(data: GettingStartedData, dismissed: boolean): boolean {
  if (dismissed) return false
  return gettingStartedSteps(data).some((step) => !step.done)
}

export const CHECKLIST_DISMISSED_KEY = 'preco-certo:checklist-dismissed'

interface KeyValueStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function isChecklistDismissed(
  storage: KeyValueStorage | null = defaultStorage(),
): boolean {
  try {
    return storage?.getItem(CHECKLIST_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissChecklist(storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(CHECKLIST_DISMISSED_KEY, '1')
  } catch {
    // Sem armazenamento, o checklist pode voltar — nunca quebrar o app.
  }
}
