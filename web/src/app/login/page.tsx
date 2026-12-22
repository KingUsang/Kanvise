import { redirect } from 'next/navigation'

/** People type /login; the sign-in page lives at /auth/login. */
export default async function LoginRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item)
  }
  const query = params.toString()
  redirect(`/auth/login${query ? `?${query}` : ''}`)
}
