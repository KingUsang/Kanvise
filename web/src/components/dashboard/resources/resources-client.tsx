'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { ApiRequestError } from '@/lib/api-request'
import { useDashboardSession } from '@/lib/dashboard-session'
import { useOnline } from '@/lib/offline/use-online'
import { openResource } from '@/lib/open-resource'
import {
  changeFile, changeFolder, createFolder, deleteFile, deleteFolder, fetchDeletedFiles, fetchLibrary,
  attachToCourse, libraryQueryKeys, restoreFile, setFileCourses, uploadToLibrary, type DeletedFile, type LibraryFile, type LibraryFilters, type UnsharedFile, type LibraryFolder,
} from '@/lib/resources-api'
import { fetchCourseChoices } from '@/lib/team-api'
import { toast } from '@/lib/toast'
import { parsePageParam, withSearchParams } from '@/lib/use-url-state'
import { AttachToCourseDialog, DeleteFileDialog, DeleteFolderDialog, FolderDialog, MoveDialog, RenameFileDialog, UploadDialog } from './resource-dialogs'
import { shareUnsharedFiles, UnsharedFilesNotice } from './resource-parts'
import { LibrarySkeleton, LibraryView, type FileAction, type FolderAction } from './library-view'

const TYPES = ['pdfs', 'documents', 'images'] as const
const VISIBILITIES = ['team', 'not_shared'] as const
const SORTS = ['uploaded', 'name', 'size'] as const

function readFilters(params: URLSearchParams): LibraryFilters {
  const type = params.get('type')
  const visibility = params.get('visibility')
  const sort = params.get('sort')
  return {
    q: params.get('q') ?? '',
    folder: params.get('folder') ?? '',
    all: params.get('all') === '1',
    type: (TYPES as readonly string[]).includes(type ?? '') ? (type as LibraryFilters['type']) : '',
    visibility: (VISIBILITIES as readonly string[]).includes(visibility ?? '') ? (visibility as LibraryFilters['visibility']) : '',
    course: params.get('course') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    sort: (SORTS as readonly string[]).includes(sort ?? '') ? (sort as LibraryFilters['sort']) : 'uploaded',
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
    page: parsePageParam(params.get('page')),
  }
}

type Dialog =
  | { kind: 'upload'; files?: File[] }
  | { kind: 'newFolder' }
  | { kind: 'renameFolder'; folder: LibraryFolder }
  | { kind: 'deleteFolder'; folder: LibraryFolder; confirmed?: { files: number; courses: number } }
  | { kind: 'rename'; file: LibraryFile }
  | { kind: 'move'; file: LibraryFile }
  | { kind: 'attach'; file: LibraryFile }
  | { kind: 'delete'; file: LibraryFile }
  | null

