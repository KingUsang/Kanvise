'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { PlanModule } from '@/lib/course-plan-api'

/*
 * Export (04 CRS-04). Copy as text is in plan-model (planAsText). Download as
 * PDF uses the browser's own print dialog ("Save as PDF"), with a print
 * stylesheet in globals.css that shows only this block. No PDF library is
 * installed, and this works offline. Statuses are not included.
 */

/** The class globals.css prints on its own: the whole page is hidden except this block. */
export const PRINT_ROOT_CLASS = 'plan-print-root'
export const PRINTING_CLASS = 'printing-plan'

/** Prints on mount, hiding the page behind the print block, and calls `onDone` when the dialog closes. */
export function usePrintOnMount(onDone: () => void) {
  useEffect(() => {
    document.body.classList.add(PRINTING_CLASS)
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      document.body.classList.remove(PRINTING_CLASS)
      window.removeEventListener('afterprint', finish)
      onDone()
    }
    window.addEventListener('afterprint', finish)
    // Let the block paint before the dialog opens.
    const open = setTimeout(() => {
      if (typeof window.print === 'function') window.print()
      // A browser that never says the dialog closed must not keep the page hidden for a later print.
      setTimeout(finish, 30_000)
    }, 50)
    return () => {
      clearTimeout(open)
      finish()
    }
    // Printing starts once, when the block is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/**
 * Mounts a print-only copy of the plan under <body>, opens the print dialog
 * and calls `onDone` when it closes. Rendered only while printing.
 */
export function PlanPrint({ title, courseName, modules, onDone }: { title: string; courseName: string; modules: PlanModule[]; onDone: () => void }) {
  usePrintOnMount(onDone)

  return createPortal(
    <div className={PRINT_ROOT_CLASS} data-testid="plan-print">
      <h1>{title}</h1>
      <p>{courseName}</p>
      <ol>
        {modules.map((module) => (
          <li key={module.id}>
            <h2>{module.title}</h2>
            {module.description ? <p>{module.description}</p> : null}
            <ul>
              {module.topics.map((topic) => (
                <li key={topic.id}>
                  {topic.title}
                  {topic.objectives.length > 0 ? <ul>{topic.objectives.map((objective) => <li key={objective.id}>{objective.text}</li>)}</ul> : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>,
    document.body,
  )
}
