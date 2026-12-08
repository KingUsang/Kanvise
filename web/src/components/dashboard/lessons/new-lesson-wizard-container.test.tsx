import { findPickers } from '@/test/open-pickers'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ session: {} as unknown, fetchLessonOptions: vi.fn(), scheduleLessons: vi.fn(), scheduleOneOffLesson: vi.fn(), checkLessonClashes: vi.fn(), fetchAllStudents: vi.fn(), fetchPayoutAccount: vi.fn(), createPaymentLink: vi.fn(), fetchAvailability: vi.fn(), fetchOpenLink: vi.fn(), fetchBookingPages: vi.fn(), createBookingPage: vi.fn() }))

vi.mock('@/lib/dashboard-session', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/dashboard-session')>()), useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lessons-api')>()),
  fetchLessonOptions: mocks.fetchLessonOptions,
  scheduleLessons: mocks.scheduleLessons,
  scheduleOneOffLesson: mocks.scheduleOneOffLesson,
  checkLessonClashes: mocks.checkLessonClashes,
}))
vi.mock('@/lib/classroom-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/classroom-api')>()), fetchOpenLink: mocks.fetchOpenLink }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()), fetchAllStudents: mocks.fetchAllStudents }))
vi.mock('@/lib/payments-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/payments-api')>()), fetchPayoutAccount: mocks.fetchPayoutAccount, createPaymentLink: mocks.createPaymentLink, fetchAvailability: mocks.fetchAvailability }))

vi.mock('@/lib/booking-pages-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/booking-pages-api')>()), fetchBookingPages: mocks.fetchBookingPages, createBookingPage: mocks.createBookingPage }))

import { fixtureCourse } from './lesson-fixtures'
import { NewLessonWizardContainer } from './new-lesson-wizard-container'

const session = (capabilities: Record<string, unknown>, active: 'admin' | 'tutor' = 'admin') => ({ isSuccess: true, isPending: false, data: { user: { id: 't-1' }, capabilities, view: { active } } })
const options = (plan: unknown = null) => ({ courses: [fixtureCourse()], defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false }, plan })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session = session({ isAdmin: true, isTutor: false, organisationType: 'centre' })
  mocks.fetchLessonOptions.mockImplementation(async (courseId = '') => options(courseId ? { course_id: courseId, status: 'active', topics: [], next: [{ topic_id: 'p-1', title: 'Factorising', student_ids: ['s-1'] }] } : null))
  mocks.checkLessonClashes.mockResolvedValue({ occurrences: 1, clashes: [] })
  mocks.fetchAllStudents.mockResolvedValue([{ id: 's-1', first_name: 'Ada', last_name: 'Obi', email: 'ada@example.com' }])
  mocks.fetchPayoutAccount.mockResolvedValue({ subaccount_code: 'ACCT_1', business_name: 'ADA OBI', bank_code: '058', account_number: '0123456789' })
  mocks.fetchAvailability.mockResolvedValue({ tutor_id: 't-1', windows: [], settings: { timezone: 'Africa/Lagos', min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 } })
  mocks.createPaymentLink.mockResolvedValue({ id: 'link-1', url: 'https://kanvise.com/pay/abc', price: { minor: 2000, currency: 'GBP', display: '£20.00' }, client_email: 'ada@example.com', emailed: false })
  mocks.fetchOpenLink.mockResolvedValue({ url: 'https://kanvise.com/join/lesson/abc' })
  mocks.scheduleOneOffLesson.mockResolvedValue({ lesson_ids: ['l-1'], first_lesson_id: 'l-1', course_id: 'hidden', count: 1 })
  mocks.fetchBookingPages.mockResolvedValue({ pages: [], hours: 'default' })
  mocks.createBookingPage.mockResolvedValue({ id: 'bp-1', url: 'https://kanvise.com/b/trial' })
})
afterEach(cleanup)

