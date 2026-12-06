'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import {
  fetchKaviAvailability,
  fetchKaviSuggestions,
  fetchLatestKaviDraft,
  mapKaviErrorMessage,
  refreshKaviSuggestions,
  saveKaviSettings,
  stopKaviRequest,
  streamKaviFeature,
  submitKaviFeedback,
  updateKaviDraftStatus,
} from './api'
import { kaviQueryKeys } from './query-keys'
import type {
  KaviDraftActionStatus,
  KaviFakeScenario,
  KaviFeature,
  KaviFeedbackCreateInput,
  KaviRelatedEntityType,
  KaviSettingsPatch,
  KaviSseErrorEvent,
  KaviStreamFeature,
} from './types'

export function useKaviAvailability(enabled = true) {
  const accountId = useActiveAccountId()
  return useQuery({
    queryKey: kaviQueryKeys.availability(accountId),
    queryFn: fetchKaviAvailability,
    enabled,
    staleTime: 60_000,
    retry: false,
  })
}

export function useKaviSuggestions(params: {
  scope: 'dashboard' | 'student'
  studentId?: string
  enabled?: boolean
}) {
  const accountId = useActiveAccountId()
  const { scope, studentId, enabled = true } = params
  return useQuery({
    queryKey: kaviQueryKeys.suggestions(accountId, scope, studentId),
    queryFn: () => fetchKaviSuggestions(scope, studentId),
    enabled: enabled && (scope !== 'student' || Boolean(studentId)),
    staleTime: 60_000,
    retry: false,
  })
}

// Students whose cards were already asked for in this tab, so a page that has
// "not enough to go on" yet doesn't ask again on every visit.
const studentCardsRequested = new Set<string>()

/**
 * Student-page cards are only made on request (the background job makes the
 * dashboard's). When a student has none yet, ask Kavi once, then show them
 * (06 STU-05, Kavi audit 2026-12-04 gap 1).
 */
export function useEnsureStudentKaviSuggestions(params: {
  studentId: string
  enabled: boolean
  suggestions: { isSuccess: boolean; data?: { draft_id: string | null } }
}) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const { studentId, enabled, suggestions } = params
  const missing = suggestions.isSuccess && suggestions.data?.draft_id === null
  useEffect(() => {
    const key = `${accountId ?? ''}:${studentId}`
    if (!enabled || !missing || studentCardsRequested.has(key)) return
    studentCardsRequested.add(key)
    void refreshKaviSuggestions({ scope: 'student', student_id: studentId, mode: 'sync' })
      .then((result) => {
        if (result.status !== 'ready' || !result.draft_id) return
        queryClient.setQueryData(kaviQueryKeys.suggestions(accountId, 'student', studentId), { draft_id: result.draft_id, cards: result.cards })
      })
      .catch(() => undefined)
  }, [accountId, enabled, missing, queryClient, studentId])
}

export function resetStudentKaviSuggestionRequestsForTests() {
  studentCardsRequested.clear()
}

export function useSaveKaviSettings() {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: KaviSettingsPatch) => saveKaviSettings(patch),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: kaviQueryKeys.availability(accountId) }),
        queryClient.invalidateQueries({
          queryKey: kaviQueryKeys.suggestions(accountId, 'dashboard'),
        }),
      ])
    },
  })
}

export function useLatestKaviDraft<TDraft = unknown>(params: {
  feature: KaviFeature
  relatedType: KaviRelatedEntityType
  relatedId: string | null | undefined
  enabled?: boolean
  pollIntervalMs?: number
}) {
  const accountId = useActiveAccountId()
  const { feature, relatedType, relatedId, enabled = true, pollIntervalMs = 4000 } = params
  return useQuery({
    queryKey: kaviQueryKeys.latestDraft(accountId, feature, relatedType, relatedId ?? ''),
    queryFn: () =>
      fetchLatestKaviDraft<TDraft>({
        feature,
        relatedType,
        relatedId: relatedId as string,
      }),
    enabled: enabled && Boolean(relatedId),
    retry: false,
    refetchInterval: (query) => (query.state.data?.in_progress ? pollIntervalMs : false),
  })
}

export function useMarkKaviDraftStatus() {
  return useMutation({
    mutationFn: ({ draftId, status }: { draftId: string; status: KaviDraftActionStatus }) =>
      updateKaviDraftStatus(draftId, status),
  })
}

export function useSubmitKaviFeedback() {
  return useMutation({
    mutationFn: (input: KaviFeedbackCreateInput) => submitKaviFeedback(input),
  })
}

export type KaviStreamPhase = 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped'

