import { fireEvent, render, screen } from '@testing-library/react'
import { UserPlus } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import { AddRow } from './add-row'

describe('AddRow', () => {
  it('is named by its label alone and described by its hint', () => {
    const onClick = vi.fn()
    render(<AddRow icon={UserPlus} label="New student" hint="Add them by name. Email is optional." onClick={onClick} />)
    const button = screen.getByRole('button', { name: 'New student' })
    expect(button).toHaveAccessibleDescription('Add them by name. Email is optional.')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows the pending label and cannot be pressed twice while it works', () => {
    const onClick = vi.fn()
    render(<AddRow icon={UserPlus} label="Add me as a tutor" pending pendingLabel="Adding…" onClick={onClick} />)
    const button = screen.getByRole('button', { name: 'Adding…' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})
