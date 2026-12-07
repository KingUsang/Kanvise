'use client'

import { useId, useState } from 'react'
import * as Sentry from '@sentry/nextjs'
import { MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { getApiUrl } from '@/config/api'

type Screenshot = { name: string; content_type: string; data: string }

const inputClassName = 'mt-1.5 w-full rounded-lg border border-[#cfc9d2] bg-white px-3 py-2.5 text-sm text-[#25202d] placeholder:text-[#817b87] outline-none focus:border-[#2e2877] focus:ring-2 focus:ring-[#2e2877]/15'

export function FeedbackDialog({ compact = false }: { compact?: boolean }) {
  const formId = useId()
  const descriptionId = useId()
  const attemptedId = useId()
  const severityId = useId()
  const screenshotId = useId()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'bug' | 'feature'>('bug')
  const [description, setDescription] = useState('')
  const [attempted, setAttempted] = useState('')
  const [severity, setSeverity] = useState('major')
  const [screenshot, setScreenshot] = useState<Screenshot | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle')

  async function pick(file?: File) {
    setFileError(null)
    if (!file) {
      setScreenshot(null)
      return
    }
    if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setScreenshot(null)
      setFileError('Choose a PNG, JPG, or WebP image up to 5 MB.')
      return
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    let binary = ''
    bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
    setScreenshot({ name: file.name, content_type: file.type, data: btoa(binary) })
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setState('sending')
    try {
      const response = await authenticatedApiFetch(`${getApiUrl()}/feedback`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, description, attempted_action: attempted, severity: kind === 'bug' ? severity : undefined, page_url: window.location.href, sentry_event_id: Sentry.lastEventId() || undefined, screenshot }),
      })
      if (!response.ok) throw new Error('Feedback submission failed')
      setDescription('')
      setAttempted('')
      setScreenshot(null)
      setFileError(null)
      setState('idle')
      setOpen(false)
      toast.success(kind === 'bug' ? 'Report received' : 'Suggestion received', {
        description: 'We’ve received it and will get back to you shortly.',
      })
    } catch {
      setState('error')
    }
  }

  return <>
    <button type="button" aria-label="Report a problem" title="Report a problem" onClick={() => { setOpen(true); setState('idle'); setFileError(null) }} className={compact ? 'flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-[#474551] hover:bg-[#f5f3f2] hover:text-[#2e2877] sm:gap-2 sm:px-2.5 sm:text-sm' : 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/72 hover:bg-white/8 hover:text-white'}><MessageCircle size={18} className="shrink-0" aria-hidden="true" />Report a problem</button>
    <ModalDialog
      open={open}
      onClose={() => setOpen(false)}
      busy={state === 'sending'}
      title="Help improve Kanvise"
      subtitle="Tell us what happened or what you would like us to build."
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={state === 'sending'}>Cancel</Button>
          <Button type="submit" form={formId} variant="primary" pending={state === 'sending'} pendingLabel="Sending…">Send report</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <div className="flex gap-2 rounded-xl bg-[#f5f2f7] p-1">
          <button type="button" onClick={() => setKind('bug')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${kind === 'bug' ? 'bg-[#2e2877] text-white shadow-sm' : 'text-[#514c58] hover:bg-white'}`}>Report a problem</button>
          <button type="button" onClick={() => setKind('feature')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${kind === 'feature' ? 'bg-[#2e2877] text-white shadow-sm' : 'text-[#514c58] hover:bg-white'}`}>Suggest a feature</button>
        </div>
        <div className="space-y-4">
          {kind === 'bug' && <label htmlFor={severityId} className="block text-sm font-medium text-[#3d3843]">How serious is it?<select id={severityId} value={severity} onChange={(event) => setSeverity(event.target.value)} className={inputClassName}><option value="blocking">Blocking me</option><option value="major">Major</option><option value="minor">Minor</option></select></label>}
          <label htmlFor={descriptionId} className="block text-sm font-medium text-[#3d3843]">{kind === 'bug' ? 'What happened?' : 'What would make Kanvise better?'}<textarea id={descriptionId} required value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} className={`${inputClassName} min-h-28`} placeholder={kind === 'bug' ? 'Describe the problem as clearly as you can.' : 'Tell us what would help you.'} /></label>
          {kind === 'bug' && <label htmlFor={attemptedId} className="block text-sm font-medium text-[#3d3843]">What were you trying to do? <span className="font-normal text-[#716c76]">(optional)</span><textarea id={attemptedId} value={attempted} onChange={(event) => setAttempted(event.target.value)} maxLength={2000} className={`${inputClassName} min-h-20`} placeholder="For example, I was trying to join a live class." /></label>}
          <label htmlFor={screenshotId} className="block min-w-0 text-sm font-medium text-[#3d3843]">Screenshot <span className="font-normal text-[#716c76]">(optional, PNG, JPG or WebP; up to 5 MB)</span><input id={screenshotId} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = '' }} className="mt-1.5 block min-w-0 max-w-full rounded-lg border border-[#cfc9d2] bg-white px-2 py-2 text-xs text-[#514c58] file:mr-2 file:rounded-md file:border-0 file:bg-[#eeeafb] file:px-2 file:py-1.5 file:text-xs file:font-medium file:text-[#2e2877] sm:px-3 sm:text-sm sm:file:mr-3 sm:file:px-3 sm:file:text-sm" /></label>
        </div>
        {fileError ? <p role="alert" className="text-sm text-[#a6241d]">{fileError}</p> : null}
        {screenshot && <p className="text-xs text-[#514c58]">Attached: {screenshot.name}</p>}
        {state === 'error' && <p role="alert" className="rounded-lg bg-[#fff0ef] px-3 py-2 text-sm text-[#a6241d]">We could not send that report. Please try again.</p>}
      </form>
    </ModalDialog>
  </>
}
