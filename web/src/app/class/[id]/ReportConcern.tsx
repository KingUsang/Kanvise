'use client'

import { useId, useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { toast } from '@/lib/toast'
import { lightPrimary, lightSecondary } from './classroom-ui'

export const CONCERN_LIMIT = 2000

/**
 * CR-13: Report a concern. The lesson keeps running. In an agency the default is the agency's admins; an independent
 * tutor's lesson goes to Kanvise support only. `send` rejects with a message that is safe to show.
 */
export default function ReportConcern({ toAdmins, send, onClose }: {
  /** True when the agency has admins who can read it. Otherwise only Kanvise support is offered. */
  toAdmins: boolean
  send: (input: { what_happened: string; send_to: 'admins' | 'support' }) => Promise<unknown>
  onClose: () => void
}) {
  const titleId = useId()
  const [text, setText] = useState('')
  const [target, setTarget] = useState<'admins' | 'support'>(toAdmins ? 'admins' : 'support')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await send({ what_happened: text.trim(), send_to: target })
      toast.success('Sent. Thank you for telling us.')
      onClose()
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "We couldn't send your concern. Try again.")
      setBusy(false)
    }
  }

  const choice = (value: 'admins' | 'support', label: string) => (
    <label className={`dashboard-press flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm font-medium ${target === value ? 'border-[#312783] bg-[#f3f1ff] text-[#180d62] dark:border-[#a9a2f0] dark:bg-[#26225a] dark:text-white' : 'border-[#d8d3d0] bg-white text-[#27242d] dark:border-[#3a3580] dark:!bg-[#14112e] dark:text-[#ece9fb]'}`}>
      <input type="radio" name="concern-target" checked={target === value} onChange={() => setTarget(value)} className="h-5 w-5 accent-[#312783] dark:accent-[#a9a2f0]" />
      {label}
    </label>
  )

  return (
    <Dialog labelledBy={titleId} onClose={onClose} className="animate-dashboard-scrim-in fixed inset-0 z-[100000] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm" panelClassName="animate-dashboard-dialog-in w-full max-w-md outline-none">
      <div className="max-h-[92dvh] overflow-y-auto rounded-2xl bg-white p-6 font-sans text-[#27242d] shadow-2xl dark:border dark:border-[#3a3580] dark:!bg-[#1b1840] dark:text-[#ece9fb]">
        <h1 id={titleId} className="text-lg font-medium text-[#180d62] dark:text-white">Report a concern</h1>
        <p className="mt-1 text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">Tell us what happened. Only the people below will see it.</p>
        <label className="mt-4 block text-sm font-semibold">
          What happened
          <textarea
            value={text} onChange={(event) => setText(event.target.value.slice(0, CONCERN_LIMIT))} rows={5} required aria-required="true" maxLength={CONCERN_LIMIT}
            className="mt-2 w-full rounded-lg border border-[#8b8580] bg-white p-3 text-base font-normal text-[#27242d] focus:border-[#312783] focus:outline-none dark:border-[#4a4590] dark:!bg-[#14112e] dark:text-[#ece9fb] dark:focus:border-[#a9a2f0]"
          />
          <span className="mt-1 block text-xs font-normal text-[#66616c] dark:text-[#b9b3f0]">{text.length} of {CONCERN_LIMIT.toLocaleString('en-US')}</span>
        </label>
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">Send to</legend>
          <div className="mt-2 space-y-2">
            {toAdmins ? choice('admins', "Your agency's admins") : null}
            {choice('support', 'Kanvise support')}
          </div>
        </fieldset>
        <p className="mt-4 text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">If someone is in danger now, call your local emergency number first.</p>
        {error ? <p role="alert" className="mt-3 text-sm text-[#ba1a1a] dark:text-[#ff8a8a]">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={lightSecondary}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={!text.trim() || busy} className={lightPrimary}>{busy ? 'Sending…' : 'Send'}</button>
        </div>
      </div>
    </Dialog>
  )
}
