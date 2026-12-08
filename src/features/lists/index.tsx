import { ClipboardList } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import PageHeader from '../../components/PageHeader'

function ListsPage() {
  return (
    <>
      <PageHeader
        title="Minhas listas"
        description="Planeje suas próximas compras e mantenha tudo o que precisa em um só lugar."
      />
      <EmptyState
        icon={ClipboardList}
        title="Suas listas começam aqui"
        description="Quando a organização de listas estiver disponível, suas listas de compras aparecerão nesta área."
      />
    </>
  )
}

export default ListsPage
