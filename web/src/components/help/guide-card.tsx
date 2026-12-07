import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { HelpGuide } from '@/content/help'
import { guideIcons, guideTints } from './guide-icons'

export function GuideCard({ guide }: { guide: HelpGuide }) {
  const Icon = guideIcons[guide.icon]
  return (
    <Link href={`/help/${guide.slug}`} className="group flex h-full gap-4 rounded-2xl border border-[#e5e2ef] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#c9c4e6] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e2877] motion-reduce:transform-none motion-reduce:transition-none">
      <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${guideTints[guide.audience]}`}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-[#1d1940]">{guide.title}</span>
        <span className="mt-1 block text-sm leading-6 text-[#5d5a70]">{guide.summary}</span>
        <span className="mt-3 flex items-center gap-1.5 text-sm text-[#2e2877]">
          {guide.minutes} min read
          <ArrowRight aria-hidden="true" className="size-4 transition group-hover:translate-x-1 motion-reduce:transition-none" />
        </span>
      </span>
    </Link>
  )
}
