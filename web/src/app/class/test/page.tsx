import TestClassroom from './TestClassroom'

/**
 * The private test classroom (07 CR-10). A static segment, so it wins over /class/[id].
 * Sign-in is checked by the API call the client makes; a person who is not signed in sees the sign-in message there.
 */
export default function Page() {
  return <TestClassroom />
}
