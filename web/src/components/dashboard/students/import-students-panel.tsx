'use client'

import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { Download, FileUp, Pencil } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { toast } from '@/lib/toast'
import { downloadCsv } from '@/lib/student-roster'
import {
  applyMapping, guessMapping, IMPORT_COLUMN_OPTIONS, IMPORT_TEMPLATE_CSV, importFileProblem, importTableProblem,
  mappingIsObvious, parseImportText, serializeSkippedRows, type ImportColumn, type ImportRow, type ImportTable,
} from '@/lib/student-import'
import { checkImport, importBatch, type ImportCheck } from '@/lib/students-api'
import { ApiRequestError } from '@/lib/api-request'

const PHONE_QUERY = '(max-width: 639px)'

/**
 * True below the sm breakpoint. False on the server and where matchMedia is
 * missing, so the table is the default and phones switch to cards.
 */
function useIsPhone() {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined
      const query = window.matchMedia(PHONE_QUERY)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches,
    () => false,
  )
}

const BATCH_SIZE = 50
const PREVIEW_ROWS = 20

type Step =
  | { kind: 'upload' }
  | { kind: 'match' }
  | { kind: 'check' }
  | { kind: 'importing'; done: number; total: number }
  | { kind: 'failed'; added: number; resumeAt: number }
  | { kind: 'done' }

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * Import a list (STU-04): Upload, Match columns (only when the headers do not
 * match the template), Check, then Importing in batches so progress shows and
 * a retry never adds anyone twice.
 */
