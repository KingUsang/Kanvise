'use client'

import { File as FileIcon, FileImage, FileText, Presentation } from 'lucide-react'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { Alert } from '@/components/ui/alert'
import { formatBytes, type CourseChip, type FileKind, type LibraryUsage } from '@/lib/resources-api'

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
