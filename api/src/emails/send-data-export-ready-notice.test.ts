import { describe, expect, it, vi } from 'vitest'
import { DATA_EXPORT_READY_ACTION, DATA_EXPORT_READY_SUBJECT, sendDataExportReadyNotice } from './send-data-export-ready-notice'

describe('NTF-115 data export ready notice', () => {
  it('uses the seven-day Settings continuation and durable idempotency key', async () => {
    const send = vi.fn().mockResolvedValue({ id: 'provider-id', provider: 'resend' })
    await sendDataExportReadyNotice({
      email: 'admin@example.com',
      exportToken: 'opaque-token',
      exportId: 'export-1',
      env: { FRONTEND_URL: 'https://kanvise.com', EMAIL_FROM: 'Kanvise <noreply@example.com>', RESEND_API_KEY: 're_test' } as NodeJS.ProcessEnv,
      send,
    })
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      to: ['admin@example.com'],
      subject: DATA_EXPORT_READY_SUBJECT,
      html: expect.stringContaining('Download export'),
      html: expect.stringContaining('7 days'),
      html: expect.stringContaining('opaque-token'),
    }), expect.objectContaining({
      event: 'data_export_ready',
      idempotencyKey: 'data-export-ready:export-1:admin@example.com',
    }))
    expect(DATA_EXPORT_READY_ACTION).toBe('Download export')
  })
})