function renderContainer(props: Partial<React.ComponentProps<typeof NewLessonWizardContainer>> = {}) {
  const handlers = { onClose: vi.fn(), onCreated: vi.fn() }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NewLessonWizardContainer open {...handlers} {...props} /></QueryClientProvider>)
  return handlers
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
const typeTopic = () => fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Trial lesson' } })

/** An admin's wizard opens on One lesson; these tests are about the course path. */
async function chooseCourse() {
  fireEvent.click(await screen.findByRole('radio', { name: /Part of a course/ }))
}

async function toStudentsOfCourse() {
  fireEvent.change(await screen.findByLabelText('Course'), { target: { value: 'c-1' } })
  typeTopic()
  next()
  if (screen.queryByText('Is this lesson free or paid?')) next()
  await screen.findByRole('dialog', { name: 'Students' })
}

describe('New lesson wizard container', () => {
  it('reads nothing while closed, and the courses when opened', async () => {
    renderContainer({ open: false })
    expect(mocks.fetchLessonOptions).not.toHaveBeenCalled()
    cleanup()
    renderContainer()
    await chooseCourse()
    expect(await screen.findByLabelText('Course')).toBeInTheDocument()
    expect(mocks.fetchLessonOptions).toHaveBeenCalledWith()
  })

  it('asks an agency admin for a tutor, and nobody else', async () => {
    renderContainer()
    await chooseCourse()
    await toStudentsOfCourse()
    expect(screen.getByLabelText('Tutor')).toBeInTheDocument()
    cleanup()
    mocks.session = session({ isAdmin: true, isTutor: true, organisationType: 'independent' })
    renderContainer()
    await chooseCourse()
    await toStudentsOfCourse()
    expect(screen.queryByLabelText('Tutor')).not.toBeInTheDocument()
    cleanup()
    mocks.session = session({ isAdmin: false, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderContainer()
    await toStudentsOfCourse()
    expect(screen.queryByLabelText('Tutor')).not.toBeInTheDocument()
  })

  it('reads the plan of the chosen course for the topic chips', async () => {
    renderContainer()
    await chooseCourse()
    fireEvent.change(await screen.findByLabelText('Course'), { target: { value: 'c-1' } })
    await waitFor(() => expect(mocks.fetchLessonOptions).toHaveBeenCalledWith('c-1'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: 'Factorising' })).toBeInTheDocument()
  })

  it('locks the course when opened from a course page, and says Create a course to an admin with none', async () => {
    renderContainer({ lockedCourseId: 'c-1' })
    expect(await screen.findByText('Algebra 1')).toBeInTheDocument()
    expect(screen.queryByLabelText('Course')).not.toBeInTheDocument()
    cleanup()
    mocks.fetchLessonOptions.mockResolvedValue({ ...options(), courses: [] })
    renderContainer()
    await chooseCourse()
    expect(await screen.findByRole('link', { name: 'Create a course' })).toBeInTheDocument()
  })

  it('opens an admin on One lesson with the student list, and schedules it without a course', async () => {
    renderContainer()
    expect(await screen.findByRole('radio', { name: /One lesson/ })).toBeChecked()
    typeTopic()
    expect(screen.queryByLabelText('Repeat')).not.toBeInTheDocument()
    next()
    await screen.findByText('Is this lesson free or paid?')
    next()
    await findPickers()
    fireEvent.click(await screen.findByLabelText(/Ada Obi/))
    next()
    fireEvent.click(await screen.findByRole('button', { name: 'Create lesson' }))
    await waitFor(() => expect(mocks.scheduleOneOffLesson).toHaveBeenCalledWith(expect.objectContaining({ title: 'Trial lesson', student_ids: ['s-1'] })))
    expect(mocks.scheduleLessons).not.toHaveBeenCalled()
  })

  it('lets a free one-off lesson have nobody on it, and gives the link to share', async () => {
    renderContainer()
    await screen.findByRole('radio', { name: /One lesson/ })
    typeTopic()
    next()
    await screen.findByText('Is this lesson free or paid?')
    next()
    expect(await screen.findByText(/You'll get one link to share instead/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Create lesson' }))
    expect(await screen.findByDisplayValue('https://kanvise.com/join/lesson/abc')).toBeInTheDocument()
    expect(mocks.scheduleOneOffLesson).toHaveBeenCalledWith(expect.objectContaining({ student_ids: [], allow_empty: true }))
  })

  it('does not offer One lesson to a tutor, or when a course is fixed', async () => {
    mocks.session = session({ isAdmin: false, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderContainer()
    expect(await screen.findByLabelText('Course')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /One lesson/ })).not.toBeInTheDocument()
    cleanup()
    mocks.session = session({ isAdmin: true, isTutor: false, organisationType: 'centre' })
    renderContainer({ lockedCourseId: 'c-1' })
    expect(await screen.findByText('Algebra 1')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /One lesson/ })).not.toBeInTheDocument()
  })

  async function toPaymentStep() {
    await screen.findByRole('radio', { name: /One lesson/ })
    typeTopic()
    next()
    await screen.findByText('Is this lesson free or paid?')
  }

  /** After the price: choose Ada, then go to the review. */
  async function chooseAda() {
    fireEvent.click(await screen.findByLabelText(/Ada Obi/))
    next()
  }

  it('creates a paid one-off lesson and shows the payment link to copy', async () => {
    renderContainer()
    await toPaymentStep()
    fireEvent.click(screen.getByRole('radio', { name: 'Paid' }))
    expect(await screen.findByText(/Payments go to ADA OBI/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Currency/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Pound|GBP/ }))
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '20' } })
    expect(screen.queryByText(/naira/i)).toBeNull()
    next()
    // Nothing about the client is asked: the link screen offers to send it.
    expect(screen.queryByLabelText(/Client email/)).not.toBeInTheDocument()
    await findPickers()
    await chooseAda()
    expect(await screen.findByText('£20.00')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Create and send link|Create and get link/ }))
    await waitFor(() => expect(mocks.createPaymentLink).toHaveBeenCalledWith(expect.objectContaining({ target: 'lesson', lesson_id: 'l-1', currency: 'GBP', price: '20', client_email: 'ada@example.com' })))
    expect(await screen.findByDisplayValue('https://kanvise.com/pay/abc')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Preview' })).toHaveAttribute('href', 'https://kanvise.com/pay/abc')
    expect(screen.getByRole('button', { name: 'Send by email' })).toBeInTheDocument()
  })

  it('lets the payer pick the time: no lesson is made now, only a link', async () => {
    mocks.fetchAvailability.mockResolvedValue({ tutor_id: 't-1', windows: [{ weekday: 2, start: '14:00', end: '17:00' }], settings: { timezone: 'Africa/Lagos', min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 } })
    mocks.createPaymentLink.mockResolvedValue({ id: 'link-2', url: 'https://kanvise.com/pay/pick', price: { minor: 2000, currency: 'GBP', display: '£20.00' }, client_email: null, emailed: false })
    renderContainer()
    await toPaymentStep()
    fireEvent.click(screen.getByRole('radio', { name: 'Paid' }))
    expect(await screen.findByText(/Payments go to ADA OBI/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Currency/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Pound|GBP/ }))
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '20' } })
    const pick = await screen.findByRole('radio', { name: /Let them pick after paying/ })
    await waitFor(() => expect(pick).not.toBeDisabled())
    fireEvent.click(pick)
    fireEvent.change(screen.getByLabelText('Lesson length'), { target: { value: '45' } })
    next()
    // An agency still names the tutor; an independent tutor goes straight to the review.
    expect(await screen.findByLabelText('Tutor')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(await screen.findByText(/They pick after paying · 45 minutes/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Create and send link|Create and get link/ }))
    await waitFor(() => expect(mocks.createPaymentLink).toHaveBeenCalledWith(expect.objectContaining({ target: 'lesson', booking: 'payer_picks', booking_source: 'kanvise', duration_minutes: 45, price: '20' })))
    expect(mocks.scheduleOneOffLesson).not.toHaveBeenCalled()
    expect(await screen.findByDisplayValue('https://kanvise.com/pay/pick')).toBeInTheDocument()
  })

  it('lets a tutor with no weekly hours use "Let them pick", and says which hours apply', async () => {
    renderContainer()
    await toPaymentStep()
    fireEvent.click(screen.getByRole('radio', { name: 'Paid' }))
    const pick = await screen.findByRole('radio', { name: /Let them pick after paying/ })
    await waitFor(() => expect(screen.getByText(/Monday to Saturday, 9am to 6pm/)).toBeInTheDocument())
    expect(pick).toBeEnabled()
  })

  it('stops a paid lesson until a bank account is added', async () => {
    mocks.fetchPayoutAccount.mockResolvedValue(null)
    renderContainer()
    await toPaymentStep()
    fireEvent.click(screen.getByRole('radio', { name: 'Paid' }))
    expect(await screen.findByText('Add your bank account to get paid')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add bank account' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '5000' } })
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
  })

  it('keeps the lesson and offers the link again when the link fails', async () => {
    mocks.createPaymentLink.mockRejectedValueOnce(new Error('Add your bank account to get paid.'))
    renderContainer()
    await toPaymentStep()
    fireEvent.click(screen.getByRole('radio', { name: 'Paid' }))
    await screen.findByText(/Payments go to ADA OBI/)
    fireEvent.change(await screen.findByLabelText('Price'), { target: { value: '5000' } })
    next()
    await findPickers()
    await chooseAda()
    fireEvent.click(await screen.findByRole('button', { name: /Create and (get|send) link/ }))
    expect(await screen.findByText(/The lesson is scheduled, but/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByDisplayValue('https://kanvise.com/pay/abc')).toBeInTheDocument()
    expect(mocks.scheduleOneOffLesson).toHaveBeenCalledTimes(1)
  })
})

