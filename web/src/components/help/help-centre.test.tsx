import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findArticle } from '@/content/help'
import { ClassroomTroubleshooter } from './classroom-troubleshooter'
import { HelpArticleView } from './help-article-view'
import { HelpIndex } from './help-index'

vi.mock('@/lib/analytics/posthog-client', () => ({ track: vi.fn() }))

afterEach(cleanup)

describe('Help Centre UI (Stage 2)', () => {
  it('renders search, Classroom help lifeline, getting-started role paths, and live synonym filtering', () => {
    render(<HelpIndex />)
    expect(screen.getByRole('heading', { level: 1, name: 'How can we help?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Classroom help/ })).toHaveAttribute('href', '/help/classroom-help')
    expect(screen.getByText('Start teaching on your own')).toBeInTheDocument()
    expect(screen.getByText('Set up your tutoring agency')).toBeInTheDocument()
    expect(screen.getByText('Get started as a student')).toBeInTheDocument()

    const search = screen.getByRole('searchbox', { name: 'Search help guides' })
    fireEvent.change(search, { target: { value: 'permissions' } })
    expect(screen.getByText('Who can see what in Kanvise')).toBeInTheDocument()
  })

  it('renders a sample article with last verified metadata, screenshot, share bar, and Was this helpful feedback', () => {
    const studentGuide = findArticle('students-joining')!
    render(<HelpArticleView article={studentGuide} related={[]} sharePath="/help/share/join-your-lesson" />)
    expect(screen.getByRole('heading', { level: 1, name: studentGuide.title })).toBeInTheDocument()
    expect(screen.getByText(/Last verified 9 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Kanvise Student Home/ })).toHaveAttribute('src', '/help/screenshots/student-home-join.png')
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Not really' }))
    expect(screen.getByText('Thanks — what was missing or unclear?')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /support@kanvise\.com/ }).length).toBeGreaterThan(0)
  })

  it('renders the interactive Classroom Troubleshooter with symptom tabs', () => {
    render(<ClassroomTroubleshooter />)
    expect(screen.getByRole('heading', { level: 1, name: /Fix camera, microphone/ })).toBeInTheDocument()
    const safariTab = screen.getByRole('tab', { name: /iPhone, iPad or Safari/ })
    fireEvent.click(safariTab)
    expect(safariTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Open the link in Safari')).toBeInTheDocument()
  })
})
