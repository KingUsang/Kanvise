import { CalendarSync } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** The full-width invitation to connect Calendly, shown above the hours editor. */
export function CalendlyBanner({ onConnect }: { onConnect: () => void }) {
  return (
    <section aria-label="Calendly" className="flex flex-col gap-4 rounded-2xl border border-[#dedbec] bg-[#f4f3fa] p-5 sm:flex-row sm:items-center">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-dashboard-surface text-dashboard-entity-lesson"><CalendarSync className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h2 className="font-medium text-[#211969]">Already use Calendly?</h2>
        <p className="text-dashboard-small text-dashboard-muted">Sync it. Your Calendly times show here, and bookings go into both.</p>
      </div>
      <Button icon={false} fullWidthMobile onClick={onConnect}>Connect Calendly</Button>
    </section>
  )
}
