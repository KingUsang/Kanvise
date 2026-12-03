import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('user', { id: 'tutor-1', school_id: 'school-1', role: 'tutor' })
    await next()
  },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
    const u = c.get('user')
    c.set('account', {
      id: u.school_id,
      membershipId: 'membership-1',
      role: u.role === 'student' ? 'learner' : u.role,
    })
    await next()
  },
  requireRole: () => async (_c: any, next: () => Promise<void>) => next(),
}))

import { mocksRouter } from './mocks'

describe('retired mock PDF and Word document import routes (20 DM-20, DM-21)', () => {
  it('returns 410 MOCK_IMPORT_RETIRED on POST /mocks/import/pdf without calling any external AI provider', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const form = new FormData()
    form.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'exam.pdf')

    const response = await mocksRouter.request('/import/pdf', {
      method: 'POST',
      body: form,
    })

    expect(response.status).toBe(410)
    expect(await response.json()).toEqual({
      error:
        'Document question import has been retired. Draft quiz questions with Kavi inside a course instead.',
      code: 'MOCK_IMPORT_RETIRED',
      retryable: false,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('returns 410 MOCK_IMPORT_RETIRED on POST /mocks/import/document-text', async () => {
    const response = await mocksRouter.request('/import/document-text', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ document_text: '1. What is 2 + 2?', file_name: 'maths.docx' }),
    })

    expect(response.status).toBe(410)
    expect(await response.json()).toMatchObject({
      code: 'MOCK_IMPORT_RETIRED',
      retryable: false,
    })
  })
})
