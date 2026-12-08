interface PageHeaderProps {
  title: string
  description: string
  eyebrow?: string
}

function PageHeader({ title, description, eyebrow = 'SEU ESPAÇO DE COMPRAS' }: PageHeaderProps) {
  return (
    <div className="mb-7 sm:mb-9">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.19em] text-leaf">
        {eyebrow}
      </p>
      <h1 className="text-[27px] font-extrabold leading-tight tracking-[-0.045em] text-ink sm:text-[34px]">
        {title}
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-[15px]">
        {description}
      </p>
    </div>
  )
}

export default PageHeader
