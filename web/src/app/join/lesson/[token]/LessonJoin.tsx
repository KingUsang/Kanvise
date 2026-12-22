'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiRequestError } from '@/lib/api-request'
import { identifyLinkVisitor } from '@/lib/analytics/posthog-client'
import { connectWithLink, disconnectWithLink, fetchLinkState, joinOpenLink, keepConnection, sendLinkConcern, sendWaiting, type LinkRoom, type StudentLinkState } from '@/lib/classroom-api'
import { StudentLessonEnded } from '@/app/class/[id]/LessonEnded'
import PlugNmeetClassroom from '@/app/class/[id]/PlugNmeetClassroom'
import StudentWaiting, { type StudentWaitingView } from '@/app/class/[id]/StudentWaiting'
import { getApiUrl } from '@/config/api'
import { rememberLessonLink } from '@/lib/lesson-link-return'

const POLL_MS = 5_000
const ENDED_POLL_MS = 20_000

const LINK_PROBLEM = "This link doesn't work. Ask your tutor for a new one."

// A person who joined from a shared link is remembered on their device, so opening it again does not add them twice.
const joinedKey = (token: string) => `kanvise.open-link.${token}`

function openOwnLink(token: string) {
  window.location.replace(`/join/lesson/${encodeURIComponent(token)}`)
}

function connectionIdFor(token: string) {
  // One id per tab. A second tab or device gets its own, so the API can tell them apart (CR-05).
  const key = `kanvise.lesson-link.${token.slice(0, 12)}`
  try {
    const existing = window.sessionStorage.getItem(key)
    if (existing) return existing
    const made = crypto.randomUUID()
    window.sessionStorage.setItem(key, made)
    return made
  } catch {
    return crypto.randomUUID()
  }
}

function toView(state: StudentLinkState, connecting: boolean): StudentWaitingView {
  if (state.state === 'sign_in') return { kind: 'sign_in', href: '/auth/login' }
  switch (state.state) {
    case 'cancelled': return { kind: 'cancelled' }
    case 'ended': return { kind: 'ended' }
    case 'opens_later': return { kind: 'opens_later', opensAt: state.opens_at }
    case 'go_in': return { kind: 'going_in' }
    case 'waiting': return { kind: 'waiting', runningLate: state.running_late, connecting }
    default: return { kind: 'loading' }
  }
}

