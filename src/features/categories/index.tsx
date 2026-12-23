import { useCallback, useEffect, useState } from 'react'
import InlineNotice from '../../components/InlineNotice'
import PageHeader from '../../components/PageHeader'
import { catalogService } from '../../app/container'
import type { CatalogProduct, Category } from '../../domain/entities/catalog'
import CategoryManager, { type CategoryNotice } from '../products/CategoryManager'

function CategoriesPage() {
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState<CategoryNotice | null>(null)

  const reload = useCallback(async () => {
    setLoadError('')
    setLoading(true)
    try {
      const [nextProducts, nextCategories] = await Promise.all([
        catalogService.listProducts({ status: 'all' }),
        catalogService.listCategories('all'),
      ])
      setProducts(nextProducts)
      setCategories(nextCategories)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar as categorias.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return (
    <>
      <PageHeader
        title="Categorias"
        description="Crie e organize as categorias dos seus produtos, como Mercearia, Bebidas ou Limpeza."
      />
      {notice && (
        <div className="mb-5">
          <InlineNotice kind={notice.kind}>{notice.text}</InlineNotice>
        </div>
      )}
      {loadError && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <InlineNotice kind="error">{loadError}</InlineNotice>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            Tentar novamente
          </button>
        </div>
      )}
      <CategoryManager
        categories={categories}
        products={products}
        loading={loading}
        onReload={reload}
        onNotice={setNotice}
      />
    </>
  )
}

export default CategoriesPage
