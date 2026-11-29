'use client'

import { createPortal } from 'react-dom'
import { PRINT_ROOT_CLASS, usePrintOnMount } from '@/components/dashboard/courses/plan/plan-export'

/** Export as PDF (08 SM-05): the browser's print dialog ("Save as PDF") showing only the student-facing text. */
export function SummaryPrint({ text, onDone }: { text: string; onDone: () => void }) {
  usePrintOnMount(onDone)
  const [heading, ...sections] = text.split('\n\n')
  return createPortal(
    <div className={PRINT_ROOT_CLASS} data-testid="summary-print">
      <h1>{heading}</h1>
      {sections.map((section, index) => {
        const [title, ...lines] = section.split('\n')
        return (
          <section key={index}>
            <h2>{title}</h2>
            {lines.map((line, at) => <p key={at}>{line}</p>)}
          </section>
        )
      })}
    </div>,
    document.body,
  )
}
