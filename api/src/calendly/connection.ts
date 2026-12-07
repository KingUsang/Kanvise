import { supabase } from '../lib/supabase'
import { decryptSecret, encryptSecret } from './crypto'
import { refreshTokens, type Fetch } from './client'

const db = supabase as any

export type Connection = {
  school_id: string; tutor_id: string; calendly_user_uri: string; organization_uri: string | null; email: string | null
  access_token_enc: string; refresh_token_enc: string; expires_at: string
  event_type_uri: string | null; event_type_name: string | null; webhook_uri: string | null; webhook_signing_key_enc: string | null
}

export async function loadConnection(schoolId: string, tutorId: string): Promise<Connection | null> {
  const { data, error } = await db.from('calendly_connections').select('*').eq('school_id', schoolId).eq('tutor_id', tutorId).maybeSingle()
  if (error) throw error
  return data ?? null
}

/**
 * Calendly's refresh tokens work once. Two requests renewing at the same moment
 * would spend the same one, so renewals for a tutor share one call in this
 * process, and a refusal re-reads the row in case another process got there first.
 */
const renewing = new Map<string, Promise<string | null>>()

async function renew(connection: Connection, fetchImpl?: Fetch): Promise<string | null> {
  // The row may have been renewed since the caller read it.
  const latest = (await loadConnection(connection.school_id, connection.tutor_id)) ?? connection
  if (stillValid(latest)) return decryptSecret(latest.access_token_enc)
  try {
    const fresh = await refreshTokens(decryptSecret(latest.refresh_token_enc), fetchImpl)
    const { error } = await db.from('calendly_connections').update({
      access_token_enc: encryptSecret(fresh.accessToken), refresh_token_enc: encryptSecret(fresh.refreshToken),
      expires_at: fresh.expiresAt.toISOString(), updated_at: new Date().toISOString(),
    }).eq('school_id', connection.school_id).eq('tutor_id', connection.tutor_id)
    if (error) throw error
    return fresh.accessToken
  } catch (error) {
    const other = await loadConnection(connection.school_id, connection.tutor_id).catch(() => null)
    if (other && stillValid(other)) return decryptSecret(other.access_token_enc)
    console.error('[calendly] refresh failed', { tutor: connection.tutor_id, message: error instanceof Error ? error.message : 'unknown' })
    return null
  }
}

const stillValid = (connection: Connection) => new Date(connection.expires_at).getTime() - Date.now() > 60_000

/** A token good for at least a minute. Refreshes and saves when it is about to expire. Null when Calendly refuses the refresh (the tutor disconnected there). */
export async function validAccessToken(connection: Connection, fetchImpl?: Fetch): Promise<string | null> {
  if (stillValid(connection)) return decryptSecret(connection.access_token_enc)
  const key = `${connection.school_id}:${connection.tutor_id}`
  let pending = renewing.get(key)
  if (!pending) {
    pending = renew(connection, fetchImpl).finally(() => renewing.delete(key))
    renewing.set(key, pending)
  }
  return pending
}