describe('New lesson, when the student picks the time', () => {
  const solo = () => { mocks.session = session({ isAdmin: true, isTutor: true, organisationType: 'independent' }) }

  it('makes a booking link on one screen, keeping the name, and schedules nothing', async () => {
    solo()
    const handlers = renderContainer()
    fireEvent.change(await screen.findByLabelText('Lesson topic'), { target: { value: 'Trial lesson' } })
    fireEvent.click(screen.getByRole('radio', { name: 'The student' }))
    expect(screen.getByLabelText('Lesson name')).toHaveValue('Trial lesson')
    expect(await screen.findByText(/Monday to Saturday, 9am to 6pm/)).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /Part of a course/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '30 min' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    expect(await screen.findByDisplayValue('https://kanvise.com/b/trial')).toBeInTheDocument()
    expect(mocks.createBookingPage).toHaveBeenCalledWith({ title: 'Trial lesson', duration_minutes: 30 })
    expect(mocks.scheduleOneOffLesson).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(handlers.onClose).toHaveBeenCalled()
    expect(handlers.onCreated).not.toHaveBeenCalled()
  })

  it('holds a paid link until there is a bank account', async () => {
    solo()
    mocks.fetchPayoutAccount.mockResolvedValue(null)
    renderContainer({ startWho: 'student' })
    fireEvent.change(await screen.findByLabelText('Lesson name'), { target: { value: 'Trial lesson' } })
    fireEvent.click(screen.getByRole('button', { name: 'Paid' }))
    expect(await screen.findByRole('button', { name: 'Add bank account' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    expect(mocks.createBookingPage).not.toHaveBeenCalled()
  })

  it('is not offered to someone who does not teach, or from a calendar slot', async () => {
    renderContainer()
    await screen.findByLabelText('Lesson topic')
    expect(screen.queryByRole('radio', { name: 'The student' })).not.toBeInTheDocument()
    cleanup()
    solo()
    renderContainer({ slot: { date: '2027-01-12', start: '14:00' } })
    await screen.findByLabelText('Lesson topic')
    expect(screen.queryByRole('radio', { name: 'The student' })).not.toBeInTheDocument()
  })
})
