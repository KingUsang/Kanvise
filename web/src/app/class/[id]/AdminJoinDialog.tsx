'use client'

import { useId, useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { lightPrimary, lightSecondary } from './classroom-ui'

/**
 * CR-09: an admin who does not teach the lesson chooses how to come in. Lead is selected to start with (00 section 14b).
 * Watch is offered only while the tutor is already in the lesson.
 */
export default function AdminJoinDialog({ tutorName, tutorInRoom, busy = false, error = null, onJoin, onCancel }: {
  tutorName: string | null
  tutorInRoom: boolean
  busy?: boolean
  error?: string | null
  onJoin: (mode: 'lead' | 'watch') => void
  onCancel: () => void
}) {
  const [mode, setMode] = useState<'lead' | 'watch'>('lead')
  const titleId = useId()
  const name = tutorName || 'The tutor'
  const option = (value: 'lead' | 'watch', title: string, text: string) => (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-left ${mode === value ? 'border-[#312783] bg-[#f3f1ff]' : 'border-[#d8d3d0] bg-white'}`}>
      <input type="radio" name="admin-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1 h-5 w-5 shrink-0 accent-[#312783]" />
      <span><span className="block text-sm font-semibold text-[#180d62]">{title}</span><span className="mt-0.5 block text-sm leading-5 text-[#474551]">{text}</span></span>
    </label>
  )
  return (
    <Dialog labelledBy={titleId} onClose={onCancel} closeOnBack className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" panelClassName="w-full max-w-md outline-none">
      <div className="max-h-[92dvh] overflow-y-auto rounded-2xl bg-white p-6 font-sans text-[#27242d] shadow-2xl">
        <h1 id={titleId} className="text-lg font-bold text-[#180d62]">Join as an admin?</h1>
        <p className="mt-2 text-sm leading-6 text-[#474551]">You&apos;re joining as an admin, not as this lesson&apos;s tutor, so your attendance won&apos;t count toward the tutor&apos;s. If you teach this lesson, switch to your Tutor role in the account menu.</p>
        <fieldset className="mt-4 space-y-2">
          <legend className="sr-only">How do you want to join?</legend>
          {option('lead', 'Lead', 'Start, end and run the lesson, present files and share your screen. Shown as Admin, leads the room.')}
          {tutorInRoom ? (
            <>
              {option('watch', 'Watch', 'Camera and microphone off. Everyone in the lesson sees that you\u2019re watching.')}
              <p className="text-sm leading-5 text-[#66616c]">{name} is teaching. Choose Watch to sit in without taking over.</p>
            </>
          ) : null}
        </fieldset>
        {error ? <p role="alert" className="mt-3 text-sm text-[#ba1a1a]">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className={lightSecondary}>Cancel</button>
          <button type="button" onClick={() => onJoin(mode)} disabled={busy} className={lightPrimary}>{busy ? 'Joining…' : 'Join as admin'}</button>
        </div>
      </div>
    </Dialog>
  )
}
