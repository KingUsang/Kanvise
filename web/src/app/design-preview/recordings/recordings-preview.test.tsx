import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/recordings', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

import { RecordingsPreview } from './recordings-preview'

afterEach(cleanup)

/** Every Recordings state (17) has a URL that renders. */
const states: Array<[string, RegExp | { status: string }]> = [
  ['rec', /Quadratic equations/],
  ['rec-empty', /No lessons yet/],
  ['rec-loading', { status: 'Loading recordings' }],
  ['rec-error', /Couldn't load recordings\. Check your connection and try again\./],
  ['rec-offline', /You're offline\. Reconnect to see your recordings\./],
  ['rec-stale', /We couldn't refresh recordings\./],
  ['rec-no-match', /No lessons match these filters\./],
  ['rec-open', /Alex Thompson/],
  ['rec-open-consent', /Casey Davis/],
  ['rec-open-loading', { status: 'Loading who came' }],
  ['rec-open-error', /We couldn't load who came\./],
  ['rec-player', { status: 'Loading the recording' }],
  ['rec-player-error', /This recording couldn't play\. Try again\./],
  ['rec-delete', /Delete this recording\?/],
]

describe('Recordings design preview', () => {
  for (const [state, expected] of states) {
    it(`renders ${state}`, async () => {
      render(<RecordingsPreview role="admin" state={state} />)
      if (expected instanceof RegExp) expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0)
      else expect(screen.getAllByRole('status', { name: expected.status }).length).toBeGreaterThan(0)
    })
  }

  it('gives an agency tutor no Tutor filter and no Delete', () => {
    render(<RecordingsPreview role="tutor" state="rec-open" />)
    expect(screen.queryByText('All tutors')).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Delete recording' })).toBeNull()
  })
})
