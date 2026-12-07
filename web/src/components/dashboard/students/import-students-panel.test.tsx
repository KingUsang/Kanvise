import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ checkImport: vi.fn(), importBatch: vi.fn(), success: vi.fn(), download: vi.fn() }))
vi.mock('@/lib/students-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/students-api')>()),
  checkImport: mocks.checkImport,
  importBatch: mocks.importBatch,
}))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: vi.fn() } }))
vi.mock('@/lib/student-roster', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/student-roster')>()), downloadCsv: mocks.download }))

import { ImportStudentsPanel } from './import-students-panel'

// The import step refreshes the students list when it finishes, so it needs a query client, as under the app's root layout.
const queryClient = new QueryClient()
const withQueries = { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.checkImport.mockResolvedValue({
    rows: [{ row: 1, problems: [], duplicate: false }, { row: 2, problems: ['Add a first or last name.'], duplicate: false }, { row: 3, problems: [], duplicate: true }],
    ready: 1, need_fixing: 1, already_added: 1,
  })
  mocks.importBatch.mockResolvedValue({ added: 1, skipped: 0, invited: 1, invitation_failed: 0, skipped_rows: [] })
})

const PASTED = 'first name\tlast name\temail\nAda\tOkafor\tada@example.com\n\t\tno-name@example.com\nCasey\tDavis\tcasey@example.com'

function setup() {
  const onClose = vi.fn()
  render(<ImportStudentsPanel courses={[{ id: 'c-1', name: 'Algebra 1' }]} onClose={onClose} />, withQueries)
  return { onClose }
}

