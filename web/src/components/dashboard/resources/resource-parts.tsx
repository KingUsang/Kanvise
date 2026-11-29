'use client'

import { File as FileIcon, FileImage, FileText, Presentation } from 'lucide-react'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { formatBytes, type CourseChip, type FileKind, type LibraryUsage, type UnsharedFile } from '@/lib/resources-api'

export type CourseOptionLite = { id: string; name: string; colour?: string | null }

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function formatUploaded(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date)
}

export const KIND_LABELS: Record<FileKind, string> = { pdf: 'PDF', document: 'Document', image: 'Image', video: 'Video' }

/** The file's type icon. The name of the type is always in the text beside it. */
export function KindIcon({ kind, fileType }: { kind: FileKind; fileType?: string }) {
  const Icon = kind === 'image' ? FileImage : kind === 'pdf' ? FileText : fileType === 'ppt' || fileType === 'pptx' ? Presentation : FileIcon
  return (
    <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-dashboard-control bg-dashboard-entity-resource-tint text-dashboard-entity-resource">
      <Icon className="size-4" />
    </span>
  )
}

/** Course swatches with names (the Shared with column and card line). */
export function CourseChips({ courses, max = 2 }: { courses: CourseChip[]; max?: number }) {
  if (courses.length === 0) return <span className="text-dashboard-muted">Not shared</span>
  const shown = courses.slice(0, max)
  const more = courses.length - shown.length
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {shown.map((course) => (
        <span key={course.id} className="inline-flex min-w-0 items-center gap-1.5">
          <CourseSwatch color={courseColorOf({ id: course.id, colour: course.colour })} size="sm" />
          <span className="truncate">{course.name}</span>
        </span>
      ))}
      {more > 0 ? <span className="text-dashboard-muted">+{more} more</span> : null}
    </span>
  )
}

/** At 80% used: "You've used 4.1 GB of 5 GB." Full: the stop message (15 Upload limits). */
export function StorageBanner({ usage }: { usage: LibraryUsage }) {
  if (usage.full) return <Alert tone="danger">Your account&apos;s storage is full. Delete files you no longer need to upload more.</Alert>
  if (usage.nearly_full) return <Alert tone="warning">You&apos;ve used {formatBytes(usage.used_bytes)} of {formatBytes(usage.limit_bytes)}.</Alert>
  return null
}

/**
 * Files that were saved but not shared with the course chosen in Upload files (01 SH-08: a failure that needs
 * action stays on the page until it is fixed or dismissed). Share again retries the share; the same can be done
 * from the file's menu, Attach to a course.
 */
export function UnsharedFilesNotice({ files, busy = false, failed = false, onShare, onDismiss }: {
  files: UnsharedFile[]
  busy?: boolean
  /** The last Share again attempt did not work. */
  failed?: boolean
  onShare: () => void
  onDismiss: () => void
}) {
  if (files.length === 0) return null
  const courses = Array.from(new Set(files.map((file) => file.courseName)))
  const where = courses.length === 1 ? courses[0] : `${courses.length} courses`
  const many = files.length > 1
  return (
    <Alert tone="warning" role="alert" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="min-w-0 basis-full sm:basis-0 sm:flex-1">
        <span className="font-semibold">{many ? `${files.length} files were saved, but they weren't shared with ${where}.` : `"${files[0].title}" was saved, but it wasn't shared with ${where}.`}</span>
        {' '}{many ? 'They are' : 'It is'} in your library.{failed ? " That didn't work again." : ''} Try again, or use Attach to a course in the file&apos;s menu.
      </p>
      <span className="flex shrink-0 gap-2">
        <Button variant="secondary" onClick={onShare} disabled={busy}>{busy ? 'Sharing…' : 'Share again'}</Button>
        <Button variant="quiet" onClick={onDismiss} disabled={busy}>Dismiss</Button>
      </span>
    </Alert>
  )
}

/** Retries sharing each saved file with its course; resolves with the files that still could not be shared. */
export async function shareUnsharedFiles(files: UnsharedFile[], attach: (courseId: string, noteIds: string[]) => Promise<unknown>) {
  const byCourse = new Map<string, UnsharedFile[]>()
  for (const file of files) byCourse.set(file.courseId, [...(byCourse.get(file.courseId) ?? []), file])
  const still: UnsharedFile[] = []
  for (const [courseId, group] of byCourse) {
    try { await attach(courseId, group.map((file) => file.id)) } catch { still.push(...group) }
  }
  return still
}
