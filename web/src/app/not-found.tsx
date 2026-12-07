import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f8f7f5] px-5 py-12 text-[#1b1c1c]">
      <section className="w-full max-w-md rounded-2xl border border-[#e3ded9] bg-white p-8 text-center shadow-sm">
        <Link href="/" aria-label="Kanvise home" className="mx-auto mb-6 flex w-fit items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
          <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-11 w-auto object-contain" />
        </Link>
        <h1 className="text-2xl font-medium text-[#1b1c1c]">Page not found</h1>
        <p className="mt-2 text-sm leading-6 text-[#625e6e]">
          That link may be out of date or the page may have moved.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#2e2877] px-5 text-sm font-medium text-white hover:bg-[#211969]"
          >
            Go home
          </Link>
          <Link
            href="/auth/login"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#d7d5df] px-5 text-sm font-medium text-[#2e2877] hover:bg-[#f8f6f3]"
          >
            Sign in
          </Link>
        </div>
      </section>
    </main>
  )
}
