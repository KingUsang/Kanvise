import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, type MemoryDb } from '../test/memory-db'

const h = vi.hoisted(() => ({
  db: null as any,
  sendInvitation: vi.fn(),
  sendReceipt: vi.fn(),
  enqueue: vi.fn(),
  saveZone: vi.fn(async () => true),
}))
vi.mock('../lib/person-timezone', () => ({ saveBrowserTimezone: h.saveZone }))
vi.mock('../lib/supabase', () => ({ supabase: { from: (...args: any[]) => h.db.from(...args), rpc: (...args: any[]) => h.db.rpc(...args) } }))
vi.mock('../lib/analytics', () => ({ trackForProfile: vi.fn(), trackServerEvent: vi.fn() }))
vi.mock('../jobs/durable-jobs', () => ({ durableJobStore: { enqueue: h.enqueue } }))
vi.mock('../emails/send-student-invitation', () => ({ sendStudentInvitation: h.sendInvitation }))
vi.mock('../emails/send-payment-link', () => ({ sendPaymentReceiptEmail: h.sendReceipt, sendPaymentBookingEmail: vi.fn() }))
vi.mock('../emails/ics', () => ({ buildIcs: vi.fn() }))
vi.mock('../lib/lesson-links', () => ({ ensureLessonLink: vi.fn() }))
vi.mock('../notifications/service', () => ({ deliverNotification: vi.fn() }))

import { handlePaymentOrderConfirmed, handlePaymentStudentInvitation, PAYMENT_STUDENT_INVITATION_JOB } from './order-confirmed-job'
import { confirmPaymentOrder, type ConfirmDeps, type OrderRow } from './confirm-order'

const ORDER = 'order-1'
const SCHOOL = 'school-1'
const STUDENT = 'student-1'

function seed(over: { student?: Record<string, unknown>; memberships?: Array<Record<string, unknown>> } = {}) {
  const db = createMemoryDb({
    payment_orders: [{
      id: ORDER, school_id: SCHOOL, offer_id: 'offer-1', reference: 'ref-1', status: 'successful', payer_name: 'Ada Parent',
      payer_email: 'parent@example.test', student_id: STUDENT, lesson_id: null, booking_status: 'none',
      price_minor: 5000, price_currency: 'NGN', amount_kobo: 5000, paid_at: '2026-12-01T10:00:00Z',
    }],
    payment_offers: [{ id: 'offer-1', title: 'WAEC Physics', tutor_id: 'tutor-1', created_by: 'tutor-1' }],
    schools: [{ id: SCHOOL, name: 'Kanvise Demo School' }],
    user_profiles: [
      { id: 'tutor-1', first_name: 'Amara', last_name: 'Okafor' },
      { id: STUDENT, first_name: 'Ada', last_name: 'Parent', email: 'parent@example.test', supabase_auth_id: null, onboarding_status: 'not_invited', ...over.student },
    ],
    account_memberships: over.memberships || [],
    account_invitations: [],
  })
  db.rpcHandlers.issue_account_invitation = (args: any, memory: MemoryDb) => {
    const rows = (memory as any).tables.account_invitations
    const row = {
      id: `inv-${rows.length + 1}`, school_id: args.p_school_id, role: args.p_role, email: args.p_email,
      student_profile_id: args.p_student_profile_id, metadata: args.p_metadata, status: 'pending', token_hash: args.p_token_hash,
    }
    rows.push(row)
    return { data: { invitation_id: row.id, expires_at: args.p_expires_at } }
  }
  h.db = db
  return db
}

const tables = (db: MemoryDb) => (db as any).tables as Record<string, any[]>

