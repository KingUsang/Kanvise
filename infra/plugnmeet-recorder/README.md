# PlugNmeet recorder

The recorder is one always-on Hetzner server. Its setup, settings, capacity
measurements and failure handling are in
[`docs/operations/plugnmeet-recorder.md`](../../docs/operations/plugnmeet-recorder.md).

This directory holds the one file that runs on it:

- `post-transcoding-r2.sh`: the recorder's long-lived `post_transcoding` hook. It asks
  Kanvise (each API in `KANVISE_RECORDER_CALLBACK_URLS`, in order) for a one-time R2
  upload URL, uploads the finished MP4, confirms delivery and removes the local file.
  Required environment: `RECORDER_CALLBACK_SECRET` and `KANVISE_RECORDER_CALLBACK_URLS`
  (or the older single `KANVISE_RECORDER_CALLBACK_URL`). Needs `curl`, `jq` and `openssl`.

The AWS EC2/Lambda recorder controller, idle-stop script and heartbeat units that
used to live here were removed with the AWS recorder.
