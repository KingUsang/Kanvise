'use client'

import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Folder as FolderIcon, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Menu, type MenuItem } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { Sheet } from '@/components/ui/sheet'
import { Badge } from '@/components/ui/badge'
import { fieldControlClassName } from '@/components/ui/field'
import { ActiveFilterChips, FilterSheet } from '@/components/ui/filter-sheet'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import {
  formatBytes, type DeletedFile, type Library, type LibraryFile, type LibraryFilters, type LibraryFolder,
} from '@/lib/resources-api'
import { CourseChips, formatUploaded, KIND_LABELS, KindIcon, StorageBanner, type CourseOptionLite } from './resource-parts'

export type LibraryState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; library: Library; refreshFailed?: boolean }

export type FileAction = 'open' | 'download' | 'attach' | 'move' | 'rename' | 'delete'
export type FolderAction = 'rename' | 'delete'

export type DeletedState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; files: DeletedFile[] }

const TYPE_LABELS = { '': 'All types', pdfs: 'PDFs', documents: 'Documents', images: 'Images' } as const
const VISIBILITY_LABELS = { '': 'Everyone', team: 'Shared with the team', not_shared: 'Not shared' } as const

/** Skeleton shaped like the page, shown from the first paint (SH-09, R-08). */
export function LibrarySkeleton() {
  return (
    <SkeletonGroup label="Loading resources" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="h-5 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1].map((n) => <Skeleton key={n} className="h-16 rounded-dashboard-panel" />)}</div>
      <Skeleton className="h-11 w-full" />
      <div className="space-y-2">{[0, 1, 2].map((n) => <Skeleton key={n} className="h-14 w-full rounded-dashboard-panel" />)}</div>
    </SkeletonGroup>
  )
}

function fileMenu(file: LibraryFile, onAction: (action: FileAction, file: LibraryFile) => void): MenuItem[] {
  return [
    { label: 'Open', onSelect: () => onAction('open', file) },
    { label: 'Attach to a course', onSelect: () => onAction('attach', file) },
    ...(file.can_change ? [{ label: 'Move to folder', onSelect: () => onAction('move', file) }, { label: 'Rename', onSelect: () => onAction('rename', file) }] : []),
    { label: 'Download', onSelect: () => onAction('download', file) },
    ...(file.can_change ? [{ type: 'separator' as const }, { label: 'Delete', tone: 'danger' as const, onSelect: () => onAction('delete', file) }] : []),
  ]
}

function FileMenu({ file, onAction }: { file: LibraryFile; onAction: (action: FileAction, file: LibraryFile) => void }) {
  return (
    <Menu label={`Actions for ${file.title}`} trigger={<MoreHorizontal aria-hidden="true" className="size-5" />} items={fileMenu(file, onAction)} />
  )
}

function ownerLine(file: LibraryFile) {
  if (file.is_mine) return null
  return file.team_shared ? `Shared by ${file.owner_name || 'a tutor'}` : file.owner_name || null
}

