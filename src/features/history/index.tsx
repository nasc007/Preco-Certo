import { ReceiptText } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import PageHeader from '../../components/PageHeader'

function HistoryPage() {
  return (
    <>
      <PageHeader
        title="Histórico de compras"
        description="Consulte compras realizadas e acompanhe os gastos por supermercado."
      />
      <EmptyState
        icon={ReceiptText}
        title="Seu histórico aparecerá aqui"
        description="As compras que você registrar, com seus itens, datas e estabelecimentos, formarão seu histórico financeiro."
      />
    </>
  )
}

export default HistoryPage
