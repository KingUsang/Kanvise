import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SummaryPrint } from './summary-print'

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Export as PDF (08 SM-05)', () => {
  it('prints only the student-facing text, then calls onDone when the dialog closes', () => {
    vi.useFakeTimers()
    const print = vi.fn()
    Object.defineProperty(window, 'print', { value: print, configurable: true })
    const onDone = vi.fn()
    render(<SummaryPrint text={'Factorising, Mon 2 Mar\n\nWhat we covered\n- Factorising\n\nWhat went well\nGood'} onDone={onDone} />)
    const root = screen.getByTestId('summary-print')
    expect(root.querySelector('h1')?.textContent).toBe('Factorising, Mon 2 Mar')
    expect(Array.from(root.querySelectorAll('h2')).map((heading) => heading.textContent)).toEqual(['What we covered', 'What went well'])
    expect(document.body.classList.contains('printing-plan')).toBe(true)
    vi.advanceTimersByTime(60)
    expect(print).toHaveBeenCalled()
    window.dispatchEvent(new Event('afterprint'))
    expect(onDone).toHaveBeenCalled()
    expect(document.body.classList.contains('printing-plan')).toBe(false)
  })
})
