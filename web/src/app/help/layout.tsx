import Link from 'next/link'
import { SUPPORT_EMAIL } from '@/content/help'

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#f8f7fc] font-sans text-[#1d1940]">
      <header className="border-b border-[#e5e2ef] bg-white">
        <div className="mx-auto flex min-h-16 max-w-4xl items-center justify-between gap-4 px-5">
          <Link href="/help" className="flex min-h-11 items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
            <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-7 w-auto" />
            <span className="text-lg font-medium tracking-tight text-[#2e2877]">Kanvise <span className="text-[#6f6b86]">Help</span></span>
          </Link>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-xl bg-[#2e2877] px-4 text-sm font-medium text-white hover:bg-[#241f60]">Open Kanvise</Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-[#e5e2ef] bg-white px-5 py-8 text-center text-sm text-[#5d5a70]">
        Still stuck? Email <a className="font-medium text-[#2e2877] underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and a person will answer.
      </footer>
    </div>
  )
}
