import { supabase } from '../lib/supabase'
import { sendPaymentBookingEmail } from '../emails/send-payment-link'
import { ensureLessonLink } from '../lib/lesson-links'
import { lessonWords } from '../lib/join-links'
import type { DurableJobHandlers } from '../jobs/durable-jobs'
import { bookUrl, lessonBookingToken } from './tokens'
import { calendarFor, inviteStudent } from './order-confirmed-job'

/** Emails for lessons booked through a free booking link (queued by book_free_lesson and cancel_free_booking). */

const db = supabase as any

async function load(bookingId: string, lessonId: string) {
  const { data: booking, error } = await db.from('lesson_bookings').select('id, school_id, page_id, student_id, booker_name, booker_email').eq('id', bookingId).maybeSingle()
  if (error) throw error
  if (!booking) return null
  const [{ data: page }, { data: lesson }] = await Promise.all([
    db.from('booking_pages').select('title, tutor_id, created_by').eq('id', booking.page_id).maybeSingle(),
    db.from('live_classes').select('id, scheduled_at, duration_minutes, timezone').eq('id', lessonId).eq('school_id', booking.school_id).maybeSingle(),
  ])
  if (!page || !lesson) return null
  const { data: tutor } = await db.from('user_profiles').select('first_name, last_name, email').eq('id', page.tutor_id).maybeSingle()
  const tutorName = [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor'
  const zone = lesson.timezone || 'UTC'
  const words = lessonWords(lesson.scheduled_at, zone)
  return { booking, offer: page, lesson, tutor, tutorName, whenText: `${words.weekday} at ${words.time} (${zone})` }
}

const frontend = () => (process.env.FRONTEND_URL || '').replace(/\/$/, '')

export async function handleFreeBookingConfirmed(bookingId: string, lessonId: string) {
  const context = await load(bookingId, lessonId)
  if (!context) return
  const { booking, offer } = context
  const link = await ensureLessonLink({ schoolId: booking.school_id, actorId: offer.created_by, lessonId, personId: booking.student_id, role: 'student' })
  const common = { title: offer.title, tutorName: context.tutorName, otherName: booking.booker_name, whenText: context.whenText, kind: 'confirmed' as const, free: true }
  await sendPaymentBookingEmail({
    ...common, to: booking.booker_email, idempotencyKey: `free-booking:${bookingId}:${lessonId}:booker`, audience: 'payer', firstName: booking.booker_name,
    actionUrl: link.url, actionLabel: 'Join your lesson', manageUrl: bookUrl(lessonBookingToken(bookingId)),
    attachments: [calendarFor(context, booking.booker_email, link.url, false)],
  })
  if (context.tutor?.email) {
    const url = `${frontend()}/dashboard/lessons/${lessonId}`
    await sendPaymentBookingEmail({
      ...common, to: context.tutor.email, idempotencyKey: `free-booking:${bookingId}:${lessonId}:tutor`, audience: 'tutor', firstName: context.tutorName,
      actionUrl: url, actionLabel: 'Open lesson', attachments: [calendarFor(context, context.tutor.email, url, false)],
    })
  }
  // The invitation to a Kanvise account is last: the lesson link above works without one.
  await inviteStudent({
    schoolId: booking.school_id, studentId: booking.student_id, invitedBy: offer.created_by, tutorId: offer.tutor_id, title: offer.title,
    source: { key: 'lesson_booking_id', id: bookingId }, idempotencyKey: `free-booking-invitation:${bookingId}`,
  })
}

export async function handleFreeBookingCancelled(bookingId: string, lessonId: string) {
  const context = await load(bookingId, lessonId)
  if (!context) return
  const { booking, offer } = context
  const again = bookUrl(lessonBookingToken(bookingId))
  const common = { title: offer.title, tutorName: context.tutorName, otherName: booking.booker_name, whenText: context.whenText, kind: 'cancelled' as const, free: true }
  await sendPaymentBookingEmail({
    ...common, to: booking.booker_email, idempotencyKey: `free-booking-cancelled:${bookingId}:${lessonId}:booker`, audience: 'payer', firstName: booking.booker_name,
    actionUrl: again, actionLabel: 'Pick a new time', attachments: [calendarFor(context, booking.booker_email, again, true)],
  })
  if (context.tutor?.email) {
    await sendPaymentBookingEmail({
      ...common, to: context.tutor.email, idempotencyKey: `free-booking-cancelled:${bookingId}:${lessonId}:tutor`, audience: 'tutor', firstName: context.tutorName,
      actionUrl: `${frontend()}/dashboard/lessons`, actionLabel: 'Open Lessons', attachments: [calendarFor(context, context.tutor.email, again, true)],
    })
  }
}

export const freeBookingJobHandlers: DurableJobHandlers = {
  free_booking_confirmed: async (job) => handleFreeBookingConfirmed(String(job.payload.bookingId), String(job.payload.lessonId)),
  free_booking_cancelled: async (job) => handleFreeBookingCancelled(String(job.payload.bookingId), String(job.payload.lessonId)),
}
