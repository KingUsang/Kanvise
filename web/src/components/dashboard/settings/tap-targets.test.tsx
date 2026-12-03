import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Choice, SaveFooter, Toggle } from './setting-controls'
import { GeneralSection } from './general-section'
import { ProfileSection } from './profile-section'
import { SecuritySection } from './security-section'
import type { AccountSettings, MyProfile } from '@/lib/settings-api'

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))

afterEach(cleanup)

/*
 * 44 px tap targets (16 R-09). jsdom has no layout, so these check the size
 * classes; the real measurements are taken in the browser (see the 4b
 * screenshots README, "Tap targets").
 */
const PROFILE: MyProfile = { id: 'me', first_name: 'Chidi', last_name: 'Okafor', email: 'chidi@example.com', bio: '', display_name: null, whatsapp_number: null, timezone: 'Africa/Lagos', profile_photo_url: null }
const SETTINGS: AccountSettings = {
  default_lesson_minutes: 60, classroom_opens_minutes: 15, remind_students_24h: false, end_lessons_automatically: true, auto_end_minutes: 10,
  record_lessons: true, students_can_watch_recordings: true, keep_recordings_days: 90, name: 'Alex Thompson Tutoring', logo_url: null, country: null, currency: null, timezone: null,
}

const fromSm = (element: HTMLElement) => element.className.split(/\s+/).filter((name) => /^(sm|md|lg):min-h-/.test(name) && name !== 'sm:min-h-11')

describe('Settings controls are at least 44 px', () => {
  it('the switch button is 44 px tall and 48 px wide, with the track drawn inside it', () => {
    render(<Toggle checked onChange={vi.fn()} label="Push" />)
    const button = screen.getByRole('switch', { name: 'Push' })
    expect(button).toHaveClass('h-11', 'min-h-11', 'w-12', 'min-w-12')
  })

  it('the Save changes footer and choice lists stay 44 px from the sm breakpoint', () => {
    render(<><SaveFooter dirty saving={false} error={null} onSave={vi.fn()} /><Choice value={1} label="Length" options={[{ value: 1, label: 'One' }]} onChange={vi.fn()} /></>)
    for (const element of [screen.getByRole('button', { name: 'Save changes' }), screen.getByRole('combobox', { name: 'Length' })]) {
      expect(element).toHaveClass('min-h-11')
      expect(fromSm(element)).toEqual([])
    }
  })

  it('the Upload photo buttons stay 44 px from the sm breakpoint', () => {
    render(<ProfileSection profile={PROFILE} onSave={vi.fn()} onPhoto={vi.fn()} />)
    const profile = screen.getByRole('button', { name: /Upload photo/ })
    cleanup()
    render(<GeneralSection settings={SETTINGS} onSave={vi.fn()} onLogo={vi.fn()} showTeamLink={false} />)
    const logo = screen.getAllByRole('button').find((button) => /logo/i.test(button.textContent ?? ''))
    for (const button of [profile, logo].filter((item): item is HTMLElement => Boolean(item))) {
      expect(button).toHaveClass('min-h-11')
      expect(fromSm(button)).toEqual([])
    }
  })

  it('the Team and Tutors links on General are 44 px tall (I17)', () => {
    render(<GeneralSection settings={SETTINGS} onSave={vi.fn()} onLogo={vi.fn()} showTeamLink />)
    for (const name of ['Tutors', 'Team']) expect(screen.getByRole('link', { name })).toHaveClass('min-h-11', 'inline-flex')
  })

  it('the Reset your password links are 44 px tall', () => {
    render(<SecuritySection email="chidi@example.com" onChangeEmail={vi.fn()} onChangePassword={vi.fn()} onSignOutOthers={vi.fn()} />)
    const links = screen.getAllByRole('link', { name: 'Reset your password.' })
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) expect(link).toHaveClass('min-h-11')
  })
})
