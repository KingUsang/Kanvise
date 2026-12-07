import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const m = vi.hoisted(() => ({ open: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace }) }))
vi.mock('@/lib/classroom-api', () => ({ openTestClassroom: m.open }))
vi.mock('../[id]/PlugNmeetClassroom', () => ({
  default: (props: any) => <div data-testid="room" data-host={String(props.isHost)} data-tools={String(Boolean(props.tools))} data-class={props.classId} onClick={props.onLeft} />,
}))

import TestClassroom from './TestClassroom'

const room = { room_id: 'check-1', join_token: 't', server_url: 'https://pnm.test', client_files: { css_files: [], js_files: [] }, class_title: 'Classroom check' }

beforeEach(() => { vi.clearAllMocks() })

describe('Test classroom (CR-10)', () => {
  it('opens one private room as host with no Lesson tools, and Leave goes to the dashboard', async () => {
    m.open.mockResolvedValue(room)
    render(<TestClassroom />)
    expect(screen.getByRole('status')).toHaveTextContent('Nobody else can join and nothing is recorded')
    const el = await screen.findByTestId('room')
    expect(el).toHaveAttribute('data-host', 'true')
    expect(el).toHaveAttribute('data-tools', 'false')
    expect(m.open).toHaveBeenCalledTimes(1)
    fireEvent.click(el)
    expect(screen.getByText('You can close this page now.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to my dashboard' })).toHaveAttribute('href', '/dashboard')
  })
  it('says what went wrong and tries again', async () => {
    m.open.mockRejectedValueOnce(new ApiRequestError(503, 'down')).mockResolvedValueOnce(room)
    render(<TestClassroom />)
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't open the test classroom")
    expect(screen.getByRole('link', { name: 'Back to my dashboard' })).toHaveAttribute('href', '/dashboard')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByTestId('room')).toBeInTheDocument())
  })
  it('does not open another room for someone PlugNMeet sent back', () => {
    m.open.mockClear()
    render(<TestClassroom left />)
    expect(screen.getByText('You can close this page now.')).toBeInTheDocument()
    expect(m.open).not.toHaveBeenCalled()
  })
  it('asks a signed-out visitor to sign in', async () => {
    m.open.mockRejectedValue(new ApiRequestError(401, 'no'))
    render(<TestClassroom />)
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth/login')
  })
})
