import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PlugNmeetClassroom from './PlugNmeetClassroom'

const replace = vi.fn()

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))

const props = {
  roomId: 'room-1',
  joinToken: 'token-1',
  serverUrl: 'https://meet.example.com',
  clientFiles: { css_files: [], js_files: [] },
  classId: 'class-1',
  classTitle: 'Physics',
  isHost: true,
}

describe('PlugNmeetClassroom lifecycle', () => {
  const leave = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    window.plugNmeet = { leave }
  })

  afterEach(() => {
    delete window.plugNmeet
  })

  it('does not explicitly leave the meeting when React unmounts during reload', () => {
    const view = render(<PlugNmeetClassroom {...props} />)

    view.unmount()

    expect(leave).not.toHaveBeenCalled()
  })

  it('still leaves after the user confirms the explicit Leave lesson action', () => {
    const locationReplace = vi.fn()
    const real = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...real, href: real.href, origin: real.origin, protocol: real.protocol, replace: locationReplace } })
    render(<PlugNmeetClassroom {...props} />)
    act(() => window.dispatchEvent(new PopStateEvent('popstate')))

    fireEvent.click(screen.getByRole('button', { name: 'Leave lesson' }))

    expect(leave).toHaveBeenCalledOnce()
    expect(locationReplace).toHaveBeenCalledWith(`/class/${props.classId}?left=1`)
    Object.defineProperty(window, 'location', { configurable: true, value: real })
  })
})

describe('PlugNmeetClassroom with Lesson tools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.matchMedia = ((query: string) => ({
      matches: query === '(min-width: 1024px)' || query === '(min-width: 640px)',
      media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia
  })

  it('writes the branded config once and keeps it when the tools change', () => {
    const view = render(<PlugNmeetClassroom {...props} tools={<p>Not started</p>} />)
    const first = window.plugNmeetConfig
    expect((first?.designCustomization as Record<string, string>).primary_btn_bg_color).toBe('#312783')
    view.rerender(<PlugNmeetClassroom {...props} tools={<p>Running</p>} />)
    expect(window.plugNmeetConfig).toBe(first)
    expect(screen.getByText('Running')).toBeInTheDocument()
  })

  it('still asks to leave the class on Back when the tools are docked', () => {
    render(<PlugNmeetClassroom {...props} tools={<p>Plan</p>} />)
    act(() => window.dispatchEvent(new PopStateEvent('popstate')))
    expect(screen.getByRole('dialog', { name: 'Leave lesson?' })).toBeInTheDocument()
  })

  it('Back closes the tools sheet on a phone instead of asking to leave', () => {
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
    render(<PlugNmeetClassroom {...props} tools={<p>Plan</p>} />)
    fireEvent.click(screen.getByRole('button', { name: /Lesson tools/ }))
    act(() => window.dispatchEvent(new PopStateEvent('popstate')))
    expect(screen.queryByRole('dialog', { name: 'Leave lesson?' })).toBeNull()
    expect(screen.queryByText('Plan')).toBeNull()
  })
})

// Last, because a non-configurable property cannot be removed again.
describe('PlugNmeetClassroom cleanup', () => {
  it('leaves quietly when the config cannot be deleted', () => {
    const view = render(<PlugNmeetClassroom {...props} />)
    Object.defineProperty(window, 'plugNmeetConfig', { configurable: false })
    expect(() => view.unmount()).not.toThrow()
  })
})
