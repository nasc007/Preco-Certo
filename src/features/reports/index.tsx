import { ChartColumn } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import PageHeader from '../../components/PageHeader'

function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Relatórios"
        description="Uma visão organizada para entender como as despesas de supermercado evoluem."
      />
      <EmptyState
        icon={ChartColumn}
        title="Relatórios disponíveis em uma próxima etapa"
        description="Esta área está reservada para resumos e visualizações baseados nos seus registros reais."
      />
    </>
  )
}

export default ReportsPage
