'use client'

import { Download, X } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { isBrowserPushPromptVisible, PROMPT_VISIBILITY_EVENT } from '@/lib/pwa/prompt-coordination'
import { INSTALL_ELIGIBLE_EVENT, isInstallEligible } from '@/lib/pwa/install-eligibility'

type InstallPromptEvent = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISSED_KEY = 'kanvise-install-dismissed-at'
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000
// Never interrupt auth, payment, form-building, Quiz attempts, or a class.
const SAFE_DASHBOARD_PATHS = new Set([
  '/dashboard',
  '/dashboard/schedule',
  '/dashboard/student',
  '/dashboard/student/lessons',
  '/dashboard/student/homework',
  '/dashboard/student/courses',
  '/dashboard/student/classes',
])

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

export function InstallPrompt() {
  const pathname = usePathname()
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [isIos, setIsIos] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', capture)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
    }
  }, [])

  useEffect(() => {
    const refresh = () => {
      const dismissedAt = Number(localStorage.getItem(DISMISSED_KEY) || 0)
      setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent))
      setVisible(
        SAFE_DASHBOARD_PATHS.has(pathname)
        && isInstallEligible()
        && !isBrowserPushPromptVisible()
        && !isStandalone()
        && Date.now() - dismissedAt >= DISMISS_MS,
      )
    }
    refresh()
    window.addEventListener(INSTALL_ELIGIBLE_EVENT, refresh)
    window.addEventListener(PROMPT_VISIBILITY_EVENT, refresh)
    return () => {
      window.removeEventListener(INSTALL_ELIGIBLE_EVENT, refresh)
      window.removeEventListener(PROMPT_VISIBILITY_EVENT, refresh)
    }
  }, [pathname])

  function dismiss() {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()))
    setVisible(false)
  }

  async function install() {
    if (!installEvent) return
    await installEvent.prompt()
    const choice = await installEvent.userChoice
    if (choice.outcome === 'accepted') setVisible(false)
    setInstallEvent(null)
  }

  if (!visible || (!installEvent && !isIos)) return null
  return <aside aria-label="Install Kanvise" className="fixed inset-x-3 bottom-[calc(var(--shell-bottom-offset,0px)+0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl rounded-2xl border border-[#d8d2cd] bg-white p-4 shadow-2xl sm:bottom-5 sm:flex sm:items-center sm:gap-4">
    <button type="button" onClick={dismiss} aria-label="Dismiss install suggestion" className="absolute right-1 top-1 inline-flex size-11 items-center justify-center rounded-lg text-[#716c76] hover:bg-[#f4f1ef]"><X size={17} /></button>
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2e2877] text-white"><Download size={20} /></div>
    <div className="mt-3 min-w-0 flex-1 pr-10 sm:mt-0 sm:pr-0"><p className="font-medium text-[#25232d]">Install Kanvise</p><p className="mt-1 text-sm leading-5 text-[#716c76]">{isIos ? 'Tap Share in Safari, then choose “Add to Home Screen”.' : 'Open Kanvise like an app from your home screen or desktop.'}</p></div>
    {isIos ? null
      : <button type="button" onClick={() => void install()} className="mt-3 min-h-11 rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white sm:mt-0">Install</button>}
  </aside>
}
