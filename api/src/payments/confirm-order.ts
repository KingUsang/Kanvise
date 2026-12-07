import { supabase } from '../lib/supabase'

/**
 * The one confirmation use case for payment-link orders (standard 08, INT-008).
 *
 * The Paystack webhook job, the return page and the reconciliation job all call
 * confirmPaymentOrder() for the same reference. It verifies the transaction with
 * Paystack, finds or creates the payer as a student, and calls the SQL
 * confirm_payment_order, which grants access exactly once. A client callback is
 * never proof of payment: only Paystack's own verify answer is.
 */

export type VerifyResult =
  | { kind: 'success'; id: string; reference: string; currency: string; requestedKobo: number; authorizationCode: string | null; last4: string | null }
  | { kind: 'failed' }
  | { kind: 'pending' }
  | { kind: 'not_found' }

export type OrderRow = {
  id: string
  school_id: string
  offer_id: string
  reference: string
  status: string
  amount_kobo: number
  payer_name: string
  payer_email: string
  payer_phone: string | null
  student_name: string | null
  student_email: string | null
  student_id: string | null
  payment_id: string | null
  lesson_id: string | null
  booking_status: string
}

export type ConfirmOutcome =
  | 'confirmed'
  | 'already_processed'
  | 'needs_review'
  | 'no_seat'
  | 'duplicate_payment'
  | 'failed_recorded'
  | 'pending'
  | 'not_found'

export type ConfirmResult = { outcome: ConfirmOutcome; orderId?: string; reason?: string }

export class ConfirmRetryableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfirmRetryableError'
  }
}

export type ConfirmDeps = {
  verify: (reference: string) => Promise<VerifyResult>
  loadOrder: (reference: string) => Promise<OrderRow | null>
  markStatus: (orderId: string, status: 'failed' | 'needs_review' | 'expired', allowedFrom: string[]) => Promise<void>
  ensureStudent: (order: OrderRow) => Promise<{ studentId: string } | { refused: 'STAFF_EMAIL' }>
  confirm: (args: {
    reference: string
    transactionId: string
    requestedKobo: number
    studentId: string
    authorizationCode: string | null
    last4: string | null
  }) => Promise<{ outcome: string; order_id?: string }>
}

export async function confirmPaymentOrder(reference: string, deps: ConfirmDeps = defaultConfirmDeps()): Promise<ConfirmResult> {
  const order = await deps.loadOrder(reference)
  if (!order) return { outcome: 'not_found' }
  if (order.status === 'successful') return { outcome: 'already_processed', orderId: order.id }
  if (['no_seat', 'duplicate_payment', 'needs_review'].includes(order.status)) {
    return { outcome: order.status as ConfirmOutcome, orderId: order.id }
  }
  if (order.status === 'expired') return { outcome: 'not_found', orderId: order.id }

  const verified = await deps.verify(reference)
  if (verified.kind === 'failed') {
    await deps.markStatus(order.id, 'failed', ['pending'])
    return { outcome: 'failed_recorded', orderId: order.id }
  }
  if (verified.kind === 'pending') return { outcome: 'pending', orderId: order.id }
  if (verified.kind === 'not_found') return { outcome: 'pending', orderId: order.id }

  if (verified.reference !== reference || verified.currency !== 'NGN') {
    await deps.markStatus(order.id, 'needs_review', ['pending', 'failed'])
    return { outcome: 'needs_review', orderId: order.id, reason: 'CURRENCY_OR_REFERENCE_MISMATCH' }
  }

  const student = await deps.ensureStudent(order)
  if ('refused' in student) {
    await deps.markStatus(order.id, 'needs_review', ['pending', 'failed'])
    return { outcome: 'needs_review', orderId: order.id, reason: student.refused }
  }

  const result = await deps.confirm({
    reference,
    transactionId: verified.id,
    requestedKobo: verified.requestedKobo,
    studentId: student.studentId,
    authorizationCode: verified.authorizationCode,
    last4: verified.last4,
  })
  return { outcome: result.outcome as ConfirmOutcome, orderId: result.order_id || order.id }
}

// ---------------------------------------------------------------------------
// Production dependencies
// ---------------------------------------------------------------------------

export async function verifyPaystackTransaction(reference: string, fetchImpl: typeof fetch = fetch): Promise<VerifyResult> {
  const secret = process.env.PAYSTACK_SECRET_KEY
  if (!secret) throw new ConfirmRetryableError('Paystack verification is not configured')
  let response: Response
  let body: any
  try {
    response = await fetchImpl(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(15_000),
    })
    body = await response.json().catch(() => null)
  } catch {
    throw new ConfirmRetryableError('Paystack verification is temporarily unavailable')
  }
  if (response.status === 404) return { kind: 'not_found' }
  if (!response.ok || !body) throw new ConfirmRetryableError(`Paystack verification returned ${response.status}`)
  if (!body.status || !body.data) return { kind: 'not_found' }
  const data = body.data
  if (data.status === 'success') {
    // With "Pass fees to customers" on, `amount` includes the card fee the payer
    // paid; `requested_amount` is what we asked for. Compare the requested amount.
    const requested = Number.isInteger(data.requested_amount) ? data.requested_amount : data.amount
    if (!Number.isInteger(requested) || requested <= 0) return { kind: 'not_found' }
    const last4 = typeof data.authorization?.last4 === 'string' && /^\d{4}$/.test(data.authorization.last4) ? data.authorization.last4 : null
    const code = data.authorization?.reusable === true && typeof data.authorization?.authorization_code === 'string'
      ? data.authorization.authorization_code : null
    return {
      kind: 'success', id: String(data.id), reference: String(data.reference), currency: String(data.currency),
      requestedKobo: requested, authorizationCode: code, last4,
    }
  }
  if (data.status === 'failed' || data.status === 'reversed') return { kind: 'failed' }
  return { kind: 'pending' }
}

