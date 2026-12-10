'use client'

import { useEffect } from 'react'

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return
    // Some browsers (private mode, data-saver browsers) refuse registration. The app works
    // without the service worker, so a refusal is not an error worth reporting.
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined)
  }, [])
  return null
}
