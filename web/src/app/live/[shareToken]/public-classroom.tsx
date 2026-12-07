'use client'

import { createBrowserClient } from '@supabase/ssr'
import { useCallback, useEffect, useMemo, useState } from 'react'
import PlugNmeetClassroom from '@/app/class/[id]/PlugNmeetClassroom'

type PublicClass = { title: string; status: string; access_mode: 'anyone_with_link' | 'enrolled_learners'; scheduled_at: string; centre_name: string; centre_logo_url: string | null; can_host?: boolean }
type JoinData = { room_id: string; join_token: string; server_url: string; client_files: { css_files: string[]; js_files: string[] }; class_title: string; is_host: boolean; share_url?: string | null }

export default function PublicClassroom({ shareToken }: { shareToken: string }) {
  const [info, setInfo] = useState<PublicClass | null>(null)
  const [loadingInfo, setLoadingInfo] = useState(true)
  const [name, setName] = useState('')
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [joined, setJoined] = useState<JoinData | null>(null)
  const [leftRoom, setLeftRoom] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [hostEntering, setHostEntering] = useState(false)
  const apiUrl = process.env.NEXT_PUBLIC_API_URL!
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!), [])

  const load = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const response = await fetch(`${apiUrl}/public/live-classes/${shareToken}`, { credentials: 'include', cache: 'no-store', headers: session ? { Authorization: `Bearer ${session.access_token}` } : undefined })
      const body = await response.json().catch(() => null)
      if (!response.ok) { setError(body?.error || 'This lesson link is unavailable'); return }
      setInfo(body.data); setError(null)
    } catch {
      setError('Could not reach Kanvise. Check your connection and try again.')
    } finally {
      setLoadingInfo(false)
    }
  }, [apiUrl, shareToken, supabase])

  useEffect(() => { void load() }, [load])
  useEffect(() => { void supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session))) }, [supabase])
  useEffect(() => {
    if (info?.status !== 'scheduled') return
    const timer = window.setInterval(() => void load(), 10_000)
    return () => window.clearInterval(timer)
  }, [info?.status, load])

  const enterAsHost = useCallback(async () => {
    if (hostEntering || joined || !info?.can_host) return
    setHostEntering(true); setError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const response = await fetch(`${apiUrl}/public/live-classes/${shareToken}/enter`, {
        method: 'POST', credentials: 'include', headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const body = await response.json().catch(() => null)
      if (response.status === 202 || response.status === 409) {
        window.setTimeout(() => void enterAsHost(), 4_000)
        return
      }
      if (!response.ok) throw new Error(body?.error || 'Could not open this lesson')
      if (body?.data?.room_id && body?.data?.join_token) setJoined(body.data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this lesson')
    } finally { setHostEntering(false) }
  }, [apiUrl, hostEntering, info?.can_host, joined, shareToken, supabase])

  useEffect(() => {
    if (info?.can_host && ['scheduled', 'live'].includes(info.status) && !joined && !leftRoom) void enterAsHost()
  }, [info?.can_host, info?.status])

  const join = async () => {
    setJoining(true); setError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const response = await fetch(`${apiUrl}/public/live-classes/${shareToken}/join`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ display_name: name }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        setError(body?.error || 'Could not join this lesson')
        if (response.status === 401 || body?.code === 'AUTH_REQUIRED') {
          window.location.href = `/auth/login?redirect=${encodeURIComponent(window.location.pathname)}`
        }
        if (response.status === 409) void load()
        return
      }
      setJoined(body.data)
    } catch { setError('Could not reach Kanvise. Check your connection and try again.') } finally { setJoining(false) }
  }

  if (joined) {
    return (
      <PlugNmeetClassroom
        roomId={joined.room_id}
        joinToken={joined.join_token}
        serverUrl={joined.server_url}
        clientFiles={joined.client_files}
        classId={`shared-${shareToken}`}
        isHost={joined.is_host}
        classTitle={joined.class_title}
        shareUrl={joined.share_url || undefined}
        onLeft={joined.is_host ? undefined : () => { setJoined(null); setLeftRoom(true) }}
      />
    )
  }
  const unavailable = info?.status === 'completed' || info?.status === 'cancelled' || info?.status === 'revoked'
  return <main className="flex min-h-[100dvh] items-center justify-center bg-[#fbf9f8] px-5 font-sans"><section className="w-full max-w-md rounded-2xl border border-[#e5e1dd] bg-white p-7 shadow-sm">
    <div className="flex items-center gap-3">{info?.centre_logo_url ? <img src={info.centre_logo_url} alt="" className="h-11 w-11 rounded-xl object-cover" /> : <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eeeaff] text-[#2e2877]"><span aria-hidden="true" className="material-symbols-outlined">school</span></div>}<div><p className="text-xs font-medium uppercase tracking-[.12em] text-[#994704]">{info?.centre_name || 'Kanvise'}</p><h1 className="text-xl font-medium text-[#180d62]">{info?.title || (loadingInfo ? 'Loading lesson…' : 'Lesson unavailable')}</h1></div></div>
    {loadingInfo && !info ? (
      <p className="mt-6 text-sm leading-6 text-[#66616c]">Checking your lesson link…</p>
    ) : !info ? (
      <div className="mt-6 space-y-4">
        <p role="alert" className="text-sm leading-6 text-[#ba1a1a]">{error || 'This lesson link is unavailable.'}</p>
        <button type="button" onClick={() => { setLoadingInfo(true); setError(null); void load() }} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white">Try again</button>
      </div>
    ) : leftRoom ? (
      <div className="mt-6 space-y-4">
        <p className="text-sm leading-6 text-[#66616c]">You left the classroom. You can rejoin while the lesson is still running.</p>
        <button type="button" onClick={() => setLeftRoom(false)} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white">Rejoin lesson</button>
      </div>
    ) : unavailable ? (
      <p className="mt-6 text-sm leading-6 text-[#66616c]">This lesson has ended. Ask your tutor for their next lesson link.</p>
    ) : info.can_host ? (
      <div className="mt-6 space-y-4">
        <p className="text-sm leading-6 text-[#66616c]">{hostEntering ? 'Opening your tutor classroom…' : error ? 'We couldn’t open your tutor classroom.' : 'Ready to open your tutor classroom.'}</p>
        {!hostEntering ? <button type="button" onClick={() => void enterAsHost()} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white">Try again</button> : null}
      </div>
    ) : info.status === 'scheduled' ? (
      <p className="mt-6 text-sm leading-6 text-[#66616c]">Your tutor has not started this lesson yet. Keep this page open—we’ll let you in when it begins.</p>
    ) : info.access_mode === 'enrolled_learners' ? (
      <>
        <p className="mt-6 text-sm leading-6 text-[#66616c]">This lesson is for enrolled students. {signedIn ? 'Your account will be checked before you join.' : 'Sign in with your student account to join.'}</p>
        <button type="button" onClick={() => { if (signedIn) void join(); else window.location.href = `/auth/login?redirect=${encodeURIComponent(window.location.pathname)}` }} disabled={joining} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white disabled:opacity-50">{joining ? 'Joining classroom…' : signedIn ? 'Join lesson' : 'Sign in to join'}</button>
      </>
    ) : (
      <>
        <p className="mt-6 text-sm leading-6 text-[#66616c]">Enter your name to join. You do not need an account.</p>
        <label className="mt-5 block text-sm font-medium text-[#1b1c1c]">Your name<input value={name} onChange={event => setName(event.target.value)} maxLength={60} autoComplete="name" className="mt-2 min-h-12 w-full rounded-lg border border-[#8b8580] px-3 font-normal" placeholder="e.g. Emmanuel" /></label>
        <button type="button" onClick={() => void join()} disabled={joining || name.trim().length < 2} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white disabled:opacity-50">{joining ? 'Joining classroom…' : 'Join lesson'}</button>
      </>
    )}
    {error && info ? <p role="alert" className="mt-4 text-sm text-[#ba1a1a]">{error}</p> : null}
  </section></main>
}
