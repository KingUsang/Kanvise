import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({
  search: '', replace: vi.fn(), success: vi.fn(), info: vi.fn(), online: true, open: vi.fn(),
  session: { isPending: false, isSuccess: true, data: { capabilities: { organisationType: 'centre', isAdmin: true, isTutor: false }, view: { active: 'admin' } } } as unknown,
  api: {
    fetchLibrary: vi.fn(), fetchDeletedFiles: vi.fn(), createFolder: vi.fn(), changeFolder: vi.fn(), deleteFolder: vi.fn(), changeFile: vi.fn(),
    deleteFile: vi.fn(), restoreFile: vi.fn(), setFileCourses: vi.fn(), uploadToLibrary: vi.fn(), attachToCourse: vi.fn(),
  },
  fetchCourseChoices: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/resources',
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/open-resource', () => ({ openResource: mocks.open }))
vi.mock('@/lib/resources-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/resources-api')>()), ...mocks.api }))
vi.mock('@/lib/team-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/team-api')>()), fetchCourseChoices: mocks.fetchCourseChoices }))

import { ResourcesClient } from './resources-client'
import { courseOptionsFixture, deletedFixture, filesFixture, foldersFixture, libraryFixture } from './resource-fixtures'

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><ResourcesClient /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.online = true
  mocks.api.fetchLibrary.mockResolvedValue(libraryFixture({ canShareWithTeam: true }))
  mocks.api.fetchDeletedFiles.mockResolvedValue(deletedFixture)
  mocks.fetchCourseChoices.mockResolvedValue(courseOptionsFixture.map((course) => ({ ...course, otherTutors: [] })))
  for (const fn of [mocks.api.createFolder, mocks.api.changeFolder, mocks.api.deleteFolder, mocks.api.changeFile, mocks.api.deleteFile, mocks.api.restoreFile, mocks.api.setFileCourses]) fn.mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('Resources page container', () => {
  it('shows a skeleton, then the library', async () => {
    mount()
    expect(screen.getByRole('status', { name: 'Loading resources' })).toBeInTheDocument()
    expect(await screen.findByRole('table', { name: 'Files' })).toBeInTheDocument()
    expect(mocks.api.fetchLibrary).toHaveBeenCalledWith(expect.objectContaining({ all: false, sort: 'uploaded', dir: 'desc', page: 1 }))
  })

  it('reads folder, search, type and the checkbox from the URL', async () => {
    mocks.search = 'folder=f1&q=cell&type=images&all=1&sort=name&dir=asc&page=2'
    mount()
    await screen.findByRole('table', { name: 'Files' })
    expect(mocks.api.fetchLibrary).toHaveBeenCalledWith(expect.objectContaining({ folder: 'f1', q: 'cell', type: 'images', all: true, sort: 'name', dir: 'asc', page: 2 }))
  })

  it('shows an error with Try again', async () => {
    mocks.api.fetchLibrary.mockRejectedValueOnce(new Error('down'))
    mount()
    expect(await screen.findByText("We couldn't load your files.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('table', { name: 'Files' })).toBeInTheDocument()
  })

  it('creates a folder and says so', async () => {
    mount()
    await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(screen.getAllByRole('button', { name: 'New folder' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'New folder' })
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Algebra worksheets' } })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Share with the team/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create folder' }))
    await waitFor(() => expect(mocks.api.createFolder).toHaveBeenCalledWith({ name: 'Algebra worksheets', team_shared: true }))
    expect(mocks.success).toHaveBeenCalledWith('Folder created.')
  })

  it('confirms before deleting a shared file, then deletes with confirmation', async () => {
    mount()
    const table = await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(within(table).getByRole('button', { name: 'Actions for Quadratics worksheet' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('It will be removed from 2 courses.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(mocks.api.deleteFile).toHaveBeenCalledWith(filesFixture[0].id, true))
    expect(mocks.success).toHaveBeenCalledWith('File deleted.')
  })

  it('shows the dialog error and stays open when deleting fails', async () => {
    mocks.api.deleteFile.mockRejectedValueOnce(new Error("We couldn't delete the file. Try again."))
    mount()
    const table = await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(within(table).getByRole('button', { name: 'Actions for Cell diagram' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't delete the file. Try again.")
  })

  it('asks what a folder holds when it is in use', async () => {
    mocks.api.deleteFolder.mockRejectedValueOnce(new ApiRequestError(409, 'in use', { code: 'FOLDER_IN_USE', details: { files: 3, courses: 1 } }))
    mount()
    await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(screen.getByRole('button', { name: 'Actions for folder Biology notes' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Its 3 files stay in your library.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete folder' }))
    await waitFor(() => expect(mocks.api.deleteFolder).toHaveBeenLastCalledWith(foldersFixture[0].id, true))
  })

  it('saves where a file is attached', async () => {
    mount()
    const table = await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(within(table).getByRole('button', { name: 'Actions for Cell diagram' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Attach to a course' }))
    const dialog = await screen.findByRole('dialog', { name: 'Attach to a course' })
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Algebra 1' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(mocks.api.setFileCourses).toHaveBeenCalledWith(filesFixture[1].id, [courseOptionsFixture[1].id, courseOptionsFixture[0].id]))
  })

  it('opens a file', async () => {
    mount()
    const table = await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(within(table).getByRole('button', { name: 'Quadratics worksheet' }))
    expect(mocks.open).toHaveBeenCalledWith(filesFixture[0].id, false)
  })

  it('says so when offline instead of opening a file', async () => {
    mocks.online = false
    mount()
    const table = await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(within(table).getByRole('button', { name: 'Quadratics worksheet' }))
    expect(mocks.open).not.toHaveBeenCalled()
    expect(mocks.info).toHaveBeenCalledWith("You're offline. You can open files when you're back online.")
  })

  it('restores a deleted file', async () => {
    mount()
    await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(mocks.api.restoreFile).toHaveBeenCalledWith(deletedFixture[0].id))
    expect(mocks.success).toHaveBeenCalledWith('File restored.')
  })
  it('keeps a saved file and offers to share it again when the course share failed', async () => {
    mocks.api.uploadToLibrary.mockResolvedValue({ id: 'n-9', attachFailed: true })
    mocks.api.attachToCourse.mockResolvedValue([])
    mount()
    await screen.findByRole('table', { name: 'Files' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Upload files' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'Upload files' })
    fireEvent.change(within(dialog).getByLabelText('Choose files'), { target: { files: [new File(['x'], 'Sheet.pdf', { type: 'application/pdf' })] } })
    fireEvent.change(within(dialog).getByLabelText('Attach to a course (optional)'), { target: { value: courseOptionsFixture[0].id } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload 1 file' }))
    expect(await screen.findByText(/"Sheet" was saved, but it wasn't shared with Algebra 1\./)).toBeInTheDocument()
    expect(mocks.success).toHaveBeenCalledWith('1 file uploaded.')
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    await waitFor(() => expect(mocks.api.attachToCourse).toHaveBeenCalledWith(courseOptionsFixture[0].id, { note_ids: ['n-9'] }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Share again' })).not.toBeInTheDocument())
    expect(mocks.success).toHaveBeenCalledWith('Course files updated.')
  })
})
