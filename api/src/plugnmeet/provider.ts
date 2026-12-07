import { supabase } from '../lib/supabase'
import { plugNmeet, plugNmeetClientUrl, plugNmeetConfigured, createEnrolledRoomRequest, createGuestRoomRequest } from './client'

export type ClassroomProvider = 'plugnmeet'

export function providerForClass(input: { accessMode?: string | null; schoolId: string | null | undefined; persisted?: string | null }): ClassroomProvider {
  // Kanvise has one classroom provider. Persisted legacy values are handled
  // by the cancellation migration, never by a browser fallback.
  void input
  return 'plugnmeet'
}

export async function createPlugNmeetRoom(input: { roomId: string; title: string; schoolId: string; courseId: string | null; accessMode: string; recordingAllowed?: boolean }) {
  const request = input.accessMode === 'anyone_with_link' ? createGuestRoomRequest(input) : createEnrolledRoomRequest(input)
  if (input.recordingAllowed === false) {
    // Recording is not allowed for this room (for example a student has not consented): the class runs without it.
    request.metadata.room_features.recording_features = {
      is_allow: false, is_allow_cloud: false, is_allow_local: false,
      enable_auto_cloud_recording: false, only_record_admin_webcams: false,
    }
  }
  await plugNmeet.createRoom(request)
  return { provider: 'plugnmeet' as const, providerRoomId: input.roomId, serverUrl: plugNmeetClientUrl() }
}

/**
 * A private room for one tutor or admin to check their camera, microphone and speakers (07 CR-10).
 * It has no lesson record, no webhook back to Kanvise and no recording. Only a token issued to that
 * person opens it, and it closes by itself a minute after they leave.
 */
export async function createTestRoom(input: { roomId: string; schoolId: string }) {
  const request = createEnrolledRoomRequest({ roomId: input.roomId, title: 'Classroom check', schoolId: input.schoolId, courseId: null })
  delete request.metadata.webhook_url
  // The room id is not a lesson id, so leaving goes back to the check's own page.
  if (request.metadata.logout_url) request.metadata.logout_url = `${process.env.FRONTEND_URL!.replace(/\/$/, '')}/class/test?left=1`
  request.empty_timeout = 60
  request.max_participants = 2
  request.metadata.welcome_message = 'This is a private room to check your camera, microphone and speakers.'
  request.metadata.room_features.recording_features = {
    is_allow: false, is_allow_cloud: false, is_allow_local: false,
    enable_auto_cloud_recording: false, only_record_admin_webcams: false,
  }
  await plugNmeet.createRoom(request)
  return { providerRoomId: input.roomId }
}

export async function getPlugNmeetClientConfig(input: { roomId: string; userId: string; name: string; isHost: boolean; isModerator?: boolean; schoolId: string; accessMode?: string | null; profilePic?: string | null }) {
  const isModerator = input.isModerator ?? input.isHost
  const context = {
    room_id: input.roomId,
    actor_id: input.userId,
    access_profile: input.isHost ? 'tutor' : isModerator ? 'admin' : input.accessMode === 'anyone_with_link' ? 'guest' : 'enrolled',
    is_moderator: isModerator,
  }
  const startedAt = Date.now()
  try {
    const tokenResult = await plugNmeet.getJoinToken({
      room_id: input.roomId,
      user_info: {
        name: input.name,
        user_id: input.userId,
        // School admins who join a class are intentionally full PlugNmeet
        // moderators, while isHost remains reserved for the assigned tutor in
        // Kanvise's own UI and class-management rules.
        is_admin: isModerator,
        is_hidden: false,
        client_type: 'WEB',
        user_metadata: {
          ...(input.profilePic ? { profile_pic: input.profilePic } : {}),
          extra_data: { school_id: input.schoolId, access_profile: context.access_profile },
          // Students remain locked from publishing a screen; tutors and school
          // admins are moderators and can use the classroom controls.
          lock_settings: { lock_screen_sharing: !isModerator, lock_chat_file_share: true },
        },
      },
    })
    const token = tokenResult.token || tokenResult.join_token
    if (!token) throw new Error('PlugNmeet did not return a join token')
    console.info('live_class.plugnmeet_join_token_issued', { ...context, elapsed_ms: Date.now() - startedAt })

    const files = await plugNmeet.getClientFiles()
    console.info('live_class.plugnmeet_client_config_ready', {
      ...context,
      elapsed_ms: Date.now() - startedAt,
      css_file_count: (files.css_files || files.css || []).length,
      js_file_count: (files.js_files || files.js || []).length,
    })
    return {
      provider: 'plugnmeet' as const,
      room_id: input.roomId,
      join_token: token,
      server_url: plugNmeetClientUrl(),
      client_files: { css_files: files.css_files || files.css || [], js_files: files.js_files || files.js || [] },
      is_host: input.isHost,
    }
  } catch (error) {
    // Never log the token or participant name. The room and actor IDs are
    // sufficient to correlate this request with PlugNmeet's server logs.
    console.error('live_class.plugnmeet_client_config_failed', {
      ...context,
      elapsed_ms: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    })
    throw error
  }
}

export async function persistProvider(input: { classId: string; provider: ClassroomProvider; providerRoomId: string; schoolId: string }) {
  const { error } = await (supabase as any).from('live_classes').update({
    classroom_provider: input.provider,
    provider_room_id: input.providerRoomId,
  }).eq('id', input.classId).eq('school_id', input.schoolId)
  if (error) throw error
}
