'use client'

import type { ReactNode } from 'react'
import { CoursePageView, type CoursePageActions, type CoursePageState } from '@/components/dashboard/courses/course-page-view'
import { CourseResourcesView, PickFromLibraryDialog, type CourseResourcesState } from '@/components/dashboard/resources/course-resources'
import { LibraryView, type DeletedState, type LibraryState } from '@/components/dashboard/resources/library-view'
import { UnsharedFilesNotice } from '@/components/dashboard/resources/resource-parts'
import { AttachToCourseDialog, DeleteFileDialog, DeleteFolderDialog, FolderDialog, UploadDialog } from '@/components/dashboard/resources/resource-dialogs'
import {
  courseOptionsFixture, courseResourcesFixture, deletedFixture, filesFixture, foldersFixture, libraryFixture, usageFull, usageNearlyFull,
} from '@/components/dashboard/resources/resource-fixtures'
import type { CourseDetail } from '@/lib/courses-api'
import { emptyLibraryFilters, type LibraryFilters, type UnsharedFile } from '@/lib/resources-api'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const noop = () => undefined
const asyncNoop = async () => undefined

function Frame({ role, path, connection, children }: { role: Role; path: string; connection?: string; children: ReactNode }) {
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path, badge: '0', connection }}
      content={children}
    />
  )
}

const detail: CourseDetail = {
  id: courseOptionsFixture[0].id, name: 'Algebra 1', subject: 'Mathematics', level: null, colour: 'indigo', description: 'Weekly algebra sessions.',
  is_trial: false, is_sample: false, status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z',
  students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', has_email: true, state: 'enrolled' }], tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }],
  counts: { students: 1, tutors: 1 }, plan_outline: null, future_lessons: 0, has_taught_lessons: false,
  permissions: { can_edit: true, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: false, can_delete: false },
}
const pageActions: CoursePageActions = {
  onEdit: noop, onArchive: noop, onRestore: noop, onDelete: noop, onDeleteSample: noop, onAddTutors: noop, onAddStudents: noop,
  onRemoveStudent: noop, onRemoveTutor: noop, onRetry: noop,
}

/** A file that was saved but could not be shared with the course chosen in Upload files (RS-02). */
const unsharedFixture: UnsharedFile[] = [{ id: filesFixture[0].id, title: filesFixture[0].title, courseId: courseOptionsFixture[0].id, courseName: 'Algebra 1' }]

const folderChoices = foldersFixture.filter((folder) => folder.can_change).map((folder) => ({ id: folder.id, name: folder.name }))

