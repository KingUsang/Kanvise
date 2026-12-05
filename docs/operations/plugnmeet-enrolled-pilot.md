# PlugNmeet enrolled-class pilot runbook

This pilot uses the repurposed PlugNmeet VM for both classroom profiles.
Enrolled rooms have the full learning/recording layer; guest/link rooms use a
restricted PlugNmeet profile with manual cloud recording and no AI recap.

## Enablement

Set these API environment variables after the PlugNmeet server is reachable:

```text
PLUGNMEET_ENROLLED_ENABLED=true
PLUGNMEET_PILOT_SCHOOL_IDS=<one-or-more-school-uuids>
PLUGNMEET_SERVER_URL=https://<plugnmeet-host>
PLUGNMEET_API_KEY=<server-api-key>
PLUGNMEET_API_SECRET=<server-api-secret>
PLUGNMEET_WEBHOOK_URL=https://<kanvise-api-host>/webhooks/plugnmeet
PLUGNMEET_GUEST_ENABLED=true
RECORDER_CALLBACK_SECRET=<long-random-shared-secret>
CLASS_LINK_ENCRYPTION_KEY=<base64-encoded-32-byte-key>
PLUGNMEET_HEALTH_URL=https://<plugnmeet-host>
```

The PlugNmeet server runs all the time. The API does not start, wake or stop
it. Before it opens a classroom, the API only checks that the server answers at
`PLUGNMEET_HEALTH_URL` (or `PLUGNMEET_SERVER_URL`). If it does not answer, the
person sees "The classroom is not available right now" and can try again.
The older `PLUGNMEET_WORKER_CONTROL_ENABLED` and `AZURE_*` variables are no
longer read and can be removed from the API environment.

Keep the flag `false` until the provider health check, webhook signature check,
and browser smoke test pass. The API secret is server-only; never add it to
the web application environment.

## PlugNmeet server configuration

The PlugNmeet server must have webhooks enabled. Configure a supported
Insights `ai_text_chat` provider (for example Gemini or OpenAI) because the
native Generate with AI poll composer uses it; transcription and meeting
summarization can remain disabled. If Kanvise supplies a
per-room `webhook_url`, the server must also allow per-meeting webhook URLs:

```yaml
webhook_conf:
  enable: true
  enable_for_per_meeting: true
  url: ""

copyright_conf:
  allow_override: true
```

The PlugNmeet server is currently hosted on the Oracle classroom VM.
It owns the classroom media stack and TURN (`livekit.kanvise.com` and
`turn.kanvise.com`). The PlugNmeet recorder is intentionally not enabled on
that VM. Recording capture is a separate always-on Hetzner server (see
[`plugnmeet-recorder.md`](plugnmeet-recorder.md)); do not treat the Oracle
classroom VM as a recorder.

The installation guide requires a clean Ubuntu/Debian host with a public IP,
TLS, and the PlugNmeet and TURN subdomains; production guidance calls for at
least 4 CPU cores, 4 GB RAM, and 100 Mbps bandwidth, with 8+ cores/RAM
recommended when recording. The Oracle VM meets the classroom requirement.
The client asset response must be reachable from the Kanvise browser over HTTPS.

The PlugNmeet client is loaded by defining `window.plugNmeetConfig`, creating
`<div id="plugNmeet-app">`, placing the short-lived `pnm_access_token` cookie,
and loading the returned CSS/JS files. The `main-module.*` file must be loaded
as an ES module; no custom `initializePlugNmeet()` call is required.

## Room profile

Enrolled rooms use a 1,000-participant infrastructure safety ceiling (the
current PlugNmeet room API rejects zero), analytics, tutor-controlled recording,
whiteboard/PDF support, and polls. Tutors use PlugNmeet's native **Generate with
AI** poll flow: they type a short prompt, edit the generated native poll form,
then create the poll. Screen sharing, file uploads, virtual backgrounds, RTMP,
breakout rooms, transcription, meeting summarization, and E2EE are disabled.
The native AI poll composer is enabled for moderators. The
browser uses adaptive stream, dynacast, simulcast, VP8, h180, camera-off entry,
and device-specific webcam limits.

The recorder's `post_transcoding` hook uploads the finished MP4 directly to
private R2, deletes its local temporary file, and sends an HMAC-signed callback
to `/webhooks/plugnmeet-recording-upload`. Kanvise verifies the R2 object
before marking it playable. Deepgram then reads the R2 object and Kavi's
configured writing provider (Anthropic, Groq, OpenAI or OpenRouter, selected by
`KAVI_WRITING_PROVIDER` and its API key) makes a tutor-editable summary draft.
Both steps run only when `DEEPGRAM_API_KEY` is set and
`KAVI_RECORDING_SUMMARY_ENABLED=true`. A stopped/restarted recording is stored as
segments; PlugNmeet merges them asynchronously before the student-facing R2
recording is published. Guest/link recordings use the same verified R2
delivery, but skip transcription and recap generation. Tutors can create and
revoke an opaque playback link; the raw R2 URL remains short-lived.

The recorder's `post_transcoding` hook is
[`post-transcoding-r2.sh`](../../infra/plugnmeet-recorder/post-transcoding-r2.sh); its
installation and settings are in [`plugnmeet-recorder.md`](plugnmeet-recorder.md). It
receives one-time presigned URLs only; it does not receive broad R2 credentials. One
recorder serves staging and production: the hook asks each API in turn and the one
that owns the room accepts the recording.

## Recorder

The recorder is the always-on Hetzner server `kanvise-recorder`, described in
[`plugnmeet-recorder.md`](plugnmeet-recorder.md) with its measured capacity. Kanvise
no longer starts or stops it: the API does not know about it. A tutor's Record button
works whenever the room allows recording (the consent rule) and the recorder is up.

## Smoke test and rollback

Use one pilot school, one tutor, three enrolled students, and one administrator:

1. Start an enrolled class and confirm the PlugNmeet client loads.
2. Join as an enrolled student; verify camera-off, muted, and data-saver defaults.
3. Attempt the same class as an unenrolled student; expect `NOT_ENROLLED`.
4. Start and stop a tutor-controlled recording; wait for `recording_proceeded`
   and the processing job to finish. Confirm R2 is verified before the player
   and explicit Download action are shown.
5. As the tutor, review and publish the generated summary; as an enrolled
   student, verify the recording and summary are visible. Confirm an
   unenrolled user cannot access either resource.
6. Enable Polls, use PlugNmeet's native Generate with AI flow, edit the draft,
   and run one quiz.
7. End the room and verify webhook idempotency and attendance records.
8. Join a guest/link class, start a manual cloud recording, and verify the
   tutor can create and revoke its playback link while analytics and summaries
   remain unavailable.

Rollback is the reversible operation of setting
`PLUGNMEET_ENROLLED_ENABLED=false` or removing a school from
`PLUGNMEET_PILOT_SCHOOL_IDS`. Existing persisted PlugNmeet classes should be
allowed to finish; do not silently change their provider mid-session.
