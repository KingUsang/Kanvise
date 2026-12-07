'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import * as Sentry from '@sentry/nextjs'

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-[#f8f7f5] p-6 font-sans text-[#1b1c1c]">
        <main className="w-full max-w-md rounded-2xl border border-[#e3ded9] bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-medium text-[#1b1c1c]">Something went wrong</h1>
          <p className="mt-2 text-sm leading-6 text-[#625e6e]">
            Kanvise ran into an unexpected error. Try reloading the page.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white hover:bg-[#211969]"
            >
              Try again
            </button>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#d7d5df] px-5 text-sm font-medium text-[#2e2877] hover:bg-[#f8f6f3]"
            >
              Go home
            </Link>
          </div>
        </main>
      </body>
    </html>
  )
}
