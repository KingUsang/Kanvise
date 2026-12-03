import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PageHeader } from './page-header'

afterEach(cleanup)

describe('redesign PageHeader (SH-03)', () => {
  it('shows the short divider under the header, and a lighter title at 24 and 30 px', () => {
    const { container } = render(<PageHeader title="Lessons" description="Every lesson across all courses." />)
    expect(container.querySelector('[data-page-header-divider]')).toHaveClass('h-px', 'bg-dashboard-outline')
    const title = screen.getByRole('heading', { level: 1, name: 'Lessons' })
    expect(title).toHaveClass('font-medium', 'text-dashboard-page-title', 'md:text-dashboard-page-title-desktop')
    expect(title).not.toHaveClass('font-bold')
  })

  it('leaves out the divider when tabs draw their own underline', () => {
    const { container } = render(<PageHeader title="Course" tabs={<div>Tabs</div>} />)
    expect(container.querySelector('[data-page-header-divider]')).toBeNull()
  })
})
