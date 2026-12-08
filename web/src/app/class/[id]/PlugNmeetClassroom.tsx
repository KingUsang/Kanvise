'use client'

import { Dialog } from '@/components/ui/dialog'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import ClassroomLayout from './ClassroomLayout'
import ReportConcern from './ReportConcern'
import StudentBar from './StudentBar'
import { useOnline } from '@/lib/offline/use-online'
import { buildPlugNmeetConfig } from './plugnmeet-config'
import { track } from '@/lib/analytics/posthog-client'

type Props = {
  roomId: string
  joinToken: string
  serverUrl: string
  clientFiles: { css_files: string[]; js_files: string[] }
  classId: string
  classTitle: string
  isHost: boolean
  shareUrl?: string
  /** The Lesson tools for a tutor or admin. Students pass nothing and see the room alone. */
  tools?: ReactNode
  /** Students only (07 CR-04): the slim bar above the room and the Report a concern it opens. */
  studentBar?: { recorded: boolean; adminLine: string | null; toAdmins: boolean; sendConcern: (input: { what_happened: string; send_to: 'admins' | 'support' }) => Promise<unknown> }
  /** What Leave lesson shows. Without it the lesson's own page says they left. */
  onLeft?: () => void
}

/** CR-05: a dropped connection says so, and says when it is back. PlugNMeet reconnects the room itself. */
function ReconnectBanner() {
  const online = useOnline()
  const [back, setBack] = useState(false)
  const wasOffline = useRef(false)
  useEffect(() => {
    if (!online) { wasOffline.current = true; setBack(false); return }
    if (!wasOffline.current) return
    wasOffline.current = false
    setBack(true)
    const timer = window.setTimeout(() => setBack(false), 3_000)
    return () => window.clearTimeout(timer)
  }, [online])
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-0 z-[55] flex justify-center px-3 pt-2 font-sans">
      {!online ? <p className="animate-dashboard-menu-in rounded-lg border border-[#e5e1dd] bg-white px-4 py-2 text-sm font-medium text-[#27242d] shadow-lg">Reconnecting…</p> : back ? <p className="animate-dashboard-menu-in rounded-lg bg-[#1e5d3a] px-4 py-2 text-sm font-medium text-white shadow-lg">You&apos;re back.</p> : null}
    </div>
  )
}

declare global {
  interface Window { plugNmeetConfig?: Record<string, unknown>; plugNmeet?: { leave?: () => void }; __kanvisePlugNmeetReady?: boolean }
}

