import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  success: vi.fn(), info: vi.fn(), online: true,
  api: { fetchCourseResources: vi.fn(), fetchLibrary: vi.fn(), attachToCourse: vi.fn(), removeFromCourse: vi.fn(), uploadToLibrary: vi.fn() },
  open: vi.fn(),
}))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/open-resource', () => ({ openResource: mocks.open }))
vi.mock('@/lib/resources-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/resources-api')>()), ...mocks.api }))

import { CourseResourcesTab } from './course-resources'
import { courseResourcesFixture, filesFixture, libraryFixture } from './resource-fixtures'

function mount(canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><CourseResourcesTab courseId="c-1" courseName="Algebra 1" canEdit={canEdit} active /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.online = true
  mocks.api.fetchCourseResources.mockResolvedValue(courseResourcesFixture())
  mocks.api.fetchLibrary.mockResolvedValue(libraryFixture())
  mocks.api.attachToCourse.mockResolvedValue([])
  mocks.api.removeFromCourse.mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('Course Resources tab container', () => {
  it('shows a skeleton first, then what is attached', async () => {
    mount()
    expect(screen.getByRole('status', { name: 'Loading resources' })).toBeInTheDocument()
    expect(await screen.findByText('Quadratics worksheet')).toBeInTheDocument()
    expect(mocks.api.fetchCourseResources).toHaveBeenCalledWith('c-1')
  })

  it('shows an error with a retry that asks again', async () => {
    mocks.api.fetchCourseResources.mockRejectedValueOnce(new Error('down'))
    mount()
    expect(await screen.findByText("We couldn't load the resources.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Quadratics worksheet')).toBeInTheDocument()
  })

  it('removes an attachment, not the file', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Quadratics worksheet from course' }))
    await waitFor(() => expect(mocks.api.removeFromCourse).toHaveBeenCalledWith('c-1', '00000000-0000-4000-8000-00000000a001'))
    expect(mocks.success).toHaveBeenCalledWith('Removed from course.')
  })

  it('attaches ticked library files', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Add resources/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Attach from library' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: /Cell diagram/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Attach 1' }))
    await waitFor(() => expect(mocks.api.attachToCourse).toHaveBeenCalledWith('c-1', { note_ids: [filesFixture[1].id] }))
  })

  it('attaches a folder', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Add resources/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Attach a folder' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: /Biology notes/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Attach 1' }))
    await waitFor(() => expect(mocks.api.attachToCourse).toHaveBeenCalledWith('c-1', { folder_ids: [libraryFixture().folders[0].id] }))
  })

  it('opens Upload files with the course filled in and locked', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Add resources/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Upload files' }))
    expect(await screen.findByLabelText('Attach to a course')).toHaveValue('Algebra 1')
  })

  it('opens a file through a signed link', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Quadratics worksheet' }))
    expect(mocks.open).toHaveBeenCalledWith(filesFixture[0].id)
  })

  it('does not offer Add resources to someone who cannot edit', async () => {
    mount(false)
    await screen.findByText('Quadratics worksheet')
    expect(screen.queryByRole('button', { name: /Add resources/ })).not.toBeInTheDocument()
    expect(mocks.api.fetchLibrary).not.toHaveBeenCalled()
  })
  async function uploadNotShared() {
    mocks.api.uploadToLibrary.mockResolvedValue({ id: 'n-9', attachFailed: true })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Add resources/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Upload files' }))
    const input = (await screen.findByLabelText('Choose files')) as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'Sheet.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 file' }))
  }

  it('tells the tutor when a saved file could not be shared, and shares it again on request', async () => {
    await uploadNotShared()
    expect(await screen.findByText(/"Sheet" was saved, but it wasn't shared with Algebra 1\./)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    fireEvent.click(await screen.findByRole('button', { name: 'Share again' }))
    await waitFor(() => expect(mocks.api.attachToCourse).toHaveBeenCalledWith('c-1', { note_ids: ['n-9'] }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Share again' })).not.toBeInTheDocument())
    expect(mocks.success).toHaveBeenCalledWith('Added to the course.')
  })

  it('keeps the notice when sharing again fails too', async () => {
    mocks.api.attachToCourse.mockRejectedValue(new Error('down'))
    await uploadNotShared()
    fireEvent.click((await screen.findAllByRole('button', { name: 'Close' })).at(-1)!)
    fireEvent.click(await screen.findByRole('button', { name: 'Share again' }))
    expect(await screen.findByText(/That didn't work again\./)).toBeInTheDocument()
    expect(mocks.success).not.toHaveBeenCalledWith('Added to the course.')
  })
})
