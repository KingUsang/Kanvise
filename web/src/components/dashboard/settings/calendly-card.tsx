'use client'

import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fieldControlClassName } from '@/components/ui/field'
import { useActiveAccountId } from '@/lib/account-preference'
import { calendlyKeys, chooseCalendlyEventType, disconnectCalendly, fetchCalendlyEventTypes, fetchCalendlyStatus, startCalendlyConnect } from '@/lib/payments-api'
import { toast } from '@/lib/toast'

/**
 * Optional: payers pick from the tutor's Calendly instead of their Kanvise hours.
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
  const types = useQuery({ queryKey: [...key, 'types'], queryFn: fetchCalendlyEventTypes, enabled: connected, retry: false })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => { if (result === 'connected') void queryClient.invalidateQueries({ queryKey: key }) }, [result, queryClient, key])

  if (status.isLoading) return null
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

  const current = status.data.event_type
  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Calendly</h3>
        <p className="text-dashboard-muted">Optional. Let payers book from your Calendly instead of the hours above. Each paid lesson gets its own single-use link.</p>
      </div>
      {result === 'failed' ? <Alert role="alert">We couldn&apos;t connect Calendly. Try again.</Alert> : null}
      {failure ? <Alert role="alert">{failure}</Alert> : null}
      {!connected ? (
        <Button disabled={busy} onClick={() => void run(async () => { window.location.assign(await startCalendlyConnect()) })}>{busy ? 'Opening Calendly…' : 'Connect Calendly'}</Button>
      ) : (
        <div className="space-y-4">
          <p className="text-dashboard-foreground">Connected{status.data.email ? ` as ${status.data.email}` : ''}.</p>
          {types.isError ? <Alert role="alert">{types.error instanceof Error ? types.error.message : "We couldn't load your event types."}</Alert> : null}
          <div className="space-y-1">
            <label htmlFor="calendly-event-type" className="text-dashboard-small font-medium text-dashboard-foreground">Event type for paid lessons</label>
            <select
              id="calendly-event-type"
              className={fieldControlClassName}
              disabled={busy || !types.data}
              value={current?.uri ?? ''}
              onChange={(event) => {
                const picked = types.data?.find((item) => item.uri === event.target.value)
                if (!picked) return
                void run(async () => {
                  await chooseCalendlyEventType({ uri: picked.uri, name: picked.name })
                  await queryClient.invalidateQueries({ queryKey: key })
                  toast.success('Event type saved.')
                })
              }}
            >
              <option value="" disabled>{types.isLoading ? 'Loading…' : 'Choose an event type'}</option>
              {(types.data ?? []).map((item) => <option key={item.uri} value={item.uri}>{item.name} · {item.duration} min</option>)}
            </select>
          </div>
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => { await disconnectCalendly(); await queryClient.invalidateQueries({ queryKey: key }); toast.success('Calendly disconnected.') })}>Disconnect Calendly</Button>
        </div>
      )}
    </Card>
  )
}