function assetUrl(serverUrl: string, kind: 'css' | 'js', file: string) {
  if (/^https:\/\//.test(file)) return file
  return `${serverUrl.replace(/\/$/, '')}/assets/${kind}/${file.replace(/^\//, '')}`
}

export default function PlugNmeetClassroom({ roomId, joinToken, serverUrl, clientFiles, classId, classTitle, isHost, shareUrl = '', tools = null, studentBar, onLeft }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [issue, setIssue] = useState<string | null>(null)
  const [mounting, setMounting] = useState(true)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [concernOpen, setConcernOpen] = useState(false)
  const toolsOpenRef = useRef(false)
  const toolsClosedAt = useRef(0)

  const changeToolsOpen = (open: boolean) => {
    if (toolsOpenRef.current && !open) toolsClosedAt.current = Date.now()
    toolsOpenRef.current = open
    setToolsOpen(open)
  }

  useEffect(() => {
    const marker = { kanviseClass: classId }
    window.history.pushState(marker, '', window.location.href)
    const onPopState = () => {
      // The tools sheet and other open dialogs own their own Back/close flow and
      // must not open the Leave class question.
      if (toolsOpenRef.current || Date.now() - toolsClosedAt.current < 1100 || document.querySelector('[role="dialog"]')) return
      window.history.pushState(marker, '', window.location.href)
      setConfirmLeave(true)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [classId])

  const leaveClass = () => {
    track('classroom_left', {})
    try { window.plugNmeet?.leave?.() } catch { /* best effort */ }
    if (onLeft) { onLeft(); return }
    // The same page PlugNMeet's own Leave lands on. A full load also clears PlugNMeet from the tab.
    window.location.replace(`/class/${encodeURIComponent(classId)}?left=1`)
  }

  useEffect(() => {
    const root = rootRef.current
    if (!root) {
      setIssue('The classroom mount point was unavailable. Please refresh and try again.')
      return
    }

    let disposed = false
    let startupTimer = 0
    let readyTimer = 0
    const cssNodes: HTMLLinkElement[] = []
    const scriptNodes: HTMLScriptElement[] = []
    setMounting(true)
    setIssue(null)
    window.plugNmeetConfig = buildPlugNmeetConfig({ serverUrl, origin: window.location.origin, shareUrl })
    document.cookie = `pnm_access_token=${joinToken}; Path=/; SameSite=Strict${window.location.protocol === 'https:' ? '; Secure' : ''}`

    for (const file of clientFiles.css_files) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.crossOrigin = 'anonymous'
      link.href = assetUrl(serverUrl, 'css', file)
      document.head.appendChild(link)
      cssNodes.push(link)
    }

    // PlugNmeet's module reads #plugNmeet-app synchronously at evaluation.
    // A timer lets React commit the node without relying on requestAnimationFrame,
    // which browsers throttle indefinitely when this tab starts in background.
    startupTimer = window.setTimeout(() => { void (async () => {
      if (disposed || !root.isConnected || document.getElementById('plugNmeet-app') !== root) {
        if (!disposed) setIssue('The classroom mount point changed before startup. Please refresh and try again.')
        return
      }
      try {
        const mountId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        for (const file of clientFiles.js_files) {
          // PlugNmeet is an ES module. A dynamically injected module tag can
          // finish downloading without evaluating in a Next client boundary, and
          // browsers cache ES modules by URL across SPA navigations — appending a
          // mount token ensures re-entering a classroom re-evaluates and mounts.
          const url = assetUrl(serverUrl, 'js', file)
          const sep = url.includes('?') ? '&' : '?'
          await import(/* webpackIgnore: true */ `${url}${sep}kanvise_mount=${mountId}`)
        }
        const startedAt = Date.now()
        const MOUNT_TIMEOUT_MS = 20_000
        const announceReady = () => {
          if (disposed) return
          if (root.childElementCount > 0) {
            window.__kanvisePlugNmeetReady = true
            window.dispatchEvent(new Event('kanvise:plugnmeet-ready'))
            setMounting(false)
            return
          }
          if (Date.now() - startedAt > MOUNT_TIMEOUT_MS) {
            setMounting(false)
            setIssue('The classroom is taking longer than expected to start. Reload to try again.')
            return
          }
          readyTimer = window.setTimeout(announceReady, 100)
        }
        announceReady()
      } catch {
        if (!disposed) {
          setMounting(false)
          setIssue('Could not start the classroom interface. Please refresh and try again.')
        }
      }
    })() }, 0)

    return () => {
      disposed = true
      window.clearTimeout(startupTimer)
      window.clearTimeout(readyTimer)
      // A React teardown also runs during refresh/reload. Calling PlugNmeet's
      // explicit leave action here races the replacement connection and can
      // strand the refreshed client on its disconnected screen. The browser
      // transport closes naturally; reserve leave() for the user's confirmed
      // Leave class action above.
      for (const node of cssNodes) node.remove()
      for (const node of scriptNodes) node.remove()
      document.cookie = `pnm_access_token=; Path=/; Max-Age=0; SameSite=Strict${window.location.protocol === 'https:' ? '; Secure' : ''}`
      // PlugNmeet can leave this property non-deletable, which makes `delete` throw.
      Reflect.deleteProperty(window, 'plugNmeetConfig')
      delete window.__kanvisePlugNmeetReady
    }
  }, [clientFiles.css_files, clientFiles.js_files, joinToken, roomId, serverUrl, shareUrl])

  return (
    <ClassroomLayout
      tools={tools} toolsOpen={toolsOpen} onToolsOpenChange={changeToolsOpen}
      bar={studentBar ? <StudentBar title={classTitle} recorded={studentBar.recorded} adminLine={studentBar.adminLine} onReportConcern={() => setConcernOpen(true)} onLeave={() => setConfirmLeave(true)} /> : null}
    >
      <ReconnectBanner />
      {concernOpen && studentBar ? <ReportConcern toAdmins={studentBar.toAdmins} send={studentBar.sendConcern} onClose={() => setConcernOpen(false)} /> : null}
      {/* PlugNmeet's own CSS establishes the document and mount height, including
          its mobile safe-area behaviour. Do not wrap this in a Kanvise viewport. */}
      <div ref={rootRef} id="plugNmeet-app" data-kanvise-class-id={classId} aria-label={`${classTitle} classroom`} />
      {mounting && !issue ? (
        <main className="absolute inset-0 z-20 flex min-h-full items-center justify-center bg-[#fbf9f8] px-6 font-sans text-[#27242d]" aria-live="polite">
          <section className="w-full max-w-sm text-center">
            <img src="/brand/kanvise-symbol-indigo.svg" alt="Kanvise" width="37" height="48" className="mx-auto h-12 w-auto object-contain" />
            <h1 className="mt-6 text-xl font-medium text-[#27242d]">{classTitle}</h1>
            <div className="mt-8 flex items-center justify-center gap-3 text-sm font-medium text-[#66616c]">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#d9d5e8] border-t-[#312783] motion-reduce:animate-none" aria-hidden="true" />
              <span>Connecting to class…</span>
            </div>
          </section>
        </main>
      ) : null}
      {issue ? <section className="absolute inset-x-4 top-24 z-20 mx-auto max-w-md rounded-xl bg-white p-6 text-center text-[#27242d] shadow-xl"><h1 className="text-lg font-medium">Couldn&apos;t load the classroom</h1><p className="mt-2 text-sm text-slate-600">{issue}</p><div className="mt-5 flex flex-wrap justify-center gap-3"><button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center rounded-lg bg-[#2e2877] px-4 py-2 text-sm font-medium text-white hover:bg-[#3a2f95]">Reload classroom</button><Link href={isHost ? '/dashboard' : '/dashboard/student/lessons'} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-[#27242d] hover:bg-slate-50">Back to lessons</Link></div></section> : null}
      {confirmLeave ? <Dialog labelledBy="leave-class-title" onClose={() => setConfirmLeave(false)} className="animate-dashboard-scrim-in fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-5 backdrop-blur-sm" panelClassName="animate-dashboard-dialog-in w-full max-w-sm outline-none"><div className="w-full rounded-2xl bg-white p-6 shadow-2xl"><h1 id="leave-class-title" className="text-lg font-medium text-[#27242d]">Leave lesson?</h1><p className="mt-2 text-sm text-slate-600">You will leave the classroom. You can come back while the lesson is running.</p><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setConfirmLeave(false)} className="dashboard-press min-h-11 rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Stay</button><button type="button" onClick={leaveClass} className="dashboard-press min-h-11 rounded-lg bg-[#2e2877] px-4 py-2 text-sm font-medium text-white hover:bg-[#3a2f95]">Leave lesson</button></div></div></Dialog> : null}
    </ClassroomLayout>
  )
}
