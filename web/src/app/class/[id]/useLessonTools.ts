'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  chooseAdminMode, endLesson, fetchClassroomAttendance, fetchClassroomLinks, fetchClassroomState, fetchLastLesson, fetchNewLink, fetchObjectiveTicks, fetchOpenLink, remindStudent, saveObjectiveTicks, sendConcern, startLesson,
  type LastLesson, type LessonAttendance, type LinkItem, type StaffClassroomState,
} from '@/lib/classroom-api'
import { fetchLesson, saveLessonNotes, type LessonDetail } from '@/lib/lessons-api'
import { ApiRequestError } from '@/lib/api-request'
import { useOnline } from '@/lib/offline/use-online'

export type ToolsRole = 'tutor' | 'lead' | 'watch'
export type NotesStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline'
export type Load<T> = { status: 'idle' | 'loading' | 'error' | 'ready'; data: T | null; error: string | null }

export const POLL_MS = 15_000
export const NOTES_DELAY_MS = 800
const message = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback)

/**
 * Everything the Lesson tools show and do (07 CR-03). It lives above the panel so closing the sheet on a phone does not
 * lose what the tutor typed or restart the polling. Watch is read-only: no start, end, remind, notes or ticking.
 */
export function useLessonTools({ classId, role, enabled, onEnded, onRoomClosed }: { classId: string; role: ToolsRole; enabled: boolean; onEnded?: () => void; onRoomClosed?: (message: string) => void }) {
  const online = useOnline()
  const readOnly = role === 'watch'
  const [lesson, setLesson] = useState<Load<LessonDetail>>({ status: 'idle', data: null, error: null })
  const [state, setState] = useState<StaffClassroomState | null>(null)
  const [attendance, setAttendance] = useState<LessonAttendance | null>(null)
  const [links, setLinks] = useState<LinkItem[]>([])
  const [openLink, setOpenLink] = useState<string | null>(null)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [lastLesson, setLastLesson] = useState<Load<LastLesson>>({ status: 'idle', data: null, error: null })
  const [action, setAction] = useState<{ busy: string | null; error: string | null }>({ busy: null, error: null })
  const [reminded, setReminded] = useState<Record<string, string>>({})
  const [notesText, setNotesText] = useState('')
  const [notesStatus, setNotesStatus] = useState<NotesStatus>('idle')
  const [ticks, setTicks] = useState<Set<string>>(new Set())
  const notesLoaded = useRef(false)
  const dirty = useRef(false)
  const latest = useRef('')
  const saveTimer = useRef<number | undefined>(undefined)
  const savedTimer = useRef<number | undefined>(undefined)
  const ticksKey = `kanvise.lesson.${classId}.ticked`

  const loadLesson = useCallback(async () => {
    setLesson((value) => ({ status: value.data ? 'ready' : 'loading', data: value.data, error: null }))
    try {
      const data = await fetchLesson(classId)
      setLesson({ status: 'ready', data, error: null })
      if (!notesLoaded.current) {
        notesLoaded.current = true
        latest.current = data.notes.body
        setNotesText(data.notes.body)
      }
    } catch (cause) {
      setLesson((value) => ({ status: 'error', data: value.data, error: message(cause, "We couldn't load this lesson.") }))
    }
  }, [classId])

  const refresh = useCallback(async () => {
    try {
      const [nextState, nextAttendance] = await Promise.all([fetchClassroomState(classId), fetchClassroomAttendance(classId)])
      setState(nextState)
      setAttendance(nextAttendance)
      setRefreshFailed(false)
    } catch {
      setRefreshFailed(true)
    }
  }, [classId])

  const loadLinks = useCallback(async () => {
    try { setLinks((await fetchClassroomLinks(classId)).items) } catch { /* the Students rows still show; the buttons say so */ }
  }, [classId])

  useEffect(() => {
    if (!enabled) return
    void loadLesson()
    void refresh()
    void loadLinks()
    // Only a free one-off lesson has a shared link. Without one, students get their own links from the Students rows.
    void (async () => { try { setOpenLink((await fetchOpenLink(classId)).url) } catch { /* the classroom address still works */ } })()
    try {
      const saved = window.localStorage.getItem(ticksKey)
      if (saved) setTicks(new Set(JSON.parse(saved) as string[]))
    } catch { /* ticks stay empty */ }
    // The server copy is what the summary starts from. On another device it fills in what this one has not seen.
    void fetchObjectiveTicks(classId).then((saved) => {
      if (saved.objective_ids.length) setTicks((current) => (current.size === 0 ? new Set(saved.objective_ids) : current))
    }).catch(() => undefined)
  }, [enabled, loadLesson, refresh, loadLinks, ticksKey, classId])

  useEffect(() => {
    if (!enabled || !online) return
    const timer = window.setInterval(() => { void refresh(); void loadLinks() }, POLL_MS)
    void refresh()
    return () => window.clearInterval(timer)
  }, [enabled, online, refresh, loadLinks])

  // Notes save as you type. Offline, the text stays here and is saved when the connection returns.
  const flush = useCallback(async () => {
    if (readOnly || !dirty.current) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setNotesStatus('offline'); return }
    const body = latest.current
    setNotesStatus('saving')
    try {
      await saveLessonNotes(classId, body)
      if (latest.current === body) dirty.current = false
      setNotesStatus('saved')
      window.clearTimeout(savedTimer.current)
      savedTimer.current = window.setTimeout(() => setNotesStatus((current) => (current === 'saved' ? 'idle' : current)), 2_000)
    } catch {
      setNotesStatus('error')
    }
  }, [classId, readOnly])

  const setNotes = useCallback((text: string) => {
    if (readOnly) return
    latest.current = text
    dirty.current = true
    setNotesText(text)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void flush(), NOTES_DELAY_MS)
  }, [flush, readOnly])

  useEffect(() => {
    if (online && dirty.current) void flush()
    if (!online && dirty.current) setNotesStatus('offline')
  }, [online, flush])

  useEffect(() => () => { window.clearTimeout(saveTimer.current); window.clearTimeout(savedTimer.current) }, [])

  const toggleTick = useCallback((id: string) => {
    if (readOnly) return
    setTicks((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try { window.localStorage.setItem(ticksKey, JSON.stringify([...next])) } catch { /* private mode: the tick stays for this visit */ }
      // Best effort: the tick is already shown, and the browser copy keeps it if the save fails.
      void saveObjectiveTicks(classId, [...next]).catch(() => undefined)
      return next
    })
  }, [readOnly, ticksKey, classId])

  const run = useCallback(async (name: string, work: () => Promise<unknown>, after?: () => Promise<void> | void) => {
    setAction({ busy: name, error: null })
    try {
      await work()
      setAction({ busy: null, error: null })
      await after?.()
      return true
    } catch (cause) {
      // The server closed the room because recording consent changed: leave the dead room and say why.
      if (cause instanceof ApiRequestError && cause.code === 'RECORDING_CHANGED') {
        setAction({ busy: null, error: null })
        onRoomClosed?.(cause.message)
        return false
      }
      setAction({ busy: null, error: message(cause, 'Something went wrong. Try again.') })
      return false
    }
  }, [onRoomClosed])

  const start = useCallback(() => run('start', () => startLesson(classId), refresh), [classId, run, refresh])
  const end = useCallback(async () => {
    if (await run('end', () => endLesson(classId))) onEnded?.()
  }, [classId, run, onEnded])
  const remind = useCallback((studentId: string) => run(`remind:${studentId}`, async () => {
    const result = await remindStudent(classId, studentId)
    setReminded((current) => ({ ...current, [studentId]: result.reminded_at }))
  }), [classId, run])
  const newLink = useCallback((studentId: string) => run(`link:${studentId}`, async () => {
    const result = await fetchNewLink(classId, studentId)
    setLinks((current) => current.map((item) => (item.student_id === studentId ? { ...item, url: result.url, other_device_opened_at: null } : item)))
    void loadLinks()
  }), [classId, run, loadLinks])
  const leadTheRoom = useCallback(async () => {
    if (await run('lead', () => chooseAdminMode(classId, 'lead'))) window.location.reload()
  }, [classId, run])

  const loadLast = useCallback(async () => {
    setLastLesson((value) => ({ status: 'loading', data: value.data, error: null }))
    try {
      setLastLesson({ status: 'ready', data: await fetchLastLesson(classId), error: null })
    } catch (cause) {
      setLastLesson({ status: 'error', data: null, error: message(cause, "We couldn't load the last lesson.") })
    }
  }, [classId])

  const concern = useCallback((input: { what_happened: string; send_to: 'admins' | 'support' }) => sendConcern(classId, input), [classId])

  return {
    classId, role, readOnly, online, lesson, state, attendance, links, openLink, refreshFailed, lastLesson, loadLast, action, reminded,
    notes: { text: notesText, status: notesStatus, set: setNotes, retry: flush },
    ticks, toggleTick, start, end, remind, newLink, leadTheRoom, concern, reload: () => { void loadLesson(); void refresh(); void loadLinks() },
  }
}

export type LessonToolsModel = ReturnType<typeof useLessonTools>