/** The Resources page at /dashboard/resources (RS-01). Search, filters, folder and page stay in the URL (16 R-04). */
export function ResourcesClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const online = useOnline()
  const search = searchParams.toString()
  const filters = useMemo(() => readFilters(new URLSearchParams(search)), [search])
  const agency = session.data?.capabilities.organisationType === 'centre'

  const update = useCallback((patch: Partial<LibraryFilters>) => {
    const next = withSearchParams(search, {
      ...patch,
      all: patch.all === undefined ? undefined : patch.all ? '1' : '',
    }, { sort: 'uploaded', dir: 'desc', page: '1' })
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }, [pathname, router, search])

  const typed = useRef(filters.q)
  const [pendingQuery, setPendingQuery] = useState<string | null>(null)
  useEffect(() => {
    if (pendingQuery === null || pendingQuery === typed.current) return
    const timer = setTimeout(() => { typed.current = pendingQuery; update({ q: pendingQuery, page: 1 }) }, 300)
    return () => clearTimeout(timer)
  }, [pendingQuery, update])

  const library = useQuery({
    queryKey: libraryQueryKeys.library(accountId, filters),
    queryFn: () => fetchLibrary(filters),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })
  const courses = useQuery({ queryKey: ['team-roster', accountId, 'courses'], queryFn: fetchCourseChoices, enabled: session.isSuccess })
  const [deletedOpen, setDeletedOpen] = useState(false)
  const deleted = useQuery({ queryKey: libraryQueryKeys.deleted(accountId), queryFn: fetchDeletedFiles, enabled: deletedOpen })

  const [dialog, setDialog] = useState<Dialog>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: libraryQueryKeys.all(accountId) })
    void queryClient.invalidateQueries({ queryKey: ['courses', accountId ?? null] })
  }
  const [unshared, setUnshared] = useState<UnsharedFile[]>([])
  const [sharing, setSharing] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function shareAgain() {
    setSharing('busy')
    const still = await shareUnsharedFiles(unshared, (courseId, noteIds) => attachToCourse(courseId, { note_ids: noteIds }))
    setUnshared(still)
    setSharing(still.length ? 'failed' : 'idle')
    if (still.length < unshared.length) { toast.success('Course files updated.'); refresh() }
  }
  const close = () => { setDialog(null); setFailure(null); setPending(false) }

  const data = library.data
  const allFolders = data?.folders ?? []
  const folderChoices = allFolders.filter((folder) => folder.can_change).map((folder) => ({ id: folder.id, name: folder.name }))
  const courseOptions = (courses.data ?? []).map((course) => ({ id: course.id, name: course.name, colour: course.colour }))

  function onFileAction(action: FileAction, file: LibraryFile) {
    if (action === 'open' || action === 'download') {
      if (!online) { toast.info("You're offline. You can open files when you're back online."); return }
      void openResource(file.id, action === 'download')
    } else setDialog({ kind: action, file })
  }

  async function onFolderAction(action: FolderAction, folder: LibraryFolder) {
    if (action === 'rename') { setDialog({ kind: 'renameFolder', folder }); return }
    setFailure(null)
    try {
      // An empty folder that no course uses goes straight away; otherwise the dialog shows what it holds.
      await deleteFolder(folder.id, false)
      toast.success('Folder deleted.')
      if (filters.folder === folder.id) update({ folder: '', page: 1 })
      refresh()
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'FOLDER_IN_USE') {
        const details = (error.details ?? {}) as { files?: number; courses?: number }
        setDialog({ kind: 'deleteFolder', folder, confirmed: { files: details.files ?? folder.file_count, courses: details.courses ?? 0 } })
      } else toast.info(error instanceof Error ? error.message : "We couldn't delete the folder. Try again.")
    }
  }

  async function confirmDeleteFile(file: LibraryFile) {
    setPending(true)
    setFailure(null)
    try {
      await deleteFile(file.id, true)
      toast.success('File deleted.')
      close()
      refresh()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't delete the file. Try again.")
      setPending(false)
    }
  }

  async function confirmDeleteFolder(folder: LibraryFolder) {
    setPending(true)
    setFailure(null)
    try {
      await deleteFolder(folder.id, true)
      toast.success('Folder deleted.')
      close()
      if (filters.folder === folder.id) update({ folder: '', page: 1 })
      refresh()
    } catch (error) {
      setFailure(error instanceof ApiRequestError ? error.message : "We couldn't delete the folder. Try again.")
      setPending(false)
    }
  }

  async function restore(file: DeletedFile) {
    try {
      await restoreFile(file.id)
      toast.success('File restored.')
      refresh()
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't restore the file. Try again.")
    }
  }

  if (session.isPending) return <LibrarySkeleton />

  const state = library.isError && !data
    ? { kind: 'error' as const }
    : data
      ? { kind: 'ready' as const, library: data, refreshFailed: library.isError }
      : { kind: 'loading' as const }

  const deletedState = deleted.isError && !deleted.data
    ? { kind: 'error' as const }
    : deleted.data ? { kind: 'ready' as const, files: deleted.data } : { kind: 'loading' as const }
  const canShareWithTeam = Boolean(data?.canShareWithTeam)
  const target = dialog && 'file' in dialog ? dialog.file : null
  const folderTarget = dialog && 'folder' in dialog ? dialog.folder : null

  return (
    <>
      <UnsharedFilesNotice files={unshared} busy={sharing === 'busy'} failed={sharing === 'failed'} onShare={() => void shareAgain()} onDismiss={() => { setUnshared([]); setSharing('idle') }} />
      <LibraryView
        state={state}
        filters={filters}
        courses={courseOptions}
        agency={Boolean(agency)}
        onFilters={(patch) => {
          if ('q' in patch && Object.keys(patch).every((key) => key === 'q' || key === 'page')) setPendingQuery(patch.q ?? '')
          else update(patch)
        }}
        onUpload={() => setDialog({ kind: 'upload' })}
        onNewFolder={() => setDialog({ kind: 'newFolder' })}
        onFileAction={onFileAction}
        onFolderAction={(action, folder) => void onFolderAction(action, folder)}
        onRetry={() => void library.refetch()}
        deleted={{
          open: deletedOpen,
          state: deletedState,
          onOpen: () => setDeletedOpen(true),
          onClose: () => setDeletedOpen(false),
          onRestore: (file) => void restore(file),
          onRetry: () => void deleted.refetch(),
        }}
      />

      <UploadDialog
        open={dialog?.kind === 'upload'}
        onClose={close}
        folders={folderChoices}
        defaultFolderId={data?.folder?.id ?? null}
        canShareWithTeam={canShareWithTeam}
        courses={courseOptions}
        usage={data?.usage}
        onUpload={uploadToLibrary}
        onUploaded={(_count, notShared) => { refresh(); if (notShared.length) { setUnshared((current) => [...current, ...notShared]); setSharing('idle') } }}
      />
      <FolderDialog
        open={dialog?.kind === 'newFolder'}
        canShareWithTeam={canShareWithTeam}
        onClose={close}
        onSave={async (input) => {
          await createFolder(canShareWithTeam ? input : { name: input.name })
          toast.success('Folder created.')
          close()
          refresh()
        }}
      />
      <FolderDialog
        open={dialog?.kind === 'renameFolder'}
        mode="rename"
        initialName={folderTarget?.name ?? ''}
        initialTeamShared={folderTarget?.team_shared ?? false}
        canShareWithTeam={canShareWithTeam}
        onClose={close}
        onSave={async (input) => {
          if (!folderTarget) return
          await changeFolder(folderTarget.id, canShareWithTeam ? input : { name: input.name })
          toast.success('Folder renamed.')
          close()
          refresh()
        }}
      />
      <RenameFileDialog
        open={dialog?.kind === 'rename'}
        title={target?.title ?? ''}
        onClose={close}
        onSave={async (title) => {
          if (!target) return
          await changeFile(target.id, { title })
          toast.success('File renamed.')
          close()
          refresh()
        }}
      />
      <MoveDialog
        open={dialog?.kind === 'move'}
        title={target?.title ?? ''}
        currentFolderId={target?.folder?.id ?? null}
        folders={folderChoices}
        onClose={close}
        onSave={async (folderId) => {
          if (!target) return
          await changeFile(target.id, { folder_id: folderId })
          toast.success('File moved.')
          close()
          refresh()
        }}
      />
      <AttachToCourseDialog
        open={dialog?.kind === 'attach'}
        title={target?.title ?? ''}
        courses={courseOptions}
        state={courses.isError && !courses.data ? 'error' : courses.data ? 'ready' : 'loading'}
        attachedIds={target?.courses.map((course) => course.id) ?? []}
        onRetry={() => void courses.refetch()}
        onClose={close}
        onSave={async (ids) => {
          if (!target) return
          await setFileCourses(target.id, ids)
          toast.success('Course files updated.')
          close()
          refresh()
        }}
      />
      <DeleteFileDialog
        open={dialog?.kind === 'delete'}
        title={target?.title ?? ''}
        courseCount={target?.courses.length ?? 0}
        pending={pending}
        error={failure}
        onCancel={close}
        onConfirm={() => target && void confirmDeleteFile(target)}
      />
      <DeleteFolderDialog
        open={dialog?.kind === 'deleteFolder'}
        name={folderTarget?.name ?? ''}
        files={dialog?.kind === 'deleteFolder' ? dialog.confirmed?.files ?? 0 : 0}
        courses={dialog?.kind === 'deleteFolder' ? dialog.confirmed?.courses ?? 0 : 0}
        pending={pending}
        error={failure}
        onCancel={close}
        onConfirm={() => folderTarget && void confirmDeleteFolder(folderTarget)}
      />
    </>
  )
}