function FileTable({ files, filters, onFilters, onAction }: {
  files: LibraryFile[]
  filters: LibraryFilters
  onFilters: (patch: Partial<LibraryFilters>) => void
  onAction: (action: FileAction, file: LibraryFile) => void
}) {
  const sortButton = (label: string, sort: LibraryFilters['sort']) => {
    const active = filters.sort === sort
    return (
      <button
        type="button"
        onClick={() => onFilters({ sort, dir: active && filters.dir === 'asc' ? 'desc' : 'asc', page: 1 })}
        className="-mx-2 inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 font-semibold hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"
      >
        {label}<span aria-hidden="true">{active ? (filters.dir === 'asc' ? '↑' : '↓') : ''}</span>
      </button>
    )
  }
  const sortState = (sort: LibraryFilters['sort']) => (filters.sort === sort ? (filters.dir === 'asc' ? 'ascending' : 'descending') : 'none')
  return (
    <div className="min-w-0">
      <div className="hidden overflow-hidden rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface md:block">
        <table className="w-full border-collapse text-left text-dashboard-small">
          <caption className="sr-only">Files</caption>
          <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-secondary font-semibold text-dashboard-muted">
            <tr>
              <th scope="col" aria-sort={sortState('name')} className="px-4 py-1">{sortButton('Name', 'name')}</th>
              <th scope="col" className="px-4 py-3">Folder</th>
              <th scope="col" className="px-4 py-3">Shared with</th>
              <th scope="col" aria-sort={sortState('size')} className="px-4 py-1">{sortButton('Size', 'size')}</th>
              <th scope="col" aria-sort={sortState('uploaded')} className="px-4 py-1">{sortButton('Uploaded', 'uploaded')}</th>
              <th scope="col" className="w-14 px-2 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {files.map((file) => (
              <tr key={file.id} className="border-b border-dashboard-outline last:border-b-0">
                <td className="px-4 py-3">
                  <span className="flex min-w-0 items-center gap-3">
                    <KindIcon kind={file.kind} fileType={file.file_type} />
                    <span className="min-w-0">
                      <button type="button" onClick={() => onAction('open', file)} className="-my-1 flex min-h-11 max-w-[28ch] items-center truncate text-left font-semibold text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"><span className="truncate">{file.title}</span></button>
                      <span className="-mt-2 block text-dashboard-secondary text-dashboard-muted">{KIND_LABELS[file.kind]}{ownerLine(file) ? ` · ${ownerLine(file)}` : ''}</span>
                    </span>
                  </span>
                </td>
                <td className="px-4 py-3 text-dashboard-muted">{file.folder?.name ?? '-'}</td>
                <td className="px-4 py-3"><CourseChips courses={file.courses} /></td>
                <td className="px-4 py-3 text-dashboard-muted">{formatBytes(file.size_bytes)}</td>
                <td className="px-4 py-3 text-dashboard-muted">{formatUploaded(file.created_at)}</td>
                <td className="px-2 py-1 text-right"><FileMenu file={file} onAction={onAction} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label="Files" className="space-y-2 md:hidden">
        {files.map((file) => (
          <li key={file.id} className="flex items-start gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-3">
            <KindIcon kind={file.kind} fileType={file.file_type} />
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => onAction('open', file)} className="block min-h-11 w-full text-left font-semibold text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"><span className="line-clamp-2 break-words">{file.title}</span></button>
              <p className="text-dashboard-small text-dashboard-muted">{KIND_LABELS[file.kind]} · {formatBytes(file.size_bytes)} · {formatUploaded(file.created_at)}</p>
              <p className="mt-1 text-dashboard-small text-dashboard-muted"><CourseChips courses={file.courses} /></p>
              {file.folder || ownerLine(file) ? <p className="text-dashboard-small text-dashboard-muted">{[file.folder?.name, ownerLine(file)].filter(Boolean).join(' · ')}</p> : null}
            </div>
            <FileMenu file={file} onAction={onAction} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function FolderCard({ folder, onOpen, onAction }: { folder: LibraryFolder; onOpen: () => void; onAction: (action: FolderAction, folder: LibraryFolder) => void }) {
  return (
    <li className="flex items-center rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface">
      <button type="button" onClick={onOpen} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-dashboard-panel px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus">
        <FolderIcon aria-hidden="true" className="size-5 shrink-0 text-dashboard-entity-resource" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-dashboard-foreground">{folder.name}</span>
          <span className="block text-dashboard-secondary text-dashboard-muted">{folder.file_count === 1 ? '1 file' : `${folder.file_count} files`}{folder.team_shared ? ' · Shared with the team' : ''}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
      </button>
      {folder.can_change ? (
        <Menu
          label={`Actions for folder ${folder.name}`}
          trigger={<MoreHorizontal aria-hidden="true" className="size-5" />}
          items={[{ label: 'Rename', onSelect: () => onAction('rename', folder) }, { type: 'separator' }, { label: 'Delete', tone: 'danger', onSelect: () => onAction('delete', folder) }]}
        />
      ) : null}
    </li>
  )
}

export type LibraryViewProps = {
  state: LibraryState
  filters: LibraryFilters
  /** Courses the person can share to (the Shared with filter). */
  courses: CourseOptionLite[]
  agency: boolean
  onFilters: (patch: Partial<LibraryFilters>) => void
  onUpload: () => void
  onNewFolder: () => void
  onFileAction: (action: FileAction, file: LibraryFile) => void
  onFolderAction: (action: FolderAction, folder: LibraryFolder) => void
  onRetry: () => void
  deleted: { open: boolean; state: DeletedState; onOpen: () => void; onClose: () => void; onRestore: (file: DeletedFile) => void; onRetry: () => void }
}

/** Library (RS-01): folders, files, search, filters, and every state. */
export function LibraryView({ state, filters, courses, agency, onFilters, onUpload, onNewFolder, onFileAction, onFolderAction, onRetry, deleted }: LibraryViewProps) {
  const [draft, setDraft] = useState({ type: filters.type, visibility: filters.visibility, course: filters.course, from: filters.from, to: filters.to })
  const library = state.kind === 'ready' ? state.library : null
  const inFolder = library?.folder ?? null
  const courseName = courses.find((course) => course.id === filters.course)?.name
  const activeFilters = [
    ...(filters.type ? [{ key: 'type', label: `Type: ${TYPE_LABELS[filters.type]}` }] : []),
    ...(filters.visibility && agency ? [{ key: 'visibility', label: `Visibility: ${VISIBILITY_LABELS[filters.visibility]}` }] : []),
    ...(filters.course ? [{ key: 'course', label: `Shared with: ${courseName ?? 'Selected course'}` }] : []),
    ...(filters.from ? [{ key: 'from', label: `Uploaded from ${filters.from}` }] : []),
    ...(filters.to ? [{ key: 'to', label: `Uploaded to ${filters.to}` }] : []),
  ]
  const filtering = Boolean(filters.q || activeFilters.length)
  const full = Boolean(library?.usage.full)

  const header = (
    <PageHeader
      title="Resources"
      description="Your file library. Upload worksheets and images, put them in folders, and attach them to courses."
      secondaryActions={[{ label: 'New folder', onSelect: onNewFolder, icon: <Plus aria-hidden="true" className="size-4" /> }]}
      primaryAction={<OnlineOnlyButton variant="primary" offlineReason="You're offline. You can upload files when you're back online." disabledReason={full ? "Your account's storage is full." : undefined} onClick={onUpload}>Upload files</OnlineOnlyButton>}
      phonePrimary="full-width"
    />
  )

  if (state.kind === 'loading') return <LibrarySkeleton />
  if (state.kind === 'error') return <div className="space-y-6">{header}<ErrorState message="We couldn't load your files." onRetry={onRetry} /></div>
  const { library: ready } = state
  const showFolders = !inFolder && ready.folders.length > 0
  const clearAll = () => { setDraft({ type: '', visibility: '', course: '', from: '', to: '' }); onFilters({ q: '', type: '', visibility: '', course: '', from: '', to: '', page: 1 }) }

  let list: ReactNode
  if (ready.files.length === 0) {
    if (filtering) {
      list = <EmptyState entity="resource" title="No files match." body="Try a different search, or clear the filters." action={<Button variant="secondary" onClick={clearAll}>Clear filters</Button>} />
    } else if (inFolder) {
      list = <EmptyState entity="resource" title="This folder is empty." body="Upload files into it, or move files here from your library." action={<Button variant="primary" onClick={onUpload}>Upload files</Button>} />
    } else if (ready.folders.length > 0 && !filters.all) {
      list = <EmptyState entity="resource" title="No files outside folders." body="Everything is filed in a folder. Show the files inside them here, or open a folder." action={<Button variant="secondary" onClick={() => onFilters({ all: true, page: 1 })}>Show files in folders</Button>} />
    } else {
      list = <EmptyState entity="resource" title="No files yet." body="Upload worksheets, past papers and images to build your library. Files here can be attached to courses and used in lessons." action={<Button variant="primary" onClick={onUpload}>Upload files</Button>} />
    }
  } else {
    list = <FileTable files={ready.files} filters={filters} onFilters={onFilters} onAction={onFileAction} />
  }

  return (
    <div className="space-y-5">
      {header}
      <StorageBanner usage={ready.usage} />
      {state.refreshFailed ? <StaleDataNotice onRetry={onRetry} /> : null}

      {inFolder ? (
        <nav aria-label="Breadcrumb" className="flex min-h-11 flex-wrap items-center gap-2 text-dashboard-small">
          <button type="button" onClick={() => onFilters({ folder: '', page: 1 })} className="inline-flex min-h-11 items-center gap-1 font-semibold text-dashboard-primary hover:underline">
            <ChevronLeft aria-hidden="true" className="size-4" />Resources
          </button>
          <span aria-hidden="true" className="text-dashboard-muted">/</span>
          <h2 className="font-semibold text-dashboard-foreground" aria-current="page">{inFolder.name}</h2>
          {inFolder.team_shared ? <Badge tone="info">Shared with the team</Badge> : null}
        </nav>
      ) : null}

      {showFolders ? (
        <section aria-labelledby="library-folders" className="space-y-2">
          <h2 id="library-folders" className="text-xs font-semibold uppercase tracking-[0.12em] text-dashboard-muted">Folders</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {ready.folders.map((folder) => <FolderCard key={folder.id} folder={folder} onOpen={() => onFilters({ folder: folder.id, page: 1 })} onAction={onFolderAction} />)}
            <li>
              <button type="button" onClick={onNewFolder} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-dashboard-panel border-2 border-dashed border-dashboard-outline px-3 py-2 font-semibold text-dashboard-primary hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
                <Plus aria-hidden="true" className="size-4" />New folder
              </button>
            </li>
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="library-files" className="space-y-3">
        <h2 id="library-files" className="text-xs font-semibold uppercase tracking-[0.12em] text-dashboard-muted">Files</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-56">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
            <input type="search" aria-label="Search files" placeholder="Search files…" defaultValue={filters.q} onChange={(event) => onFilters({ q: event.target.value, page: 1 })} className={`${fieldControlClassName} pl-9`} />
          </div>
          {!inFolder ? (
            <label className="flex min-h-11 items-center gap-2 text-dashboard-small font-semibold text-dashboard-foreground">
              <input type="checkbox" className="size-5" checked={filters.all} onChange={(event) => onFilters({ all: event.target.checked, page: 1 })} />
              Show files in folders
            </label>
          ) : null}
          <FilterSheet activeCount={activeFilters.length} onApply={() => onFilters({ ...draft, page: 1 })}>
            <div className="space-y-4">
              <label className="block text-sm font-semibold text-dashboard-foreground">Type
                <select className={`${fieldControlClassName} mt-1.5`} value={draft.type} onChange={(event) => setDraft((c) => ({ ...c, type: event.target.value as LibraryFilters['type'] }))}>
                  <option value="">All types</option><option value="pdfs">PDFs</option><option value="documents">Documents (Word and PowerPoint)</option><option value="images">Images</option>
                </select>
              </label>
              {agency ? (
                <label className="block text-sm font-semibold text-dashboard-foreground">Visibility
                  <select className={`${fieldControlClassName} mt-1.5`} value={draft.visibility} onChange={(event) => setDraft((c) => ({ ...c, visibility: event.target.value as LibraryFilters['visibility'] }))}>
                    <option value="">Everyone</option><option value="team">Shared with the team</option><option value="not_shared">Not shared</option>
                  </select>
                </label>
              ) : null}
              {courses.length > 0 ? (
                <label className="block text-sm font-semibold text-dashboard-foreground">Shared with
                  <select className={`${fieldControlClassName} mt-1.5`} value={draft.course} onChange={(event) => setDraft((c) => ({ ...c, course: event.target.value }))}>
                    <option value="">Any course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
                  </select>
                </label>
              ) : null}
              <label className="block text-sm font-semibold text-dashboard-foreground">Uploaded from
                <input type="date" className={`${fieldControlClassName} mt-1.5`} value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft((c) => ({ ...c, from: event.target.value }))} />
              </label>
              <label className="block text-sm font-semibold text-dashboard-foreground">Uploaded to
                <input type="date" className={`${fieldControlClassName} mt-1.5`} value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft((c) => ({ ...c, to: event.target.value }))} />
              </label>
            </div>
          </FilterSheet>
        </div>
        <ActiveFilterChips
          filters={activeFilters}
          onRemove={(key) => { setDraft((c) => ({ ...c, [key]: '' })); onFilters({ [key]: '', page: 1 } as Partial<LibraryFilters>) }}
          onClearAll={clearAll}
        />
        {list}
        {filters.page > 1 || ready.hasMore ? (
          <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
            <Button variant="secondary" disabled={filters.page <= 1} onClick={() => onFilters({ page: filters.page - 1 })}>Previous</Button>
            <span className="text-dashboard-small text-dashboard-muted">Page {filters.page}</span>
            <Button variant="secondary" disabled={!ready.hasMore} onClick={() => onFilters({ page: filters.page + 1 })}>Next</Button>
          </nav>
        ) : null}
      </section>

      <p>
        <button type="button" onClick={deleted.onOpen} className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-small font-semibold text-dashboard-primary hover:underline">
          <Trash2 aria-hidden="true" className="size-4" />Recently deleted
        </button>
      </p>
      <DeletedSheet {...deleted} />
    </div>
  )
}

/** RS-06: files deleted in the last 30 days, with Restore. A sheet with a Close button and the Back gesture. */
function DeletedSheet({ open, state, onClose, onRestore, onRetry }: LibraryViewProps['deleted']) {
  return (
    <Sheet open={open} onClose={onClose} side="right" title="Recently deleted" description="Deleted files stay here for 30 days. They still count towards your storage until then.">
      {state.kind === 'loading' ? <p role="status" className="p-4 text-dashboard-muted">Loading…</p> : null}
      {state.kind === 'error' ? <div className="p-4"><ErrorState size="card" message="We couldn't load the deleted files." onRetry={onRetry} /></div> : null}
      {state.kind === 'ready' ? (
        state.files.length === 0 ? <p className="p-4 text-dashboard-muted">Nothing deleted in the last 30 days.</p> : (
          <ul className="divide-y divide-dashboard-outline">
            {state.files.map((file) => (
              <li key={file.id} className="flex items-center gap-3 px-4 py-3">
                <KindIcon kind={file.kind} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-dashboard-foreground">{file.title}</p>
                  <p className="text-dashboard-small text-dashboard-muted">{file.days_left === 1 ? '1 day left' : `${file.days_left} days left`} · {formatBytes(file.size_bytes)}</p>
                </div>
                <OnlineOnlyButton variant="secondary" offlineReason="You're offline. You can restore files when you're back online." onClick={() => onRestore(file)}>Restore</OnlineOnlyButton>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </Sheet>
  )
}

