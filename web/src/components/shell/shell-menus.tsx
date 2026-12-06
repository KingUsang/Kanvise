import { BookOpen, Check, LogOut, Megaphone, MessageCircle, MessageSquare, User } from 'lucide-react'
import type { MenuItem } from '@/components/ui/menu'
import { readConsent, reopenConsent } from '@/lib/analytics/consent'
import { openSupportChat } from '@/lib/analytics/posthog-client'

/** Name and email at the top of the account menu (SH-06). Not clickable. */
export function PersonHeader({ name, email }: { name: string; email: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-dashboard-small font-medium text-dashboard-foreground">{name}</p>
      {email ? <p className="truncate text-dashboard-secondary text-dashboard-muted">{email}</p> : null}
    </div>
  )
}

/** Switch role (SH-06): shown only to someone who holds both roles in this account. */
export type RoleSwitch = { active: 'admin' | 'tutor'; available: Array<'admin' | 'tutor'>; onSwitch: (view: 'admin' | 'tutor') => void }

function switchRoleItems(roles?: RoleSwitch): MenuItem[] {
  if (!roles || roles.available.length < 2) return []
  const item = (view: 'admin' | 'tutor', label: string): MenuItem => ({
    label,
    onSelect: roles.active === view ? undefined : () => roles.onSwitch(view),
    detail: roles.active === view ? <><Check aria-hidden="true" className="size-4 text-dashboard-primary" /><span className="sr-only">(current)</span></> : undefined,
  })
  return [{ type: 'heading', label: 'Switch role' }, item('admin', 'Admin'), item('tutor', 'Tutor'), { type: 'separator' }]
}

export function accountMenuItems({ onSignOut, signingOut, roles }: { onSignOut: () => void; signingOut: boolean; roles?: RoleSwitch }): MenuItem[] {
  return [
    ...switchRoleItems(roles),
    // The spec's /profile ships with settings in build step 3; today's profile page is here.
    { label: 'My profile', href: '/dashboard/profile', icon: <User className="size-4" /> },
    { type: 'separator' },
    { label: signingOut ? 'Signing out…' : 'Sign out', onSelect: onSignOut, icon: <LogOut className="size-4" />, disabled: signingOut },
  ]
}

export function NewBadge() {
  return <span className="rounded-full bg-dashboard-info-surface px-2 py-0.5 text-dashboard-secondary font-medium text-dashboard-info">New</span>
}

/** Help menu (SH-04). Help guide is hidden until the help site exists. */
export function helpMenuItems({ unread, helpUrl, onWhatsNew, onFeedback }: {
  unread: boolean
  helpUrl?: string
  onWhatsNew: () => void
  /** Left out when feedback can't be sent yet (no account during setup). */
  onFeedback?: () => void
}): MenuItem[] {
  const items: MenuItem[] = [
    { label: "What's new", onSelect: onWhatsNew, icon: <Megaphone className="size-4" />, detail: unread ? <NewBadge /> : undefined },
  ]
  if (helpUrl) items.push({ label: 'Help guide', href: helpUrl, external: true, icon: <BookOpen className="size-4" /> })
  if (onFeedback) items.push({ label: 'Share feedback', onSelect: onFeedback, icon: <MessageSquare className="size-4" /> })
  // The chat widget loads only after the visitor allows analytics (it attaches replay).
  if (process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() && readConsent() === 'granted') items.push({ label: 'Chat with support', onSelect: () => { openSupportChat() }, icon: <MessageCircle className="size-4" /> })
  items.push({ type: 'separator' })
  if (process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim()) items.push({ label: 'Analytics choices', onSelect: reopenConsent, tone: 'subtle' })
  items.push({ label: 'Privacy policy', href: '/privacy', external: true, tone: 'subtle' })
  return items
}
