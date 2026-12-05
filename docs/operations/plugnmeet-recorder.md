# PlugNMeet recorder (Hetzner)

Last verified: 5 December 2026. A recording from a test room on the live PlugNMeet
server was captured and transcoded, and the hook reached both APIs (each answered
404 for an unknown room, 401 for a bad signature). The R2 upload, the API's
confirmation and the Kavi summary have not yet been seen with a real class.

Replaces the AWS on-demand recorder, whose Lambda controller, scheduler job and
admission check were removed. The API no longer starts or stops any recorder.

## What runs where

| Piece | Where |
| --- | --- |
| PlugNMeet server, LiveKit, NATS | Oracle VM `kanvise-plugnmeet` (`livekit.kanvise.com`) |
| Recorder | Hetzner Cloud server `kanvise-recorder`, type `cx33` (4 shared vCPU, 8 GB), Nuremberg, about EUR 8.49 a month, always on |
| Recorder firewall | Hetzner Cloud firewall `kanvise-recorder-fw`: only SSH (administrator addresses) in; everything else outbound |

Hetzner is managed with the `hcloud` CLI context `kanvise` (API token on the
administrator's PC). The server's address is in `hcloud server list`.

The recorder reaches the PlugNMeet server in two ways:

- HTTPS to `https://livekit.kanvise.com`: Chrome joins each room as a hidden bot.
- NATS on `nats://<oracle public IP>:4222`. NATS is not public. It is opened only
  to the recorder's address by an Oracle NSG rule on `kanvise-plugnmeet-media`
  ("Kanvise Hetzner recorder to NATS (4222) only") and a matching UFW rule on the
  Oracle VM. NATS still authenticates every client with the PlugNMeet API key.
  If the recorder's address changes, update both rules.

One recorder serves staging and production: both APIs use the same PlugNMeet
server. The recorder needs no Redis and no Supabase access.

## Settings

Recorder `config.yaml` (`/opt/plugNmeet/recorder`, mode 600, holds the PlugNMeet
API key and secret):

- `mode: both` with `max_limit: 4` capture jobs; the transcoder runs one job at a time.
- Output 1280x720 at 15 fps (`width`, `height`, and `-framerate 15` in the
  `recording` `pre_input`). This is the profile measured below.
- `hooks.post_transcoding` runs `/opt/plugNmeet/post-transcoding-r2.sh`.

The hook reads `/etc/kanvise-recorder.env` (mode 600, loaded by a systemd drop-in):

```text
KANVISE_RECORDER_CALLBACK_URLS="https://staging-api.kanvise.com https://api.kanvise.com"
RECORDER_CALLBACK_SECRET=<same value as RECORDER_CALLBACK_SECRET on both APIs>
```

For each recording the hook asks each API in order for an upload URL. An API
answers 404 for a room that is not in its own database, so the recording goes to
the API that owns the class. The MP4 is uploaded straight to private R2 with a
one-time URL, then confirmed to that API, which marks it playable and queues Kavi.
If any step fails the MP4 stays on the recorder disk and nothing retries it
automatically: look at `journalctl -u plugnmeet-recorder`, fix the cause and
re-run the hook with the saved hook JSON, or upload by hand.

## Building the server again

The official installer (`plugNmeet-install`) installs the whole stack and is not
suitable here. Install only the recorder:

1. Ubuntu 24.04. Packages: `pulseaudio xvfb google-chrome-stable fontconfig curl jq
   openssl unzip xz-utils` and the Noto, Liberation and DejaVu font packages the
   installer lists.
2. FFmpeg **8.1** static build from BtbN (`ffmpeg-n8.1-latest-linux64-gpl-8.1.tar.xz`)
   into `/usr/bin`. The installer pins 9.0, which no longer exists (its download
   silently fails and the recorder then cannot start FFmpeg). FFmpeg 9.1 is
   installable but rejects the recorder's `-thread_queue_size` input option, so do
   not use it.
3. Recorder binary from the `plugNmeet-recorder` GitHub release (`linux-amd64`),
   `config_sample.yaml` as `config.yaml`, and the installer's
   `plugnmeet-recorder.service` unit. Set the server URL, API key and secret, the
   NATS URL and the settings above.
4. Copy `infra/plugnmeet-recorder/post-transcoding-r2.sh` to
   `/opt/plugNmeet/post-transcoding-r2.sh` (mode 755), create the env file and the
   systemd drop-in (`EnvironmentFile=/etc/kanvise-recorder.env`), then enable and
   start `plugnmeet-recorder`.
5. Open NATS to the new address in the Oracle NSG and UFW, and remove the old rules.

Healthy start-up logs end with `Successfully registered recorder with ID: node_01`
and `Recorder is ready`.

## Measured capacity

Measured on a `cx33` that also ran the PlugNMeet server (so a recorder-only box does
slightly better), with synthetic cameras on both sides of a 1:1 room. Real faces
cost a little more than the test pattern, so keep headroom.

| Rooms recording at once | Profile | Frames actually recorded | Box CPU |
| --- | --- | --- | --- |
| 1 | 1080p 30 fps | 30 fps | 44% |
| 3 | 1080p 30 fps | 30 fps | 70% |
| 5 | 1080p 30 fps | 20 fps | not captured |
| 6 | 1080p 30 fps | 14 fps (half the frames lost) | 100% |
| 6 | 720p 15 fps | 15 fps | 94% |

Chrome rendering the room is the main cost (about 0.4 vCPU a room whatever the
resolution); lowering resolution and frame rate mostly saves FFmpeg time.
`max_limit: 4` leaves headroom. A recording is about 2 MB a minute at 720p
(roughly 115 MB per class hour). Conversion to the final MP4 took 4 to 30 seconds
for 1 to 2.5 minutes of video.

## Known limits

See DEV-REC-006 and DEV-REC-007 in `docs/deviations.md`: one always-on server, no
autoscaling or automatic start and stop, and the retired `recorder_fleet_*` tables.
Recording is video, started by the tutor's Record button. Audio-only capture (for
transcripts and summaries without a recorder machine) has not been built or tested.
