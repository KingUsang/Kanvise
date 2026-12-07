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

/** A token good for at least a minute. Refreshes and saves when it is about to expire. Null when Calendly refuses the refresh (the tutor disconnected there). */
export async function validAccessToken(connection: Connection, fetchImpl?: Fetch): Promise<string | null> {
  if (new Date(connection.expires_at).getTime() - Date.now() > 60_000) return decryptSecret(connection.access_token_enc)
  try {
    const fresh = await refreshTokens(decryptSecret(connection.refresh_token_enc), fetchImpl)
    const { error } = await db.from('calendly_connections').update({
      access_token_enc: encryptSecret(fresh.accessToken), refresh_token_enc: encryptSecret(fresh.refreshToken),
      expires_at: fresh.expiresAt.toISOString(), updated_at: new Date().toISOString(),
    }).eq('school_id', connection.school_id).eq('tutor_id', connection.tutor_id)
    if (error) throw error
    return fresh.accessToken
  } catch (error) {
    console.error('[calendly] refresh failed', { tutor: connection.tutor_id, message: error instanceof Error ? error.message : 'unknown' })
    return null
  }
}
