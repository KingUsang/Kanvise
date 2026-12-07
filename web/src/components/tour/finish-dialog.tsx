'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { BookOpen, CalendarClock, Check, ChevronRight, GraduationCap, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { shouldSkipMotion } from '@/lib/skip-motion'

export type FinishIdea = { id: 'course' | 'students' | 'hours' | 'sample' | 'admin' | 'live'; title: string; detail: string; href: string }

const ideaIcons: Record<FinishIdea['id'], typeof Users> = { course: GraduationCap, students: Users, hours: CalendarClock, sample: BookOpen, admin: Users, live: BookOpen }
const COLOURS = ['#ff8a3d', '#2e2877', '#16a34a', '#facc15', '#ec4899', '#06b6d4']

/** A short burst of confetti, thrown from the tick. Skipped with reduced motion. */
function Burst() {
  const [pieces] = useState(() => shouldSkipMotion() ? [] : Array.from({ length: 26 }, (_, index) => {
    const angle = (index / 26) * Math.PI * 2
    const reach = 70 + ((index * 37) % 90)
    return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.8 + 20, rotate: (index * 53) % 360, colour: COLOURS[index % COLOURS.length], delay: (index % 6) * 30 }
  }))
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((piece, index) => (
        <span key={index} className="tour-confetti absolute left-1/2 top-16 h-2.5 w-1.5 rounded-[2px]" style={{ background: piece.colour, animationDelay: `${piece.delay}ms`, '--confetti-x': `${piece.x}px`, '--confetti-y': `${piece.y}px`, '--confetti-rotate': `${piece.rotate}deg` } as React.CSSProperties} />
      ))}
    </div>
  )
}

/** TOUR-06: the core steps are done. Three ideas for later, never chores. */
export function FinishDialog({ title, body, ideas, onClose }: { title: string; body: string; ideas: FinishIdea[]; onClose: () => void }) {
  const titleId = useId()
  const bodyId = useId()
  return (
    <Dialog
      labelledBy={titleId}
      describedBy={bodyId}
      onClose={onClose}
      layout="centred"
      className="fixed inset-0 z-50 flex items-center justify-center bg-dashboard-scrim p-4 animate-dashboard-scrim-in"
      panelClassName="relative max-h-[calc(100dvh-2rem)] w-full max-w-[480px] overflow-y-auto rounded-dashboard-dialog bg-dashboard-surface p-6 shadow-dashboard-overlay outline-none animate-dashboard-dialog-in sm:p-8"
    >
      <Burst />
      <div className="text-center">
        <span aria-hidden="true" className="mx-auto flex size-16 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success animate-dashboard-pop"><Check className="size-8" strokeWidth={3} /></span>
        <h2 id={titleId} className="mt-4 text-dashboard-page-title font-medium text-dashboard-foreground">{title}</h2>
        <p id={bodyId} className="mt-1 text-dashboard-body text-dashboard-muted">{body}</p>
      </div>
      {ideas.length > 0 ? (
        <>
          <h3 className="mt-6 text-dashboard-secondary font-medium uppercase tracking-wider text-dashboard-muted">When you&apos;re ready</h3>
          <ul className="mt-2 space-y-2">
            {ideas.map((idea) => {
              const Icon = ideaIcons[idea.id]
              return (
                <li key={idea.id}>
                  <Link href={idea.href} onClick={onClose} className="flex items-center gap-3 rounded-dashboard-panel border border-dashboard-outline px-3 py-3 hover:border-dashboard-primary hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
                    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-dashboard-entity-course-tint text-dashboard-entity-course"><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-dashboard-small font-medium text-dashboard-foreground">{idea.title}</span>
                      <span className="block text-dashboard-secondary text-dashboard-muted">{idea.detail}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      ) : null}
      <div className="mt-6 flex justify-center"><Button fullWidthMobile onClick={onClose}>Go to dashboard</Button></div>
    </Dialog>
  )
}