/** CR-02 on a personal link: wait for the tutor, then go in, one device at a time. */
export default function LessonJoin({ token }: { token: string | null }) {
  const [state, setState] = useState<StudentLinkState | null>(null)
  const [problem, setProblem] = useState<{ message: string; retry: boolean } | null>(token ? null : { message: LINK_PROBLEM, retry: false })
  const [offline, setOffline] = useState(false)
  const [room, setRoom] = useState<LinkRoom | null>(null)
  const [elsewhere, setElsewhere] = useState(false)
  const [left, setLeft] = useState(false)
  const [ended, setEnded] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const connection = useRef<string | null>(null)
  const busy = useRef(false)

  const connect = useCallback(async (replace: boolean) => {
    if (!token || busy.current) return
    busy.current = true
    setConnecting(true)
    try {
      connection.current = connection.current ?? connectionIdFor(token)
      const result = await connectWithLink(token, connection.current, replace)
      if (result.state === 'open_elsewhere') { setElsewhere(true); return }
      if (result.join_token && result.server_url && result.client_files) {
        if (result.room_id) rememberLessonLink(result.room_id, token)
        setElsewhere(false)
        setRoom(result)
      }
    } catch (cause) {
      setProblem({ message: cause instanceof ApiRequestError ? cause.message : "We couldn't open the classroom. Try again.", retry: true })
    } finally {
      busy.current = false
      setConnecting(false)
    }
  }, [token])

  // Sent back here after leaving the room (see lesson-link-return): show "You left", don't go straight back in.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('left') === '1') setLeft(true)
  }, [])

  // Before the room: check the link, then keep telling Kanvise this person is waiting.
  useEffect(() => {
    if (!token || room || left || ended) return
    let stopped = false
    let timer: number | undefined
    const tick = async () => {
      if (stopped) return
      if (!navigator.onLine) { setOffline(true); timer = window.setTimeout(tick, POLL_MS); return }
      setOffline(false)
      try {
        const current = await fetchLinkState(token)
        if (stopped) return
        setProblem(null)
        setState(current)
        if (current.analytics_id) identifyLinkVisitor(current.analytics_id)
        if (current.state === 'name_needed') {
          let own: string | null = null
          try { own = window.localStorage.getItem(joinedKey(token)) } catch { /* private mode */ }
          if (own) openOwnLink(own)
          return
        }
        if (current.state === 'ended') { setEnded(true); return }
        if (current.state === 'waiting') {
          const beat = await sendWaiting(token).catch(() => null)
          if (stopped) return
          if (beat?.state === 'go_in') { void connect(false); return }
        }
        if (current.state === 'go_in') { void connect(false); return }
        if (current.state === 'cancelled' || current.state === 'sign_in') return
      } catch (cause) {
        if (stopped) return
        if (cause instanceof ApiRequestError && cause.status >= 400 && cause.status < 500) { setProblem({ message: cause.message, retry: false }); return }
        setProblem({ message: "We can't open your lesson right now. Try again in a minute.", retry: true })
        return
      }
      timer = window.setTimeout(tick, POLL_MS)
    }
    void tick()
    const onOnline = () => { window.clearTimeout(timer); void tick() }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', () => setOffline(true))
    return () => { stopped = true; window.clearTimeout(timer); window.removeEventListener('online', onOnline) }
  }, [token, room, left, ended, connect, retryKey])

  // In the room: keep the hold on this link, learn when the lesson ends, and let go of this device when the tab closes.
  useEffect(() => {
    if (!token || !room) return
    const timer = window.setInterval(() => {
      // Keeps this device's hold on the link, so a second device is still asked first after the first 90 seconds.
      if (connection.current) {
        // Another device took this link over ("Join here instead"): let this one go back to the "open elsewhere" screen.
        void keepConnection(token, connection.current).then((kept) => {
          if (kept && kept.held === false) { setRoom(null); setElsewhere(true) }
        }).catch(() => undefined)
      }
      void fetchLinkState(token).then((current) => { setState(current); if (current.state === 'ended') setEnded(true) }).catch(() => undefined)
    }, ENDED_POLL_MS)
    const release = () => {
      if (!connection.current) return
      void fetch(`${getApiUrl()}/public/lesson-links/${encodeURIComponent(token)}/disconnect`, {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ connection_id: connection.current }),
      }).catch(() => undefined)
    }
    window.addEventListener('pagehide', release)
    return () => { window.clearInterval(timer); window.removeEventListener('pagehide', release) }
  }, [token, room])

  const leave = useCallback(() => {
    if (token && connection.current) void disconnectWithLink(token, connection.current).catch(() => undefined)
    setRoom(null)
    setLeft(true)
  }, [token])

  if (ended) return <StudentLessonEnded tutorName={state?.tutor_first_name ?? null} dashboardHref={null} />

  if (room && room.join_token && room.server_url && room.client_files && token) {
    return <PlugNmeetClassroom
      roomId={room.room_id || 'lesson'} joinToken={room.join_token} serverUrl={room.server_url} clientFiles={room.client_files}
      classId={`link-${token.slice(0, 8)}`} isHost={false} classTitle={room.class_title || state?.title || 'Your lesson'}
      studentBar={{
        recorded: Boolean(room.recording ?? state?.recording), adminLine: (state?.admins ?? []).map((item) => `${item.name} (admin) is ${item.mode === 'watch' ? 'watching' : 'leading'}`).join('. ') || null,
        toAdmins: Boolean(state?.concern_to_admins), sendConcern: (input) => sendLinkConcern(token, input),
      }}
      onLeft={leave}
    />
  }

  const lesson = state ? { title: state.title, startsAt: state.scheduled_at, timezone: state.timezone, tutorFirstName: state.tutor_first_name, recorded: state.recording } : null
  let view: StudentWaitingView
  if (left) view = { kind: 'left' }
  else if (problem) view = { kind: 'error', message: problem.message, canRetry: problem.retry }
  else if (elsewhere) view = { kind: 'open_elsewhere' }
  else if (offline) view = { kind: 'offline' }
  else if (state?.state === 'name_needed' && token) {
    view = { kind: 'name', record: state.recording, onJoin: async (name, consent) => {
      const joined = await joinOpenLink(token, name, consent)
      try { window.localStorage.setItem(joinedKey(token), joined.token) } catch { /* private mode */ }
      openOwnLink(joined.token)
    } }
  } else view = state ? toView(state, connecting) : { kind: 'loading' }

  return <StudentWaiting
    lesson={lesson} view={view} dashboardHref={null}
    onRetry={() => { setLeft(false); setProblem(null); setRetryKey((value) => value + 1) }}
    onJoinHere={() => void connect(true)}
    onCancel={() => { setElsewhere(false); setProblem({ message: 'You stayed on your other device.', retry: true }) }}
  />
}
