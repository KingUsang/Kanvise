'use client'

import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActiveAccountId } from '@/lib/account-preference'
import { calendlyKeys, disconnectCalendly, fetchCalendlyStatus, startCalendlyConnect } from '@/lib/payments-api'
import { toast } from '@/lib/toast'

/**
 * Optional two-way sync with the tutor's Calendly: nothing to choose once connected.
 * When this Kanvise has no Calendly app set up the card says so and offers no button, so nobody meets a dead one.
 */
export function CalendlyCard() {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const params = useSearchParams()
  const result = params?.get('calendly')
  const key = calendlyKeys.status(accountId)
  const status = useQuery({ queryKey: key, queryFn: fetchCalendlyStatus, retry: false })
  const connected = Boolean(status.data?.connected)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => { if (result === 'connected') void queryClient.invalidateQueries({ queryKey: key }) }, [result, queryClient, key])

  if (status.isLoading) return null
  // Whoever books on a connected Calendly becomes a student, so only admins connect one today.
  // A connection made earlier can still be disconnected.
  if (status.data && !status.data.connected && status.data.can_connect === false) return null
  if (status.isError || !status.data?.configured) {
    return (
      <Card className="space-y-2">
        <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Calendly</h3>
        <p className="text-dashboard-muted">
          {status.isError ? "We couldn't check Calendly right now. Reload to try again." : "Calendly isn't switched on for Kanvise yet. Once it is, you'll connect it here."}
        </p>
      </Card>
    )
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setFailure(null)
    try { await action() } catch (error) { setFailure(error instanceof Error ? error.message : 'Something went wrong. Try again.') } finally { setBusy(false) }
  }

  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Calendly</h3>
        <p className="text-dashboard-muted">Optional. Keeps Calendly and Kanvise in step: your Calendly hours and busy times decide when students can book you, and lessons show up in both.</p>
      </div>
      {result === 'failed' ? <Alert role="alert">We couldn&apos;t connect Calendly. Try again.</Alert> : null}
      {failure ? <Alert role="alert">{failure}</Alert> : null}
      {!connected ? (
        <Button disabled={busy} onClick={() => void run(async () => { window.location.assign(await startCalendlyConnect()) })}>{busy ? 'Opening Calendly…' : 'Connect Calendly'}</Button>
      ) : (
        <div className="space-y-4">
          <p className="text-dashboard-foreground">Connected{status.data.email ? ` as ${status.data.email}` : ''}.</p>
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => { await disconnectCalendly(); await queryClient.invalidateQueries({ queryKey: key }); toast.success('Calendly disconnected.') })}>Disconnect Calendly</Button>
        </div>
      )}
    </Card>
  )
}
