'use client'

import { useEffect } from 'react'
import { fetchMyProfile, saveMyProfile } from '@/lib/settings-api'
import { browserZone, isChosenZone, rememberZone } from '@/lib/time-zone'

/** Reads the saved time zone. Someone who has none gets their browser's saved, so emails use it too. */
export function TimeZoneSync() {
  useEffect(() => {
    void (async () => {
      const profile = await fetchMyProfile()
      if (isChosenZone(profile.timezone)) return rememberZone(profile.timezone)
      rememberZone(null)
      const zone = browserZone()
      if (isChosenZone(zone)) await saveMyProfile({ timezone: zone })
    })().catch(() => undefined)
  }, [])
  return null
}
