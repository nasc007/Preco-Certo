import { Package } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import PageHeader from '../../components/PageHeader'

function ProductsPage() {
  return (
    <>
      <PageHeader
        title="Produtos"
        description="Monte um catálogo pessoal com marcas, apresentações e tamanhos que você costuma comprar."
      />
      <EmptyState
        icon={Package}
        title="Seu catálogo está vazio"
        description="Os produtos cadastrados por você serão exibidos aqui, com suas diferentes apresentações e unidades."
      />
    </>
  )
}

export default ProductsPage
