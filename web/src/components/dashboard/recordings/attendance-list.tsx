'use client'

import { Avatar } from '@/components/ui/avatar'
import type { AttendanceRow } from '@/lib/classroom-api'
import { attendanceChip, clockOrDash, roleLine, timeInSessionText, type StatusTone } from '@/lib/recordings-format'

const toneClass: Record<StatusTone, { chip: string; dot: string }> = {
  neutral: { chip: 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground', dot: 'bg-dashboard-outline-strong' },
  amber: { chip: 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground', dot: 'bg-dashboard-status-soon' },
  red: { chip: 'border-dashboard-danger/30 bg-dashboard-danger/5 text-dashboard-danger', dot: 'bg-dashboard-danger' },
}

/** One status chip: a dot and a word, never colour alone (01 SH-12). */
export function AttendanceChip({ row }: { row: Pick<AttendanceRow, 'status' | 'late' | 'left_early'> }) {
  const { label, tone } = attendanceChip(row)
  return (
    <span data-tone={tone} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-dashboard-secondary font-semibold ${toneClass[tone].chip}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${toneClass[tone].dot}`} />
      {label}
    </span>
  )
}

function Person({ row }: { row: AttendanceRow }) {
  const name = row.deleted ? 'Deleted student' : row.name ?? 'Unknown'
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={row.deleted ? '?' : name} size="sm" />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-dashboard-foreground">{name}</span>
        <span className="block truncate text-dashboard-secondary font-normal text-dashboard-muted">{roleLine(row)}</span>
      </span>
    </span>
  )
}

const rejoined = (row: AttendanceRow) => (row.rejoin_count && row.rejoin_count > 0 ? `Rejoined ${row.rejoin_count === 1 ? 'once' : `${row.rejoin_count} times`}` : null)

/**
 * Who came to one lesson (17 REC-02). A table from 768px, one card per person on phones. The same list is on the
 * lesson page's Session tab. Order comes from the API: tutor, admins, then students A to Z.
 */
export function AttendanceList({ rows, zone }: { rows: AttendanceRow[]; zone: string }) {
  if (rows.length === 0) return <p className="text-dashboard-small text-dashboard-muted">Nobody was on this lesson.</p>
  return (
    <div className="min-w-0">
      <table className="hidden w-full border-collapse text-left text-dashboard-small md:table">
        <caption className="sr-only">Attendance</caption>
        <thead className="text-dashboard-secondary font-semibold text-dashboard-muted">
          <tr>
            {['Participant', 'Status', 'Joined', 'Left', 'Time in session'].map((heading) => <th key={heading} scope="col" className="px-3 py-2">{heading}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.person_id ?? 'deleted'}-${index}`} className="border-t border-dashboard-outline">
              <td className="px-3 py-2.5"><Person row={row} /></td>
              <td className="px-3 py-2.5"><AttendanceChip row={row} /></td>
              <td className="px-3 py-2.5 text-dashboard-foreground">{clockOrDash(row.first_joined_at, zone)}</td>
              <td className="px-3 py-2.5 text-dashboard-foreground">{clockOrDash(row.last_left_at, zone)}</td>
              <td className="px-3 py-2.5 text-dashboard-foreground">
                {timeInSessionText(row)}
                {rejoined(row) ? <span className="block text-dashboard-secondary text-dashboard-muted">{rejoined(row)}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul aria-label="Attendance" className="divide-y divide-dashboard-outline md:hidden">
        {rows.map((row, index) => (
          <li key={`${row.person_id ?? 'deleted'}-${index}`} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <Person row={row} />
              <AttendanceChip row={row} />
            </div>
            <p className="pl-11 text-dashboard-secondary text-dashboard-muted">
              {row.first_joined_at
                ? `Joined ${clockOrDash(row.first_joined_at, zone)} · Left ${clockOrDash(row.last_left_at, zone)} · ${timeInSessionText(row)}`
                : 'Did not join'}
              {rejoined(row) ? ` · ${rejoined(row)}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
