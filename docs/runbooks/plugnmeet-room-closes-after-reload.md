# A live class closes when the tutor reloads

## Symptom

The tutor reloads the classroom. PlugNMeet shows "disconnected", then the
camera setup, then "the room has disconnected", and sends them away. The
dashboard then shows the lesson as starting soon, as if it never began.

## Cause (found 5 Dec 2026, staging, Biology lesson `8d606905…`)

| Time (UTC) | Where | What |
|---|---|---|
| 09:20:46 | API, 5-minute room check | Room `…-g1` active |
| 09:24:09 | API | Tutor reloads; `live_class.reentry_requested`, new join token for the same room |
| 09:24:29 | PlugNMeet | `room was not ended via API, triggering plugNmeet EndRoom flow` (event `room_finished`) |
| 09:25:00 | API, 5-minute room check | `provider_active: false`, then `plugnmeet_recovery_prepared`: lesson back to `scheduled` |

- **LiveKit closed the room 20 seconds after the last person left.** That is
  LiveKit's `departure_timeout`, default 20 s. It is not `empty_timeout` (a
  room nobody joined), which Kanvise sets to 900 s.
- A reload counts as leaving. The reload plus PlugNMeet's camera setup screen
  easily takes longer than 20 s.
- PlugNMeet v2.5.2's create-room request has only `room_id`,
  `max_participants`, `empty_timeout` and `metadata`. **Kanvise cannot set the
  departure timeout per room.** It is a LiveKit server setting.
- The room's `logout_url` sent everyone to `/dashboard`. The recovery
  (`prepare_live_class_provider_recovery`) put the lesson back to
  `scheduled`, so the dashboard showed it as not started.

## Fix

1. **LiveKit config on the PlugNMeet VM (`kanvise-plugnmeet`)**, applied
   5 Dec 2026 16:12 UTC with the owner's approval, when no class was open:
   - `/opt/plugNmeet/livekit.yaml`, under `room:`, added
     `departure_timeout: 300` (5 minutes).
   - Backup: `/opt/plugNmeet/livekit.yaml.bak-20261205-departure`.
   - Restarted the `plugnmeet-livekit-1` container. It was healthy after it
     restarted.
   - This one server serves **both staging and production**.
   - Only rooms created after the restart get the new timeout.
   - Ending a lesson still closes its room at once (`/room/endRoom`).
   - A room everyone has left now stays for 5 minutes.
2. **Kanvise (API and web):** an enrolled room's `logout_url` is now
   `/class/<lesson id>?left=1`.
   - The classroom page shows **You're out of the classroom** with **Rejoin**
     and **Open the lesson**, instead of the dashboard.
   - `left=1` stops it putting people straight back in after they pressed
     Leave in PlugNMeet.

## Checking it

- PlugNMeet VM:
  `sudo docker exec plugnmeet-plugnmeet-1 sh -c "sed -n '/^room:/,/^[a-z]/p' /app/livekit.yaml"`
  shows `departure_timeout: 300`.
- API VM:
  `sudo journalctl -u kanvise-api-staging --since "1 hour ago" -o cat | grep -A5 plugnmeet_reconciliation_checked`
  shows what the 5-minute room check saw.
- PlugNMeet:
  `sudo docker logs --since 30m plugnmeet-plugnmeet-1 2>&1 | grep -i room_finished`.
- By hand:
  1. Start a lesson.
  2. Reload.
  3. Wait 60 s on the camera setup.
  4. Join. You should be back in the same room.

## If it happens again

- Read the three logs above for the lesson id, in this order: API re-entry,
  PlugNMeet `room_finished`, API recovery.
- A `room_finished` more than 5 minutes after the last person left is
  expected.
- One sooner means the LiveKit setting was lost. For example, the file was
  replaced by a PlugNMeet upgrade or reinstall. Re-apply it.
- To undo the setting:
  `sudo cp -p /opt/plugNmeet/livekit.yaml.bak-20261205-departure /opt/plugNmeet/livekit.yaml && sudo docker restart plugnmeet-livekit-1`,
  when no class is open.
