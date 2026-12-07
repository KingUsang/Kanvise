import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import StudentWaiting from './StudentWaiting'

const join = (record: boolean) => {
  const onJoin = vi.fn(async () => {})
  render(<StudentWaiting lesson={null} view={{ kind: 'name', record, onJoin }} />)
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada' } })
  return onJoin
}

describe('the name screen of a shared lesson link', () => {
  it('asks nothing about recording when the lesson is not recorded', async () => {
    const onJoin = join(false)
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Join lesson' }))
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith('Ada', false))
  })

  it('needs the consent tick when it is', async () => {
    const onJoin = join(true)
    fireEvent.click(screen.getByRole('button', { name: 'Join lesson' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Tick the box')
    expect(onJoin).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to being recorded/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Join lesson' }))
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith('Ada', true))
  })
})