function previewFile(name: string, size: number, type: string) {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

/** Every state ID the Resources spec defines for this step has a URL that renders (15). */
export function ResourcesPreview({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const agency = role !== 'independent'
  const canTeam = role === 'admin'

  if (state.startsWith('crs-05')) {
    let tab: CourseResourcesState = { kind: 'ready', data: courseResourcesFixture() }
    if (state === 'crs-05-empty' || state === 'crs-05-pick-empty') tab = { kind: 'ready', data: courseResourcesFixture({ items: [] }) }
    if (state === 'crs-05-loading') tab = { kind: 'loading' }
    if (state === 'crs-05-error') tab = { kind: 'error' }
    if (state === 'crs-05-stale') tab = { kind: 'ready', data: courseResourcesFixture(), refreshFailed: true }
    const readOnly = state === 'crs-05-read-only'
    const pageState: CoursePageState = { kind: 'ready', course: readOnly ? { ...detail, permissions: { ...detail.permissions, can_edit: false } } : detail }
    const pick = state === 'crs-05-pick-files' || state === 'crs-05-pick-folders' || state === 'crs-05-pick-empty'
    const emptyLibrary = state === 'crs-05-pick-empty'
    return (
      <Frame role={role} path={`/dashboard/courses/${detail.id}`} connection={connection}>
        <CoursePageView
          state={pageState}
          actions={pageActions}
          tab="resources"
          onTab={noop}
          viewerIsAdmin={role !== 'tutor'}
          independent={role === 'independent'}
          resources={(
            <>
              {state === 'crs-05-not-shared' ? <UnsharedFilesNotice files={unsharedFixture} onShare={noop} onDismiss={noop} /> : null}
            <CourseResourcesView
              state={tab}
              canEdit={!readOnly}
              online={connection !== 'offline'}
              onAddUpload={noop} onAddLibrary={noop} onAddFolder={noop} onOpen={noop} onRemove={noop} onRetry={noop}
            />
            </>
          )}
        />
        {state === 'crs-05-upload' ? (
          <UploadDialog open onClose={noop} folders={folderChoices} canShareWithTeam={canTeam} lockedCourse={{ id: detail.id, name: detail.name }} onUpload={async (_input, onProgress) => { onProgress(60); await new Promise(() => undefined) }} onUploaded={noop} />
        ) : null}
        {pick ? (
          <PickFromLibraryDialog
            open mode={state === 'crs-05-pick-folders' ? 'folders' : 'files'} courseName={detail.name}
            attachedFileIds={[filesFixture[0].id]} attachedFolderIds={[foldersFixture[1].id]}
            state={{ kind: 'ready', files: emptyLibrary ? [] : filesFixture, folders: emptyLibrary ? [] : foldersFixture }}
            onRetry={noop} onClose={noop} onAttach={asyncNoop}
          />
        ) : null}
      </Frame>
    )
  }

  let libraryState: LibraryState = { kind: 'ready', library: libraryFixture({ canShareWithTeam: canTeam }) }
  let filters: LibraryFilters = emptyLibraryFilters
  const extra = (patch: Partial<ReturnType<typeof libraryFixture>>) => ({ kind: 'ready' as const, library: libraryFixture({ canShareWithTeam: canTeam, ...patch }) })
  if (state === 'rs-01-loading') libraryState = { kind: 'loading' }
  else if (state === 'rs-01-error') libraryState = { kind: 'error' }
  else if (state === 'rs-01-stale') libraryState = { ...extra({}), refreshFailed: true }
  else if (state === 'rs-01-empty') libraryState = extra({ files: [], folders: [] })
  else if (state === 'rs-01-empty-folders') libraryState = extra({ files: [] })
  else if (state === 'rs-01-no-results') { libraryState = extra({ files: [] }); filters = { ...emptyLibraryFilters, q: 'chem' } }
  else if (state === 'rs-01-folder') {
    filters = { ...emptyLibraryFilters, folder: foldersFixture[0].id }
    libraryState = extra({ folder: { id: foldersFixture[0].id, name: foldersFixture[0].name, team_shared: false, can_change: true }, folders: [], files: [filesFixture[1]] })
  } else if (state === 'rs-01-nearly-full') libraryState = extra({ usage: usageNearlyFull })
  else if (state === 'rs-01-full') libraryState = extra({ usage: usageFull })
  const deletedState: DeletedState = { kind: 'ready', files: deletedFixture }
  const deletedOpen = state === 'rs-01-deleted'

  return (
    <Frame role={role} path="/dashboard/resources" connection={connection}>
      {state === 'rs-01-not-shared' ? <UnsharedFilesNotice files={unsharedFixture} onShare={noop} onDismiss={noop} /> : null}
      <LibraryView
        state={libraryState}
        filters={filters}
        courses={courseOptionsFixture}
        agency={agency}
        onFilters={noop} onUpload={noop} onNewFolder={noop} onFileAction={noop} onFolderAction={noop} onRetry={noop}
        deleted={{ open: deletedOpen, state: deletedState, onOpen: noop, onClose: noop, onRestore: noop, onRetry: noop }}
      />
      {state.startsWith('rs-02') ? (
        <UploadDialog
          open onClose={noop} folders={folderChoices} canShareWithTeam={canTeam} usage={state === 'rs-02-full' ? usageFull : undefined}
          initialFiles={state === 'rs-02-selected' ? [
            previewFile('Past paper 2024.pdf', 2.4 * 1024 * 1024, 'application/pdf'),
            previewFile('Diagram.png', 600 * 1024, 'image/png'),
            previewFile('installer.exe', 1024 * 1024, 'application/x-msdownload'),
            previewFile('Lecture.pdf', 24 * 1024 * 1024, 'application/pdf'),
          ] : []}
          onUpload={async (_input, onProgress) => { onProgress(60); await new Promise(() => undefined) }}
          onUploaded={noop}
        />
      ) : null}
      {state.startsWith('rs-03') ? (
        <FolderDialog open mode={state === 'rs-03-rename' ? 'rename' : 'create'} initialName={state === 'rs-03-rename' ? 'Biology notes' : ''} canShareWithTeam={canTeam} onClose={noop} onSave={asyncNoop} />
      ) : null}
      {state.startsWith('rs-04') ? (
        <AttachToCourseDialog
          open title="Quadratics worksheet" courses={courseOptionsFixture}
          state={state === 'rs-04-loading' ? 'loading' : state === 'rs-04-error' ? 'error' : 'ready'}
          attachedIds={[courseOptionsFixture[0].id]} onRetry={noop} onClose={noop} onSave={asyncNoop}
        />
      ) : null}
      <DeleteFileDialog open={state === 'rs-06' || state === 'rs-06-unshared'} title="Quadratics worksheet" courseCount={state === 'rs-06' ? 2 : 0} pending={false} onCancel={noop} onConfirm={noop} />
      <DeleteFolderDialog open={state === 'rs-06-folder'} name="Biology notes" files={1} courses={1} pending={false} onCancel={noop} onConfirm={noop} />
    </Frame>
  )
}