function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/)
  return { first: parts[0] || 'Student', last: parts.slice(1).join(' ') }
}

export async function ensureOrderStudent(order: OrderRow, db: any = supabase): Promise<{ studentId: string } | { refused: 'STAFF_EMAIL' }> {
  const forSomeoneElse = Boolean(order.student_name?.trim())
  const offer = await db.from('payment_offers').select('created_by').eq('id', order.offer_id).maybeSingle()
  if (offer.error || !offer.data) throw new ConfirmRetryableError('Offer lookup failed')
  return ensureStudentRecord({
    schoolId: order.school_id,
    invitedBy: offer.data.created_by as string,
    name: forSomeoneElse ? order.student_name! : order.payer_name,
    email: forSomeoneElse ? order.student_email : order.payer_email,
    phone: order.payer_phone,
  }, db)
}

/** Finds or adds the student a lesson is for. A staff email of the same account is refused. */
export async function ensureStudentRecord(
  input: { schoolId: string; invitedBy: string; name: string; email: string | null | undefined; phone: string | null | undefined },
  db: any = supabase,
): Promise<{ studentId: string } | { refused: 'STAFF_EMAIL' }> {
  const name = splitName(input.name)
  const email = input.email?.trim().toLowerCase() || null
  const invitedBy = input.invitedBy
  if (email) {
    const staff = await db.from('user_profiles').select('id').ilike('email', email).limit(5)
    if (staff.error) throw new ConfirmRetryableError('Student lookup failed')
    const ids = ((staff.data || []) as Array<{ id: string }>).map((row) => row.id)
    if (ids.length > 0) {
      const members = await db.from('account_memberships').select('role, status')
        .eq('school_id', input.schoolId).in('person_id', ids).in('role', ['admin', 'tutor']).eq('status', 'active').limit(1)
      if (members.error) throw new ConfirmRetryableError('Student lookup failed')
      if ((members.data || []).length > 0) return { refused: 'STAFF_EMAIL' }
    }
    const imported = await db.rpc('import_roster_students', {
      p_school_id: input.schoolId,
      p_invited_by: invitedBy,
      p_rows: [{ row: 1, first_name: name.first, last_name: name.last, email, phone: input.phone }],
    })
    const result = Array.isArray(imported.data) ? imported.data[0] : null
    if (imported.error || !result?.ok || !result.student_profile_id) throw new ConfirmRetryableError('Could not add the student')
    return { studentId: result.student_profile_id as string }
  }

  const sequence = await db.rpc('increment_user_sequence', { p_role: 'student' })
  if (sequence.error || !sequence.data) throw new ConfirmRetryableError('ID allocation unavailable')
  const inserted = await db.from('user_profiles').insert({
    supabase_auth_id: null,
    school_id: input.schoolId,
    role: 'student',
    kanvise_user_id: `KNV-STU-${String(sequence.data).padStart(5, '0')}`,
    first_name: name.first,
    last_name: name.last,
    email: null,
    phone: input.phone,
    onboarding_status: 'not_invited',
    onboarding_source: 'admin_import',
    added_by: invitedBy,
  }).select('id').single()
  if (inserted.error || !inserted.data) throw new ConfirmRetryableError('Could not add the student')
  return { studentId: inserted.data.id as string }
}

export function defaultConfirmDeps(db: any = supabase): ConfirmDeps {
  return {
    verify: (reference) => verifyPaystackTransaction(reference),
    loadOrder: async (reference) => {
      const { data, error } = await db.from('payment_orders')
        .select('id, school_id, offer_id, reference, status, amount_kobo, payer_name, payer_email, payer_phone, student_name, student_email, student_id, payment_id, lesson_id, booking_status')
        .eq('reference', reference).maybeSingle()
      if (error) throw new ConfirmRetryableError('Order lookup failed')
      return (data as OrderRow | null) ?? null
    },
    markStatus: async (orderId, status, allowedFrom) => {
      const { error } = await db.from('payment_orders').update({ status, updated_at: new Date().toISOString() })
        .eq('id', orderId).in('status', allowedFrom)
      if (error) throw new ConfirmRetryableError('Order update failed')
    },
    ensureStudent: (order) => ensureOrderStudent(order, db),
    confirm: async ({ reference, transactionId, requestedKobo, studentId, authorizationCode, last4 }) => {
      const { data, error } = await db.rpc('confirm_payment_order', {
        p_reference: reference,
        p_transaction_id: transactionId,
        p_requested_kobo: requestedKobo,
        p_student_id: studentId,
        p_authorization_code: authorizationCode,
        p_card_last4: last4,
      })
      if (error) throw new ConfirmRetryableError(error.message || 'Confirmation failed')
      return data as { outcome: string; order_id?: string }
    },
  }
}
