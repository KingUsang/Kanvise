'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { CONSENT_REOPEN_EVENT, readConsent, writeConsent } from '@/lib/analytics/consent'

// Never cover a live classroom or a join screen.
const HIDDEN_PREFIXES = ['/class/', '/join/']

/**
 * Asks once whether Kanvise may remember this device and record how pages are
 * used. "No thanks" is as easy as "Allow". Counting how Kanvise is used goes on
 * either way, without storing anything on the device. Shown only where
 * analytics is configured.
 */
export function AnalyticsConsentBanner() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const configured = Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim())

  useEffect(() => {
    if (!configured) return
    setOpen(readConsent() === null)
    const reopen = () => setOpen(true)
    window.addEventListener(CONSENT_REOPEN_EVENT, reopen)
    return () => window.removeEventListener(CONSENT_REOPEN_EVENT, reopen)
  }, [configured])

  if (!open || !configured || HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null

  const choose = (choice: 'granted' | 'declined') => {
    writeConsent(choice)
    setOpen(false)
  }

  return (
    <aside aria-label="Analytics choice" className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-xl rounded-2xl border border-[#d8d2cd] bg-white p-4 shadow-2xl sm:bottom-5">
      <p className="font-medium text-[#25232d]">Help us make Kanvise better?</p>
      <p className="mt-1 text-sm leading-5 text-[#716c76]">
        If you allow it, we remember this device and record how you use pages, with what you type hidden. We never record the audio or video of a class.
        If you say no, we still count how Kanvise is used, but store nothing on your device.{' '}
        <Link href="/privacy" className="font-medium text-[#2e2877] underline">Privacy policy</Link>
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => choose('declined')} className="min-h-11 rounded-xl border border-[#d8d2cd] px-5 text-sm font-medium text-[#25232d] hover:bg-[#f4f1ef]">No thanks</button>
        <button type="button" onClick={() => choose('granted')} className="min-h-11 rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white hover:bg-[#3a2f95]">Allow</button>
      </div>
    </aside>
  )
}
