import { describe, expect, it } from 'vitest'
import {
  CatalogValidationError,
  normalizeSearchText,
  validateCategoryDraft,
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
})
