import { Store } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import PageHeader from '../../components/PageHeader'

function StoresPage() {
  return (
    <>
      <PageHeader
        title="Supermercados"
        description="Acompanhe os estabelecimentos onde você encontra seus produtos."
      />
      <EmptyState
        icon={Store}
        title="Nenhum supermercado cadastrado"
        description="Os estabelecimentos que você adicionar aparecerão aqui para organizar preços e compras."
      />
    </>
  )
}

export default StoresPage
