import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { articlesByCollection, findArticle, helpCollections } from '@/content/help'
import { ClassroomTroubleshooter } from './classroom-troubleshooter'
import { HelpArticleView } from './help-article-view'
import { HelpCollectionView } from './help-collection-view'
import { HelpIndex } from './help-index'

vi.mock('@/lib/analytics/posthog-client', () => ({ track: vi.fn() }))

afterEach(cleanup)

describe('Help Centre v2 UI', () => {
  it('renders Help Home with clean heading (no redundant eyebrow), search, and Collection cards', () => {
    render(<HelpIndex />)
    expect(screen.getByRole('heading', { level: 1, name: 'How can we help?' })).toBeInTheDocument()
    expect(screen.queryByText('Kanvise Help Centre')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Classroom help/ })).toHaveAttribute('href', '/help/classroom-help')
    expect(screen.getByText('Introduction to Kanvise')).toBeInTheDocument()
    expect(screen.getByText('Students, Tutors & Team')).toBeInTheDocument()

    const search = screen.getByRole('searchbox', { name: 'Search help guides' })
    fireEvent.change(search, { target: { value: 'permissions' } })
    expect(screen.getByText('Roles and who can see what')).toBeInTheDocument()
  })

  it('renders Collection page inside persistent sidebar shell', () => {
    const intro = helpCollections.find((c) => c.id === 'introduction')!
    render(<HelpCollectionView collection={intro} articles={articlesByCollection('introduction')} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Introduction to Kanvise' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Understanding the different sections of Kanvise/ }).length).toBeGreaterThan(0)
  })

  it('renders Article view with persistent left sidebar, real external links, tap-to-zoom lightbox, and walkthrough clip', () => {
    const teamGuide = findArticle('invite-your-team')!
    render(<HelpArticleView article={teamGuide} related={[findArticle('who-can-see-what')!]} />)
    expect(screen.getByRole('heading', { level: 1, name: teamGuide.title })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Help Centre topics' })).toBeInTheDocument()

    // Real clickable external link (not backticks)
    const dashboardLink = screen.getAllByRole('link', { name: /Dashboard/ })[0]
    expect(dashboardLink).toHaveAttribute('href', '/dashboard')
    expect(dashboardLink).toHaveAttribute('target', '_blank')

    // Tap-to-zoom lightbox opens and closes
    const zoomButton = screen.getAllByRole('button', { name: /Zoom screenshot:/ })[0]
    fireEvent.click(zoomButton)
    expect(screen.getByRole('dialog', { name: 'Zoomed screenshot' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close zoomed screenshot' }))
    expect(screen.queryByRole('dialog', { name: 'Zoomed screenshot' })).not.toBeInTheDocument()

    // Feedback flow
    fireEvent.click(screen.getByRole('button', { name: 'Not really' }))
    expect(screen.getByText('Thanks — what was missing or unclear?')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /support@kanvise\.com/ }).length).toBeGreaterThan(0)
  })

  it('renders the interactive Classroom Troubleshooter with symptom tabs', () => {
    render(<ClassroomTroubleshooter />)
    expect(screen.getByRole('heading', { level: 1, name: /Fix camera, microphone/ })).toBeInTheDocument()
    const safariTab = screen.getByRole('tab', { name: /iPhone, iPad, or Safari/ })
    fireEvent.click(safariTab)
    expect(safariTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Open the link in Safari')).toBeInTheDocument()
  })
})