export interface KaviStreamState<TDraft = unknown, TItem = unknown> {
  phase: KaviStreamPhase
  requestId: string | null
  items: TItem[]
  expectedItems: number | null
  draftId: string | null
  draft: TDraft | null
  errorMessage: string | null
  rawError: KaviSseErrorEvent | null
  retryable: boolean
  start: (
    body: Record<string, unknown>,
    options?: { fakeScenario?: KaviFakeScenario; onDone?: (draft: TDraft, draftId: string) => void },
  ) => Promise<void>
  stop: () => Promise<void>
  reset: () => void
}

export function useKaviStream<TDraft = unknown, TItem = unknown>(
  feature: KaviStreamFeature,
  options?: { abortOnUnmount?: boolean },
): KaviStreamState<TDraft, TItem> {
  const abortOnUnmount = options?.abortOnUnmount ?? true
  const [phase, setPhase] = useState<KaviStreamPhase>('idle')
  const [requestId, setRequestId] = useState<string | null>(null)
  const [items, setItems] = useState<TItem[]>([])
  const [expectedItems, setExpectedItems] = useState<number | null>(null)
  const [draftId, setDraftId] = useState<string | null>(null)
  const [draft, setDraft] = useState<TDraft | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [rawError, setRawError] = useState<KaviSseErrorEvent | null>(null)
  const [retryable, setRetryable] = useState(false)

  const controllerRef = useRef<AbortController | null>(null)
  const requestIdRef = useRef<string | null>(null)
  const mountedRef = useRef(true)
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (abortOnUnmount) {
        controllerRef.current?.abort()
      }
    }
  }, [abortOnUnmount])

  const reset = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    requestIdRef.current = null
    setPhase('idle')
    setRequestId(null)
    setItems([])
    setExpectedItems(null)
    setDraftId(null)
    setDraft(null)
    setErrorMessage(null)
    setRawError(null)
    setRetryable(false)
  }, [])

  const stop = useCallback(async () => {
    const currentId = requestIdRef.current
    controllerRef.current?.abort()
    controllerRef.current = null
    if (mountedRef.current) {
      setPhase('stopped')
    }
    if (currentId) {
      await stopKaviRequest(currentId).catch(() => undefined)
    }
  }, [])

  const start = useCallback(
    async (
      body: Record<string, unknown>,
      startOptions?: {
        fakeScenario?: KaviFakeScenario
        onDone?: (completedDraft: TDraft, completedDraftId: string) => void
      },
    ) => {
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      requestIdRef.current = null

      setPhase('preparing')
      setRequestId(null)
      setItems([])
      setExpectedItems(null)
      setDraftId(null)
      setDraft(null)
      setErrorMessage(null)
      setRawError(null)
      setRetryable(false)

      let receivedTerminal = false
      try {
        await streamKaviFeature<TDraft, TItem>({
          feature,
          body,
          signal: controller.signal,
          fakeScenario: startOptions?.fakeScenario,
          handlers: {
            onRequestId: (id) => {
              requestIdRef.current = id
              if (mountedRef.current) setRequestId(id)
            },
            onStatus: (ev) => {
              if (!mountedRef.current) return
              setPhase(ev.state)
              if (typeof ev.expected_items === 'number') {
                setExpectedItems(ev.expected_items)
              }
              if (ev.clear_items) {
                setItems([])
              }
            },
            onItem: (ev) => {
              if (!mountedRef.current) return
              setItems((prev) => [...prev, ev.item])
            },
            onDone: (ev) => {
              receivedTerminal = true
              // The saved "latest draft" for this feature is now out of date. Without
              // this, coming back to the page (from the classroom, say) showed the
              // old answer, with no draft, until a reload.
              void queryClient.invalidateQueries({ queryKey: [...kaviQueryKeys.all(accountId), 'draft', feature] })
              if (!mountedRef.current) return
              setDraftId(ev.draft_id)
              setDraft(ev.draft)
              setPhase('done')
              startOptions?.onDone?.(ev.draft, ev.draft_id)
            },
            onError: (ev) => {
              receivedTerminal = true
              if (!mountedRef.current) return
              setRawError(ev)
              setErrorMessage(mapKaviErrorMessage(ev))
              setRetryable(Boolean(ev.retryable))
              setItems([])
              setPhase('error')
            },
          },
        })
        if (!receivedTerminal && !controller.signal.aborted && mountedRef.current) {
          setPhase('error')
          setErrorMessage("Kavi couldn't finish drafting right now. Everything you wrote is safe.")
          setRetryable(true)
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return
        }
        if (!mountedRef.current) return
        setErrorMessage(mapKaviErrorMessage(err))
        setRetryable(true)
        setItems([])
        setPhase('error')
      }
    },
    [feature, queryClient, accountId],
  )

  return {
    phase,
    requestId,
    items,
    expectedItems,
    draftId,
    draft,
    errorMessage,
    rawError,
    retryable,
    start,
    stop,
    reset,
  }
}
