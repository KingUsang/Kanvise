import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight, Lightbulb } from 'lucide-react'
import { ClassroomLink } from '@/components/classroom/classroom-link'
import { GuideCard } from '@/components/help/guide-card'
import { guideIcons, guideTints } from '@/components/help/guide-icons'
import { findGuide, helpGuides } from '@/content/help'

type Props = { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return helpGuides.map((guide) => ({ slug: guide.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = findGuide((await params).slug)
  return guide ? { title: `${guide.title} | Kanvise Help`, description: guide.summary, alternates: { canonical: `/help/${guide.slug}` } } : {}
}

export default async function HelpGuidePage({ params }: Props) {
  const guide = findGuide((await params).slug)
  if (!guide) notFound()
  const Icon = guideIcons[guide.icon]
  const ActionLink = guide.action?.href.startsWith('/class/') ? ClassroomLink : Link
  const related = guide.related.map(findGuide).filter((item) => item !== null)
  return (
    <div className="mx-auto max-w-2xl px-5 py-8 sm:py-12">
      <Link href="/help" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#2e2877] hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />All guides
      </Link>
      <article>
        <header className="mt-4">
          <span aria-hidden="true" className={`flex size-14 items-center justify-center rounded-2xl ${guideTints[guide.audience]}`}><Icon className="size-7" /></span>
          <h1 className="mt-4 text-3xl font-medium tracking-tight">{guide.title}</h1>
          <p className="mt-2 text-lg leading-7 text-[#5d5a70]">{guide.summary}</p>
          <p className="mt-2 text-sm text-[#6f6b86]">{guide.minutes} min read</p>
        </header>
        <div className="mt-8 space-y-5">
          {guide.sections.map((section) => (
            <section key={section.heading} className="rounded-2xl border border-[#e5e2ef] bg-white p-5 sm:p-6">
              <h2 className="text-lg font-medium">{section.heading}</h2>
              {section.text ? <p className="mt-2 leading-7 text-[#45425a]">{section.text}</p> : null}
              {section.steps ? (
                <ol className="mt-4 space-y-4">
                  {section.steps.map((step, index) => (
                    <li key={step} className="relative flex gap-3">
                      {index < section.steps!.length - 1 ? <span aria-hidden="true" className="absolute bottom-[-1rem] left-[0.875rem] top-7 w-px bg-[#ddd9f0]" /> : null}
                      <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#2e2877] text-sm font-medium text-white">{index + 1}</span>
                      <span className="min-w-0 flex-1 pt-0.5 leading-6 text-[#2c2945]">{step}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {section.tip ? (
                <p className="mt-4 flex gap-3 rounded-xl bg-[#fff6ec] p-3 text-sm leading-6 text-[#6b3a0c]">
                  <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{section.tip}
                </p>
              ) : null}
            </section>
          ))}
        </div>
        {guide.action ? (
          <ActionLink href={guide.action.href} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2e2877] px-5 font-medium text-white hover:bg-[#241f60] sm:w-auto">
            {guide.action.label}<ArrowRight aria-hidden="true" className="size-4" />
          </ActionLink>
        ) : null}
      </article>
      {related.length ? (
        <aside aria-labelledby="related-guides" className="mt-12">
          <h2 id="related-guides" className="text-lg font-medium">Read next</h2>
          <ul className="mt-4 space-y-3">
            {related.map((item) => <li key={item.slug}><GuideCard guide={item} /></li>)}
          </ul>
        </aside>
      ) : null}
    </div>
  )
}
