import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('@/lib/toast', () => ({
  toast: { success: mocks.toastSuccess, info: vi.fn(), error: vi.fn() },
}))

import type { KaviAccountSettings } from '@/lib/kavi/types'
import { KaviSection } from './kavi-section'

const BASE_SETTINGS: KaviAccountSettings = {
  writing_style: 'structured',
  language: 'en-GB',
  level_scheme: 'none',
  audience: 'both',
  draft_lesson_summaries: true,
  dashboard_suggestions: true,
  read_handed_in_work: true,
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

describe('KaviSection (12 CFG-K)', () => {
  it('renders all 4 CFG-K cards and switches writing style through Compare styles dialog', async () => {
    const save = vi.fn().mockResolvedValue(BASE_SETTINGS)
    render(<KaviSection settings={BASE_SETTINGS} canManageSettings={true} save={save} />)

    expect(screen.getByRole('heading', { name: 'Writing style' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Language and levels' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What Kavi does' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Where your data goes' })).toBeInTheDocument()
    expect(screen.getByText('Deepgram')).toBeInTheDocument()
    expect(screen.getByText('Anthropic Claude')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Compare styles' }))
    const dialog = await screen.findByRole('dialog', { name: 'Choose a writing style' })
    expect(within(dialog).getByRole('button', { name: 'Currently in use' })).toBeDisabled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Use Concise' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ writing_style: 'concise' }))
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Kavi will use Concise from now on.')
  })

  it('auto-saves toggles and shows error copy without clearing old state when save fails', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('network'))
    render(<KaviSection settings={BASE_SETTINGS} canManageSettings={true} save={save} />)

    const toggle = screen.getByRole('switch', { name: 'Kavi drafts lesson summaries' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ draft_lesson_summaries: false }),
    )
    expect(await screen.findByText("Couldn't save. Try again.")).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })

  it('disables controls when canManageSettings is false', () => {
    const save = vi.fn()
    render(<KaviSection settings={BASE_SETTINGS} canManageSettings={false} save={save} />)

    expect(screen.getByLabelText('How you name levels (optional)')).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Kavi drafts lesson summaries' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Kavi suggestions on the dashboard' })).toBeDisabled()
    expect(
      screen.getByRole('switch', { name: 'Kavi can read handed-in work when you ask for feedback' }),
    ).toBeDisabled()
  })
})
