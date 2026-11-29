import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ClassroomLayout, { DOCK_QUERY, SIDE_DRAWER_QUERY } from './ClassroomLayout'

type Listener = () => void
let width = 1280
const listeners = new Set<Listener>()

function setWidth(next: number) {
  width = next
  act(() => listeners.forEach((l) => l()))
}

function mockViewport(initial: number) {
  width = initial
  listeners.clear()
  window.matchMedia = ((query: string) => ({
    get matches() { return query === DOCK_QUERY ? width >= 1024 : query === SIDE_DRAWER_QUERY ? width >= 640 : false },
    media: query,
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  })) as unknown as typeof window.matchMedia
}

function Harness({ tools = <p>Plan</p> as React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <ClassroomLayout tools={tools} toolsOpen={open} onToolsOpenChange={setOpen}>
      <div id="plugNmeet-app" />
    </ClassroomLayout>
  )
}

afterEach(() => { listeners.clear() })

describe('ClassroomLayout', () => {
  it('docks the tools beside the room at 1280', () => {
    mockViewport(1280)
    const { container } = render(<Harness />)
    expect(container.querySelector('[data-classroom-layout]')?.getAttribute('data-classroom-layout')).toBe('docked')
    expect(screen.getByRole('complementary', { name: 'Lesson tools' })).toHaveTextContent('Plan')
    expect(screen.queryByRole('button', { name: /Lesson tools/ })).toBeNull()
  })

  it('falls back to a drawer opened from a 44px button at 360', () => {
    mockViewport(360)
    const { container } = render(<Harness />)
    expect(container.querySelector('[data-classroom-layout]')?.getAttribute('data-classroom-layout')).toBe('drawer')
    expect(screen.queryByText('Plan')).toBeNull()
    const button = screen.getByRole('button', { name: /Lesson tools/ })
    expect(button.className).toContain('min-h-11')
    fireEvent.click(button)
    expect(screen.getByRole('dialog', { name: 'Lesson tools' })).toHaveTextContent('Plan')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Plan')).toBeNull()
  })

  it('shows the room alone when there are no tools (students)', () => {
    mockViewport(1280)
    const { container } = render(<Harness tools={null} />)
    expect(container.querySelector('[data-classroom-layout]')).toBeNull()
    expect(container.querySelector('#plugNmeet-app')).not.toBeNull()
  })

  it('keeps the same room element when the window is resized, so the room is not reloaded', () => {
    mockViewport(1280)
    const { container } = render(<Harness />)
    const room = container.querySelector('#plugNmeet-app')
    setWidth(360)
    expect(container.querySelector('[data-classroom-layout]')?.getAttribute('data-classroom-layout')).toBe('drawer')
    expect(container.querySelector('#plugNmeet-app')).toBe(room)
    setWidth(1280)
    expect(container.querySelector('#plugNmeet-app')).toBe(room)
  })

  it('keeps the same room element when the tools content changes (Start lesson)', () => {
    mockViewport(1280)
    const view = render(<Harness tools={<p>Not started</p>} />)
    const room = view.container.querySelector('#plugNmeet-app')
    view.rerender(<Harness tools={<p>Running</p>} />)
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(view.container.querySelector('#plugNmeet-app')).toBe(room)
    vi.restoreAllMocks()
  })
})
