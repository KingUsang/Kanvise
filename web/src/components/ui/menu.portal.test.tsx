import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { computeAnchoredPosition } from './anchored-position'
import { Menu } from './menu'

describe('Menu in a clipping container', () => {
  it('renders the open menu in document.body, outside an overflow-hidden table', () => {
    const { container } = render(
      <div data-testid="clip" className="overflow-hidden">
        <table>
          <tbody>
            <tr>
              <td>
                <Menu label="Actions for Ada" trigger="..." items={[{ label: 'Edit' }]} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Ada' }))
    const menu = screen.getByRole('menu', { name: 'Actions for Ada' })
    expect(container.contains(menu)).toBe(false)
    expect(menu.parentElement).toBe(document.body)
    expect(menu.closest('.overflow-hidden')).toBeNull()
    expect(menu.className).toContain('fixed')
  })

  it('closes on a click outside and on Escape, and returns focus to the button', () => {
    render(<Menu label="More" trigger="..." items={[{ label: 'Edit' }]} />)
    const button = screen.getByRole('button', { name: 'More' })
    fireEvent.click(button)
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.queryByRole('menu')).not.toBeNull()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('computeAnchoredPosition', () => {
  const viewport = { width: 360, height: 640 }
  const panel = { width: 224, height: 200 }

  it('opens below, aligned to the right edge of the trigger', () => {
    const position = computeAnchoredPosition({ anchor: { top: 100, bottom: 144, left: 300, right: 344 }, panel, viewport, placement: 'bottom-end' })
    expect(position.top).toBe(148)
    expect(position.left).toBe(120)
  })

  it('flips above when there is no room below', () => {
    const position = computeAnchoredPosition({ anchor: { top: 560, bottom: 604, left: 300, right: 344 }, panel, viewport, placement: 'bottom-end' })
    expect(position.top).toBe(560 - 4 - 200)
  })

  it('shifts to stay inside the viewport at the left and right edges', () => {
    const left = computeAnchoredPosition({ anchor: { top: 100, bottom: 144, left: 0, right: 44 }, panel, viewport, placement: 'bottom-end' })
    expect(left.left).toBe(8)
    const right = computeAnchoredPosition({ anchor: { top: 100, bottom: 144, left: 330, right: 374 }, panel, viewport, placement: 'bottom-start' })
    expect(right.left).toBe(360 - 8 - 224)
  })

  it('caps maxHeight to the available space on the chosen side', () => {
    const position = computeAnchoredPosition({ anchor: { top: 400, bottom: 444, left: 100, right: 144 }, panel: { width: 224, height: 500 }, viewport, placement: 'bottom-end' })
    // Flips above (spaceAbove = 400 - 4 - 8 = 388)
    expect(position.maxHeight).toBe(388)
    expect(position.top).toBe(8)
  })
})
