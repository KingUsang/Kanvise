'use client'

import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { Menu } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { fieldControlClassName } from '@/components/ui/field'
import {
  findSettingRows,
  groupedSettingsSections,
  rowPlace,
  SETTINGS_CARDS,
  sectionLabel,
  type SettingsRow,
  type SettingsSectionId,
} from '@/lib/settings-catalogue'

/**
 * The Settings layout (12 Layout): header with Jump to and Find a setting, a
 * left list under PERSONAL, LESSONS and ACCOUNT, and the section's cards on
 * the right. On phones the list is the first screen and a section opens with
 * a back arrow (16 Settings).
 */
export function SettingsView({ isAdmin, section, onSelect, query, onQuery, onPickRow, onJump, children }: {
  isAdmin: boolean
  /** null: nothing chosen yet. Desktop shows the first section, phones show the list. */
  section: SettingsSectionId | null
  onSelect: (id: SettingsSectionId | null) => void
  query: string
  onQuery: (value: string) => void
  onPickRow: (row: SettingsRow) => void
  onJump: (cardId: string) => void
  children: ReactNode
}) {
  const groups = groupedSettingsSections(isAdmin)
  const first = groups[0]?.sections[0]?.id ?? 'profile'
  const current = section ?? first
  const searching = query.trim().length > 0
  const results = searching ? findSettingRows(query, isAdmin) : []
  const cards = SETTINGS_CARDS[current] ?? []

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <PageHeader title="Settings" description="Set up Kanvise the way you teach." />
      <div className="mt-4 flex flex-wrap items-center gap-2 md:justify-end">
        <div className="relative min-w-0 flex-1 md:max-w-64 md:flex-none">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
          <input type="search" aria-label="Find a setting" placeholder="Find a setting" value={query} onChange={(event) => onQuery(event.target.value)} className={`${fieldControlClassName} min-h-11 pl-9`} autoComplete="off" />
        </div>
        <div className={section === null ? 'max-md:hidden' : ''}>
          <Menu
            label="Jump to"
            trigger={<span className="whitespace-nowrap text-sm font-semibold">Jump to ▾</span>}
            triggerVariant="outline"
            items={cards.map((card) => ({ label: card.label, onSelect: () => onJump(card.id) }))}
          />
        </div>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className={section !== null || searching ? 'max-md:hidden' : ''}>
          {groups.map((group) => (
            <div key={group.id} className="mb-4">
              <p className="px-3 pb-1 text-xs font-semibold tracking-wider text-dashboard-muted">{group.label}</p>
              <ul>
                {group.sections.map((item) => {
                  const active = item.id === current && !searching
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => { onQuery(''); onSelect(item.id) }}
                        className={`flex min-h-11 w-full items-center justify-between border-l-[3px] px-3 text-left text-sm ${active ? 'border-dashboard-location bg-dashboard-surface-hover font-semibold text-dashboard-foreground' : 'border-transparent text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground'}`}
                      >
                        {item.label}<ChevronRight aria-hidden="true" className="size-4 md:hidden" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className={`min-w-0 ${section === null && !searching ? 'max-md:hidden' : ''}`}>
          {searching ? (
            <SearchResults query={query.trim()} results={results} onPick={onPickRow} />
          ) : (
            <>
              <button type="button" onClick={() => onSelect(null)} className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-dashboard-primary md:hidden"><ArrowLeft aria-hidden="true" className="size-4" />Settings</button>
              <h2 className="mb-3 text-dashboard-section-title font-semibold md:sr-only">{sectionLabel(current)}</h2>
              {children}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function SearchResults({ query, results, onPick }: { query: string; results: SettingsRow[]; onPick: (row: SettingsRow) => void }) {
  return (
    <section aria-label="Search results" className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface">
      <p role="status" className="border-b border-dashboard-outline px-5 py-4 text-sm font-semibold">
        {results.length === 0 ? `No settings match "${query}".` : `${results.length} ${results.length === 1 ? 'setting' : 'settings'} matching "${query}"`}
      </p>
      <ul className="divide-y divide-dashboard-outline">
        {results.map((row) => (
          <li key={row.id}>
            <button type="button" onClick={() => onPick(row)} className="flex min-h-14 w-full flex-col gap-1 px-5 py-3 text-left hover:bg-dashboard-surface-hover sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{row.title}</span>
                <span className="block text-dashboard-small text-dashboard-muted">{row.line}</span>
              </span>
              <span className="shrink-0 text-dashboard-small text-dashboard-muted">{rowPlace(row)} ›</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
