import Link from 'next/link'

export default function StudentNotFound() {
  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-lg flex-col items-center justify-center px-dashboard-gutter py-12 text-center">
      <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground">We couldn&apos;t find that page</h1>
      <p className="mt-2 text-dashboard-small text-dashboard-muted">
        This link may have expired or moved. Head back to your Home page to see your lessons and work.
      </p>
      <Link
        href="/dashboard/student"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-dashboard-control bg-dashboard-primary px-5 text-sm font-medium text-white hover:bg-dashboard-primary-hover"
      >
        Back to Home
      </Link>
    </div>
  )
}
