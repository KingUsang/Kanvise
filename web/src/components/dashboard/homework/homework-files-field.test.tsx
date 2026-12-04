import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ upload: vi.fn(), library: vi.fn() }))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/resources-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/resources-api')>()),
  uploadToLibrary: mocks.upload,
  fetchLibrary: mocks.library,
}))

import { HomeworkFilesField, type HomeworkFile } from './homework-files-field'

const libraryFile = (id: string, title: string) => ({
  id, title, file_name: `${title}.pdf`, file_type: 'pdf', kind: 'pdf', size_bytes: 2048, created_at: '2026-12-01T00:00:00Z',
  folder: null, courses: [], team_shared: false, owner_name: 'Tia', is_mine: true, can_change: true,
})

let latest: HomeworkFile[] = []
function Harness({ initial = [] as HomeworkFile[] }) {
  const [files, setFiles] = useState(initial)
  return <HomeworkFilesField files={files} onChange={(next) => { latest = next; setFiles(next) }} />
}
const renderField = (initial?: HomeworkFile[]) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Harness initial={initial} /></QueryClientProvider>,
)

describe('Files for students (10 HW-01)', () => {
  beforeEach(() => {
    latest = []
    mocks.upload.mockReset().mockImplementation(async (input: { file: File }) => ({ id: `new-${input.file.name}`, attachFailed: false }))
    mocks.library.mockReset().mockResolvedValue({ files: [libraryFile('lib-1', 'Forces worksheet'), libraryFile('lib-2', 'Answer sheet')], folders: [] })
  })

  it('uploads files into the library and lists them on the homework', async () => {
    const { container } = renderField()
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    await userEvent.upload(input, [new File(['x'], 'questions.pdf', { type: 'application/pdf' })])
    expect(await screen.findByText('questions')).toBeInTheDocument()
    expect(mocks.upload).toHaveBeenCalledWith(expect.objectContaining({ folderId: null, teamShared: false, courseIds: [] }), expect.any(Function))
    expect(latest.map((file) => file.id)).toEqual(['new-questions.pdf'])
  })

  it('refuses a file type the library does not take, without uploading', async () => {
    const { container } = renderField()
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    await userEvent.upload(input, [new File(['x'], 'setup.exe', { type: 'application/x-msdownload' })], { applyAccept: false })
    expect(await screen.findByRole('alert')).toHaveTextContent("Kanvise can't use .exe files")
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('adds files chosen from resources, and removes one', async () => {
    renderField()
    await userEvent.click(screen.getByRole('button', { name: /Choose from resources/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Choose from resources' })
    await userEvent.click(await within(dialog).findByRole('checkbox', { name: /Forces worksheet/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1' }))
    await waitFor(() => expect(latest.map((file) => file.id)).toEqual(['lib-1']))
    await userEvent.click(screen.getByRole('button', { name: 'Remove Forces worksheet' }))
    expect(latest).toEqual([])
  })

  it('stops at 10 files', () => {
    renderField(Array.from({ length: 10 }, (_, i) => ({ id: `f-${i}`, title: `File ${i}`, size_bytes: 1 })))
    expect(screen.getByRole('button', { name: /Upload files/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Choose from resources/ })).toBeDisabled()
    expect(screen.getByText(/That's the most for one homework/)).toBeInTheDocument()
  })
})
