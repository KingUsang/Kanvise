import { beforeEach, describe, expect, it } from 'vitest'
import { bindAccountToUser, getActiveAccountId, setActiveAccountId, userIdFromAccessToken } from './account-preference'

const ACCOUNT = '11111111-1111-4111-8111-111111111111'
const token = (sub: string) => `h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`

describe('account selection belongs to the person who made it', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.cookie = 'kanvise_account=; Max-Age=0; Path=/'
  })

  it('reads the user id from an access token', () => {
    expect(userIdFromAccessToken(token('user-a'))).toBe('user-a')
    expect(userIdFromAccessToken('not-a-token')).toBeNull()
  })

  it('keeps the selection for the same person', () => {
    bindAccountToUser('user-a')
    setActiveAccountId(ACCOUNT)
    bindAccountToUser('user-a')
    expect(getActiveAccountId()).toBe(ACCOUNT)
  })

  it('drops the selection when a different person is signed in', () => {
    bindAccountToUser('user-a')
    setActiveAccountId(ACCOUNT)
    bindAccountToUser('user-b')
    expect(getActiveAccountId()).toBeNull()
  })
})
