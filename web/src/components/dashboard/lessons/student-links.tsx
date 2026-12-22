'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Mail, MessageCircle, MoreHorizontal } from 'lucide-react'
import { AlertDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { Menu } from '@/components/ui/menu'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useActiveAccountId } from '@/lib/account-preference'
import { fetchClassroomLinks, fetchNewLink, markLinkShared, type LinkItem } from '@/lib/classroom-api'
import { toast } from '@/lib/toast'

export type StudentLinksState = {
  kind: 'loading' | 'error' | 'ready'
  items: Record<string, LinkItem>
  online: boolean
  onRetry: () => void
  /** Copy, WhatsApp or Email was pressed for this student (Links to send). */
  onShared: (studentId: string) => void
  /** Get a new link: the old one stops working at once (05 LP-05). */
  onNewLink: (studentId: string) => Promise<void>
  /** Opens the Edit students dialog, where a student is removed from this lesson. */
  onRemove: () => void
}

const actionClass = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-dashboard-control border border-dashboard-outline px-3 text-dashboard-small font-medium text-dashboard-foreground hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus'

/**
 * One student's personal link (05 LP-05): the link, Copy, WhatsApp and Email, the honest line about who can use it,
 * and Get a new link. Email shows when the student has an email; a student without one always gets WhatsApp.
 */
export function StudentLinkBlock({ studentId, firstName, links }: { studentId: string; firstName: string; links: StudentLinksState }) {
  const [renewing, setRenewing] = useState(false)
  const [pending, setPending] = useState(false)
  if (links.kind === 'loading') {
    return <SkeletonGroup label={`Loading ${firstName}'s link`} className="mt-1 space-y-2"><Skeleton className="h-11 w-full" /></SkeletonGroup>
  }
  if (links.kind === 'error') {
    return (
      <p role="alert" className="mt-1 text-dashboard-secondary text-dashboard-danger">
        We couldn&apos;t load {firstName}&apos;s link.{' '}
        <button type="button" onClick={links.onRetry} className="inline-flex min-h-11 items-center font-medium text-dashboard-primary underline">Try again</button>
      </p>
    )
  }
  const link = links.items[studentId]
  if (!link) return null
  // A student with no email always gets a WhatsApp button: their own chat when the phone
  // number is known, otherwise WhatsApp's share screen to pick them (redesign Phase 3).
  const whatsapp = link.whatsapp_url || (link.email_url ? null : `https://wa.me/?text=${encodeURIComponent(link.message || link.url)}`)
  const copy = async () => {
    const text = link.email_url ? link.url : (link.message || link.url)
    try {
      await navigator.clipboard.writeText(text)
      toast.success(link.message && !link.email_url ? 'Message copied.' : 'Link copied.')
    } catch {
      toast.info(`We couldn't copy the ${link.message && !link.email_url ? 'message' : 'link'}. Select it and copy it by hand.`)
      return
    }
    links.onShared(studentId)
  }
  return (
    <div className="mt-1 space-y-2" data-student-link={studentId}>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={link.url}
          aria-label={`Join link for ${firstName}`}
          onFocus={(event) => event.currentTarget.select()}
          className={`${fieldControlClassName} min-h-11 min-w-0 flex-1 text-dashboard-small`}
        />
        <button type="button" onClick={() => void copy()} className={actionClass}><Copy aria-hidden="true" className="size-4" />{link.message && !link.email_url ? 'Copy message' : 'Copy'}</button>
        <Menu
          label={`More for ${firstName}'s link`}
          trigger={<MoreHorizontal aria-hidden="true" className="size-5" />}
          items={[
            { label: 'Get a new link', onSelect: () => setRenewing(true), disabled: !links.online, reason: links.online ? undefined : "You're offline." },
            { label: 'Remove from this lesson', tone: 'danger', onSelect: links.onRemove },
          ]}
        />
      </div>
      {whatsapp || link.email_url ? (
        <div className="flex flex-wrap items-center gap-2">
        {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => links.onShared(studentId)} className={actionClass}><MessageCircle aria-hidden="true" className="size-4" />WhatsApp</a>
          ) : null}
          {link.email_url ? (
            <a href={link.email_url} onClick={() => links.onShared(studentId)} className={actionClass}><Mail aria-hidden="true" className="size-4" />Email</a>
          ) : null}
        </div>
      ) : null}
      <p className="text-dashboard-secondary text-dashboard-muted">Anyone with this link joins as {firstName}, so send it only to {firstName}.</p>
      {link.other_device_opened_at ? <p role="status" className="text-dashboard-secondary text-dashboard-warning">{firstName}&apos;s link was just opened on another device.</p> : null}
      <AlertDialog
        open={renewing}
        title="Get a new link?"
        description={`The old link stops working at once. Send ${firstName} the new one.`}
        confirmLabel="Get a new link"
        tone="primary"
        pending={pending}
        onCancel={() => setRenewing(false)}
        onConfirm={async () => {
          setPending(true)
          try { await links.onNewLink(studentId); setRenewing(false) } catch { setRenewing(false) } finally { setPending(false) }
        }}
      />
    </div>
  )
}

/** Loads a lesson's links and the actions on them. Pass `enabled` false for lessons whose links no longer matter. */
export function useLessonLinks(lessonId: string, enabled: boolean, online: boolean, onRemove: () => void): StudentLinksState {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const key = ['lesson-links', accountId ?? null, lessonId] as const
  const query = useQuery({ queryKey: key, queryFn: () => fetchClassroomLinks(lessonId), enabled })
  const shared = useMutation({
    mutationFn: (studentId: string) => markLinkShared(lessonId, studentId),
    // A failure here only means the Links to send count stays a little high, so it is not worth a message.
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
  })
  const renew = useMutation({
    mutationFn: (studentId: string) => fetchNewLink(lessonId, studentId),
    onSuccess: async () => {
      toast.success('New link made. The old one no longer works.')
      await queryClient.invalidateQueries({ queryKey: key })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] })
    },
    onError: () => toast.info("We couldn't make a new link. Try again."),
  })
  return {
    kind: query.data ? 'ready' : query.isError ? 'error' : 'loading',
    items: Object.fromEntries((query.data?.items ?? []).map((item) => [item.student_id, item])),
    online,
    onRetry: () => void query.refetch(),
    onShared: (studentId) => shared.mutate(studentId),
    onNewLink: async (studentId) => { await renew.mutateAsync(studentId) },
    onRemove,
  }
}
