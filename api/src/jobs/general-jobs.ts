import { supabase } from '../lib/supabase'
import { loadKaviConfig } from '../kavi/config'
import {
  SupabaseInsightsDataSource,
  createKaviSuggestionRefreshJobHandlers,
} from '../kavi/features/insights'
import { KaviService } from '../kavi/service'
import { SupabaseKaviStore } from '../kavi/store'
import { runDurableJobs } from './durable-jobs'
import { createNotificationJobHandlers } from './runners'
import { storageCleanupHandlers } from './storage-cleanup'
import { paymentJobHandlers } from '../payments/order-confirmed-job'
import { freeBookingJobHandlers } from '../payments/free-booking-job'
import { PAYSTACK_EVENT_JOB, processPaystackEvent } from '../payments/paystack-events'
import { createHeldMessageJobHandlers } from '../notifications/held-messages'
import { registerLessonLifecycleHeldBuilders } from '../notifications/lesson-lifecycle'
import { registerLessonExceptionHeldBuilders } from '../notifications/lesson-exceptions'
import { registerSummaryHeldBuilders } from '../notifications/summary-recording'

function buildDefaultSuggestionHandlers() {
  const config = loadKaviConfig()
  const store = new SupabaseKaviStore(supabase as any)
  const service = new KaviService({ config, store })
  const dataSource = new SupabaseInsightsDataSource(supabase as any)
  return createKaviSuggestionRefreshJobHandlers({
    service,
    dataSource,
    resolveActorRole: async (schoolId, personId) => {
      const { data } = await (supabase as any)
        .from('account_memberships')
        .select('role')
        .eq('school_id', schoolId)
        .eq('person_id', personId)
        .eq('status', 'active')
        .maybeSingle()
      return data?.role === 'admin' ? 'admin' : 'tutor'
    },
  })
}

export function runGeneralDurableJobs() {
  registerLessonLifecycleHeldBuilders()
  registerLessonExceptionHeldBuilders()
  registerSummaryHeldBuilders()
  return runDurableJobs({
    handlers: {
      ...createNotificationJobHandlers(),
      ...storageCleanupHandlers,
      ...paymentJobHandlers,
      ...freeBookingJobHandlers,
      [PAYSTACK_EVENT_JOB]: async (job) => { await processPaystackEvent(String(job.payload.inboxId)) },
      ...createHeldMessageJobHandlers(),
      ...buildDefaultSuggestionHandlers(),
    },
    limit: 10,
  })
}
