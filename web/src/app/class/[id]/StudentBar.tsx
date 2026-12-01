'use client'

/**
 * CR-04: the slim bar above the room for students. It has the lesson topic, a red Recording dot when the lesson is
 * recorded, who is watching, Report a concern and Leave lesson. There are no hidden people in a lesson.
 */
export default function StudentBar({ title, recorded, adminLine, onReportConcern, onLeave }: {
  title: string
  recorded: boolean
  adminLine: string | null
  onReportConcern: () => void
  onLeave: () => void
}) {
  const quiet = 'dashboard-press inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-[#312783] hover:bg-[#f2f0f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#312783] dark:text-[#e4e1fb] dark:hover:bg-white/10 dark:focus-visible:outline-[#a9a2f0]'
  return (
    <div data-student-bar className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 border-b border-[#e5e1dd] bg-white px-3 font-sans text-[#180d62] dark:border-[#3a3580] dark:bg-[#1b1840] dark:text-white">
      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
      {adminLine ? <p role="status" className="text-sm text-[#474551] dark:text-[#cfcaf8]">{adminLine}</p> : null}
      {recorded ? <p className="flex items-center gap-2 text-sm text-[#474551] dark:text-[#e4e1fb]"><span className="animate-dashboard-live-pulse h-2.5 w-2.5 rounded-full bg-[#d93025] dark:bg-[#ff6b6b]" aria-hidden="true" />Recording</p> : null}
      <button type="button" onClick={onReportConcern} className={quiet}>Report a concern</button>
      <button type="button" onClick={onLeave} className={quiet}>Leave lesson</button>
    </div>
  )
}