async function pasteAndCheck(text = PASTED) {
  fireEvent.change(screen.getByLabelText('Paste a list'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Use this list' }))
  await screen.findByText(/ready ·/)
}

describe('Import a list (STU-04)', () => {
  it('step 1 offers the template, a drop area with its limits and a paste area', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Download the template' })).toBeInTheDocument()
    expect(screen.getByText(/Drop a CSV file here, or/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'choose a file' })).toBeInTheDocument()
    expect(screen.getByText('A .csv file up to 2 MB and 500 rows.')).toBeInTheDocument()
    expect(screen.getByText('You can also copy columns from Google Sheets or Excel and paste them here.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download the template' }))
    expect(mocks.download).toHaveBeenCalledWith(expect.stringContaining('first name,last name,email'), 'kanvise-students-template.csv')
  })

  it('rejects a file that is not a CSV', async () => {
    setup()
    const input = screen.getByLabelText('Choose a CSV file')
    fireEvent.change(input, { target: { files: [new File(['x'], 'list.xlsx')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('not a CSV file')
  })

  it('skips Match columns when the headers match the template and goes to Check', async () => {
    setup()
    await pasteAndCheck()
    expect(mocks.checkImport).toHaveBeenCalledWith([
      expect.objectContaining({ first_name: 'Ada', email: 'ada@example.com' }), expect.objectContaining({ email: 'no-name@example.com' }), expect.objectContaining({ first_name: 'Casey' }),
    ])
    expect(screen.getByText('1 ready · 1 need fixing · 1 already added.')).toBeInTheDocument()
    expect(screen.queryByText(/Tell us what each column/)).not.toBeInTheDocument()
  })

  it('shows Match columns with guesses when a header is not understood', async () => {
    setup()
    fireEvent.change(screen.getByLabelText('Paste a list'), { target: { value: 'Pupil\temail\nAda\tada@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this list' }))
    expect(await screen.findByText(/Tell us what each column/)).toBeInTheDocument()
    expect(screen.getByLabelText('email')).toHaveValue('email')
    const pupil = screen.getByLabelText('Pupil')
    expect(within(pupil).getAllByRole('option').map((option) => option.textContent)).toEqual(['First name', 'Last name', 'Email', 'Phone', 'Timezone', 'Recording consent', "Don't import"])
    fireEvent.change(pupil, { target: { value: 'first_name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText(/ready ·/)
    expect(mocks.checkImport).toHaveBeenCalledWith([expect.objectContaining({ first_name: 'Ada', email: 'ada@example.com' })])
  })

  it('marks problems in place, offers Fix, and keeps the invitation and course choices', async () => {
    setup()
    await pasteAndCheck()
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[1]).getByText('No name')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Already a student')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Skip rows with problems' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Send invitations now' })).toBeChecked()
    expect(screen.getByText('1 student will get an email invitation.')).toBeInTheDocument()
    expect(screen.getByLabelText('Put everyone on a course')).toBeInTheDocument()
    expect(screen.getByText(/Recording consent is only set for rows where the file says yes/)).toBeInTheDocument()
    fireEvent.click(within(rows[1]).getByRole('button', { name: /Fix/ }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Bo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save row' }))
    await waitFor(() => expect(mocks.checkImport).toHaveBeenCalledTimes(2))
  })

  describe('on a phone (below sm)', () => {
    const phone = (matches: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    afterEach(() => vi.unstubAllGlobals())

    it('shows one card per row instead of a table, with the problem and a 44 px Fix row', async () => {
      phone(true)
      setup()
      await pasteAndCheck()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      const cards = within(screen.getByRole('list', { name: /First 20 rows of your list/ })).getAllByRole('listitem').filter((item) => item.matches('li.rounded-dashboard-panel'))
      expect(cards).toHaveLength(3)
      expect(within(cards[0]).getByText('Ada Okafor')).toBeInTheDocument()
      expect(within(cards[0]).getByText('Ready')).toBeInTheDocument()
      expect(within(cards[1]).getByText('Add a first or last name.')).toBeInTheDocument()
      expect(within(cards[2]).getByText('Already a student')).toBeInTheDocument()
      const fix = within(cards[1]).getByRole('button', { name: 'Fix row 3' })
      expect(fix).toHaveClass('min-h-11')
      expect(within(cards[0]).queryByRole('button', { name: /Fix/ })).not.toBeInTheDocument()
    })

    it('fixes a row inside its card and checks again', async () => {
      phone(true)
      setup()
      await pasteAndCheck()
      fireEvent.click(screen.getByRole('button', { name: 'Fix row 3' }))
      fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Bo' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save row' }))
      await waitFor(() => expect(mocks.checkImport).toHaveBeenCalledTimes(2))
    })

    it('keeps the table from sm up', async () => {
      phone(false)
      setup()
      await pasteAndCheck()
      expect(screen.getByRole('table')).toBeInTheDocument()
    })
  })

  it('adds the ready rows, shows done with the skipped count and a View students link', async () => {
    setup()
    await pasteAndCheck()
    fireEvent.change(screen.getByLabelText('Put everyone on a course'), { target: { value: 'c-1' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Send invitations now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 student' }))
    expect(await screen.findByText('1 student added. 2 skipped.')).toBeInTheDocument()
    expect(mocks.importBatch).toHaveBeenCalledWith([expect.objectContaining({ first_name: 'Ada' })], { course_id: 'c-1', send_invitations: false })
    expect(mocks.success).toHaveBeenCalledWith('1 student added. 2 skipped.')
    expect(screen.getByRole('button', { name: 'Download the skipped rows' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View students' })).toHaveAttribute('href', '/dashboard/students')
    fireEvent.click(screen.getByRole('button', { name: 'Download the skipped rows' }))
    expect(mocks.download).toHaveBeenCalledWith(expect.stringContaining('Add a first or last name.'), 'skipped-rows.csv')
  })

  it('reports what was added when a batch fails and resumes without repeating', async () => {
    mocks.checkImport.mockResolvedValue({
      rows: Array.from({ length: 60 }, (_, index) => ({ row: index + 1, problems: [], duplicate: false })), ready: 60, need_fixing: 0, already_added: 0,
    })
    mocks.importBatch
      .mockResolvedValueOnce({ added: 50, skipped: 0, invited: 50, invitation_failed: 0, skipped_rows: [] })
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ added: 10, skipped: 0, invited: 10, invitation_failed: 0, skipped_rows: [] })
    setup()
    const text = ['first name\tlast name\temail', ...Array.from({ length: 60 }, (_, index) => `S${index}\tX\ts${index}@example.com`)].join('\n')
    await pasteAndCheck(text)
    fireEvent.click(screen.getByRole('button', { name: 'Add 60 students' }))
    expect(await screen.findByText('We added 50 students before something went wrong.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try the rest again' }))
    expect(await screen.findByText('60 students added. 0 skipped.')).toBeInTheDocument()
    expect(mocks.importBatch).toHaveBeenCalledTimes(3)
    expect(mocks.importBatch.mock.calls[2][0]).toHaveLength(10)
  })
})
