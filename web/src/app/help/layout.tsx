import Link from 'next/link'
import { SUPPORT_EMAIL } from '@/content/help'

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-dashboard-page font-sans text-dashboard-foreground">
      <a
        href="#help-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-dashboard-control focus:bg-dashboard-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to help content
      </a>
      <header className="sticky top-0 z-30 border-b border-dashboard-outline bg-dashboard-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-5">
          <Link
            href="/help"
            className="flex min-h-11 items-center gap-2 rounded-dashboard-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
            <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-7 w-auto shrink-0" />
            <span className="text-lg font-medium tracking-tight text-dashboard-primary">
              Kanvise <span className="text-dashboard-muted">Help</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/help/classroom-help"
              className="hidden min-h-11 items-center rounded-dashboard-control px-3 text-sm font-medium text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground sm:inline-flex"
            >
              Classroom help
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
            >
              Open Kanvise
            </Link>
          </div>
        </div>
      </header>
      <main id="help-main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <footer className="border-t border-dashboard-outline bg-dashboard-surface px-5 py-8 text-center text-sm text-dashboard-muted">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
          <p>
            Still stuck? Email{' '}
            <a className="font-medium text-dashboard-primary underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
              {SUPPORT_EMAIL}
            </a>{' '}
            and a person will answer.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
            <Link href="/help" className="hover:text-dashboard-primary hover:underline">All guides</Link>
            <Link href="/help/classroom-help" className="hover:text-dashboard-primary hover:underline">Classroom help</Link>
            <Link href="/help/share/join-your-lesson" className="hover:text-dashboard-primary hover:underline">Student join guide</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
