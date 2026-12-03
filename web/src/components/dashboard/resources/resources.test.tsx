import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LibraryView, type LibraryViewProps } from './library-view'
import { AttachToCourseDialog, DeleteFileDialog, DeleteFolderDialog, FolderDialog, UploadDialog } from './resource-dialogs'
import { CourseResourcesView, PickFromLibraryDialog } from './course-resources'
import { UnsharedFilesNotice } from './resource-parts'
import { courseOptionsFixture, courseResourcesFixture, deletedFixture, filesFixture, foldersFixture, libraryFixture, usageFixture, usageFull, usageNearlyFull } from './resource-fixtures'
import { emptyLibraryFilters } from '@/lib/resources-api'

afterEach(cleanup)

const noop = () => undefined
function view(over: Partial<LibraryViewProps> = {}) {
  const props: LibraryViewProps = {
    state: { kind: 'ready', library: libraryFixture() },
    filters: { ...emptyLibraryFilters },
    courses: courseOptionsFixture,
    agency: true,
    onFilters: vi.fn(), onUpload: vi.fn(), onNewFolder: vi.fn(), onFileAction: vi.fn(), onFolderAction: vi.fn(), onRetry: vi.fn(),
    deleted: { open: false, state: { kind: 'ready', files: deletedFixture }, onOpen: vi.fn(), onClose: vi.fn(), onRestore: vi.fn(), onRetry: vi.fn() },
    ...over,
  }
  render(<LibraryView {...props} />)
  return props
}

function file(name: string, size = 1000, type = 'application/pdf') {
  const made = new File(['x'], name, { type })
  Object.defineProperty(made, 'size', { value: size })
  return made
}

