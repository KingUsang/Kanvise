'use client'

import { Search } from 'lucide-react'
import { useState } from 'react'
import { helpGroups, searchGuides, SUPPORT_EMAIL } from '@/content/help'
import { GuideCard } from './guide-card'

/** The /help home: a search box over every guide, grouped by who it is for. */
export function HelpIndex() {
  const [query, setQuery] = useState('')
  const found = searchGuides(query)
  return (
    <>
      <section className="bg-[radial-gradient(120%_140%_at_80%_0%,#4a3fae_0%,#2e2877_45%,#1b1650_100%)] px-5 py-14 text-center text-white sm:py-20">
        <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">How can we help?</h1>
        <p className="mx-auto mt-3 max-w-md text-white/80">Short guides for teaching on Kanvise.</p>
        <label className="relative mx-auto mt-7 block max-w-lg">
          <span className="sr-only">Search the guides</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-[#6f6b86]" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try “payment” or “camera”"
            className="h-14 w-full rounded-2xl border-0 bg-white pl-12 pr-4 text-base text-[#1d1940] shadow-lg outline-none placeholder:text-[#8a869e] focus-visible:ring-4 focus-visible:ring-[#f7a35c]"
          />
        </label>
      </section>
      <div className="mx-auto max-w-4xl space-y-10 px-5 py-10 sm:py-14">
        <p role="status" className="sr-only">{query ? `${found.length} guides match` : ''}</p>
        {helpGroups.map((group) => {
          const guides = found.filter((guide) => guide.audience === group.id)
          if (!guides.length) return null
          return (
            <section key={group.id} aria-labelledby={`help-${group.id}`}>
              <h2 id={`help-${group.id}`} className="text-xl font-medium text-[#1d1940]">{group.title}</h2>
              <p className="mt-1 text-sm text-[#5d5a70]">{group.description}</p>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {guides.map((guide) => <li key={guide.slug}><GuideCard guide={guide} /></li>)}
              </ul>
            </section>
          )
        })}
        {!found.length ? (
          <p className="rounded-2xl border border-dashed border-[#c9c4e6] bg-white p-8 text-center text-[#5d5a70]">
            No guide matches that yet. <a className="font-medium text-[#2e2877] underline" href={`mailto:${SUPPORT_EMAIL}`}>Ask us</a> and we will answer.
          </p>
        ) : null}
      </div>
    </>
  )
}
