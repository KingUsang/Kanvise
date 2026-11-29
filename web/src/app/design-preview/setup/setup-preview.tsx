'use client'

import { useState } from 'react'
import { PageLoadingState } from '@/components/dashboard/async-states'
import { SetupView } from '@/components/dashboard/setup/setup-view'
import { buildSetupChecklist, SETUP_SHIPPED_STEP, type SetupFacts } from '@/lib/setup-checklist'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'independent' | 'admin'
type State = 'fresh' | 'some' | 'done' | 'skipped'

const facts: Record<State, SetupFacts> = {
  fresh: { students: 0, courses: 0, coursePlans: 0, lessons: 0, tutors: 0 },
  some: { students: 3, courses: 1, coursePlans: 0, lessons: 0, tutors: 2 },
  skipped: { students: 3, courses: 1, coursePlans: 0, lessons: 0, tutors: 2 },
  done: { students: 3, courses: 1, coursePlans: 1, lessons: 2, tutors: 2 },
}

// The rows the real checklist shows today. Raise it only to review a later step's rows.
const PREVIEW_SHIPPED_STEP = SETUP_SHIPPED_STEP

export function SetupPreview({ role, state, banner, loading, sample = false }: { role: Role; state: State; banner: boolean; loading: boolean; sample?: boolean }) {
  const [bannerOpen, setBannerOpen] = useState(banner)
  // "done" skips the course plan to reach SET-03 without a plan.
  const [skipped, setSkipped] = useState<string[]>(state === 'skipped' || state === 'done' ? ['course_plan'] : [])
  const checklist = buildSetupChecklist({
    accountType: role === 'independent' ? 'independent' : 'centre',
    facts: facts[state],
    skippedSteps: skipped,
    shippedStep: PREVIEW_SHIPPED_STEP,
  })
  const content = loading
    ? <PageLoadingState label="Loading your setup" />
    : (
      <SetupView
        firstName={role === 'admin' ? 'Chidi' : 'Alex'}
        checklist={checklist}
        helpUrl="https://help.example.com"
        sampleCourseId={sample ? 'sample-course' : null}
        showDefaultsBanner={bannerOpen}
        onDismissBanner={() => setBannerOpen(false)}
        onToggleSkip={(id, value) => setSkipped((current) => (value ? [...current, id] : current.filter((item) => item !== id)))}
        busyStep={null}
        onFinish={() => undefined}
      />
    )
  return (
    <ShellPreview
      options={{ role: role === 'independent' ? 'independent' : 'admin', rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/setup', badge: '0' }}
      content={content}
      setup={state === 'done' ? null : { completed: checklist.completed, total: checklist.total, label: checklist.label }}
    />
  )
}
