import cron, { type ScheduledTask } from 'node-cron'
import { runAssignmentDeadlineJob, runLiveClassReminderJob, runMockPublicationJob, runTimetableMaterializationJob } from './runners'
import { runLiveClassRecordingJob } from './live-class-recording'
import { runKaviRecordingDurableJobs } from '../kavi/jobs/recording-summary'
import { reconcileRecorderFleet } from '../recording/recorder-fleet'
import { reconcileInactivePlugNmeetClasses } from '../plugnmeet/room-lifecycle'
import { deallocateIdlePlugNmeet, warmPlugNmeetForUpcomingClasses } from '../plugnmeet/classroom-lifecycle'
import { runGeneralDurableJobs } from './general-jobs'
import { runUploadOrphanSweep } from './storage-cleanup'
import { runOnboardingDripJob } from './onboarding-drip'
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
    { expression: '0 * * * *', guarded: createGuardedJob('onboarding_drip', () => runOnboardingDripJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('mock_publication', () => runMockPublicationJob()) },
    { expression: '*/5 * * * *', guarded: createGuardedJob('live_class_reminder', () => runLiveClassReminderJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('durable_jobs', () => runGeneralDurableJobs()) },
    { expression: '23 3 * * *', guarded: createGuardedJob('unsubscribe_token_purge', () => purgeUnsubscribeTokens()) },
    { expression: '*/15 * * * *', guarded: createGuardedJob('upload_orphan_sweep', () => runUploadOrphanSweep()) },
    { expression: '*/30 * * * *', guarded: createGuardedJob('assignment_deadline', () => runAssignmentDeadlineJob()) },
    { expression: '17 */6 * * *', guarded: createGuardedJob('timetable_materialization', () => runTimetableMaterializationJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('plugnmeet_classroom_warmup', () => warmPlugNmeetForUpcomingClasses()) },
    // Reconcile first, then decide whether the VM may sleep. Separate cron
    // callbacks could race and let stale database state keep the VM alive.
    { expression: '*/5 * * * *', guarded: createGuardedJob('plugnmeet_room_lifecycle', async () => {
      await reconcileInactivePlugNmeetClasses()
      return deallocateIdlePlugNmeet()
    }) },
    { expression: '* * * * *', guarded: createGuardedJob('live_class_recording', () => runLiveClassRecordingJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('kavi_recording_jobs', () => runKaviRecordingDurableJobs()) },
    { expression: '* * * * *', guarded: createGuardedJob('presentation_processing', () => runPresentationRecoveryJob()) },
    { expression: '* * * * *', guarded: createGuardedJob('recorder_fleet', () => reconcileRecorderFleet()) },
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
