import { supabase } from '../lib/supabase'
import { sendPaymentBookingEmail, sendPaymentReceiptEmail } from '../emails/send-payment-link'
import { buildIcs } from '../emails/ics'
import { ensureLessonLink } from '../lib/lesson-links'
import type { DurableJobHandlers } from '../jobs/durable-jobs'
import { formatMinor, type PriceCurrency } from './money'
import { bookUrl, bookingToken } from './tokens'
import { deliverNotification } from '../notifications/service'
import { durableJobStore } from '../jobs/durable-jobs'
import { createAccountInvitation } from '../lib/account-invitations'
import { sendStudentInvitation } from '../emails/send-student-invitation'
import { saveBrowserTimezone } from '../lib/person-timezone'
import { readerTimeZone, resolveAccountTimeZone } from '../emails/format-email-time'

/**
 * Runs after a payment link order is confirmed (queued by confirm_payment_order).
 * It sends the receipt with the one next step: join the lesson, or pick a time.
 * It is safe to run twice: the email idempotency key is the order id.
 */
export const PAYMENT_ORDER_CONFIRMED_JOB = 'payment_order_confirmed'

const db = supabase as any

export async function handlePaymentOrderConfirmed(orderId: string) {
  const { data: order, error } = await db.from('payment_orders')
    .select('id, school_id, offer_id, reference, status, payer_name, payer_email, payer_timezone, student_email, student_id, lesson_id, booking_status, price_minor, price_currency, amount_kobo, paid_at')
    .eq('id', orderId).maybeSingle()
  if (error) throw error
  if (!order || order.status !== 'successful') return
  // The paying browser's zone becomes the student's, unless the payer named someone else to take the lesson.
  if (order.student_id && (!order.student_email || order.student_email === order.payer_email)) {
    await saveBrowserTimezone(order.student_id, order.payer_timezone)
  }

  const { data: offer, error: offerError } = await db.from('payment_offers')
    .select('title, tutor_id, created_by, booking').eq('id', order.offer_id).maybeSingle()
  if (offerError) throw offerError
  if (!offer) return
  // They picked a time and it is booked: the booking email is their one email, receipt included.
  const bookedAlready = offer.booking === 'payer_picks' && order.booking_status === 'booked'
  const [{ data: school }, { data: tutor }, { data: student }, accountZone] = await Promise.all([
    db.from('schools').select('name').eq('id', order.school_id).maybeSingle(),
    db.from('user_profiles').select('first_name, last_name').eq('id', offer.tutor_id).maybeSingle(),
    order.student_id ? db.from('user_profiles').select('supabase_auth_id').eq('id', order.student_id).maybeSingle() : Promise.resolve({ data: null }),
    resolveAccountTimeZone(order.school_id),
  ])
  const tutorName = [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor'
  const frontend = (process.env.FRONTEND_URL || '').replace(/\/$/, '')

  // The account invitation is its own job, so it can fail and retry alone. If
  // queueing it fails, the receipt still goes out and the error is raised after,
  // so this job retries (the dedupe key makes the queueing safe to repeat).
  let queueError: unknown = null
  try {
    // Someone booking a time needs no account: the join link works without one.
    if (!bookedAlready) await durableJobStore.enqueue({
      jobType: PAYMENT_STUDENT_INVITATION_JOB, dedupeKey: `${PAYMENT_STUDENT_INVITATION_JOB}:${order.id}`,
      payload: { orderId: order.id, schoolId: order.school_id },
    })
  } catch (error) {
    queueError = error
  }

  // Kanvise's dashboard only opens for someone with an account; a payer without one gets no button rather than a page
  // they can't open.
  let actionUrl: string | undefined = student?.supabase_auth_id ? `${frontend}/dashboard` : undefined
  let actionLabel: string | undefined = actionUrl ? 'Open Kanvise' : undefined
  let startsAt: string | null = null

  if (order.booking_status === 'awaiting') {
    actionUrl = bookUrl(bookingToken(order.id))
    actionLabel = 'Pick your time'
  } else if (order.lesson_id && order.student_id) {
    const { data: lesson, error: lessonError } = await db.from('live_classes').select('scheduled_at, timezone').eq('id', order.lesson_id).eq('school_id', order.school_id).maybeSingle()
    if (lessonError) throw lessonError
    const link = await ensureLessonLink({ schoolId: order.school_id, actorId: offer.created_by, lessonId: order.lesson_id, personId: order.student_id, role: 'student' })
    actionUrl = link.url
    actionLabel = 'Join your lesson'
    if (lesson) startsAt = lesson.scheduled_at
  }

  const price = formatMinor(Number(order.price_minor), order.price_currency as PriceCurrency)
  if (!bookedAlready) await sendPaymentReceiptEmail({
    to: order.payer_email,
    idempotencyKey: `payment-receipt:${order.id}`,
    payerName: order.payer_name,
    tutorName,
    schoolName: school?.name || 'Kanvise',
    title: offer.title,
    price,
    paymentReference: order.reference,
    paidAt: order.paid_at,
    ...(actionUrl ? { actionUrl, actionLabel } : {}),
    startsAt,
    timeZone: readerTimeZone(order.payer_timezone, accountZone),
    senderName: school?.name || null,
  })

  // Tell the tutor and the account's admins. A failure here must not fail the receipt, so it is logged only.
  try {
    const staffIds = [...new Set<string>([offer.tutor_id, offer.created_by].filter(Boolean))]
    const body = `${order.payer_name} paid ${price} for ${offer.title}.`
    // Emailed too (doc: nobody on the teaching side was emailed when money came in).
    await deliverNotification({
      schoolId: order.school_id, event: 'payment_received', recipients: { staffIds },
      title: 'Payment received', body, relatedEntityType: 'payment_order', relatedEntityId: order.id,
      emailInput: (recipient) => ({
        firstName: recipient.firstName, payerName: order.payer_name, title: offer.title, price,
        paidAt: order.paid_at, reference: order.reference, paymentsUrl: `${frontend}/dashboard/payments`,
      }),
      push: { body, url: '/dashboard/payments' },
    })
  } catch (error) {
    console.error('[payments] Could not notify the tutor of a payment', { orderId: order.id, message: error instanceof Error ? error.message : 'unknown' })
  }
  if (queueError) throw queueError
}

export const PAYMENT_STUDENT_INVITATION_JOB = 'payment_student_invitation'

/**
 * Invites the student of a paid order to create their Kanvise account. It is
 * skipped when the student already has an account or a membership here. The
 * link is a normal single-use account invitation; only its hash is stored, so
 * a record whose email is marked sent is never issued again (that would revoke
 * the link already in the inbox).
 */
export async function handlePaymentStudentInvitation(orderId: string) {
  const { data: order, error } = await db.from('payment_orders')
    .select('id, school_id, offer_id, status, student_id').eq('id', orderId).maybeSingle()
  if (error) throw error
  if (!order || order.status !== 'successful' || !order.student_id) return
  const { data: offer, error: offerError } = await db.from('payment_offers')
    .select('title, tutor_id, created_by').eq('id', order.offer_id).maybeSingle()
  if (offerError) throw offerError
  if (!offer) return
  await inviteStudent({
    schoolId: order.school_id, studentId: order.student_id, invitedBy: offer.created_by, tutorId: offer.tutor_id, title: offer.title,
    source: { key: 'payment_order_id', id: order.id }, idempotencyKey: `payment-student-invitation:${order.id}`,
  })
}

/** One account invitation per `source` (an order or a booking), and none for someone already on Kanvise here. */
export async function inviteStudent(input: {
  schoolId: string
  studentId: string
  invitedBy: string
  tutorId: string
  title: string
  source: { key: 'payment_order_id' | 'lesson_booking_id'; id: string }
  idempotencyKey: string
}) {
  const { data: student, error: studentError } = await db.from('user_profiles')
    .select('id, first_name, last_name, email, supabase_auth_id, onboarding_status').eq('id', input.studentId).maybeSingle()
  if (studentError) throw studentError
  const email = typeof student?.email === 'string' ? student.email.trim().toLowerCase() : ''
  if (!student || !email) return
  if (student.supabase_auth_id || student.onboarding_status === 'active') return

  // No membership check here: adding a paid-for student to the school gives
  // them an active learner membership before this job runs, so a membership
  // says nothing about whether they can sign in. The sign-in and onboarding
  // checks above are what tell us they already have an account.

  const { data: earlier, error: earlierError } = await db.from('account_invitations')
    .select('id, metadata').eq('school_id', input.schoolId).eq('student_profile_id', student.id).eq('role', 'student')
  if (earlierError) throw earlierError
  const alreadySent = ((earlier || []) as Array<{ metadata: Record<string, unknown> | null }>)
    .some((row) => row.metadata?.[input.source.key] === input.source.id && Boolean(row.metadata?.email_sent_at))
  if (alreadySent) return

  const frontend = (process.env.FRONTEND_URL || '').replace(/\/$/, '')
  if (!frontend) throw new Error('FRONTEND_URL is not configured')
  const [{ data: school }, { data: tutor }] = await Promise.all([
    db.from('schools').select('name').eq('id', input.schoolId).maybeSingle(),
    db.from('user_profiles').select('first_name, last_name').eq('id', input.tutorId).maybeSingle(),
  ])
  const invitedByName = [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor'
  const schoolName = school?.name || 'Kanvise'
  const metadata = {
    first_name: student.first_name || '', last_name: student.last_name || '', school_name: schoolName,
    programme_name: input.title, invited_by_name: invitedByName, app_url: frontend, [input.source.key]: input.source.id,
  }

  const durable = await createAccountInvitation({
    schoolId: input.schoolId, invitedBy: input.invitedBy, role: 'student', email, studentProfileId: student.id, metadata,
  })
  await sendStudentInvitation({
    to: email,
    inviteUrl: `${frontend}/invite?token=${encodeURIComponent(durable.token)}`,
    invitedByName, schoolName, programmeName: input.title, expiresAt: durable.expiresAt,
    idempotencyKey: input.idempotencyKey,
  })
  // Only marks the record. If this write fails the invitation was still sent, so it is logged, not retried.
  try {
    const { error: markError } = await db.from('account_invitations')
      .update({ metadata: { ...metadata, email_sent_at: new Date().toISOString() } }).eq('id', durable.invitation.id)
    if (markError) throw markError
  } catch (markError) {
    console.error('[payments] Could not mark the student invitation as sent', { source: input.source.id, message: markError instanceof Error ? markError.message : 'unknown' })
  }
}

export const PAYMENT_BOOKING_CONFIRMED_JOB = 'payment_booking_confirmed'
export const PAYMENT_BOOKING_CANCELLED_JOB = 'payment_booking_cancelled'

type BookingContext = Awaited<ReturnType<typeof loadBookingContext>>

async function loadBookingContext(orderId: string, lessonId: string) {
  const { data: order, error } = await db.from('payment_orders')
    .select('id, school_id, offer_id, payer_name, payer_email, payer_timezone, student_id, price_minor, price_currency, reference').eq('id', orderId).maybeSingle()
  if (error) throw error
  if (!order) return null
  const [{ data: offer }, { data: lesson }] = await Promise.all([
    db.from('payment_offers').select('title, tutor_id, created_by').eq('id', order.offer_id).maybeSingle(),
    db.from('live_classes').select('id, scheduled_at, duration_minutes, timezone').eq('id', lessonId).eq('school_id', order.school_id).maybeSingle(),
  ])
  if (!offer || !lesson) return null
  const [{ data: tutor }, { data: school }, accountZone] = await Promise.all([
    db.from('user_profiles').select('first_name, last_name, email, timezone').eq('id', offer.tutor_id).maybeSingle(),
    db.from('schools').select('name').eq('id', order.school_id).maybeSingle(),
    resolveAccountTimeZone(order.school_id),
  ])
  const tutorName = [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor'
  return {
    order, offer, lesson, tutor, tutorName, startsAt: lesson.scheduled_at as string, senderName: (school?.name as string) || null,
    payerZone: readerTimeZone(order.payer_timezone, accountZone), tutorZone: readerTimeZone(tutor?.timezone, accountZone),
  }
}

export function calendarFor(context: { lesson: { id: string; scheduled_at: string; duration_minutes: number }; offer: { title: string }; tutorName: string }, attendeeEmail: string, url: string, cancel: boolean) {
  return buildIcs({
    uid: context.lesson.id, startsAt: new Date(context.lesson.scheduled_at), durationMinutes: context.lesson.duration_minutes,
    title: context.offer.title, description: `Lesson with ${context.tutorName} on Kanvise.`, url,
    organizerName: context.tutorName, organizerEmail: (process.env.EMAIL_FROM || '').match(/<([^>]+)>/)?.[1] || process.env.EMAIL_FROM || 'info@kanvise.com',
    attendeeEmail, sequence: cancel ? 1 : 0, cancel,
  })
}

/** Booked: the payer gets the join link and a calendar invite; the tutor gets the invite too. */
export async function handlePaymentBookingConfirmed(orderId: string, lessonId: string) {
  const context = await loadBookingContext(orderId, lessonId)
  if (!context || !context.order.student_id) return
  const link = await ensureLessonLink({ schoolId: context.order.school_id, actorId: context.offer.created_by, lessonId, personId: context.order.student_id, role: 'student' })
  const frontend = (process.env.FRONTEND_URL || '').replace(/\/$/, '')
  await sendPaymentBookingEmail({
    to: context.order.payer_email, idempotencyKey: `payment-booking:${orderId}:${lessonId}:payer`, kind: 'confirmed', audience: 'payer',
    firstName: context.order.payer_name, title: context.offer.title, tutorName: context.tutorName, otherName: context.order.payer_name,
    startsAt: context.startsAt, timeZone: context.payerZone, senderName: context.senderName, actionUrl: link.url, actionLabel: 'Join your lesson',
    manageUrl: bookUrl(bookingToken(orderId)),
    paidText: `${formatMinor(Number(context.order.price_minor), context.order.price_currency as PriceCurrency)} (reference ${context.order.reference})`,
    attachments: [calendarFor(context, context.order.payer_email, link.url, false)],
  })
  if (context.tutor?.email) {
    const url = `${frontend}/dashboard/lessons/${lessonId}`
    await sendPaymentBookingEmail({
      to: context.tutor.email, idempotencyKey: `payment-booking:${orderId}:${lessonId}:tutor`, kind: 'confirmed', audience: 'tutor',
      firstName: context.tutorName, title: context.offer.title, tutorName: context.tutorName, otherName: context.order.payer_name,
      startsAt: context.startsAt, timeZone: context.tutorZone, senderName: context.senderName, actionUrl: url, actionLabel: 'Open the lesson', attachments: [calendarFor(context, context.tutor.email, url, false)],
    })
  }
}

/** The payer cancelled: tell both, update both calendars, and point the payer back to the booking page. */
export async function handlePaymentBookingCancelled(orderId: string, lessonId: string) {
  const context = await loadBookingContext(orderId, lessonId)
  if (!context) return
  const book = bookUrl(bookingToken(orderId))
  await sendPaymentBookingEmail({
    to: context.order.payer_email, idempotencyKey: `payment-booking-cancelled:${orderId}:${lessonId}:payer`, kind: 'cancelled', audience: 'payer',
    firstName: context.order.payer_name, title: context.offer.title, tutorName: context.tutorName, otherName: context.order.payer_name,
    startsAt: context.startsAt, timeZone: context.payerZone, senderName: context.senderName, actionUrl: book, actionLabel: 'Pick a new time', attachments: [calendarFor(context, context.order.payer_email, book, true)],
  })
  if (context.tutor?.email) {
    await sendPaymentBookingEmail({
      to: context.tutor.email, idempotencyKey: `payment-booking-cancelled:${orderId}:${lessonId}:tutor`, kind: 'cancelled', audience: 'tutor',
      firstName: context.tutorName, title: context.offer.title, tutorName: context.tutorName, otherName: context.order.payer_name,
      startsAt: context.startsAt, timeZone: context.tutorZone, senderName: context.senderName, actionUrl: `${(process.env.FRONTEND_URL || '').replace(/\/$/, '')}/dashboard/payments`, actionLabel: 'Open Payments',
      attachments: [calendarFor(context, context.tutor.email, book, true)],
    })
  }
}

/** Paid but no time picked after 24 hours: one reminder, once. */
export async function runBookingReminders(now = new Date()) {
  const { data, error } = await db.from('payment_orders')
    .select('id, school_id, offer_id, payer_name, payer_email').eq('status', 'successful').eq('booking_status', 'awaiting')
    .is('booking_reminder_sent_at', null).lt('paid_at', new Date(now.getTime() - 24 * 3_600_000).toISOString()).limit(50)
  if (error) throw error
  for (const order of (data || []) as Array<{ id: string; school_id: string; offer_id: string; payer_name: string; payer_email: string }>) {
    const { data: offer } = await db.from('payment_offers').select('title, tutor_id').eq('id', order.offer_id).maybeSingle()
    if (!offer) continue
    const { data: tutor } = await db.from('user_profiles').select('first_name, last_name').eq('id', offer.tutor_id).maybeSingle()
    const tutorName = [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'your tutor'
    const { data: school } = await db.from('schools').select('name').eq('id', order.school_id).maybeSingle()
    await sendPaymentBookingEmail({
      senderName: school?.name || null,
      to: order.payer_email, idempotencyKey: `payment-booking-reminder:${order.id}`, kind: 'pick_reminder', audience: 'payer',
      firstName: order.payer_name, title: offer.title, tutorName, otherName: order.payer_name, startsAt: null,
      actionUrl: bookUrl(bookingToken(order.id)), actionLabel: 'Pick your time',
    })
    await db.from('payment_orders').update({ booking_reminder_sent_at: now.toISOString() }).eq('id', order.id)
  }
}

export const paymentJobHandlers: DurableJobHandlers = {
  [PAYMENT_BOOKING_CONFIRMED_JOB]: async (job) => handlePaymentBookingConfirmed(String(job.payload.orderId), String(job.payload.lessonId)),
  [PAYMENT_BOOKING_CANCELLED_JOB]: async (job) => handlePaymentBookingCancelled(String(job.payload.orderId), String(job.payload.lessonId)),
  [PAYMENT_STUDENT_INVITATION_JOB]: async (job) => handlePaymentStudentInvitation(String(job.payload.orderId)),
  [PAYMENT_ORDER_CONFIRMED_JOB]: async (job) => handlePaymentOrderConfirmed(String(job.payload.orderId)),
}
