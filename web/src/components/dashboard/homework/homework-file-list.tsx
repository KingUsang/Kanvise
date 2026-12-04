'use client'

import { Download, ExternalLink, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { HomeworkResourceFile } from '@/lib/homework-api'
import { openResource } from '@/lib/open-resource'
import { formatBytes } from '@/lib/resources-api'

/** The homework's files as students see them, with Open and Download (10 HW-03, HW-04). */
export function HomeworkFileList({ files }: { files: HomeworkResourceFile[] }) {
  if (!files.length) return null
  return (
    <ul className="divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline" aria-label="Files">
      {files.map((file) => (
        <li key={file.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <FileText aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-dashboard-small text-dashboard-foreground">{file.title}</span>
            <span className="block text-dashboard-secondary text-dashboard-muted">{file.file_type.toUpperCase()} · {formatBytes(file.size_bytes)}</span>
          </span>
          <span className="flex shrink-0 gap-2">
            <Button type="button" variant="outline" aria-label={`Open ${file.title}`} onClick={() => void openResource(file.id)}>
              <ExternalLink aria-hidden="true" className="size-4" />Open
            </Button>
            <Button type="button" variant="outline" aria-label={`Download ${file.title}`} onClick={() => void openResource(file.id, true)}>
              <Download aria-hidden="true" className="size-4" />Download
            </Button>
          </span>
        </li>
      ))}
    </ul>
  )
}
