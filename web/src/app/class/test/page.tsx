import TestClassroom from './TestClassroom'

/**
 * The private test classroom (07 CR-10). A static segment, so it wins over /class/[id].
 * Sign-in is checked by the API call the client makes; a person who is not signed in sees the sign-in message there.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ left?: string }> }) {
  // PlugNMeet sends people back with ?left=1 when they leave the room.
  return <TestClassroom left={(await searchParams).left === '1'} />
}
