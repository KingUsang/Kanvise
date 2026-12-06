import { supabase } from '../lib/supabase'
import { confirmPaymentOrder, ConfirmRetryableError, type ConfirmResult } from './confirm-order'

/**
 * Reconciliation for payment-link orders (DEV-PAY-009).
 *
 * A webhook can be missed, and an initialize call can time out after Paystack
 * accepted it. Every 10 minutes, pending orders older than 15 minutes (and
 * younger than 7 days) are checked with Paystack through the same confirmation
 * use case. Orders still pending after 7 days are expired.
 */

export const RECONCILE_MIN_AGE_MS = 15 * 60 * 1000
export const ORDER_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000
const BATCH = 50

export type ReconcileDeps = {
  now: () => number
  listPending: (olderThanIso: string, youngerThanIso: string, limit: number) => Promise<Array<{ reference: string }>>
  expireOld: (olderThanIso: string) => Promise<number>
  confirm: (reference: string) => Promise<ConfirmResult>
}

export async function runPaymentReconciliation(deps: ReconcileDeps = defaultDeps()) {
  const now = deps.now()
  const expired = await deps.expireOld(new Date(now - ORDER_EXPIRY_MS).toISOString())
  const pending = await deps.listPending(
    new Date(now - RECONCILE_MIN_AGE_MS).toISOString(),
    new Date(now - ORDER_EXPIRY_MS).toISOString(),
    BATCH,
  )
  let confirmed = 0
  let failures = 0
  for (const { reference } of pending) {
    try {
      const result = await deps.confirm(reference)
      if (result.outcome === 'confirmed') confirmed += 1
    } catch (error) {
      failures += 1
      // A Paystack outage is not a reason to stop checking the others, but it is worth a log line.
      if (!(error instanceof ConfirmRetryableError)) console.error('[payment-reconcile] Unexpected failure', { reference })
    }
  }
  return { checked: pending.length, confirmed, failures, expired }
}

function defaultDeps(): ReconcileDeps {
  const db = supabase as any
  return {
    now: () => Date.now(),
    listPending: async (olderThanIso, youngerThanIso, limit) => {
      const { data, error } = await db.from('payment_orders').select('reference')
        .eq('status', 'pending').lt('created_at', olderThanIso).gt('created_at', youngerThanIso)
        .order('created_at', { ascending: true }).limit(limit)
      if (error) throw error
      return (data || []) as Array<{ reference: string }>
    },
    expireOld: async (olderThanIso) => {
      const { data, error } = await db.from('payment_orders')
        .update({ status: 'expired', updated_at: new Date().toISOString() })
        .eq('status', 'pending').lt('created_at', olderThanIso).select('id')
      if (error) throw error
      return (data || []).length
    },
    confirm: (reference) => confirmPaymentOrder(reference),
  }
}
