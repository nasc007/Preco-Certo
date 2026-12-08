import { ShoppingBasket } from 'lucide-react'

interface BrandProps {
  compact?: boolean
}

function Brand({ compact = false }: BrandProps) {
  return (
    <div className="flex items-center gap-3">
      <span className="brand-mark" aria-hidden="true">
        <ShoppingBasket size={21} strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[17px] font-extrabold tracking-[-0.04em] text-ink">
            preço<span className="text-leaf">certo</span>
          </span>
          <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.17em] text-muted">
            compras conscientes
          </span>
        </span>
      )}
    </div>
  )
}

export default Brand
