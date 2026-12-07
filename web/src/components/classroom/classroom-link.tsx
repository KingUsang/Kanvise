'use client'

import Link from 'next/link'
import { useSyncExternalStore, type ComponentPropsWithoutRef } from 'react'
import { LinkButton } from '@/components/dashboard/action-controls'

/**
 * 07 classroom: on a computer the room opens in a new tab so the page behind it
 * stays open. On phones it stays in the same tab, so the installed app keeps its
 * shell.
 */
const WIDE = '(min-width: 768px)'
const subscribe = (listener: () => void) => {
  const query = window.matchMedia?.(WIDE)
  query?.addEventListener?.('change', listener)
  return () => query?.removeEventListener?.('change', listener)
}
const isWide = () => window.matchMedia?.(WIDE)?.matches ?? false

function useNewTab() {
  const wide = useSyncExternalStore(subscribe, isWide, () => false)
  return wide ? { target: '_blank', rel: 'noopener noreferrer' } : {}
}

export function ClassroomLink(props: ComponentPropsWithoutRef<typeof Link>) {
  return <Link {...props} {...useNewTab()} />
}

export function ClassroomLinkButton(props: ComponentPropsWithoutRef<typeof LinkButton>) {
  return <LinkButton {...props} {...useNewTab()} />
}

/** The same choice for a button that is not a link. Call it from a click. */
export function openClassroom(href: string, navigate: (href: string) => void) {
  if (isWide()) window.open(href, '_blank', 'noopener,noreferrer')
  else navigate(href)
}
