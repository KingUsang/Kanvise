'use client'

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Copy, MessageCircle, RefreshCw } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button, LinkButton } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useActiveAccountId } from '@/lib/account-preference'
import { fetchOpenLink, renewOpenLink } from '@/lib/classroom-api'
import { whatsappShareUrl } from '@/lib/payments-api'
import { toast } from '@/lib/toast'
import { ClassroomLinkButton } from '@/components/classroom/classroom-link'

/** The shared link of a lesson, with Copy and WhatsApp, and the plain truth about who can use it. */
export function OpenLinkPanel({ url, title, record = false, onNewLink }: { url: string; title: string; record?: boolean; onNewLink?: () => Promise<void> }) {
  const [copied, setCopied] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [pending, setPending] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.info("We couldn't copy the link. Select it and copy it by hand.")
    }
  }

  return (
    <div className="animate-dashboard-status-in space-y-3 rounded-dashboard-control border border-dashboard-primary/15 bg-dashboard-primary/5 p-3">
      <input readOnly aria-label="Lesson link" value={url} onFocus={(event) => event.currentTarget.select()} className={`${fieldControlClassName} min-h-11 w-full bg-dashboard-surface text-dashboard-small`} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copy()} className="flex-1">
          {copied ? <Check aria-hidden="true" className="size-4 animate-dashboard-pop" /> : <Copy aria-hidden="true" className="size-4" />}{copied ? 'Copied' : 'Copy link'}
        </Button>
        <LinkButton href={whatsappShareUrl(`Join my lesson, ${title}: ${url}`)} variant="outline" target="_blank" rel="noopener noreferrer" className="flex-1"><MessageCircle aria-hidden="true" className="size-4" />WhatsApp</LinkButton>
      </div>
      <p className="sr-only" role="status">{copied ? 'Link copied' : ''}</p>
      <p className="text-dashboard-secondary text-dashboard-muted">Anyone with this link can join once you start, so share it only with your students. {record ? 'This lesson will be recorded: each person agrees before they join.' : "This lesson won't be recorded."}</p>
      {onNewLink ? (
        <>
          <button type="button" onClick={() => setRenewing(true)} className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-small font-medium text-dashboard-primary hover:underline"><RefreshCw aria-hidden="true" className="size-4" />Get a new link</button>
          <AlertDialog
            open={renewing}
            title="Get a new link?"
            description="The old link stops working at once. People who already joined keep their place."
            confirmLabel="Get a new link"
            tone="primary"
            pending={pending}
            onCancel={() => setRenewing(false)}
            onConfirm={async () => {
              setPending(true)
              try { await onNewLink() } catch { toast.info("We couldn't make a new link. Try again.") } finally { setPending(false); setRenewing(false) }
            }}
          />
        </>
      ) : null}
    </div>
  )
}

/** What the wizard shows after making a lesson with nobody on it. */
export function LessonLinkReady({ lessonId, title, now, load = fetchOpenLink, onDone }: {
  lessonId: string
  title: string
  /** The lesson starts now, so going in is the main thing to do. */
  now: boolean
  load?: (lessonId: string) => Promise<{ url: string | null; record?: boolean }>
  onDone: () => void
}) {
  const [state, setState] = useState<{ url: string | null; record?: boolean } | 'loading' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    load(lessonId).then((result) => { if (current) setState(result) }, () => { if (current) setState('error') })
    return () => { current = false }
  }, [lessonId, attempt, load])

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="animate-dashboard-pop inline-flex size-10 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Check className="size-5" /></span>
        <div>
          <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Your lesson is ready</h3>
          <p className="text-dashboard-small text-dashboard-muted">Send this link to whoever is joining.</p>
        </div>
      </div>
      {state === 'loading' ? (
        <SkeletonGroup label="Making your link" className="space-y-2"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></SkeletonGroup>
      ) : state === 'error' || !state.url ? (
        <Alert role="alert">
          <p>We couldn&apos;t make the link. The lesson is saved.</p>
          <Button variant="outline" className="mt-2" onClick={() => { setState('loading'); setAttempt((current) => current + 1) }}>Try again</Button>
        </Alert>
      ) : <OpenLinkPanel url={state.url} title={title} record={state.record} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onDone}>Done</Button>
        <ClassroomLinkButton href={`/class/${lessonId}`}>{now ? 'Start lesson' : 'Open classroom'}</ClassroomLinkButton>
      </div>
    </div>
  )
}

/** The lesson page's shared link. Renders nothing for a lesson that has none. */
export function LessonOpenLink({ lessonId, title }: { lessonId: string; title: string }) {
  const accountId = useActiveAccountId()
  const query = useQuery({ queryKey: ['lesson-open-link', accountId ?? null, lessonId], queryFn: () => fetchOpenLink(lessonId) })
  if (!query.data?.url) return null
  return (
    <div className="mb-3">
      <OpenLinkPanel url={query.data.url} title={title} record={query.data.record} onNewLink={async () => { await renewOpenLink(lessonId); await query.refetch(); toast.success('New link made. The old one no longer works.') }} />
    </div>
  )
}
