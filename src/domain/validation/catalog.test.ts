import { describe, expect, it } from 'vitest'
import {
  CatalogValidationError,
  normalizeSearchText,
  parsePriceInputToCents,
  validateCategoryDraft,
  validatePriceObservationDraft,
  validateProductDraft,
  validateStoreDraft,
} from './catalog'

describe('catalog validation', () => {
  it('requires a product name and validates presentation size, unit and barcode', () => {
    expect(() =>
      validateProductDraft({
        name: ' ',
        presentations: [
          { packageQuantity: 0, packageUnit: 'kg' },
          { packageQuantity: 1.5, packageUnit: 'unidade', barcode: 'abc' },
        ],
      }),
    ).toThrow(CatalogValidationError)
  })

  it('accepts multiple commercial presentations with valid optional barcodes', () => {
    const product = validateProductDraft({
      name: ' Café Marca X ',
      brand: ' Marca X ',
      presentations: [
        { packageQuantity: 250, packageUnit: 'g', barcode: '78912345' },
        { packageQuantity: 1, packageUnit: 'kg' },
      ],
    })

    expect(product).toMatchObject({
      name: 'Café Marca X',
      brand: 'Marca X',
      presentations: [
        { packageQuantity: 250, packageUnit: 'g', barcode: '78912345' },
        { packageQuantity: 1, packageUnit: 'kg' },
      ],
    })
  })

  it('normalizes category and store text while enforcing required names', () => {
    expect(validateCategoryDraft({ name: '  Mercearia  ' })).toEqual({ name: 'Mercearia' })
    expect(validateStoreDraft({ name: ' Mercado Central ', locationLabel: ' Centro ' })).toEqual({
      name: 'Mercado Central',
      locationLabel: 'Centro',
    })
    expect(() => validateCategoryDraft({ name: '' })).toThrow(CatalogValidationError)
    expect(() => validateStoreDraft({ name: '   ' })).toThrow(CatalogValidationError)
  })

  it('search normalization ignores accents and case', () => {
    expect(normalizeSearchText('  AÇOUGUE  ')).toBe('acougue')
  })

  it('parses Brazilian price input into integer cents without accepting invalid values', () => {
    expect(parsePriceInputToCents('12,50')).toBe(1250)
    expect(parsePriceInputToCents('1.234,56')).toBe(123456)
    expect(parsePriceInputToCents('R$ 8.90')).toBe(890)
    expect(parsePriceInputToCents('0')).toBeUndefined()
    expect(parsePriceInputToCents('10,999')).toBeUndefined()
  })

  it('validates a price observation without allowing invalid dates or amounts', () => {
    const today = new Date().toISOString().slice(0, 10)
    expect(validatePriceObservationDraft({
      productId: 'product',
      presentationId: 'presentation',
      storeId: 'store',
      priceCents: 1299,
      observedAt: today,
      notes: '  oferta  ',
    })).toMatchObject({ priceCents: 1299, notes: 'oferta' })

    expect(() => validatePriceObservationDraft({
      productId: 'product',
      presentationId: 'presentation',
      storeId: 'store',
      priceCents: 0,
      observedAt: '2026-02-31',
    })).toThrow(CatalogValidationError)
  })
})
