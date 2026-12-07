import Link from 'next/link'
import { ArrowLeft, KeyRound } from 'lucide-react'

export default function AuthCodeError() {
  return <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8">
    <section className="w-full max-w-[500px] rounded-[20px] border border-[#e1e0e6] bg-white px-5 py-8 text-center sm:rounded-[24px] sm:px-10 sm:py-11 lg:px-12">
      <Link href="/" aria-label="Kanvise home" className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-11 w-auto object-contain" /></Link>
      <h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">This link can’t be used</h1>
      <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">It may have expired or already been used. Return to the screen where you started and request a new link.</p>
      <div className="mt-7 space-y-3"><Link href="/auth/login" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#994704] px-5 text-sm font-medium text-white hover:bg-[#7d3903]"><ArrowLeft aria-hidden size={16}/>Back to sign in</Link><Link href="/auth/forgot-password" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#d7d5df] px-5 text-sm font-medium text-[#2e2877] hover:bg-[#fafafa]"><KeyRound aria-hidden size={16}/>Reset password</Link></div>
    </section>
  </main>
}
