'use client'

import { useState } from 'react'
import { ChevronDown, Folder as FolderIcon, Plus } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { Menu } from '@/components/ui/menu'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { fieldControlClassName } from '@/components/ui/field'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import { openResource } from '@/lib/open-resource'
import {
  attachToCourse, fetchCourseResources, fetchLibrary, formatBytes, libraryQueryKeys, removeFromCourse, uploadToLibrary, emptyLibraryFilters,
  type CourseResourceFile, type CourseResourceItem, type CourseResources, type UnsharedFile,
} from '@/lib/resources-api'
import { toast } from '@/lib/toast'
import { STUDENTS_CAN_OPEN, UploadDialog } from './resource-dialogs'
import { formatUploaded, KIND_LABELS, KindIcon, shareUnsharedFiles, UnsharedFilesNotice } from './resource-parts'

export type CourseResourcesState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; data: CourseResources; refreshFailed?: boolean }

/** The line under the tab (04 CRS-05). */
export const TAB_LINE = 'Students on this course can open these.'

export function CourseResourcesSkeleton() {
  return (
    <SkeletonGroup label="Loading resources" className="space-y-3">
      <Skeleton className="h-6 w-56 max-w-full" />
      {[0, 1, 2].map((n) => <Skeleton key={n} className="h-16 w-full rounded-dashboard-panel" />)}
    </SkeletonGroup>
  )
}

function FileRow({ file, via, onOpen, onRemove }: { file: CourseResourceFile; via?: string; onOpen: (file: CourseResourceFile) => void; onRemove?: () => void }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <KindIcon kind={file.kind} fileType={file.file_type} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onOpen(file)} className="block min-h-11 max-w-full truncate text-left font-medium text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">{file.title}</button>
        <p className="-mt-2 text-dashboard-secondary text-dashboard-muted">{KIND_LABELS[file.kind]} · {formatBytes(file.size_bytes)} · {formatUploaded(file.created_at)}{via ? ` · ${via}` : ''}</p>
      </div>
      {onRemove ? <Button variant="quiet" onClick={onRemove} aria-label={`Remove ${file.title} from course`}>Remove</Button> : null}
    </li>
  )
}