beforeEach(() => {
  process.env.FRONTEND_URL = 'https://kanvise.test'
  h.sendInvitation.mockReset().mockResolvedValue({ id: 'email-1', provider: 'test' })
  h.sendReceipt.mockReset().mockResolvedValue({ id: 'receipt-1', provider: 'test' })
  h.enqueue.mockReset().mockResolvedValue('job-1')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('payment student invitation job', () => {
  it('sends one invitation with a single-use link to the student email, and not again on a repeat run', async () => {
    const db = seed()
    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation).toHaveBeenCalledOnce()
    const sent = h.sendInvitation.mock.calls[0][0]
    expect(sent).toMatchObject({ to: 'parent@example.test', invitedByName: 'Amara Okafor', schoolName: 'Kanvise Demo School', programmeName: 'WAEC Physics', idempotencyKey: `payment-student-invitation:${ORDER}` })
    const token = decodeURIComponent(new URL(sent.inviteUrl).searchParams.get('token') || '')
    expect(token).toHaveLength(43)
    const [invitation] = tables(db).account_invitations
    expect(invitation.token_hash).not.toBe(token)
    expect(invitation.student_profile_id).toBe(STUDENT)
    expect(invitation.metadata.payment_order_id).toBe(ORDER)
    expect(invitation.metadata.email_sent_at).toBeTruthy()

    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation).toHaveBeenCalledOnce()
    expect(tables(db).account_invitations).toHaveLength(1)
  })

  it('sends to the student email when someone else paid', async () => {
    seed({ student: { first_name: 'Tobi', email: 'tobi@example.test' } })
    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation.mock.calls[0][0].to).toBe('tobi@example.test')
  })

  it('retries a failed send and ends with exactly one sent invitation', async () => {
    const db = seed()
    h.sendInvitation.mockRejectedValueOnce(new Error('provider down'))
    await expect(handlePaymentStudentInvitation(ORDER)).rejects.toThrow('provider down')
    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation).toHaveBeenCalledTimes(2)
    expect(tables(db).account_invitations.filter((row) => row.metadata.email_sent_at)).toHaveLength(1)
  })

  it.each([
    ['a student who already has a sign-in', { student: { supabase_auth_id: 'auth-1' } }],
    ['a student who already finished onboarding', { student: { onboarding_status: 'active' } }],
    ['a student with no email', { student: { email: null } }],
  ])('skips %s', async (_label, over) => {
    const db = seed(over as any)
    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation).not.toHaveBeenCalled()
    expect(tables(db).account_invitations).toHaveLength(0)
  })

  it('invites a student whose only tie to the school is the learner membership the payment added', async () => {
    const db = seed({ memberships: [{ id: 'm1', school_id: SCHOOL, person_id: STUDENT, status: 'active', role: 'learner' }] })
    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation).toHaveBeenCalledOnce()
    expect(tables(db).account_invitations).toHaveLength(1)
  })

  it('does nothing for an order that is not paid', async () => {
    const db = seed()
    tables(db).payment_orders[0].status = 'pending'
    await handlePaymentStudentInvitation(ORDER)
    expect(h.sendInvitation).not.toHaveBeenCalled()
  })
})

describe('payment confirmation is unaffected by the invitation', () => {
  it('queues the invitation as its own job from the receipt job', async () => {
    seed()
    await handlePaymentOrderConfirmed(ORDER)
    expect(h.sendReceipt).toHaveBeenCalledOnce()
    expect(h.enqueue).toHaveBeenCalledWith(expect.objectContaining({ jobType: PAYMENT_STUDENT_INVITATION_JOB, dedupeKey: `${PAYMENT_STUDENT_INVITATION_JOB}:${ORDER}` }))
    expect(h.sendInvitation).not.toHaveBeenCalled()
  })

  it('gives the student the paying browser\'s time zone, unless the payer named someone else', async () => {
    const db = seed()
    tables(db).payment_orders[0].payer_timezone = 'Europe/London'
    await handlePaymentOrderConfirmed(ORDER)
    expect(h.saveZone).toHaveBeenCalledWith(STUDENT, 'Europe/London')
    h.saveZone.mockClear()
    tables(db).payment_orders[0].student_email = 'child@example.test'
    await handlePaymentOrderConfirmed(ORDER)
    expect(h.saveZone).not.toHaveBeenCalled()
  })

  it('sends no receipt or invitation when the picked time is already booked', async () => {
    const db = seed()
    tables(db).payment_offers[0].booking = 'payer_picks'
    tables(db).payment_orders[0].booking_status = 'booked'
    await handlePaymentOrderConfirmed(ORDER)
    expect(h.sendReceipt).not.toHaveBeenCalled()
    expect(h.enqueue).not.toHaveBeenCalled()
  })

  it('still sends the receipt when queueing fails, then retries the job', async () => {
    seed()
    h.enqueue.mockRejectedValueOnce(new Error('queue down'))
    await expect(handlePaymentOrderConfirmed(ORDER)).rejects.toThrow('queue down')
    expect(h.sendReceipt).toHaveBeenCalledOnce()
  })

  it('a failed invitation send leaves the order paid and confirmation intact', async () => {
    const db = seed()
    h.sendInvitation.mockRejectedValue(new Error('provider down'))
    await expect(handlePaymentStudentInvitation(ORDER)).rejects.toThrow('provider down')
    expect(tables(db).payment_orders[0].status).toBe('successful')

    const order: OrderRow = { id: ORDER, school_id: SCHOOL, offer_id: 'offer-1', reference: 'ref-1', status: 'pending', amount_kobo: 5000, payer_name: 'Ada Parent', payer_email: 'parent@example.test', payer_phone: null, student_name: null, student_email: null, student_id: null, payment_id: null, lesson_id: null, booking_status: 'none' }
    const deps: ConfirmDeps = {
      verify: async () => ({ kind: 'success', id: 'tx', reference: 'ref-1', currency: 'NGN', requestedKobo: 5000, authorizationCode: null, last4: null }),
      loadOrder: async () => order,
      markStatus: async () => {},
      ensureStudent: async () => ({ studentId: STUDENT }),
      confirm: async () => ({ outcome: 'confirmed', order_id: ORDER }),
    }
    expect(await confirmPaymentOrder('ref-1', deps)).toEqual({ outcome: 'confirmed', orderId: ORDER })
  })
})
