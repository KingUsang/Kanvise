// One-off check of the step Calendly's docs do not confirm: can a one-time
// event type be booked through the API, and does that booking block the time?
//
//   CALENDLY_TOKEN=... node api/scripts/calendly-check.mjs <email to put on the booking>
//
// It books a 45-minute test slot three weeks from today, then cancels it.
// The token is read from the environment and never printed.

const API = 'https://api.calendly.com'
const token = process.env.CALENDLY_TOKEN
const email = process.argv[2]
if (!token || !email) {
  console.error('Set CALENDLY_TOKEN and pass an email address: node api/scripts/calendly-check.mjs you@example.com')
  process.exit(1)
}

async function call(step, path, body) {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await response.json().catch(() => null)
  if (!response.ok) {
    console.error(`FAILED at "${step}" (${response.status}):`, JSON.stringify(json, null, 2))
    process.exit(1)
  }
  console.log(`OK: ${step}`)
  return json
}

const start = new Date(Date.now() + 21 * 86_400_000)
start.setUTCHours(15, 0, 0, 0)
const end = new Date(start.getTime() + 45 * 60_000)

const me = await call('read your account', '/users/me')
const type = await call('make a one-time event type', '/one_off_event_types', {
  name: 'Kanvise test, safe to ignore',
  host: me.resource.uri,
  duration: 45,
  date_setting: { type: 'spots', spots: [{ start_time: start.toISOString(), end_time: end.toISOString() }] },
})
const invitee = await call('book it', '/invitees', {
  event_type: type.resource.uri,
  start_time: start.toISOString(),
  invitee: { name: 'Test Student, Maths', email, timezone: me.resource.timezone },
})
const eventUri = invitee.resource.event
const busy = await call('read busy times', `/user_busy_times?${new URLSearchParams({ user: me.resource.uri, start_time: start.toISOString(), end_time: end.toISOString() })}`)
console.log(busy.collection?.length ? 'RESULT: the time now shows as busy.' : 'RESULT: the time does NOT show as busy.')
await call('cancel the test booking', `/scheduled_events/${eventUri.split('/').pop()}/cancellation`, { reason: 'Kanvise test' })
console.log('Done. Nothing is left booked.')
