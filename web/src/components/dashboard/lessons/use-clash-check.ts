'use client'

import { useEffect, useRef, useState } from 'react'
import type { LessonClash } from '@/lib/lessons-api'
import type { ClashState } from './lesson-wizard-steps'

const DELAY_MS = 400

/**
 * The clash warning's state (05 LW-2, LP-03). `key` stands for every input the
 * check reads; null means there is nothing to check yet, or no connection.
 * The check runs a moment after the key stops changing and never blocks.
 */
export function useClashCheck(key: string | null, run: () => Promise<{ occurrences: number; clashes: LessonClash[] }>): ClashState {
  const [found, setFound] = useState<{ key: string; state: ClashState } | null>(null)
  const runRef = useRef(run)
  useEffect(() => { runRef.current = run })
  useEffect(() => {
    if (!key) return
    let cancelled = false
    const timer = setTimeout(() => {
      runRef.current()
        .then((result) => { if (!cancelled) setFound({ key, state: { kind: 'ready', clashes: result.clashes, occurrences: result.occurrences } }) })
        .catch(() => { if (!cancelled) setFound({ key, state: { kind: 'error' } }) })
    }, DELAY_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [key])
  if (!key) return { kind: 'idle' }
  return found?.key === key ? found.state : { kind: 'checking' }
}
