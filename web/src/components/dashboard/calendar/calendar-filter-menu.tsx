'use client'

import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, ListFilter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'
import { activeFilterCount, DEFAULT_STATUSES, shownStatuses, STATUS_OPTIONS, type CalendarFilters, type StatusKey } from './calendar-model'

export type FilterChoice = { id: string; name: string }
export type FilterChoices = { courses: FilterChoice[]; students: FilterChoice[]; tutors: FilterChoice[] }

type Facet = 'course' | 'student' | 'tutor' | 'status'

const FACETS: Record<Facet, { label: string; plural: string; key?: 'course_id' | 'student_id' | 'tutor_id'; list?: keyof FilterChoices }> = {
  course: { label: 'Course', plural: 'courses', key: 'course_id', list: 'courses' },
  student: { label: 'Student', plural: 'students', key: 'student_id', list: 'students' },
  tutor: { label: 'Tutor', plural: 'tutors', key: 'tutor_id', list: 'tutors' },
  status: { label: 'Status', plural: 'statuses' },
}

function statusSummary(filters: CalendarFilters) {
  const shown = shownStatuses(filters)
  if (shown.length === DEFAULT_STATUSES.length && DEFAULT_STATUSES.every((key) => shown.includes(key))) return 'All except Cancelled'
  if (shown.length === STATUS_OPTIONS.length) return 'All'
  return shown.map((key) => STATUS_OPTIONS.find((option) => option.key === key)?.label).join(', ')
}

/**
 * The Filter menu (05 CAL-06): a list of what can be filtered, each with ›;
 * choosing one shows its values with a search box and a back arrow. It is a
 * sheet, so Close, Escape and the Back gesture close it. Changes apply at once.
 */
export function CalendarFilterMenu({ filters, choices, showTutor, choicesLoading, onChange, defaultOpen = false, defaultFacet = null }: {
  filters: CalendarFilters
  choices: FilterChoices
  showTutor: boolean
  /** True while the courses, students and tutors are still loading. */
  choicesLoading: boolean
  onChange: (next: CalendarFilters) => void
  /** Open on first render (design previews and tests). */
  defaultOpen?: boolean
  defaultFacet?: Facet | null
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [facet, setFacet] = useState<Facet | null>(defaultFacet)
  const [term, setTerm] = useState('')
  const count = activeFilterCount(filters)
  const close = () => { setOpen(false); setFacet(null); setTerm('') }
  const facets = (showTutor ? ['course', 'student', 'tutor', 'status'] : ['course', 'student', 'status']) as Facet[]

  const nameOf = (which: Facet) => {
    const info = FACETS[which]
    if (!info.key || !info.list) return statusSummary(filters)
    const id = filters[info.key]
    if (!id) return `All ${info.plural}`
    return choices[info.list].find((choice) => choice.id === id)?.name ?? 'Selected'
  }

  const toggleStatus = (key: StatusKey) => {
    const current = shownStatuses(filters)
    const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    // Showing nothing would be an empty calendar with no reason, so one status always stays on.
    if (next.length === 0) return
    onChange({ ...filters, statuses: next.length === DEFAULT_STATUSES.length && DEFAULT_STATUSES.every((item) => next.includes(item)) ? null : next })
  }

  let body
  if (facet === null) {
    body = (
      <ul className="divide-y divide-dashboard-outline" aria-label="What to filter by">
        {facets.map((which) => (
          <li key={which}>
            <button type="button" onClick={() => { setFacet(which); setTerm('') }} className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus">
              <span className="font-semibold text-dashboard-foreground">{FACETS[which].label}</span>
              <span className="flex min-w-0 items-center gap-1 text-dashboard-small text-dashboard-muted">
                <span className="truncate">{nameOf(which)}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    )
  } else if (facet === 'status') {
    const shown = shownStatuses(filters)
    body = (
      <ul aria-label="Statuses">
        {STATUS_OPTIONS.map((option) => (
          <li key={option.key}>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={shown.includes(option.key)} onChange={() => toggleStatus(option.key)} />
              {option.label}
            </label>
          </li>
        ))}
      </ul>
    )
  } else {
    const info = FACETS[facet]
    const selected = filters[info.key as 'course_id']
    const list = choices[info.list as keyof FilterChoices].filter((choice) => choice.name.toLowerCase().includes(term.trim().toLowerCase()))
    const pick = (id: string) => { onChange({ ...filters, [info.key as string]: id }); setFacet(null); setTerm('') }
    body = (
      <div className="space-y-3">
        <input type="search" aria-label={`Search by ${info.label.toLowerCase()}`} placeholder={`Search by ${info.label.toLowerCase()}…`} value={term} onChange={(event) => setTerm(event.target.value)} className={fieldControlClassName} autoComplete="off" />
        {choicesLoading ? (
          <p role="status" className="text-dashboard-small text-dashboard-muted">Searching…</p>
        ) : (
          <ul aria-label={info.label}>
            {term.trim() ? null : (
              <li><ChoiceButton selected={selected === ''} onClick={() => pick('')}>{`All ${info.plural}`}</ChoiceButton></li>
            )}
            {list.map((choice) => <li key={choice.id}><ChoiceButton selected={selected === choice.id} onClick={() => pick(choice.id)}>{choice.name}</ChoiceButton></li>)}
          </ul>
        )}
        {!choicesLoading && list.length === 0 ? <p className="text-dashboard-small text-dashboard-muted">No {info.plural} match.</p> : null}
      </div>
    )
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <ListFilter aria-hidden="true" className="size-4" />
        <span className="max-sm:sr-only">Filter</span>
        {count > 0 ? <span className="text-dashboard-muted"><span aria-hidden="true">· </span><span className="sr-only"> </span>{count}</span> : null}
      </Button>
      <Sheet
        open={open}
        onClose={close}
        title={facet ? `Filter by ${FACETS[facet].label.toLowerCase()}` : 'Filter'}
        footer={facet ? undefined : <Button variant="outline" disabled={count === 0} onClick={() => onChange({ course_id: '', student_id: '', tutor_id: '', statuses: null })}>Clear all</Button>}
      >
        {facet ? (
          <button type="button" onClick={() => { setFacet(null); setTerm('') }} className="mb-2 inline-flex min-h-11 items-center gap-1 text-dashboard-small font-semibold text-dashboard-primary focus-visible:outline-2 focus-visible:outline-dashboard-focus">
            <ChevronLeft aria-hidden="true" className="size-4" />
            Back to filters
          </button>
        ) : null}
        {body}
      </Sheet>
    </>
  )
}

function ChoiceButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className="flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus">
      <span className={selected ? 'font-semibold text-dashboard-foreground' : 'text-dashboard-foreground'}>{children}</span>
      {selected ? <Check aria-hidden="true" className="size-4 text-dashboard-primary" /> : null}
    </button>
  )
}
