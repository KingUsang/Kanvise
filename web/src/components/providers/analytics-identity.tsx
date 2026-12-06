'use client'

import { useEffect } from 'react'
import type { Session } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { identifyPerson, resetPerson } from '@/lib/analytics/posthog-client'
import { CONSENT_CHANGED_EVENT } from '@/lib/analytics/consent'
import { syncSupportIdentity } from '@/lib/analytics/support-identity'

/**
 * Keeps the analytics identity in step with the Supabase session: identify by
 * the internal user id (plus the trusted role claim and the email, as person
 * properties only, never event properties) when someone is signed in,
 * reset when they sign out so the next person on this browser starts clean.
 */
export function AnalyticsIdentity() {
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return
    const supabase = createClient()

    const apply = (user: { id: string; email?: string; app_metadata?: Record<string, unknown> } | null | undefined) => {
      if (!user) return
      const claim = user.app_metadata?.kanvise_role ?? user.app_metadata?.role
      identifyPerson(user.id, {
        ...(typeof claim === 'string' ? { role: claim } : {}),
        ...(user.email ? { email: user.email } : {}),
      })
      void syncSupportIdentity()
    }

    void supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => apply(data.session?.user))
    const { data } = supabase.auth.onAuthStateChange((event: string, session: Session | null) => {
      if (event === 'SIGNED_OUT') resetPerson()
      else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') apply(session?.user)
    })
    // Someone who just chose Allow is already signed in: sign their chat identity now.
    const onConsent = () => void syncSupportIdentity()
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent)
    }
  }, [])

  return null
}
