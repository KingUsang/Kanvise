'use client'

import { useId } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { lightPrimary, lightSecondary } from './classroom-ui'

/**
 * CR-09: an admin who does not teach the lesson confirms they are joining as an admin. They join as Lead (00 section 14b).
 * The Watch option is commented out for now: the server Watch code and the Watch screens stay, only the choice is hidden.
 * To bring it back, restore the radio cards below and pass the chosen mode to onJoin.
 */
export default function AdminJoinDialog({ busy = false, error = null, onJoin, onCancel }: {
  /** Kept so callers do not change. Only used when the Watch option is restored. */
  tutorName?: string | null
  tutorInRoom?: boolean
  busy?: boolean
  error?: string | null
  onJoin: (mode: 'lead' | 'watch') => void
  onCancel: () => void
}) {
  const titleId = useId()
  return (
    <Dialog labelledBy={titleId} onClose={onCancel} className="animate-dashboard-scrim-in fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm" panelClassName="animate-dashboard-dialog-in w-full max-w-md outline-none">
      <div className="max-h-[92dvh] overflow-y-auto rounded-2xl bg-white p-6 font-sans text-[#27242d] shadow-2xl dark:border dark:border-[#3a3580] dark:!bg-[#1b1840] dark:text-[#ece9fb]">
        <h1 id={titleId} className="text-lg font-medium text-[#180d62] dark:text-white">Join as an admin?</h1>
        <p className="mt-2 text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">You&apos;re joining as an admin, not as this lesson&apos;s tutor, so your attendance won&apos;t count toward the tutor&apos;s.</p>
        {/* Watch option hidden for now (CR-09). Lead only.
        <fieldset className="mt-4 space-y-2">
          <legend className="sr-only">How do you want to join?</legend>
          Lead radio card, and Watch radio card when the tutor is in the room.
        </fieldset>
        */}
        {error ? <p role="alert" className="mt-3 text-sm text-[#ba1a1a] dark:text-[#ff8a8a]">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className={lightSecondary}>Cancel</button>
          <button type="button" onClick={() => onJoin('lead')} disabled={busy} className={lightPrimary}>{busy ? 'Joining…' : 'Join as admin'}</button>
        </div>
      </div>
    </Dialog>
  )
}
