import type { ReactNode } from 'react'

/** The calm frame around every payer screen: one column, readable on a phone opened from WhatsApp. */
export function PayShell({ children, tutor }: { children: ReactNode; tutor?: { name: string; school: string } | null }) {
  return (
    <main className="min-h-dvh bg-dashboard-page px-4 pb-28 pt-8 sm:pb-12 sm:pt-14">
      <div className="mx-auto w-full max-w-md space-y-6">
        {tutor ? (
          <header className="flex items-center gap-3">
            <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-lg font-medium text-on-primary">{tutor.name.trim().charAt(0).toUpperCase() || 'K'}</span>
            <div className="min-w-0">
              <p className="truncate font-medium text-dashboard-foreground">{tutor.name}</p>
              {tutor.school && tutor.school !== tutor.name ? <p className="truncate text-dashboard-small text-dashboard-muted">{tutor.school}</p> : null}
            </div>
          </header>
        ) : null}
        {children}
        <p className="text-center text-dashboard-small text-dashboard-muted">Payments by Paystack. Kanvise never sees your card.</p>
      </div>
    </main>
  )
}
