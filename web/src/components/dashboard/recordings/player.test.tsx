import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlayerFrame, SPEEDS } from './recording-player'

afterEach(cleanup)

describe('Recording player (REC-04)', () => {
  it('shows a black frame with a spinner while it loads', () => {
    render(<PlayerFrame state={{ kind: 'loading' }} onRetry={vi.fn()} />)
    expect(screen.getByRole('status', { name: 'Loading the recording' })).toBeInTheDocument()
    expect(document.querySelector('video')).toBeNull()
  })

  it('says it could not play, with Try again', () => {
    const onRetry = vi.fn()
    render(<PlayerFrame state={{ kind: 'error' }} onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent("This recording couldn't play. Try again.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('plays inside the page with no download, no picture in picture and no right click menu', () => {
    render(<PlayerFrame state={{ kind: 'ready', url: 'https://signed.example/file' }} onRetry={vi.fn()} />)
    const video = document.querySelector('video') as HTMLVideoElement
    expect(video).toHaveAttribute('src', 'https://signed.example/file')
    expect(video.getAttribute('controlslist')).toMatch(/nodownload/)
    expect(video).toHaveAttribute('disablepictureinpicture')
    expect(video).toHaveAttribute('playsinline')
    expect(fireEvent.contextMenu(video)).toBe(false)
    expect(document.body.textContent).not.toMatch(/Download|Share/)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('has speeds 1×, 1.25×, 1.5× and 2×, and applies the one chosen', () => {
    render(<PlayerFrame state={{ kind: 'ready', url: 'https://signed.example/file' }} onRetry={vi.fn()} />)
    const group = screen.getByRole('group', { name: 'Playback speed' })
    expect([...group.querySelectorAll('button')].map((button) => button.textContent)).toEqual(SPEEDS.map((speed) => `${speed}×`))
    const video = document.querySelector('video') as HTMLVideoElement
    fireEvent.click(screen.getByRole('button', { name: '1.5×' }))
    expect(video.playbackRate).toBe(1.5)
    expect(screen.getByRole('button', { name: '1.5×' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('skips 10 seconds with the arrow keys and plays or pauses with Space', () => {
    render(<PlayerFrame state={{ kind: 'ready', url: 'https://signed.example/file' }} onRetry={vi.fn()} />)
    const video = document.querySelector('video') as HTMLVideoElement
    const play = vi.spyOn(video, 'play').mockResolvedValue(undefined)
    Object.defineProperty(video, 'paused', { value: true, configurable: true })
    video.currentTime = 30
    fireEvent.keyDown(video, { key: 'ArrowRight' })
    expect(video.currentTime).toBe(40)
    fireEvent.keyDown(video, { key: 'ArrowLeft' })
    fireEvent.keyDown(video, { key: 'ArrowLeft' })
    expect(video.currentTime).toBe(20)
    fireEvent.keyDown(video, { key: ' ' })
    expect(play).toHaveBeenCalled()
  })

  it('reports a video that fails to load', () => {
    const onVideoError = vi.fn()
    render(<PlayerFrame state={{ kind: 'ready', url: 'https://signed.example/file' }} onRetry={vi.fn()} onVideoError={onVideoError} />)
    fireEvent.error(document.querySelector('video') as HTMLVideoElement)
    expect(onVideoError).toHaveBeenCalled()
  })

  it('has 44px speed buttons', () => {
    render(<PlayerFrame state={{ kind: 'ready', url: 'https://signed.example/file' }} onRetry={vi.fn()} />)
    for (const button of screen.getByRole('group', { name: 'Playback speed' }).querySelectorAll('button')) expect(button.className).toMatch(/min-h-11 min-w-11/)
  })
})
