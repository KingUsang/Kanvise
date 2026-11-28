import { describe, expect, it, vi } from 'vitest'
import {
  EMAIL_CHANGE_NOTICE_ACTION,
  EMAIL_CHANGE_NOTICE_SUBJECT,
  emailChangeNoticeResetUrl,
  sendEmailChangeNotice,
} from './send-email-change-notice'

const env = {
  FRONTEND_URL: 'https://kanvise.com/',
  RESEND_API_KEY: 're_test',
  EMAIL_FROM: 'Kanvise <noreply@mail.kanvise.com>',
} as NodeJS.ProcessEnv

describe('email change notice to the old address (18 NTF-112, D-10)', () => {
  it('sends the NTF-112 wording to the old address only, with a Reset password button', async () => {
    const send = vi.fn().mockResolvedValue({ id: 'provider-id', provider: 'resend' })

    await sendEmailChangeNotice({ oldEmail: ' Old@Example.com ', requestId: 'req-1', env, send })

    expect(send).toHaveBeenCalledTimes(1)
    const [payload, options] = send.mock.calls[0]
    expect(payload.to).toEqual(['old@example.com'])
    expect(payload.subject).toBe('Someone asked to change your Kanvise email.')
    expect(EMAIL_CHANGE_NOTICE_SUBJECT).toBe(payload.subject)
    expect(payload.html).toContain('If this was you, no action is needed.')
    expect(payload.html).toContain(EMAIL_CHANGE_NOTICE_ACTION)
    expect(payload.html).toContain('https://kanvise.com/auth/forgot-password?email=old%40example.com')
    expect(payload.text).toContain("If it wasn't, reset your password now.")
    // The body already says what to do, so the generic ignore line is left out.
    expect(payload.html).not.toContain('safely ignore')
    expect(payload.text).not.toContain('safely ignore')
    // An essential message: no unsubscribe link, the footer says why it was sent.
    expect(payload.html).not.toMatch(/unsubscribe/i)
    expect(payload.html).toContain('asked to change the email address on your Kanvise account')
    expect(options).toMatchObject({ event: 'email_change_notice', idempotencyKey: 'email-change-notice:req-1:old@example.com' })
  })

  it('uses a new idempotency key when the person asks again', async () => {
    const send = vi.fn().mockResolvedValue({ id: null, provider: 'resend' })
    await sendEmailChangeNotice({ oldEmail: 'old@example.com', requestId: 'req-1', env, send })
    await sendEmailChangeNotice({ oldEmail: 'old@example.com', requestId: 'req-2', env, send })
    expect(send.mock.calls[0][1].idempotencyKey).not.toBe(send.mock.calls[1][1].idempotencyKey)
  })

  it('rejects a blank old address instead of sending', async () => {
    const send = vi.fn()
    await expect(sendEmailChangeNotice({ oldEmail: '  ', requestId: 'req-1', env, send })).rejects.toThrow('oldEmail is required')
    expect(send).not.toHaveBeenCalled()
  })

  it('builds the reset link without a double slash', () => {
    expect(emailChangeNoticeResetUrl('https://kanvise.com/', 'a+b@example.com')).toBe('https://kanvise.com/auth/forgot-password?email=a%2Bb%40example.com')
  })
})
