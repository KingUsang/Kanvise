'use client'

import Link from 'next/link'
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
  const [savedAnswers, setSavedAnswers] = useState<Record<string, number>>({})
  const [selected, setSelected] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)

  const question = payload?.questions[position]
  const path = token
    ? `/public/starting-checks/${encodeURIComponent(token)}`
    : `/starting-checks/${encodeURIComponent(checkId || '')}`
  const request = useCallback(<T,>(suffix = '', init?: RequestInit) => token
    ? fetch(`${apiUrl()}${path}${suffix}`, init).then(response => parseApiResponse<T>(response, LOAD_ERROR))
    : apiRequest<T>(`${apiUrl()}${path}${suffix}`, LOAD_ERROR, init), [token, path])
  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    request<{ data: Payload }>('', { cache: 'no-store' })
      .then(result => {
        if (!active) return
        const initial: Record<string, number> = {}
        for (const q of result.data.questions) {
          if (q.saved_option_index !== null && q.saved_option_index !== undefined) initial[q.id] = q.saved_option_index
        }
        const startPos = result.data.current_position || 0
        setPayload(result.data)
        setSavedAnswers(initial)
        setPosition(startPos)
        setSelected(result.data.questions[startPos] ? (initial[result.data.questions[startPos].id] ?? null) : null)
        setFinished(result.data.finished)
      })
      .catch((reason: unknown) => active && setError(reason instanceof Error ? reason.message : LOAD_ERROR))
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [request, reloadTick])

  const progress = useMemo(() => {
    if (!payload?.questions.length) return 'No questions yet'
    return `Question ${position + 1} of ${payload.questions.length}`
  }, [payload, position])

  async function saveAnswer(optionIndex: number) {
    if (!payload || !question || pending) return
    const previous = selected
    setSelected(optionIndex)
    setPending(true)
    setError(null)
    try {
      await request('/answers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: question.id, option_index: optionIndex }),
      })
      setSavedAnswers(prev => ({ ...prev, [question.id]: optionIndex }))
    } catch (reason: unknown) {
      setSelected(previous)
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

  function goTo(next: number) {
    if (!payload) return
    const target = payload.questions[next]
    setPosition(next)
    setSelected(target ? (savedAnswers[target.id] ?? null) : null)
  }

  const Wrapper = token ? 'main' : 'div'
  const optionClass = (active: boolean) =>
    `min-h-11 rounded-md border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e2877] disabled:cursor-not-allowed disabled:opacity-60 ${
      active
        ? 'border-[#2e2877] bg-[#f0edff] font-medium text-[#2e2877]'
        : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
    }`

  if (loading) return <Wrapper className="mx-auto max-w-xl px-6 py-12" aria-busy="true"><p>Loading your Starting Check…</p></Wrapper>
  if (error && !payload) {
    return (
      <Wrapper className="mx-auto max-w-xl space-y-4 px-6 py-12">
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>
        <button type="button" onClick={() => setReloadTick(t => t + 1)} className="min-h-11 rounded-md bg-[#2e2877] px-4 py-2 text-sm font-medium text-white">Try again</button>
      </Wrapper>
    )
  }
  if (!payload || !question || finished) {
    return (
      <Wrapper className="mx-auto max-w-xl space-y-4 px-6 py-12">
        <h1 className="text-2xl font-medium">Starting Check complete</h1>
        <p className="text-slate-600">Thanks. Your tutor will use your answers to plan your lessons.</p>
        {!token ? <Link href="/dashboard/student" className="inline-flex min-h-11 items-center rounded-md bg-[#2e2877] px-4 py-2 text-sm font-medium text-white">Back to Home</Link> : null}
      </Wrapper>
    )
  }

  return (
    <Wrapper className="mx-auto max-w-xl px-6 py-10">
      <p className="text-sm text-slate-600">Starting Check · {progress}</p>
      <h1 className="mt-3 text-2xl font-medium">Tell us what you know</h1>
      <p className="mt-2 text-slate-600">There are no scores here. Choose the answer that feels right, or choose Not sure.</p>
      {error && <p className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
      <section className="mt-8" aria-labelledby="starting-check-question">
        <h2 id="starting-check-question" className="text-lg font-medium">{question.body}</h2>
        <div className="mt-4 grid gap-3">
          {question.options.map((option, index) => (
            <button key={`${question.id}-${index}`} type="button" onClick={() => void saveAnswer(index)} disabled={pending} aria-pressed={selected === index} className={optionClass(selected === index)}>
              {option}
            </button>
          ))}
          <button type="button" onClick={() => void saveAnswer(4)} disabled={pending} aria-pressed={selected === 4} className={optionClass(selected === 4)}>
            Not sure
          </button>
        </div>
      </section>
      <div className="mt-8 flex justify-between gap-3">
        <button type="button" disabled={pending || position === 0} onClick={() => goTo(position - 1)} className="min-h-11 rounded-md border border-slate-300 px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50">Back</button>
        {position < payload.questions.length - 1
          ? <button type="button" disabled={pending || selected === null} onClick={() => goTo(position + 1)} className="min-h-11 rounded-md bg-[#2e2877] px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-50">Next</button>
          : <button type="button" disabled={pending || selected === null} onClick={() => void finish()} className="min-h-11 rounded-md bg-[#2e2877] px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-50">{pending ? 'Finishing…' : 'Finish'}</button>}
      </div>
    </Wrapper>
  )
}