describe('RS-01 Library', () => {
  it('shows the header, folders, the dashed New folder card and the files table', () => {
    const props = view()
    expect(screen.getByRole('heading', { level: 1, name: 'Resources' })).toBeInTheDocument()
    expect(screen.getByText('Your file library. Upload worksheets and images, put them in folders, and attach them to courses.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Folders' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Biology notes/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'New folder' }).length).toBeGreaterThan(0)
    const table = screen.getByRole('table', { name: 'Files' })
    for (const header of ['Name', 'Folder', 'Shared with', 'Size', 'Uploaded']) expect(within(table).getByRole('columnheader', { name: new RegExp(header) })).toBeInTheDocument()
    expect(within(table).getByText('Quadratics worksheet')).toBeInTheDocument()
    expect(within(table).getByText('Algebra 1')).toBeInTheDocument()
    expect(within(table).getByText('Not shared')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Biology notes/ }))
    expect(props.onFilters).toHaveBeenCalledWith({ folder: foldersFixture[0].id, page: 1 })
  })

  it('has the same files as cards for phones, with a menu on each', () => {
    view()
    const cards = screen.getByRole('list', { name: 'Files' })
    expect(within(cards).getAllByRole('listitem')).toHaveLength(filesFixture.length)
    expect(within(cards).getAllByRole('button', { name: /^Actions for/ })).toHaveLength(filesFixture.length)
  })

  it('offers the file menu in the order of the spec, and fewer choices for a file the person cannot change', () => {
    const props = view()
    const table = screen.getByRole('table', { name: 'Files' })
    fireEvent.click(within(table).getByRole('button', { name: 'Actions for Quadratics worksheet' }))
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Open', 'Attach to a course', 'Move to folder', 'Rename', 'Download', 'Delete'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Attach to a course' }))
    expect(props.onFileAction).toHaveBeenCalledWith('attach', filesFixture[0])
    cleanup()
    view()
    fireEvent.click(within(screen.getByRole('table', { name: 'Files' })).getByRole('button', { name: 'Actions for Term 1 slides' }))
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Open', 'Attach to a course', 'Download'])
  })

  it('says who shared a team file', () => {
    view()
    expect(within(screen.getByRole('table', { name: 'Files' })).getByText(/Shared by Ada Admin/)).toBeInTheDocument()
  })

  it('marks sort order and sorts from the header', () => {
    const props = view({ filters: { ...emptyLibraryFilters, sort: 'name', dir: 'asc' } })
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(screen.getByRole('button', { name: /^Name/ }))
    expect(props.onFilters).toHaveBeenCalledWith({ sort: 'name', dir: 'desc', page: 1 })
  })

  it('shows the empty state with one primary button', () => {
    const props = view({ state: { kind: 'ready', library: libraryFixture({ files: [], folders: [] }) } })
    expect(screen.getByRole('heading', { name: 'No files yet.' })).toBeInTheDocument()
    expect(screen.getByText('Upload worksheets, past papers and images to build your library. Files here can be attached to courses and used in lessons.')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Upload files' }).at(-1)!)
    expect(props.onUpload).toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: 'Folders' })).not.toBeInTheDocument()
  })

  it('shows "No files outside folders" when everything is filed, and turns the checkbox on', () => {
    const props = view({ state: { kind: 'ready', library: libraryFixture({ files: [] }) } })
    expect(screen.getByRole('heading', { name: 'No files outside folders.' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show files in folders' }))
    expect(props.onFilters).toHaveBeenCalledWith({ all: true, page: 1 })
  })

  it('shows no-results with a way to clear the filters', () => {
    const props = view({ filters: { ...emptyLibraryFilters, q: 'zzz' }, state: { kind: 'ready', library: libraryFixture({ files: [] }) } })
    expect(screen.getByRole('heading', { name: 'No files match.' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(props.onFilters).toHaveBeenCalledWith(expect.objectContaining({ q: '', type: '', page: 1 }))
  })

  it('shows loading as a skeleton and an error with a retry', () => {
    view({ state: { kind: 'loading' } })
    expect(screen.getByRole('status', { name: 'Loading resources' })).toBeInTheDocument()
    cleanup()
    const props = view({ state: { kind: 'error' } })
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load your files.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalled()
  })

  it('keeps the files on screen with a warning when a refresh fails', () => {
    view({ state: { kind: 'ready', library: libraryFixture(), refreshFailed: true } })
    expect(screen.getByRole('status')).toHaveTextContent("We couldn't refresh this")
    expect(screen.getByRole('table', { name: 'Files' })).toBeInTheDocument()
  })

  it('shows the storage banner at 80 percent and the stop message when full, and blocks Upload files when full', () => {
    view({ state: { kind: 'ready', library: libraryFixture({ usage: usageNearlyFull }) } })
    expect(screen.getByText("You've used 4.1 GB of 5.0 GB.")).toBeInTheDocument()
    cleanup()
    view({ state: { kind: 'ready', library: libraryFixture({ usage: usageFull }) } })
    expect(screen.getByText("Your account's storage is full. Delete files you no longer need to upload more.")).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Upload files' })[0]).toBeDisabled()
  })

  it('shows nothing about the storage while under 80 percent', () => {
    view({ state: { kind: 'ready', library: libraryFixture({ usage: usageFixture }) } })
    expect(screen.queryByText(/You've used/)).not.toBeInTheDocument()
  })

  it('lists the filters of the spec, and only an agency sees Visibility', () => {
    view()
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    for (const label of ['Type', 'Visibility', 'Shared with', 'Uploaded from', 'Uploaded to']) expect(within(sheet).getByLabelText(label)).toBeInTheDocument()
    cleanup()
    view({ agency: false })
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    expect(within(screen.getByRole('dialog', { name: 'Filter' })).queryByLabelText('Visibility')).not.toBeInTheDocument()
  })

  it('shows a breadcrumb inside a folder and goes back', () => {
    const props = view({
      filters: { ...emptyLibraryFilters, folder: foldersFixture[0].id },
      state: { kind: 'ready', library: libraryFixture({ folder: { id: foldersFixture[0].id, name: 'Biology notes', team_shared: false, can_change: true }, folders: [], files: [filesFixture[1]] }) },
    })
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(crumbs).getByText('Biology notes')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Show files in folders' })).not.toBeInTheDocument()
    fireEvent.click(within(crumbs).getByRole('button', { name: /Resources/ }))
    expect(props.onFilters).toHaveBeenCalledWith({ folder: '', page: 1 })
  })

  it('opens Recently deleted as a sheet with Restore and a Close button', () => {
    const props = view({ deleted: { open: true, state: { kind: 'ready', files: deletedFixture }, onOpen: vi.fn(), onClose: vi.fn(), onRestore: vi.fn(), onRetry: vi.fn() } })
    const sheet = screen.getByRole('dialog', { name: 'Recently deleted' })
    expect(within(sheet).getByText(/22 days left/)).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Restore' }))
    expect(props.deleted.onRestore).toHaveBeenCalledWith(deletedFixture[0])
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    expect(props.deleted.onClose).toHaveBeenCalled()
  })

  it('shows nothing for presenting, lessons, homework or Kavi', () => {
    view()
    fireEvent.click(within(screen.getByRole('table', { name: 'Files' })).getByRole('button', { name: 'Actions for Quadratics worksheet' }))
    expect(document.body.textContent).not.toMatch(/Present\b|Kavi|Join classroom|Add to lesson|Attach to (a )?(lesson|homework)/i)
    expect(screen.queryByRole('menuitem', { name: /lesson|homework|present/i })).not.toBeInTheDocument()
  })
})

describe('RS-02 Upload files', () => {
  function upload(over: Partial<React.ComponentProps<typeof UploadDialog>> = {}) {
    const props = {
      open: true, onClose: vi.fn(), folders: [{ id: 'f1', name: 'Biology notes' }], canShareWithTeam: false,
      onUpload: vi.fn(async () => ({})), onUploaded: vi.fn(), ...over,
    }
    render(<UploadDialog {...props} />)
    return props
  }
  const choose = (files: File[]) => {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files } })
  }

  it('shows the drop area wording and keeps Upload disabled until a file is chosen', () => {
    upload()
    const dialog = screen.getByRole('dialog', { name: 'Upload files' })
    expect(within(dialog).getByText('Click to choose files or drag them here')).toBeInTheDocument()
    expect(within(dialog).getByText('PNG, JPG, PDF, Word or PowerPoint · up to 20 MB each')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Upload files' })).toBeDisabled()
    expect(within(dialog).getByLabelText('Add to folder')).toHaveValue('')
    expect(within(dialog).getByRole('option', { name: 'No folder' })).toBeInTheDocument()
  })

  it('lists chosen files with Rename and Remove, and counts them on the button', () => {
    upload()
    choose([file('Past paper.pdf'), file('Diagram.png', 2000, 'image/png')])
    expect(screen.getByRole('button', { name: 'Upload 2 files' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Rename Past paper' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add more files' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Diagram' }))
    expect(screen.getByRole('button', { name: 'Upload 1 file' })).toBeEnabled()
  })

  it('names the problem on the row and leaves that file out', () => {
    upload()
    choose([file('setup.exe', 100, 'application/x-msdownload'), file('Big.pdf', 21 * 1024 * 1024), file('clip.mp4', 100, 'video/mp4'), file('ok.pdf')])
    expect(screen.getByText("Kanvise can't use .exe files. Upload a PDF, Word, PowerPoint or image file.")).toBeInTheDocument()
    expect(screen.getByText('That file is too big. The limit is 20 MB.')).toBeInTheDocument()
    expect(screen.getByText("Kanvise can't store videos yet. Put a link in the instructions instead.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload 1 file' })).toBeEnabled()
  })

  it('shows the team option only to agency admins, ticked to start with', () => {
    upload()
    expect(screen.queryByText('Share with the team')).not.toBeInTheDocument()
    cleanup()
    upload({ canShareWithTeam: true })
    expect(screen.getByRole('checkbox', { name: /Share with the team/ })).toBeChecked()
    expect(screen.getByText('Every tutor in your agency can see these files and use them in their lessons.')).toBeInTheDocument()
  })

  it('locks the course when opened from a course and sends it with each file', async () => {
    const props = upload({ lockedCourse: { id: 'c1', name: 'Algebra 1' } })
    expect(screen.getByLabelText('Attach to a course')).toHaveValue('Algebra 1')
    expect(screen.getByLabelText('Attach to a course')).toHaveAttribute('readonly')
    expect(screen.getByText('Students on this course can open and download these.')).toBeInTheDocument()
    choose([file('a.pdf')])
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 file' }))
    await waitFor(() => expect(props.onUploaded).toHaveBeenCalledWith(1, []))
    expect(props.onUpload).toHaveBeenCalledWith(expect.objectContaining({ courseIds: ['c1'], folderId: null }), expect.any(Function))
  })

  it('keeps a saved file and says so when sharing it with the course did not work', async () => {
    const onUpload = vi.fn(async () => ({ id: 'n-1', attachFailed: true }))
    const props = upload({ lockedCourse: { id: 'c1', name: 'Algebra 1' }, onUpload })
    choose([file('a.pdf')])
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 file' }))
    expect(await screen.findByText("Saved to your library, but it couldn't be shared with the course. Close this to share it again.")).toBeInTheDocument()
    expect(screen.getByLabelText('Uploaded')).toBeInTheDocument()
    expect(props.onUploaded).toHaveBeenCalledWith(1, [{ id: 'n-1', title: 'a', courseId: 'c1', courseName: 'Algebra 1' }])
  })

  it('reports no unshared files when sharing worked or no course was chosen', async () => {
    const props = upload({ onUpload: vi.fn(async () => ({ id: 'n-2', attachFailed: false })), courses: [{ id: 'c1', name: 'Algebra 1' }] })
    choose([file('a.pdf')])
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 file' }))
    await waitFor(() => expect(props.onUploaded).toHaveBeenCalledWith(1, []))
    expect(screen.queryByText(/couldn't be shared/)).not.toBeInTheDocument()
  })

  it('shows progress, then a tick, and carries on when one file fails', async () => {
    let release: () => void = noop
    const onUpload = vi.fn(async (input: { title: string }, onProgress: (n: number | null) => void) => {
      if (input.title === 'bad') throw new Error("Couldn't upload. Try again.")
      onProgress(40)
      await new Promise<void>((resolve) => { release = resolve })
    })
    const props = upload({ onUpload })
    choose([file('bad.pdf'), file('good.pdf')])
    fireEvent.click(screen.getByRole('button', { name: 'Upload 2 files' }))
    await waitFor(() => expect(screen.getByRole('progressbar', { name: 'Uploading good' })).toHaveAttribute('aria-valuenow', '40'))
    expect(screen.getByText("Couldn't upload. Try again.")).toBeInTheDocument()
    await act(async () => { release() })
    await waitFor(() => expect(screen.getByLabelText('Uploaded')).toBeInTheDocument())
    expect(props.onUploaded).toHaveBeenCalledWith(1, [])
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('does not let a person upload when storage is full', () => {
    upload({ usage: usageFull })
    expect(screen.getByText("Your account's storage is full. Delete files you no longer need to upload more.")).toBeInTheDocument()
  })
})

describe('RS-03 New folder, RS-04 attach, RS-06 delete', () => {
  it('keeps Create folder disabled until a name is typed, and shows the placeholder', () => {
    const onSave = vi.fn(async () => undefined)
    render(<FolderDialog open canShareWithTeam={false} onClose={noop} onSave={onSave} />)
    expect(screen.getByRole('button', { name: 'Create folder' })).toBeDisabled()
    const input = screen.getByLabelText('Name')
    expect(input).toHaveAttribute('placeholder', 'e.g. Algebra worksheets')
    fireEvent.change(input, { target: { value: 'Algebra' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create folder' }))
    expect(onSave).toHaveBeenCalledWith({ name: 'Algebra', team_shared: false })
    expect(screen.queryByText('Share with the team')).not.toBeInTheDocument()
  })

  it('offers an unticked team option to agency admins and shows a save error', async () => {
    const onSave = vi.fn(async () => { throw new Error('You already have a folder with that name.') })
    render(<FolderDialog open canShareWithTeam onClose={noop} onSave={onSave} />)
    expect(screen.getByRole('checkbox', { name: /Share with the team/ })).not.toBeChecked()
    expect(screen.getByText('Every tutor in your agency can see this folder.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'A' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create folder' }))
    expect(await screen.findByText('You already have a folder with that name.')).toBeInTheDocument()
  })

  it('attaches to the ticked courses and says students can open and download', async () => {
    const onSave = vi.fn(async () => undefined)
    render(<AttachToCourseDialog open title="Quadratics worksheet" courses={courseOptionsFixture} state="ready" attachedIds={[courseOptionsFixture[0].id]} onRetry={noop} onClose={noop} onSave={onSave} />)
    expect(screen.getByText('Students on this course can open and download these.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Algebra 1' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Biology' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith([courseOptionsFixture[0].id, courseOptionsFixture[1].id])
  })

  it('shows loading and error inside the attach dialog', () => {
    const onRetry = vi.fn()
    render(<AttachToCourseDialog open title="x" courses={[]} state="error" attachedIds={[]} onRetry={onRetry} onClose={noop} onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('says where a deleted file will disappear from', () => {
    render(<DeleteFileDialog open title="Quadratics worksheet" courseCount={2} pending={false} onCancel={noop} onConfirm={noop} />)
    expect(screen.getByRole('alertdialog')).toHaveTextContent("It will be removed from 2 courses. Students won't be able to open it any more.")
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/homework/i)
  })

  it('says what deleting a folder keeps and removes', () => {
    render(<DeleteFolderDialog open name="Team worksheets" files={4} courses={1} pending={false} onCancel={noop} onConfirm={noop} />)
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Its 4 files stay in your library.')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('It will be removed from 1 course')
  })
})

describe('CRS-05 course Resources tab', () => {
  function tab(over: Partial<React.ComponentProps<typeof CourseResourcesView>> = {}) {
    const props = {
      state: { kind: 'ready' as const, data: courseResourcesFixture() }, canEdit: true,
      onAddUpload: vi.fn(), onAddLibrary: vi.fn(), onAddFolder: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onRetry: vi.fn(), ...over,
    }
    render(<CourseResourcesView {...props} />)
    return props
  }

  it('lists files and folders with the line for students', () => {
    tab()
    expect(screen.getByText('Students on this course can open these.')).toBeInTheDocument()
    expect(screen.getByText('Quadratics worksheet')).toBeInTheDocument()
    expect(screen.getByText('Team worksheets')).toBeInTheDocument()
    expect(screen.getByText('Term 1 slides')).toBeInTheDocument()
  })

  it('offers the three choices of Add resources', () => {
    const props = tab()
    fireEvent.click(screen.getByRole('button', { name: /Add resources/ }))
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Upload files', 'Attach from library', 'Attach a folder'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Attach a folder' }))
    expect(props.onAddFolder).toHaveBeenCalled()
  })

  it('removes a file from the course only', () => {
    const props = tab()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Quadratics worksheet from course' }))
    expect(props.onRemove).toHaveBeenCalledWith(courseResourcesFixture().items[0])
  })

  it('shows the empty state with Upload files', () => {
    const props = tab({ state: { kind: 'ready', data: courseResourcesFixture({ items: [] }) } })
    expect(screen.getByRole('heading', { name: 'No resources attached.' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Upload files' }))
    expect(props.onAddUpload).toHaveBeenCalled()
  })

  it('has no Add or Remove for someone who cannot edit', () => {
    tab({ canEdit: false })
    expect(screen.queryByRole('button', { name: /Add resources/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
  })

  it('disables Add resources choices offline, with the reason as text', () => {
    tab({ online: false })
    fireEvent.click(screen.getByRole('button', { name: /Add resources/ }))
    expect(screen.getAllByText("You're offline. You can add resources when you're back online.").length).toBeGreaterThan(0)
    expect(screen.getByRole('menuitem', { name: /Upload files/ })).toHaveAttribute('aria-disabled', 'true')
  })

  it('shows loading and error', () => {
    tab({ state: { kind: 'loading' } })
    expect(screen.getByRole('status', { name: 'Loading resources' })).toBeInTheDocument()
    cleanup()
    const props = tab({ state: { kind: 'error' } })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalled()
  })

  it('picks files from the library, greys out the ones already attached, and counts the ticks', async () => {
    const onAttach = vi.fn(async () => undefined)
    render(
      <PickFromLibraryDialog
        open mode="files" courseName="Algebra 1" attachedFileIds={[filesFixture[0].id]} attachedFolderIds={[]}
        state={{ kind: 'ready', files: filesFixture, folders: foldersFixture }} onRetry={noop} onClose={noop} onAttach={onAttach}
      />,
    )
    expect(screen.getByRole('checkbox', { name: /Quadratics worksheet/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Cell diagram/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Attach 1' }))
    await waitFor(() => expect(onAttach).toHaveBeenCalledWith([filesFixture[1].id]))
  })

  it('shows no Lessons, homework or presenting controls', () => {
    tab()
    expect(document.body.textContent).not.toMatch(/Present\b|Kavi|Add files to a lesson|homework/i)
  })
})

describe('Files saved but not shared', () => {
  const one = [{ id: 'n-1', title: 'Quadratics worksheet', courseId: 'c1', courseName: 'Algebra 1' }]

  it('says what was saved, what failed and what to do, with Share again and Dismiss', () => {
    const onShare = vi.fn()
    const onDismiss = vi.fn()
    render(<UnsharedFilesNotice files={one} onShare={onShare} onDismiss={onDismiss} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('"Quadratics worksheet" was saved, but it wasn\'t shared with Algebra 1.')
    expect(alert).toHaveTextContent("It is in your library. Try again, or use Attach to a course in the file's menu.")
    expect(alert.textContent).not.toContain('\u2014')
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onShare).toHaveBeenCalled()
    expect(onDismiss).toHaveBeenCalled()
  })

  it('counts several files and says when a retry failed too', () => {
    render(<UnsharedFilesNotice files={[...one, { ...one[0], id: 'n-2', title: 'B' }]} failed onShare={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent("2 files were saved, but they weren't shared with Algebra 1.")
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't work again.")
  })

  it('shows nothing when every file was shared', () => {
    const { container } = render(<UnsharedFilesNotice files={[]} onShare={vi.fn()} onDismiss={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('disables both buttons while sharing again', () => {
    render(<UnsharedFilesNotice files={one} busy onShare={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Sharing…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeDisabled()
  })
})
