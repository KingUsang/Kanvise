import Image from 'next/image'
import type { ReactNode } from 'react'

export const publicCard = 'overflow-hidden rounded-2xl border border-dashboard-outline bg-dashboard-surface'

const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || 'K'

/**
 * The frame around the screens students and payers see: with `side`, a summary
 * panel beside the task (as on the invite page); without it, one small card.
 */
export function PublicFrame({ side, children, footer = 'Powered by Kanvise', wide = false }: {
  side?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  return (
    <main className="min-h-dvh bg-dashboard-page px-4 pb-28 pt-6 sm:py-12">
      <div className={`mx-auto w-full ${wide ? 'max-w-5xl' : side ? 'max-w-3xl' : 'max-w-md'}`}>
        <div className={`animate-fade-in ${publicCard} ${side ? 'md:grid md:grid-cols-[17rem_minmax(0,1fr)]' : ''}`}>
          {side ? <aside className="border-b border-[#dedbec] bg-[#f4f3fa] p-6 md:border-b-0 md:border-r md:p-8">{side}</aside> : null}
          <div className="min-w-0 p-5 sm:p-8">{children}</div>
        </div>
        <p className="mt-6 flex items-center justify-center gap-2 text-center text-dashboard-small text-dashboard-muted">
          <Image src="/brand/kanvise-symbol-indigo.svg" alt="" width={16} height={16} unoptimized />{footer}
        </p>
      </div>
    </main>
  )
}

/** Who and what: the content of the side panel. */
export function Summary({ tutorName, school, title, titleId, children }: {
  tutorName: string
  school?: string
  title: string
  titleId?: string
  children?: ReactNode
}) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-dashboard-entity-lesson-tint font-medium text-dashboard-entity-lesson">{initials(tutorName)}</span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-dashboard-foreground">{tutorName}</p>
          {school && school !== tutorName ? <p className="truncate text-dashboard-small text-dashboard-muted">{school}</p> : null}
        </div>
      </div>
      <h1 id={titleId} className="mt-5 text-2xl font-medium leading-tight tracking-[-.02em] text-[#211969]">{title}</h1>
      {children ? <div className="mt-5 space-y-3 border-t border-[#dedbec] pt-5 text-sm text-dashboard-foreground">{children}</div> : null}
    </div>
  )
}

export function Fact({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2.5">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-dashboard-muted" /><span>{children}</span>
    </p>
  )
}
