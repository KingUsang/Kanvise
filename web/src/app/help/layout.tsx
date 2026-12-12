import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { SUPPORT_EMAIL } from '@/content/help'

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-dashboard-page font-sans text-dashboard-foreground">
      <header className="sticky top-0 z-30 border-b border-dashboard-outline bg-dashboard-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/help" className="flex min-h-11 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
            <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-7 w-auto" />
            <span className="text-lg font-medium tracking-tight text-dashboard-primary">
              Kanvise <span className="text-dashboard-muted">Help</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/help/classroom-help"
              className="hidden min-h-11 items-center rounded-dashboard-control px-3 text-sm font-medium text-dashboard-muted transition hover:bg-dashboard-surface-hover hover:text-dashboard-foreground sm:inline-flex"
            >
              Classroom help
            </Link>
            <a
              href="/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60]"
            >
              <span>Open Kanvise</span>
              <ExternalLink aria-hidden="true" className="size-3.5" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-dashboard-outline bg-dashboard-surface px-5 py-8 text-center text-sm text-dashboard-muted">
        Still stuck? Email{' '}
        <a className="font-medium text-dashboard-primary underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
          {SUPPORT_EMAIL}
        </a>{' '}
        and a person will answer.
      </footer>
    </div>
  )
}
