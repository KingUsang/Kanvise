'use client'

import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'

export const CLOSE_REASONS: Array<[string, string]> = [
  ['trial', 'Trial lesson'],
  ['cut_short', 'Cut short'],
  ['covered', 'Covered in another summary'],
  ['other', 'Other'],
]

/** No summary needed (08 SM-07): Close this lesson without a summary? Reason chips are optional. */
export function CloseWithoutSummaryDialog({ open, onClose, onConfirm }: {
  open: boolean
  onClose: () => void
  onConfirm: (input: { reason: string | null; note: string | null }) => Promise<void>
}) {
  const [reason, setReason] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setPending(true)
    setError(null)
    try {
      await onConfirm({ reason, note: reason === 'other' && note.trim() ? note.trim() : null })
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "We couldn't close this lesson. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Close this lesson without a summary?"
      subtitle="Your student is not told."
      footer={(
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} pending={pending}>Close lesson</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <p className="text-dashboard-muted">The course plan does not change and the reminder stops.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Reason (optional)">
          {CLOSE_REASONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={reason === value}
              onClick={() => setReason(reason === value ? null : value)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-dashboard-small font-semibold focus-visible:outline-2 focus-visible:outline-dashboard-focus ${reason === value ? 'border-dashboard-primary bg-dashboard-primary/10 text-dashboard-primary' : 'border-dashboard-outline text-dashboard-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {reason === 'other' ? (
          <div className="space-y-1.5">
            <label htmlFor="close-note" className="block text-sm font-semibold text-dashboard-foreground">Reason</label>
            <input id="close-note" className={fieldControlClassName} value={note} maxLength={200} onChange={(event) => setNote(event.target.value.slice(0, 200))} />
          </div>
        ) : null}
        {error ? <Alert role="alert">{error}</Alert> : null}
      </div>
    </ModalDialog>
  )
}
