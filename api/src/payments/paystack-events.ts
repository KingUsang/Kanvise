import { supabase } from '../lib/supabase'
import { durableJobStore } from '../jobs/durable-jobs'
import { confirmPaymentOrder, type ConfirmResult } from './confirm-order'

/**
 * Paystack webhook events: stored first, processed by a durable job
 * (standard 08, DEV-PAY-001/002). A repeat delivery is a no-op.
 *
 * Payment-link references start with "KPL-". Older course checkouts use "KAN-"
 * and are still confirmed by /internal/payments/confirm; for those this module
 * only records the event and marks a failed charge as failed.
 */

export const PAYSTACK_EVENT_JOB = 'process_paystack_event'
export const LINK_REFERENCE_PREFIX = 'KPL-'

export type PaystackEvent = { event?: unknown; data?: { id?: unknown; reference?: unknown } | null }

export function eventKey(event: PaystackEvent): { eventName: string; reference: string | null; providerEventId: string } | null {
  if (typeof event.event !== 'string' || event.event.length === 0 || event.event.length > 100) return null
  const reference = typeof event.data?.reference === 'string' && event.data.reference.length <= 200 ? event.data.reference : null
  const id = event.data?.id
  const suffix = typeof id === 'number' || typeof id === 'string' ? String(id) : reference
  if (!suffix) return null
  return { eventName: event.event, reference, providerEventId: `${event.event}:${suffix}` }
}

export function routeFor(reference: string | null): 'link' | 'legacy' {
  return reference?.startsWith(LINK_REFERENCE_PREFIX) ? 'link' : 'legacy'
}

export type EventDeps = {
  insert: (row: { provider_event_id: string; event_name: string; reference: string | null; payload: unknown }) => Promise<{ id: string } | null>
  enqueue: (inboxId: string) => Promise<void>
}

export async function recordPaystackEvent(event: PaystackEvent, deps: EventDeps = defaultEventDeps()) {
  const key = eventKey(event)
  if (!key) return { accepted: false as const }
  const route = routeFor(key.reference)
  const row = await deps.insert({ provider_event_id: key.providerEventId, event_name: key.eventName, reference: key.reference, payload: event })
  // null means this event was stored before: nothing more to do.
  if (row) await deps.enqueue(row.id)
  return { accepted: true as const, route, duplicate: row === null }
}

function defaultEventDeps(): EventDeps {
  return {
    insert: async (row) => {
      const { data, error } = await (supabase as any).from('paystack_event_inbox')
        .upsert(row, { onConflict: 'provider_event_id', ignoreDuplicates: true }).select('id')
      if (error) throw error
      return data && data.length > 0 ? { id: data[0].id as string } : null
    },
    enqueue: async (inboxId) => {
      await durableJobStore.enqueue({ jobType: PAYSTACK_EVENT_JOB, dedupeKey: `${PAYSTACK_EVENT_JOB}:${inboxId}`, payload: { inboxId } })
    },
  }
}

export type ProcessDeps = {
  load: (inboxId: string) => Promise<{ id: string; event_name: string; reference: string | null; processed_at: string | null } | null>
  finish: (inboxId: string, outcome: string, error: string | null) => Promise<void>
  confirm: (reference: string) => Promise<ConfirmResult>
  markLegacyFailed: (reference: string) => Promise<void>
}

/** Process one stored event. Throws on a retryable problem so the job is retried. */
export async function processPaystackEvent(inboxId: string, deps: ProcessDeps = defaultProcessDeps()): Promise<string> {
  const row = await deps.load(inboxId)
  if (!row || row.processed_at) return 'already_processed'
  const reference = row.reference
  let outcome = 'ignored'
  try {
    if (reference && (row.event_name === 'charge.success' || row.event_name === 'charge.failed')) {
      if (routeFor(reference) === 'link') {
        // charge.failed is confirmed against Paystack too: the verify answer decides, not the event.
        outcome = (await deps.confirm(reference)).outcome
      } else if (row.event_name === 'charge.failed') {
        await deps.markLegacyFailed(reference)
        outcome = 'failed_recorded'
      } else {
        outcome = 'legacy_confirmed_elsewhere'
      }
    }
  } catch (error) {
    await deps.finish(inboxId, 'retrying', error instanceof Error ? error.message.slice(0, 500) : 'unknown')
    throw error
  }
  await deps.finish(inboxId, outcome, null)
  return outcome
}

function defaultProcessDeps(): ProcessDeps {
  const db = supabase as any
  return {
    load: async (inboxId) => {
      const { data, error } = await db.from('paystack_event_inbox').select('id, event_name, reference, processed_at').eq('id', inboxId).maybeSingle()
      if (error) throw error
      return data
    },
    finish: async (inboxId, outcome, errorMessage) => {
      const { data: current } = await db.from('paystack_event_inbox').select('attempts').eq('id', inboxId).maybeSingle()
      const { error } = await db.from('paystack_event_inbox').update({
        attempts: ((current?.attempts as number | undefined) ?? 0) + 1,
        last_error: errorMessage,
        outcome,
        processed_at: errorMessage ? null : new Date().toISOString(),
      }).eq('id', inboxId)
      if (error) throw error
    },
    confirm: (reference) => confirmPaymentOrder(reference),
    markLegacyFailed: async (reference) => {
      const { error } = await db.from('payments').update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('paystack_reference', reference).eq('status', 'pending')
      if (error) throw error
    },
  }
}
