'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { openTestClassroom, type RoomToken } from '@/lib/classroom-api'
import { ApiRequestError } from '@/lib/api-request'
import { ActionButton, Card, CloseTabNote, Screen, lightPrimary, lightSecondary } from '../[id]/classroom-ui'
import PlugNmeetClassroom from '../[id]/PlugNmeetClassroom'

type View = { kind: 'loading' } | { kind: 'error'; message: string; signedOut: boolean } | { kind: 'room'; room: RoomToken }

/**
 * CR-10 in its smallest form: a private room with only you in it. It has no lesson, so there is no attendance, no recording
 * and no notification, and no Lesson tools. Opening it once ticks Check your classroom on the setup list.
 */
export default function TestClassroom({ left = false }: { left?: boolean }) {
  const [done, setDone] = useState(left)
  const [view, setView] = useState<View>({ kind: 'loading' })
  const started = useRef(false)

  const open = useCallback(async () => {
    setView({ kind: 'loading' })
    try {
      setView({ kind: 'room', room: await openTestClassroom() })
    } catch (error) {
      const status = error instanceof ApiRequestError ? error.status : 0
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      setView({
        kind: 'error',
        signedOut: status === 401,
        message: status === 401 ? 'Sign in to test your classroom.'
          : status === 403 ? 'Only tutors and admins can test the classroom.'
          : offline ? "You're offline. Connect to the internet and try again."
          : "We couldn't open the test classroom. Try again in a moment.",
      })
    }
  }, [])

  useEffect(() => {
    // Strict mode runs effects twice in development. One request makes one room.
    if (done || started.current) return
    started.current = true
    void open()
  }, [done, open])

  if (done) {
    return (
      <Screen label="Classroom check">
        <Card>
          <h1 className="text-xl font-medium">Your classroom check is done.</h1>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <ActionButton className={lightPrimary} onClick={() => { started.current = false; setView({ kind: 'loading' }); setDone(false) }}>Check again</ActionButton>
            <Link href="/dashboard" className={`${lightSecondary} w-full sm:w-auto`}>Back to my dashboard</Link>
          </div>
          <CloseTabNote />
        </Card>
      </Screen>
    )
  }

  const room = view.kind === 'room' ? view.room : null
  if (room?.join_token && room.server_url && room.client_files) {
    return <PlugNmeetClassroom
      roomId={room.room_id || 'check'} joinToken={room.join_token} serverUrl={room.server_url}
      clientFiles={room.client_files} classId="test" classTitle="Classroom check" isHost
      onLeft={() => setDone(true)}
    />
  }

  const failed = view.kind === 'error' || view.kind === 'room'
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#fbf9f8] px-5 font-sans" aria-busy={!failed}>
      <section className="w-full max-w-md rounded-2xl border border-[#e5e1dd] bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-medium text-[#180d62]">Classroom check</h1>
        {view.kind === 'loading' ? (
          <p role="status" className="mt-3 text-sm leading-6 text-[#474551]">Opening a private room for you. Nobody else can join and nothing is recorded.</p>
        ) : (
          <>
            <p role="alert" className="mt-3 text-sm leading-6 text-[#474551]">{view.kind === 'error' ? view.message : "We couldn't open the test classroom. Try again in a moment."}</p>
            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-center">
              <Link href="/dashboard" className={lightSecondary}>Back to my dashboard</Link>
              {view.kind === 'error' && view.signedOut ? <Link href="/auth/login" className={lightPrimary}>Sign in</Link> : <button type="button" onClick={() => void open()} className={lightPrimary}>Try again</button>}
            </div>
          </>
        )}
      </section>
    </main>
  )
}
