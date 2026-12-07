'use client'

import { MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { openSupportChat } from '@/lib/analytics/posthog-client'

/** Opens the chat, or says how to reach us when it can't load. */
export function openSupportChatOrExplain() {
  if (!openSupportChat()) toast.error("Chat couldn't open. Email support@kanvise.com and we'll help you.")
}

/**
 * The way into Support chat from the top bars and sidebars. PostHog's own
 * floating button is hidden (globals.css) because it covered page controls.
 */
export function SupportChatButton({ className = '', label }: { className?: string; label?: string }) {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim()) return null
  return (
    <button
      type="button"
      onClick={openSupportChatOrExplain}
      aria-label={label ? undefined : 'Chat with support'}
      title={label ? undefined : 'Chat with support'}
      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center gap-3 rounded-dashboard-control text-dashboard-muted outline-none hover:bg-dashboard-surface-hover hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus ${label ? '' : 'justify-center'} ${className}`}
    >
      <MessageCircle aria-hidden="true" className="size-5" />
      {label}
    </button>
  )
}
