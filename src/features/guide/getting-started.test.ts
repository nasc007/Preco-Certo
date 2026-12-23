import { describe, expect, it } from 'vitest'
import {
  dismissChecklist,
  gettingStartedSteps,
  isChecklistDismissed,
  shouldShowChecklist,
} from './getting-started'
import { dismissTip, isTipDismissed } from '../../components/Tip'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('checklist de primeiros passos', () => {
  it('usuário novo: nenhum passo feito e checklist aparece', () => {
    const data = { storeCount: 0, listCount: 0, purchaseCount: 0 }
    expect(gettingStartedSteps(data).map((step) => step.done)).toEqual([false, false, false])
    expect(shouldShowChecklist(data, false)).toBe(true)
  })

  it('marca sozinho o que já foi feito', () => {
    const data = { storeCount: 1, listCount: 2, purchaseCount: 0 }
    expect(gettingStartedSteps(data).map((step) => step.done)).toEqual([true, true, false])
    expect(shouldShowChecklist(data, false)).toBe(true)
  })

  it('some quando tudo estiver feito', () => {
    const data = { storeCount: 1, listCount: 1, purchaseCount: 1 }
    expect(gettingStartedSteps(data).every((step) => step.done)).toBe(true)
    expect(shouldShowChecklist(data, false)).toBe(false)
  })

  it('dispensado não volta', () => {
    const storage = memoryStorage()
    expect(isChecklistDismissed(storage)).toBe(false)
    dismissChecklist(storage)
    expect(isChecklistDismissed(storage)).toBe(true)
    expect(
      shouldShowChecklist({ storeCount: 0, listCount: 0, purchaseCount: 0 }, true),
    ).toBe(false)
  })

  it('cada passo leva à tela certa', () => {
    const steps = gettingStartedSteps({ storeCount: 0, listCount: 0, purchaseCount: 0 })
    expect(steps.map((step) => step.page)).toEqual(['stores', 'lists', 'lists'])
  })
})

describe('dicas dispensáveis', () => {
  it('dica fechada não volta; outras dicas continuam', () => {
    const storage = memoryStorage()
    expect(isTipDismissed('item-avulso', storage)).toBe(false)
    dismissTip('item-avulso', storage)
    expect(isTipDismissed('item-avulso', storage)).toBe(true)
    expect(isTipDismissed('preco-anotado-nao-e-gasto', storage)).toBe(false)
  })
})
