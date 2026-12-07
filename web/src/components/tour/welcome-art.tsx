import { CalendarDays, Check, Video, Wallet } from 'lucide-react'

/** One floating card in the welcome picture, arriving after the one before it. */
function Float({ children, className, delay }: { children: React.ReactNode; className: string; delay: number }) {
  return (
    <div className={`absolute animate-dashboard-chip-in rounded-2xl bg-white shadow-[0_18px_40px_-18px_rgba(12,8,56,0.55)] ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  )
}

/**
 * The picture on the welcome card: a lesson lands on the calendar, the student
 * joins, the payment arrives. Drawn in markup so it stays sharp and weighs
 * nothing. Decorative, so hidden from screen readers.
 */
export function WelcomeArt({ showPaid = true }: { /** Off for people who never see money (invited tutors). */ showPaid?: boolean }) {
  return (
    <div aria-hidden="true" className="relative h-44 overflow-hidden bg-[linear-gradient(135deg,#231d63_0%,#2e2877_45%,#5146b8_100%)] sm:h-52">
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(rgba(255,255,255,0.35)_1px,transparent_1px)] [background-size:18px_18px]" />
      <div className="absolute -right-10 -top-16 size-56 rounded-full bg-dashboard-location/40 blur-3xl" />
      <div className="relative mx-auto h-full w-full max-w-[420px]">
        <Float className="left-1/2 top-9 w-60 -translate-x-1/2 p-3 sm:top-12" delay={80}>
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-dashboard-entity-lesson-tint text-dashboard-entity-lesson"><CalendarDays className="size-5" /></span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-[#1b1c1c]">Algebra with Ada</span>
              <span className="block text-xs text-[#625e6e]">Tuesday · 4:00 PM</span>
            </span>
          </div>
        </Float>
        <Float className="left-3 top-3 flex items-center gap-2 px-3 py-2 sm:left-1 sm:top-5" delay={420}>
          <span className="flex size-6 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Video className="size-3.5" /></span>
          <span className="text-xs font-medium text-[#1b1c1c]">Ada joined</span>
        </Float>
        {showPaid ? <Float className="bottom-4 right-3 flex items-center gap-2 px-3 py-2 sm:bottom-8 sm:right-1" delay={760}>
          <span className="flex size-6 items-center justify-center rounded-full bg-dashboard-warning-surface text-dashboard-warning"><Wallet className="size-3.5" /></span>
          <span className="text-xs font-medium text-[#1b1c1c]">Paid ₦15,000</span>
          <Check className="size-3.5 text-dashboard-success" />
        </Float> : null}
      </div>
    </div>
  )
}
