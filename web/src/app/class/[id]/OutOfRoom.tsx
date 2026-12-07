'use client'

import Link from 'next/link'
import { ActionButton, Card, CloseTabNote, Screen, lightPrimary, lightSecondary } from './classroom-ui'

/**
 * Where PlugNMeet sends someone who left the room or whose room closed (its logout address carries ?left=1).
 * The classroom would otherwise go straight back in; this asks first. Rejoin opens the lesson's normal entry: back into
 * a running lesson, or the start card if the room had to be opened again.
 */
export default function OutOfRoom({ backHref, backLabel, onRejoin }: { backHref: string; backLabel: string; onRejoin: () => void }) {
  return (
    <Screen label="Classroom">
      <Card>
        <h1 className="text-xl font-medium">You&apos;re out of the classroom</h1>
        <p className="mt-2 text-sm leading-6 text-[#66616c]">You left, or the connection to the room closed. If the lesson is still on, you can go back in.</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <ActionButton className={lightPrimary} onClick={onRejoin}>Rejoin</ActionButton>
          <Link href={backHref} className={`${lightSecondary} w-full sm:w-auto`}>{backLabel}</Link>
        </div>
        <CloseTabNote>{"If you're finished, you can close this page."}</CloseTabNote>
      </Card>
    </Screen>
  )
}
