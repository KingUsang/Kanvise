import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/resources', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

import { ResourcesPreview } from './resources-preview'

afterEach(cleanup)

/** Every state ID the Resources spec defines for this step has a URL that renders (15). */
const states: Array<[string, RegExp | { status: string }]> = [
  ['rs-01', /Quadratics worksheet/],
  ['rs-01-loading', { status: 'Loading resources' }],
  ['rs-01-error', /We couldn't load your files\./],
  ['rs-01-stale', /We couldn't refresh this/],
  ['rs-01-empty', /No files yet\./],
  ['rs-01-empty-folders', /No files outside folders\./],
  ['rs-01-no-results', /No files match\./],
  ['rs-01-folder', /Cell diagram/],
  ['rs-01-nearly-full', /You've used 4\.1 GB of 5\.0 GB\./],
  ['rs-01-full', /Your account's storage is full\./],
  ['rs-01-deleted', /Old past paper/],
  ['rs-01-not-shared', /was saved, but it wasn't shared with Algebra 1\./],
  ['rs-02', /Click to choose files or drag them here/],
  ['rs-02-selected', /Kanvise can't use \.exe files\./],
  ['rs-02-full', /Your account's storage is full\./],
  ['rs-03', /Create folder/],
  ['rs-03-rename', /Rename folder/],
  ['rs-04', /Students on this course can open and download these\./],
  ['rs-04-loading', /Loading your courses/],
  ['rs-04-error', /We couldn't load your courses\./],
  ['rs-06', /It will be removed from 2 courses\./],
  ['rs-06-unshared', /You can restore it from Recently deleted for 30 days\./],
  ['rs-06-folder', /Delete this folder\?/],
  ['crs-05', /Students on this course can open these\./],
  ['crs-05-empty', /No resources attached\./],
  ['crs-05-loading', { status: 'Loading resources' }],
  ['crs-05-error', /We couldn't load the resources\./],
  ['crs-05-stale', /We couldn't refresh this/],
  ['crs-05-read-only', /Students on this course can open these\./],
  ['crs-05-not-shared', /was saved, but it wasn't shared with Algebra 1\./],
  ['crs-05-upload', /Algebra 1/],
  ['crs-05-pick-files', /Attach from library/],
  ['crs-05-pick-folders', /Attach a folder/],
  ['crs-05-pick-empty', /Your library has no files yet/],
]

describe('Resources design preview', () => {
  for (const role of ['admin', 'independent', 'tutor'] as const) {
    for (const [state, expected] of states) {
      it(`renders ${state} for ${role}`, () => {
        render(<ResourcesPreview role={role} state={state} />)
        if ('status' in expected) expect(screen.getAllByRole('status', { name: expected.status }).length).toBeGreaterThan(0)
        else expect(document.body.textContent).toMatch(expected)
      })
    }
  }

  it('shows the team option to an agency admin only', () => {
    render(<ResourcesPreview role="admin" state="rs-02" />)
    expect(screen.getByText('Share with the team')).toBeInTheDocument()
    cleanup()
    render(<ResourcesPreview role="tutor" state="rs-02" />)
    expect(screen.queryByText('Share with the team')).not.toBeInTheDocument()
    cleanup()
    render(<ResourcesPreview role="independent" state="rs-02" />)
    expect(screen.queryByText('Share with the team')).not.toBeInTheDocument()
  })

  it('shows nothing about presenting, lessons attachments or Kavi in any state', () => {
    for (const [state] of states) {
      render(<ResourcesPreview role="admin" state={state} />)
      expect(document.body.textContent).not.toMatch(/Kavi|Join classroom|Add files to a lesson|Present on/)
      cleanup()
    }
  }, 20_000) // renders every state in one test; the 5s default is too tight on a loaded machine
})