/** CRS-05 Resources tab, RS-04: what is attached, with Add resources for people who can edit. */
export function CourseResourcesView({ state, canEdit, onAddUpload, onAddLibrary, onAddFolder, onOpen, onRemove, onRetry, online = true }: {
  state: CourseResourcesState
  canEdit: boolean
  onAddUpload: () => void
  onAddLibrary: () => void
  onAddFolder: () => void
  onOpen: (file: CourseResourceFile) => void
  onRemove: (item: CourseResourceItem) => void
  onRetry: () => void
  online?: boolean
}) {
  if (state.kind === 'loading') return <CourseResourcesSkeleton />
  if (state.kind === 'error') return <ErrorState size="card" message="We couldn't load the resources." onRetry={onRetry} />
  const { data } = state
  const reason = online ? undefined : "You're offline. You can add resources when you're back online."
  const add = canEdit ? (
    <Menu
      label="Add resources"
      iconOnly={false}
      triggerVariant="primary"
      placement="bottom-end"
      trigger={<><Plus aria-hidden="true" className="size-4" />Add resources<ChevronDown aria-hidden="true" className="size-4" /></>}
      items={[
        { label: 'Upload files', onSelect: onAddUpload, disabled: !online, reason },
        { label: 'Attach from library', onSelect: onAddLibrary, disabled: !online, reason },
        { label: 'Attach a folder', onSelect: onAddFolder, disabled: !online, reason },
      ]}
    />
  ) : null

  return (
    <div className="space-y-4">
      {state.refreshFailed ? <StaleDataNotice onRetry={onRetry} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-dashboard-muted">{TAB_LINE}</p>
        {add}
      </div>
      {data.items.length === 0 ? (
        <EmptyState
          entity="resource"
          title="No resources attached."
          body="Attach files and folders from your library, or upload new ones, to use them in this course's lessons and share them with its students."
          action={canEdit ? <OnlineOnlyButton variant="primary" offlineReason="You're offline. You can upload files when you're back online." onClick={onAddUpload}>Upload files</OnlineOnlyButton> : undefined}
        />
      ) : (
        <Card aria-label="Attached resources" className="p-0">
          <ul className="divide-y divide-dashboard-outline">
            {data.items.map((item, index) => item.kind === 'file' ? (
              <FileRow key={item.attachment_id ?? item.file.id} file={item.file} onOpen={onOpen} onRemove={canEdit ? () => onRemove(item) : undefined} />
            ) : (
              <li key={item.attachment_id ?? item.folder.id} className="px-3 py-2">
                <details open={index === 0 && data.items.length <= 3}>
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 focus-visible:outline-2 focus-visible:outline-dashboard-focus">
                    <FolderIcon aria-hidden="true" className="size-5 shrink-0 text-dashboard-entity-resource" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-dashboard-foreground">{item.folder.name}</span>
                      <span className="block text-dashboard-secondary text-dashboard-muted">Folder · {item.folder.files.length === 1 ? '1 file' : `${item.folder.files.length} files`}</span>
                    </span>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
                  </summary>
                  <ul className="mt-1 divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline">
                    {item.folder.files.length === 0 ? <li className="px-3 py-3 text-dashboard-muted">No files in this folder yet. Files you add to it show here.</li> : null}
                    {item.folder.files.map((file) => <FileRow key={file.id} file={file} onOpen={onOpen} />)}
                  </ul>
                  {canEdit ? <div className="mt-1"><Button variant="quiet" onClick={() => onRemove(item)} aria-label={`Remove folder ${item.folder.name} from course`}>Remove folder from course</Button></div> : null}
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

/** Attach from library (files) or Attach a folder (folders): tick, then Attach. */
export function PickFromLibraryDialog({ open, mode, courseName, attachedFileIds, attachedFolderIds, state, onRetry, onClose, onAttach, title, subtitle, actionLabel = 'Attach', maxPicks }: {
  open: boolean
  /** Wording for other places that pick library files (10 HW-01 homework files). */
  title?: string
  subtitle?: string
  actionLabel?: string
  /** How many more may be picked; further ticks are disabled. */
  maxPicks?: number
  mode: 'files' | 'folders'
  courseName: string
  attachedFileIds: string[]
  attachedFolderIds: string[]
  state: { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; files: Array<{ id: string; title: string; kind: CourseResourceFile['kind']; file_type: string; size_bytes: number }>; folders: Array<{ id: string; name: string; file_count: number }> }
  onRetry: () => void
  onClose: () => void
  onAttach: (ids: string[]) => Promise<void>
}) {
  const [picked, setPicked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!open) return null
  const files = mode === 'files'
  const attached = new Set(files ? attachedFileIds : attachedFolderIds)
  async function save() {
    setBusy(true)
    setError(null)
    try { await onAttach(picked); setPicked([]); setQuery('') } catch (failure) { setError(failure instanceof Error ? failure.message : "We couldn't attach that. Try again.") } finally { setBusy(false) }
  }
  const rows = state.kind === 'ready'
    ? (files
      ? state.files.filter((file) => file.title.toLowerCase().includes(query.trim().toLowerCase())).map((file) => ({ id: file.id, label: file.title, detail: `${KIND_LABELS[file.kind]} · ${formatBytes(file.size_bytes)}` }))
      : state.folders.filter((folder) => folder.name.toLowerCase().includes(query.trim().toLowerCase())).map((folder) => ({ id: folder.id, label: folder.name, detail: folder.file_count === 1 ? '1 file' : `${folder.file_count} files` })))
    : []
  return (
    <ModalDialog
      open
      onClose={() => { setPicked([]); setQuery(''); onClose() }}
      busy={busy}
      title={title ?? (files ? 'Attach from library' : 'Attach a folder')}
      subtitle={subtitle ?? `Add to ${courseName}. ${STUDENTS_CAN_OPEN}`}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <OnlineOnlyButton variant="primary" offlineReason="You're offline. You can attach files when you're back online." disabled={picked.length === 0} pending={busy} onClick={() => void save()}>
            {picked.length > 0 ? `${actionLabel} ${picked.length}` : actionLabel}
          </OnlineOnlyButton>
        </>
      )}
    >
      <div className="space-y-3">
        {!files || state.kind !== 'ready' || rows.length > 0 || query ? (
          <input type="search" aria-label={files ? 'Search files' : 'Search folders'} placeholder={files ? 'Search files…' : 'Search folders…'} value={query} onChange={(event) => setQuery(event.target.value)} className={fieldControlClassName} />
        ) : null}
        {state.kind === 'loading' ? <p role="status" className="text-dashboard-muted">Loading your library…</p> : null}
        {state.kind === 'error' ? <ErrorState size="card" message="We couldn't load your library." onRetry={onRetry} /> : null}
        {state.kind === 'ready' && rows.length === 0 ? (
          <p className="text-dashboard-muted">{query ? 'Nothing matches that search.' : files ? 'Your library has no files yet. Upload files first.' : 'You have no folders yet. Make one in Resources first.'}</p>
        ) : null}
        {rows.length > 0 ? (
          <ul className="max-h-[50dvh] divide-y divide-dashboard-outline overflow-y-auto rounded-dashboard-control border border-dashboard-outline" aria-label={files ? 'Files' : 'Folders'}>
            {rows.map((row) => (
              <li key={row.id}>
                <label className="flex min-h-11 items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    disabled={attached.has(row.id) || (maxPicks !== undefined && !picked.includes(row.id) && picked.length >= maxPicks)}
                    checked={attached.has(row.id) || picked.includes(row.id)}
                    onChange={(event) => setPicked((current) => (event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id)))}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-dashboard-foreground">{row.label}</span>
                    <span className="block text-dashboard-secondary text-dashboard-muted">{attached.has(row.id) ? 'Already attached' : row.detail}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
      </div>
    </ModalDialog>
  )
}

/** The container: fetches the course's resources, runs Add resources and Remove. */
export function CourseResourcesTab({ courseId, courseName, canEdit, active }: { courseId: string; courseName: string; canEdit: boolean; active: boolean }) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const online = useOnline()
  const [dialog, setDialog] = useState<'upload' | 'files' | 'folders' | null>(null)
  const resources = useQuery({ queryKey: libraryQueryKeys.course(accountId, courseId), queryFn: () => fetchCourseResources(courseId), enabled: active })
  const picker = useQuery({
    queryKey: libraryQueryKeys.picker(accountId),
    queryFn: () => fetchLibrary({ ...emptyLibraryFilters, all: true }),
    enabled: active && canEdit && dialog !== null,
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: libraryQueryKeys.all(accountId) })
    void queryClient.invalidateQueries({ queryKey: ['courses', accountId ?? null] })
  }

  const [unshared, setUnshared] = useState<UnsharedFile[]>([])
  const [sharing, setSharing] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function shareAgain() {
    setSharing('busy')
    const still = await shareUnsharedFiles(unshared, (id, noteIds) => attachToCourse(id, { note_ids: noteIds }))
    setUnshared(still)
    setSharing(still.length ? 'failed' : 'idle')
    if (still.length < unshared.length) { toast.success('Added to the course.'); refresh() }
  }

  const data = resources.data
  const state: CourseResourcesState = resources.isError && !data ? { kind: 'error' } : data ? { kind: 'ready', data, refreshFailed: resources.isError } : { kind: 'loading' }
  const attachedFiles = (data?.items ?? []).flatMap((item) => (item.kind === 'file' ? [item.file.id] : []))
  const attachedFolders = (data?.items ?? []).flatMap((item) => (item.kind === 'folder' ? [item.folder.id] : []))
  const pickerState = picker.isError && !picker.data
    ? { kind: 'error' as const }
    : picker.data
      ? { kind: 'ready' as const, files: picker.data.files, folders: picker.data.folders }
      : { kind: 'loading' as const }

  async function remove(item: CourseResourceItem) {
    if (!item.attachment_id) return
    try {
      await removeFromCourse(courseId, item.attachment_id)
      toast.success('Removed from course.')
      refresh()
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't remove that. Try again.")
    }
  }

  return (
    <>
      <UnsharedFilesNotice files={unshared} busy={sharing === 'busy'} failed={sharing === 'failed'} onShare={() => void shareAgain()} onDismiss={() => { setUnshared([]); setSharing('idle') }} />
      <CourseResourcesView
        state={state}
        canEdit={canEdit}
        online={online}
        onAddUpload={() => setDialog('upload')}
        onAddLibrary={() => setDialog('files')}
        onAddFolder={() => setDialog('folders')}
        onOpen={(file) => void openResource(file.id)}
        onRemove={(item) => void remove(item)}
        onRetry={() => void resources.refetch()}
      />
      <UploadDialog
        open={dialog === 'upload'}
        onClose={() => setDialog(null)}
        folders={(picker.data?.folders ?? []).filter((folder) => folder.can_change).map((folder) => ({ id: folder.id, name: folder.name }))}
        canShareWithTeam={Boolean(picker.data?.canShareWithTeam)}
        lockedCourse={{ id: courseId, name: courseName }}
        usage={picker.data?.usage}
        onUpload={uploadToLibrary}
        onUploaded={(_count, notShared) => { refresh(); if (notShared.length) { setUnshared((current) => [...current, ...notShared]); setSharing('idle') } }}
      />
      <PickFromLibraryDialog
        open={dialog === 'files' || dialog === 'folders'}
        mode={dialog === 'folders' ? 'folders' : 'files'}
        courseName={courseName}
        attachedFileIds={attachedFiles}
        attachedFolderIds={attachedFolders}
        state={pickerState}
        onRetry={() => void picker.refetch()}
        onClose={() => setDialog(null)}
        onAttach={async (ids) => {
          await attachToCourse(courseId, dialog === 'folders' ? { folder_ids: ids } : { note_ids: ids })
          toast.success(ids.length === 1 ? 'Attached to course.' : `${ids.length} items attached.`)
          setDialog(null)
          refresh()
        }}
      />
    </>
  )
}