export function ImportStudentsPanel({ courses, onClose, onImported, initialStep }: {
  courses: Array<{ id: string; name: string }>
  onClose: () => void
  onImported?: () => void
  /** Design preview only: start on a later step with a sample list. */
  initialStep?: { step: Step; table: ImportTable; mapping: ImportColumn[]; check?: ImportCheck; result?: { added: number; skipped: Array<{ row: number; reason: string }> } }
}) {
  const queryClient = useQueryClient()
  const phone = useIsPhone()
  const [step, setStep] = useState<Step>(initialStep?.step ?? { kind: 'upload' })
  const [table, setTable] = useState<ImportTable | null>(initialStep?.table ?? null)
  const [mapping, setMapping] = useState<ImportColumn[]>(initialStep?.mapping ?? [])
  const [rows, setRows] = useState<ImportRow[]>(() => (initialStep ? applyMapping(initialStep.table, initialStep.mapping) : []))
  const [check, setCheck] = useState<ImportCheck | null>(initialStep?.check ?? null)
  const [problem, setProblem] = useState<string | null>(null)
  const [pasted, setPasted] = useState('')
  const [courseId, setCourseId] = useState('')
  const [invite, setInvite] = useState(true)
  const [skipProblems, setSkipProblems] = useState(true)
  const [fixing, setFixing] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(initialStep?.result ?? { added: 0, skipped: [] as Array<{ row: number; reason: string }> })
  const fileRef = useRef<HTMLInputElement>(null)

  async function runCheck(nextRows: ImportRow[]) {
    setBusy(true)
    setProblem(null)
    try {
      setCheck(await checkImport(nextRows))
      setStep({ kind: 'check' })
    } catch (error) {
      setProblem(error instanceof ApiRequestError ? error.message : "We couldn't check this list. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function receive(text: string) {
    const parsed = parseImportText(text)
    const tableProblem = importTableProblem(parsed)
    if (tableProblem) { setProblem(tableProblem); return }
    const guessed = guessMapping(parsed.headers)
    setTable(parsed)
    setMapping(guessed)
    if (mappingIsObvious(parsed.headers, guessed)) {
      const mapped = applyMapping(parsed, guessed)
      setRows(mapped)
      await runCheck(mapped)
    } else {
      setProblem(null)
      setStep({ kind: 'match' })
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return
    const fileProblem = importFileProblem(file)
    if (fileProblem) { setProblem(fileProblem); return }
    await receive(await file.text())
  }

  async function startImport(from = 0, alreadyAdded = 0) {
    const eligible = rows
      .map((row, index) => ({ row, index, check: check?.rows[index] }))
      .filter((entry) => !entry.check?.problems.length && !entry.check?.duplicate)
    const alreadySkipped = rows.flatMap((_, index) => {
      const entry = check?.rows[index]
      if (!entry) return []
      return entry.problems.length ? [{ row: index + 1, reason: entry.problems[0] }] : entry.duplicate ? [{ row: index + 1, reason: 'Already a student' }] : []
    })
    let added = alreadyAdded
    const skipped = [...alreadySkipped]
    setStep({ kind: 'importing', done: from, total: eligible.length })
    for (let offset = from; offset < eligible.length; offset += BATCH_SIZE) {
      const batch = eligible.slice(offset, offset + BATCH_SIZE)
      try {
        const outcome = await importBatch(batch.map((entry) => entry.row), { course_id: courseId, send_invitations: invite })
        added += outcome.added
        // The server numbers rows inside the batch; put them back in file order.
        for (const item of outcome.skipped_rows) skipped.push({ row: batch[item.row - 1]?.index + 1, reason: item.reason })
        setStep({ kind: 'importing', done: Math.min(offset + BATCH_SIZE, eligible.length), total: eligible.length })
      } catch {
        setResult({ added, skipped })
        setStep({ kind: 'failed', added, resumeAt: offset })
        return
      }
    }
    setResult({ added, skipped })
    setStep({ kind: 'done' })
    if (added > 0) {
      void queryClient.invalidateQueries({ queryKey: ['students'] })
      if (courseId) void queryClient.invalidateQueries({ queryKey: ['courses'] })
      onImported?.()
    }
    toast.success(`${plural(added, 'student', 'students')} added.${skipped.length ? ` ${skipped.length} skipped.` : ''}`)
  }

  const emailCount = useMemo(
    () => rows.filter((row, index) => row.email.trim() && !check?.rows[index]?.problems.length && !check?.rows[index]?.duplicate).length,
    [rows, check],
  )

  if (step.kind === 'upload') {
    return (
      <div className="space-y-4">
        <Button variant="outline" onClick={() => downloadCsv(IMPORT_TEMPLATE_CSV, 'kanvise-students-template.csv')}>
          <Download aria-hidden="true" className="size-4" />Download the template
        </Button>
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); void readFile(event.dataTransfer.files[0]) }}
          className="flex flex-col items-center gap-2 rounded-dashboard-panel border-2 border-dashed border-dashboard-outline px-4 py-8 text-center"
        >
          <FileUp aria-hidden="true" className="size-6 text-dashboard-muted" />
          <p className="text-sm text-dashboard-foreground">
            Drop a CSV file here, or{' '}
            <button type="button" className="font-medium text-dashboard-primary underline underline-offset-2" onClick={() => fileRef.current?.click()}>choose a file</button>.
          </p>
          <p className="text-xs text-dashboard-muted">
            A .csv file up to 2 MB and 500 rows.{' '}
            <a href="/help/add-students?from=import" target="_blank" rel="noopener noreferrer" className="font-medium text-dashboard-primary underline underline-offset-2">
              See import guide
            </a>
          </p>
          <input ref={fileRef} type="file" accept=".csv,text/csv" aria-label="Choose a CSV file" className="sr-only" onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = '' }} />
        </div>
        <div>
          <label htmlFor="student-import-paste" className="block text-sm font-medium text-dashboard-foreground">Paste a list</label>
          <p className="mt-0.5 text-xs text-dashboard-muted">You can also copy columns from Google Sheets or Excel and paste them here.</p>
          <textarea id="student-import-paste" rows={4} className={`${fieldControlClassName} mt-2`} value={pasted} onChange={(event) => setPasted(event.target.value)} />
          {pasted.trim() ? <Button className="mt-2" variant="outline" pending={busy} onClick={() => void receive(pasted)}>Use this list</Button> : null}
        </div>
        {problem ? <Alert>{problem}</Alert> : null}
      </div>
    )
  }

  if (step.kind === 'match' && table) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-dashboard-muted">Tell us what each column in your file is. We&apos;ve guessed where we could.</p>
        <ul className="space-y-3">
          {table.headers.map((header, index) => (
            <li key={`${header}-${index}`} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
              <label htmlFor={`student-import-col-${index}`} className="min-w-0 flex-1 truncate text-sm font-medium text-dashboard-foreground">{header || `Column ${index + 1}`}</label>
              <select
                id={`student-import-col-${index}`}
                className={`${fieldControlClassName} sm:max-w-56`}
                value={mapping[index]}
                onChange={(event) => setMapping((current) => current.map((value, position) => (position === index ? event.target.value as ImportColumn : value)))}
              >
                {IMPORT_COLUMN_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </li>
          ))}
        </ul>
        {problem ? <Alert>{problem}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setStep({ kind: 'upload' })}>Back</Button>
          <Button
            variant="primary"
            pending={busy}
            disabledReason={mapping.some((column) => column === 'email' || column === 'first_name' || column === 'last_name') ? undefined : 'Match at least a name or an email column.'}
            onClick={() => { const mapped = applyMapping(table, mapping); setRows(mapped); void runCheck(mapped) }}
          >Continue</Button>
        </div>
      </div>
    )
  }

  if (step.kind === 'check' && check) {
    const preview = rows.slice(0, PREVIEW_ROWS)
    const hasProblems = check.need_fixing > 0
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm font-medium text-dashboard-foreground">{check.ready} ready · {check.need_fixing} need fixing · {check.already_added} already added.</p>
        {phone ? (
          <ul aria-label={`First ${PREVIEW_ROWS} rows of your list`} className="space-y-3">
            {preview.map((row, index) => {
              const entry = check.rows[index]
              return (
                <li key={index} className="rounded-dashboard-panel border border-dashboard-outline p-3">
                  {fixing === index ? (
                    <FixRow row={row} onCancel={() => setFixing(null)} onSave={(fixed) => { const next = rows.map((item, position) => (position === index ? fixed : item)); setRows(next); setFixing(null); void runCheck(next) }} />
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-dashboard-muted">Row {index + 2}</p>
                          <p className="break-words text-sm font-medium text-dashboard-foreground">{`${row.first_name} ${row.last_name}`.trim() || <span className="text-dashboard-muted">(blank)</span>}</p>
                          <p className="break-all text-dashboard-small text-dashboard-muted">{row.email || 'No email'}</p>
                        </div>
                        <span className="shrink-0">
                          {entry?.problems.length ? <Badge tone="danger">Needs fixing</Badge> : entry?.duplicate ? <Badge>Already a student</Badge> : entry ? <Badge tone="success">Ready</Badge> : null}
                        </span>
                      </div>
                      {entry?.problems.length ? (
                        <>
                          <ul className="mt-2 space-y-1 text-dashboard-small text-dashboard-danger">{entry.problems.map((message) => <li key={message}>{message}</li>)}</ul>
                          <button type="button" onClick={() => setFixing(index)} className="mt-2 inline-flex min-h-11 min-w-11 items-center gap-1 font-medium text-dashboard-primary underline underline-offset-2"><Pencil aria-hidden="true" className="size-3.5" />Fix row{' '}<span className="sr-only">{index + 2}</span></button>
                        </>
                      ) : null}
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
        <div className="overflow-x-auto rounded-dashboard-panel border border-dashboard-outline">
          <table className="w-full min-w-[32rem] border-collapse text-left text-dashboard-small">
            <caption className="sr-only">First {PREVIEW_ROWS} rows of your list</caption>
            <thead className="bg-dashboard-surface-subtle text-dashboard-muted"><tr><th scope="col" className="px-3 py-2">Student</th><th scope="col" className="px-3 py-2">Email</th><th scope="col" className="px-3 py-2">Check</th></tr></thead>
            <tbody>
              {preview.map((row, index) => {
                const entry = check.rows[index]
                return (
                  <tr key={index} className="border-t border-dashboard-outline align-top">
                    {fixing === index ? (
                      <td colSpan={3} className="px-3 py-2">
                        <FixRow row={row} onCancel={() => setFixing(null)} onSave={(fixed) => { const next = rows.map((item, position) => (position === index ? fixed : item)); setRows(next); setFixing(null); void runCheck(next) }} />
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-2">{`${row.first_name} ${row.last_name}`.trim() || <span className="text-dashboard-muted">(blank)</span>}</td>
                        <td className="px-3 py-2 break-all">{row.email || <span className="text-dashboard-muted">No email</span>}</td>
                        <td className="px-3 py-2">
                          <span className="flex flex-wrap items-center gap-2">
                            {entry?.problems.map((message) => <Badge key={message} tone="danger">{problemLabel(message)}</Badge>)}
                            {entry && !entry.problems.length && entry.duplicate ? <Badge>Already a student</Badge> : null}
                            {entry && !entry.problems.length && !entry.duplicate ? <Badge tone="success">Ready</Badge> : null}
                            {entry?.problems.length ? <button type="button" onClick={() => setFixing(index)} className="inline-flex min-h-11 min-w-11 items-center gap-1 font-medium text-dashboard-primary underline underline-offset-2"><Pencil aria-hidden="true" className="size-3.5" />Fix<span className="sr-only"> row {index + 2}</span></button> : null}
                          </span>
                        </td>
                      </>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        )}
        {rows.length > PREVIEW_ROWS ? <p className="text-xs text-dashboard-muted">Showing the first {PREVIEW_ROWS} of {rows.length} rows. Every row is checked.</p> : null}
        {hasProblems ? (
          <label className="flex items-center gap-3 text-sm text-dashboard-foreground">
            <input type="checkbox" className="size-5 accent-[var(--dashboard-primary)]" checked={skipProblems} onChange={(event) => setSkipProblems(event.target.checked)} />
            Skip rows with problems
          </label>
        ) : null}
        <label className="block text-sm font-medium text-dashboard-foreground">Put everyone on a course
          <select className={`${fieldControlClassName} mt-1.5`} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
            <option value="">No course</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
          </select>
        </label>
        <div>
          <label className="flex items-center gap-3 text-sm font-medium text-dashboard-foreground">
            <input type="checkbox" className="size-5 accent-[var(--dashboard-primary)]" checked={invite} onChange={(event) => setInvite(event.target.checked)} />
            Send invitations now
          </label>
          {invite ? <p className="ml-8 mt-0.5 text-xs text-dashboard-muted">{plural(emailCount, 'student', 'students')} will get an email invitation.</p> : null}
        </div>
        <p className="text-xs text-dashboard-muted">Recording consent is only set for rows where the file says yes. A blank cell means no consent.</p>
        {problem ? <Alert>{problem}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => { setCheck(null); setStep({ kind: 'upload' }) }}>Back</Button>
          <Button
            variant="primary"
            pending={busy}
            disabledReason={check.ready === 0 ? 'There is nobody to add yet.' : hasProblems && !skipProblems ? 'Fix the rows with problems, or skip them.' : undefined}
            onClick={() => void startImport()}
          >Add {plural(check.ready, 'student', 'students')}</Button>
        </div>
      </div>
    )
  }

  if (step.kind === 'importing') {
    const percent = step.total === 0 ? 0 : Math.round((step.done / step.total) * 100)
    return (
      <div className="space-y-3" role="status">
        <p className="text-sm font-medium text-dashboard-foreground">Adding {plural(step.total, 'student', 'students')}…</p>
        <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={step.total} aria-valuenow={step.done} className="h-2 overflow-hidden rounded-full bg-dashboard-outline">
          <div className="h-full rounded-full bg-dashboard-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
        </div>
        <p className="text-xs text-dashboard-muted">You can close this. We&apos;ll tell you when it&apos;s done.</p>
      </div>
    )
  }

  if (step.kind === 'failed') {
    return (
      <div className="space-y-4">
        <Alert>We added {plural(step.added, 'student', 'students')} before something went wrong.</Alert>
        <p className="text-sm text-dashboard-muted">Nobody will be added twice if you try the rest again.</p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button variant="primary" onClick={() => void startImport(step.resumeAt, step.added)}>Try the rest again</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Alert tone="success">{plural(result.added, 'student', 'students')} added. {result.skipped.length} skipped.</Alert>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {result.skipped.length ? (
          <Button variant="outline" onClick={() => downloadCsv(serializeSkippedRows(rows, result.skipped), 'skipped-rows.csv')}>Download the skipped rows</Button>
        ) : null}
        <Link href="/dashboard/students" onClick={onClose} className="inline-flex min-h-11 items-center justify-center rounded-dashboard-control bg-dashboard-primary px-4 py-2.5 text-sm font-medium text-white">View students</Link>
      </div>
    </div>
  )
}

function problemLabel(message: string) {
  if (message.startsWith('Add a first')) return 'No name'
  if (message.includes('email')) return 'Email looks wrong'
  if (message.includes('phone')) return 'Phone looks wrong'
  return message
}

function FixRow({ row, onSave, onCancel }: { row: ImportRow; onSave: (row: ImportRow) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(row)
  const input = (key: keyof ImportRow, label: string) => (
    <label className="block text-xs font-medium text-dashboard-foreground">{label}
      <input className={`${fieldControlClassName} mt-1`} value={draft[key]} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
    </label>
  )
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">{input('first_name', 'First name')}{input('last_name', 'Last name')}{input('email', 'Email')}{input('phone', 'Phone')}</div>
      <div className="flex gap-2"><Button variant="primary" onClick={() => onSave(draft)}>Save row</Button><Button variant="outline" onClick={onCancel}>Cancel</Button></div>
    </div>
  )
}
