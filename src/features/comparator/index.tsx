import { Scale } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import PageHeader from '../../components/PageHeader'

function ComparatorPage() {
  return (
    <>
      <PageHeader
        title="Comparador de preços"
        description="Compare valores equivalentes e veja a cobertura de preços da sua cesta."
      />
      <EmptyState
        icon={Scale}
        title="Ainda não há preços para comparar"
        description="Quando houver preços registrados para os seus produtos, a comparação mostrará os valores utilizados, as datas e os itens sem preço."
      />
    </>
  )
}

export default ComparatorPage
