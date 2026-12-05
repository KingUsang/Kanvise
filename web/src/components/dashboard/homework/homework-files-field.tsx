'use client'

import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileText, FolderOpen, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PickFromLibraryDialog } from '@/components/dashboard/resources/course-resources'
import { useActiveAccountId } from '@/lib/account-preference'
import {
  ACCEPT_ATTRIBUTE, emptyLibraryFilters, fetchLibrary, fileProblem, formatBytes, libraryQueryKeys, UPLOAD_FAILED, uploadToLibrary,
} from '@/lib/resources-api'

/** A library file on the homework (10 HW-01). Uploads go to the tutor's library first. */
export type HomeworkFile = { id: string; title: string; size_bytes: number }

export const MAX_HOMEWORK_FILES = 10

type Uploading = { key: string; name: string; progress: number | null }

/**
 * Files for students (10 HW-01): Upload files · Choose from resources. Uploaded
 * files are saved in the tutor's library (owner decision 2026-12-04), so the
 * homework only ever holds library files, up to 10.
 */
export function HomeworkFilesField({ files, onChange, disabled = false, onBusyChange }: {
  files: HomeworkFile[]
  onChange: (files: HomeworkFile[]) => void
  disabled?: boolean
  onBusyChange?: (busy: boolean) => void
}) {
  const accountId = useActiveAccountId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<Uploading[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const library = useQuery({
    queryKey: libraryQueryKeys.picker(accountId),
    queryFn: () => fetchLibrary({ ...emptyLibraryFilters, all: true }),
    enabled: picking,
  })
  const room = MAX_HOMEWORK_FILES - files.length - uploading.length

  async function upload(list: FileList | null) {
    if (!list?.length) return
    setProblem(null)
    const chosen = Array.from(list)
    if (chosen.length > room) {
      setProblem(`Up to ${MAX_HOMEWORK_FILES} files per homework.`)
      return
    }
    const bad = chosen.map(fileProblem).find(Boolean)
    if (bad) { setProblem(bad); return }
    const rows = chosen.map((file, index) => ({ key: `${Date.now()}-${index}-${file.name}`, name: file.name, progress: 0 as number | null }))
    setUploading((current) => [...current, ...rows])
    onBusyChange?.(true)
    let added: HomeworkFile[] = []
    for (const [index, file] of chosen.entries()) {
      const key = rows[index].key
      try {
        const saved = await uploadToLibrary({ file, title: '', folderId: null, teamShared: false, courseIds: [] }, (progress) => {
          setUploading((current) => current.map((row) => (row.key === key ? { ...row, progress } : row)))
        })
        added = [...added, { id: saved.id, title: file.name.replace(/\.[^.]+$/, ''), size_bytes: file.size }]
      } catch (failure) {
        setProblem(failure instanceof Error && failure.message ? failure.message : UPLOAD_FAILED)
      } finally {
        setUploading((current) => current.filter((row) => row.key !== key))
      }
    }
    onBusyChange?.(false)
    if (added.length) onChange([...files, ...added])
    if (inputRef.current) inputRef.current.value = ''
  }

  const libraryFiles = library.data?.files ?? []

  return (
    <div className="space-y-2">
      <div>
        <span className="block text-dashboard-small font-medium text-dashboard-foreground">
          Files for students <span className="font-normal text-dashboard-muted">(optional)</span>
        </span>
        <p className="text-dashboard-secondary text-dashboard-muted">Worksheets, examples, anything students download from the homework.</p>
      </div>

      {files.length || uploading.length ? (
        <ul className="divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline" aria-label="Files for students">
          {files.map((file) => (
            <li key={file.id} className="flex min-h-11 items-center gap-3 px-3 py-2">
              <FileText aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
              <span className="min-w-0 flex-1 truncate text-dashboard-small text-dashboard-foreground">{file.title}</span>
              <span className="shrink-0 text-dashboard-secondary text-dashboard-muted">{formatBytes(file.size_bytes)}</span>
              <button
                type="button"
                aria-label={`Remove ${file.title}`}
                disabled={disabled}
                onClick={() => onChange(files.filter((item) => item.id !== file.id))}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
          {uploading.map((row) => (
            <li key={row.key} className="flex min-h-11 items-center gap-3 px-3 py-2" role="status" aria-label={`Uploading ${row.name}`}>
              <Upload aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
              <span className="min-w-0 flex-1 truncate text-dashboard-small text-dashboard-muted">{row.name}</span>
              <span className="shrink-0 text-dashboard-secondary text-dashboard-muted tabular-nums">{row.progress === null ? 'Uploading…' : `${row.progress}%`}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTRIBUTE} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void upload(event.target.files)} />
        <Button type="button" variant="outline" disabled={disabled || room <= 0} onClick={() => inputRef.current?.click()}>
          <Upload aria-hidden="true" className="size-4" />Upload files
        </Button>
        <Button type="button" variant="outline" disabled={disabled || room <= 0} onClick={() => setPicking(true)}>
          <FolderOpen aria-hidden="true" className="size-4" />Choose from resources
        </Button>
      </div>
      {room <= 0 ? <p className="text-dashboard-secondary text-dashboard-muted">That's the most for one homework ({MAX_HOMEWORK_FILES} files).</p> : null}
      {problem ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{problem}</p> : null}

      <PickFromLibraryDialog
        open={picking}
        mode="files"
        courseName=""
        title="Choose from resources"
        subtitle="Files from your library. Students on this homework can open and download them."
        actionLabel="Add"
        maxPicks={Math.max(0, room)}
        attachedFileIds={files.map((file) => file.id)}
        attachedFolderIds={[]}
        state={library.isError ? { kind: 'error' } : library.data ? { kind: 'ready', files: libraryFiles, folders: [] } : { kind: 'loading' }}
        onRetry={() => void library.refetch()}
        onClose={() => setPicking(false)}
        onAttach={async (ids) => {
          const byId = new Map(libraryFiles.map((file) => [file.id, file]))
          onChange([...files, ...ids.flatMap((id) => {
            const file = byId.get(id)
            return file ? [{ id: file.id, title: file.title, size_bytes: file.size_bytes }] : []
          })])
          setPicking(false)
        }}
      />
    </div>
  )
}
