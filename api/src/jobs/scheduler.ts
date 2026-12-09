import cron, { type ScheduledTask } from 'node-cron'
import { runBookingReminders } from '../payments/order-confirmed-job'
import { runAssignmentDeadlineJob, runMockPublicationJob, runSummaryToWriteJob, runTimetableMaterializationJob, runTutorLessonStartReminderJob } from './runners'
import { runLessonAlertsJob } from './lesson-alerts'
import { runLessonAutoEnd, runRecordingRetention } from './lesson-auto-end'
import { runLiveClassRecordingJob } from './live-class-recording'
import { runKaviDailyUsageRollup, runKaviExpiredDraftSweep } from '../kavi/jobs/maintenance'
import { runKaviRecordingDurableJobs } from '../kavi/jobs/recording-summary'
import { reconcileInactivePlugNmeetClasses } from '../plugnmeet/room-lifecycle'
import { runGeneralDurableJobs } from './general-jobs'
import { runPaymentReconciliation } from '../payments/reconcile'
import { runCalendlySync } from '../calendly/push'
import { getRateToNaira } from '../payments/fx'
import { runUploadOrphanSweep } from './storage-cleanup'
import { runEarlyAccessNudgeJob } from './early-access-nudges'
import { createLeasedJob, databaseSchedulerLease } from './scheduler-lease'
import { workerId } from './durable-jobs'
import { purgeUnsubscribeTokens } from '../notifications/unsubscribe'
import { runPresentationRecoveryJob } from '../slides/presentation-processor'

// Each scheduled job runs only while this process holds its database lease, so
// a second API process skips the tick instead of duplicating the work (DEV-ARC-007).
const createGuardedJob = (name: string, job: () => Promise<unknown>) =>
  createLeasedJob(name, job, { lease: databaseSchedulerLease, holder: workerId })

export function startScheduledJobs() {
  const jobs = [
    // Early-access nudges (23 TOUR-12). EARLY_ACCESS_NUDGES=on sends, dry_run only logs, anything else is off.
    ...(process.env.EARLY_ACCESS_NUDGES === 'on' || process.env.EARLY_ACCESS_NUDGES === 'dry_run'
      ? [{ expression: '0 * * * *', guarded: createGuardedJob('early_access_nudges', () => runEarlyAccessNudgeJob({ dryRun: process.env.EARLY_ACCESS_NUDGES !== 'on' })) }]
      : []),
    { expression: '* * * * *', guarded: createGuardedJob('mock_publication', () => runMockPublicationJob()) },
    // Student reminder at the CFG-L time and the tutor's "not started" alert (07 CR-11). Replaces the older 15 minute
    // live_class_reminder tick, which would otherwise send a second reminder for the same lesson.
    { expression: '* * * * *', guarded: createGuardedJob('lesson_alerts', () => runLessonAlertsJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('tutor_lesson_start_reminder', () => runTutorLessonStartReminderJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('lesson_auto_end', () => runLessonAutoEnd()) },
    { expression: '41 * * * *', guarded: createGuardedJob('recording_retention', () => runRecordingRetention()) },
    { expression: '* * * * *', guarded: createGuardedJob('durable_jobs', () => runGeneralDurableJobs()) },
    { expression: '*/10 * * * *', guarded: createGuardedJob('payment_reconcile', () => runPaymentReconciliation()) },
    { expression: '* * * * *', guarded: createGuardedJob('calendly_sync', () => runCalendlySync()) },
    { expression: '30 * * * *', guarded: createGuardedJob('payment_booking_reminder', () => runBookingReminders()) },
    { expression: '5 6 * * *', guarded: createGuardedJob('fx_refresh', async () => { for (const c of ['USD', 'GBP', 'EUR', 'CAD'] as const) await getRateToNaira(c) }) },
    { expression: '23 3 * * *', guarded: createGuardedJob('unsubscribe_token_purge', () => purgeUnsubscribeTokens()) },
    { expression: '*/15 * * * *', guarded: createGuardedJob('upload_orphan_sweep', () => runUploadOrphanSweep()) },
    { expression: '*/30 * * * *', guarded: createGuardedJob('assignment_deadline', () => runAssignmentDeadlineJob()) },
    { expression: '*/15 * * * *', guarded: createGuardedJob('summary_to_write', () => runSummaryToWriteJob()) },
    { expression: '17 */6 * * *', guarded: createGuardedJob('timetable_materialization', () => runTimetableMaterializationJob()) },
    { expression: '*/5 * * * *', guarded: createGuardedJob('plugnmeet_room_lifecycle', () => reconcileInactivePlugNmeetClasses()) },
    { expression: '* * * * *', guarded: createGuardedJob('live_class_recording', () => runLiveClassRecordingJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('kavi_recording_jobs', () => runKaviRecordingDurableJobs()) },
    { expression: '15 * * * *', guarded: createGuardedJob('kavi_usage_rollup', () => runKaviDailyUsageRollup()) },
    { expression: '35 3 * * *', guarded: createGuardedJob('kavi_draft_expiry_sweep', () => runKaviExpiredDraftSweep()) },
    { expression: '* * * * *', guarded: createGuardedJob('presentation_processing', () => runPresentationRecoveryJob()) },
  ]
  const tasks: ScheduledTask[] = jobs.map(({ expression, guarded }) => cron.schedule(expression, () => {
    void guarded.run().catch((error) => console.error('job.execution_failed', { expression, error }))
  }))

  return {
    async stop() {
      for (const task of tasks) task.stop()
      await Promise.all(jobs.map(({ guarded }) => guarded.waitForIdle()))
      for (const task of tasks) task.destroy()
    },
  }
}
