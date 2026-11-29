import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/live', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

import { LivePreview } from './live-preview'

afterEach(cleanup)

/** Every Live lessons state (03 DB-09) has a URL that renders. */
const states: Array<[string, RegExp | { status: string }]> = [
  ['live', /Forces and motion/],
  ['live-empty', /No lessons are running right now/],
  ['live-loading', { status: 'Loading live lessons' }],
  ['live-error', /We couldn't load the live lessons\./],
  ['live-offline', /You're offline\./],
  ['live-stale', /We couldn't refresh the live lessons\./],
]

describe('Live lessons design preview', () => {
  for (const [state, expected] of states) {
    it(`renders ${state}`, async () => {
      render(<LivePreview state={state} />)
      if (expected instanceof RegExp) expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0)
      else expect(screen.getAllByRole('status', { name: expected.status }).length).toBeGreaterThan(0)
    })
  }
})
