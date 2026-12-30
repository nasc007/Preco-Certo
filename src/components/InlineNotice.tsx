import type { ReactNode } from 'react'
import { CircleCheck, CircleAlert, Info } from 'lucide-react'

interface InlineNoticeProps {
  kind: 'success' | 'error' | 'info'
  children: ReactNode
}

function InlineNotice({ kind, children }: InlineNoticeProps) {
  const Icon = kind === 'success' ? CircleCheck : kind === 'error' ? CircleAlert : Info

  return (
    <div className={`inline-notice inline-notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={17} aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

export default InlineNotice
