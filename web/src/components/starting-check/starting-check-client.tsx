'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiRequest, parseApiResponse } from '@/lib/api-request'

type Question = {
  id: string
  body: string
  options: string[]
  saved_option_index: number | null
}

type Payload = {
  id: string
  attempt_id: string
  finished: boolean
  current_position: number
  questions: Question[]
}

const apiUrl = () => process.env.NEXT_PUBLIC_API_URL || ''
const LOAD_ERROR = 'We could not load this Starting Check. Ask your tutor for a new link.'

export function StartingCheckClient({ token, checkId }: { token?: string; checkId?: string }) {
  const [payload, setPayload] = useState<Payload | null>(null)
  const [position, setPosition] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)

  const question = payload?.questions[position]
  const path = token
    ? `/public/starting-checks/${encodeURIComponent(token)}`
    : `/starting-checks/${encodeURIComponent(checkId || '')}`
  const request = useCallback(<T,>(suffix = '', init?: RequestInit) => token
    ? fetch(`${apiUrl()}${path}${suffix}`, init).then(response => parseApiResponse<T>(response, LOAD_ERROR))
    : apiRequest<T>(`${apiUrl()}${path}${suffix}`, LOAD_ERROR, init), [token, path])
  useEffect(() => {
    let active = true
    request<{ data: Payload }>('', { cache: 'no-store' })
      .then(result => {
        if (!active) return
        setPayload(result.data)
        setPosition(result.data.current_position || 0)
        setSelected(result.data.questions[result.data.current_position || 0]?.saved_option_index ?? null)
        setFinished(result.data.finished)
      })
      .catch((reason: unknown) => active && setError(reason instanceof Error ? reason.message : LOAD_ERROR))
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [request])

  const progress = useMemo(() => {
    if (!payload?.questions.length) return 'No questions yet'
    return `Question ${position + 1} of ${payload.questions.length}`
  }, [payload, position])

  async function saveAnswer(optionIndex: number) {
    if (!payload || !question || pending) return
    setSelected(optionIndex)
    setPending(true)
    setError(null)
    try {
      await request('/answers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: question.id, option_index: optionIndex }),
      })
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'We could not save that answer. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function finish() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await request('/finish', { method: 'POST' })
      setFinished(true)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'We could not finish this Starting Check. Try again.')
    } finally {
      setPending(false)
    }
  }

  if (loading) return <main className="mx-auto max-w-xl px-6 py-12" aria-busy="true"><p>Loading your Starting Check…</p></main>
  if (error && !payload) return <main className="mx-auto max-w-xl px-6 py-12"><p role="alert">{error}</p></main>
  if (!payload || !question || finished) return <main className="mx-auto max-w-xl px-6 py-12"><h1 className="text-2xl font-semibold">Starting Check complete</h1><p className="mt-3">Thanks. Your tutor will use your answers to plan your lessons.</p></main>

  return (
    <main className="mx-auto max-w-xl px-6 py-10">
      <p className="text-sm text-slate-600">Starting Check · {progress}</p>
      <h1 className="mt-3 text-2xl font-semibold">Tell us what you know</h1>
      <p className="mt-2 text-slate-600">There are no scores here. Choose the answer that feels right, or choose Not sure.</p>
      {error && <p className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
      <section className="mt-8" aria-labelledby="starting-check-question">
        <h2 id="starting-check-question" className="text-lg font-medium">{question.body}</h2>
        <div className="mt-4 grid gap-3">
          {question.options.map((option, index) => (
            <button key={option} type="button" onClick={() => void saveAnswer(index)} disabled={pending} aria-pressed={selected === index} className="min-h-11 rounded-md border px-4 py-3 text-left">
              {option}
            </button>
          ))}
          <button type="button" onClick={() => void saveAnswer(4)} disabled={pending} aria-pressed={selected === 4} className="min-h-11 rounded-md border px-4 py-3 text-left">
            Not sure
          </button>
        </div>
      </section>
      <div className="mt-8 flex justify-between gap-3">
        <button type="button" disabled={pending || position === 0} onClick={() => { const next = position - 1; setPosition(next); setSelected(payload.questions[next]?.saved_option_index ?? null) }} className="min-h-11 rounded-md border px-4 py-2">Back</button>
        {position < payload.questions.length - 1
          ? <button type="button" disabled={pending || selected === null} onClick={() => { const next = position + 1; setPosition(next); setSelected(payload.questions[next]?.saved_option_index ?? null) }} className="min-h-11 rounded-md bg-indigo-700 px-4 py-2 text-white">Next</button>
          : <button type="button" disabled={pending || selected === null} onClick={() => void finish()} className="min-h-11 rounded-md bg-indigo-700 px-4 py-2 text-white">Finish</button>}
      </div>
    </main>
  )
}
