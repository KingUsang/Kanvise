'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { buildOnboardingPayload, DEFAULTS_PAYLOAD, type OnboardingAnswers } from '@/lib/onboarding-script'
import { setActiveAccountId } from '@/lib/account-preference'
import { createAnotherAccount, onboardingQueryKeys, saveOnboarding } from '@/lib/onboarding-api'
import { rememberAccountSwitch } from '@/lib/shell-preferences'
import { OnboardingChat } from './onboarding-chat'
import { OnboardingForm } from './onboarding-form'
import { track } from '@/lib/analytics/posthog-client'

export const SETUP_PATH = '/dashboard'

type Save = 'idle' | 'saving' | 'failed'

/**
 * ONB-01 to ONB-11: the full-page onboarding with no sidebar. Saves the
 * answers and opens the dashboard straight away, where the tour starts (23). Skip setup applies the
 * ONB-09 defaults.
 */
export function OnboardingExperience({ firstName, another = false }: { firstName: string; /** ONB-12: a second account for a signed-in person. */ another?: boolean }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<'chat' | 'form'>('chat')
  const [save, setSave] = useState<Save>('idle')
  const lastPayload = useRef<Record<string, unknown>>({})

  async function persist(payload: Record<string, unknown>) {
    lastPayload.current = payload
    setSave('saving')
    try {
      if (another) {
        // ONB-12: the account is created now, with the answers. Reload into it so nothing from the other account stays in memory.
        const created = await createAnotherAccount(payload)
        setActiveAccountId(created.id)
        rememberAccountSwitch(created.name)
        queryClient.clear()
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(SETUP_PATH)
        return
      }
      await saveOnboarding(payload)
      track('setup_finished', {})
      await queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.state })
      await queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
      router.replace(SETUP_PATH)
    } catch {
      setSave('failed')
    }
  }

  const submit = (answers: OnboardingAnswers) => void persist(buildOnboardingPayload(answers))
  const useDefaults = () => void persist({ ...DEFAULTS_PAYLOAD })

  return (
    <div className="min-h-dvh bg-dashboard-page">
      <header className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <span className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
          <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-7 w-auto shrink-0" />
          <span className="text-lg font-medium tracking-tight text-dashboard-primary">Kanvise</span>
        </span>
        <span className="flex items-center gap-4">
          {another ? <Link href="/dashboard" className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-muted hover:text-dashboard-foreground">Cancel</Link> : null}
          <button type="button" disabled={save === 'saving'} onClick={useDefaults} className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-muted underline underline-offset-2 hover:text-dashboard-foreground disabled:opacity-60">
            Skip setup
          </button>
        </span>
      </header>
      <main id="main-content" className="mx-auto w-full max-w-[560px] px-4 pb-16 pt-6 md:pt-[12vh]">
        {mode === 'chat' ? (
          <OnboardingChat
              firstName={firstName}
              skipHello={another}
              saving={save === 'saving'}
              saveError={save === 'failed'}
              onSubmit={submit}
              onRetry={() => void persist(lastPayload.current)}
              onUseDefaults={useDefaults}
              onUseForm={() => setMode('form')}
            />
        ) : (
          <OnboardingForm saving={save === 'saving'} saveError={save === 'failed'} onSubmit={submit} onUseDefaults={useDefaults} />
        )}
      </main>
    </div>
  )
}
