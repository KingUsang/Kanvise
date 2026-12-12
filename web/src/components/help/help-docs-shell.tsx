'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Menu, Wrench, X } from 'lucide-react'
import {
  articlesByCollection,
  helpCollections,
  type HelpCollectionId,
} from '@/content/help'
import { guideIcons } from './guide-icons'

function SidebarTree({
  activeCollection,
  activeSlug,
  onNavigate,
}: {
  activeCollection: HelpCollectionId
  activeSlug?: string
  onNavigate?: () => void
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    for (const c of helpCollections) {
      initial[c.id] = c.id === activeCollection
    }
    return initial
  })

  function toggleGroup(id: HelpCollectionId) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <nav aria-label="Help Centre topics" className="space-y-1">
      {helpCollections.map((collection) => {
        const items = articlesByCollection(collection.id)
        if (items.length === 0) return null
        const isOpen = Boolean(openGroups[collection.id])
        const isCurrentCollection = collection.id === activeCollection
        const Icon = guideIcons[collection.icon]

        return (
          <div key={collection.id} className="pb-1">
            <div className="flex items-center justify-between gap-1">
              <Link
                href={`/help/collections/${collection.id}`}
                onClick={onNavigate}
                className={`flex min-h-10 flex-1 items-center gap-2 rounded-lg px-2.5 text-sm transition ${
                  isCurrentCollection && !activeSlug
                    ? 'bg-dashboard-entity-lesson-tint font-medium text-dashboard-primary'
                    : 'font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover'
                }`}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
                <span className="truncate">{collection.title}</span>
              </Link>
              <button
                type="button"
                onClick={() => toggleGroup(collection.id)}
                aria-expanded={isOpen}
                aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${collection.title}`}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"
              >
                {isOpen ? (
                  <ChevronDown aria-hidden="true" className="size-4" />
                ) : (
                  <ChevronRight aria-hidden="true" className="size-4" />
                )}
              </button>
            </div>

            {isOpen ? (
              <ul className="mt-1 space-y-0.5 border-l border-dashboard-outline pl-3 ml-4">
                {items.map((article) => {
                  const active = article.slug === activeSlug
                  return (
                    <li key={article.slug} className="relative">
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute -left-[13px] inset-y-1.5 w-[3px] rounded-r-full bg-dashboard-location"
                        />
                      ) : null}
                      <Link
                        href={`/help/${article.slug}`}
                        onClick={onNavigate}
                        aria-current={active ? 'page' : undefined}
                        className={`block rounded-lg px-2.5 py-2 text-dashboard-small leading-5 transition ${
                          active
                            ? 'bg-dashboard-entity-lesson-tint/80 font-medium text-dashboard-primary'
                            : 'text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground'
                        }`}
                      >
                        {article.title}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </div>
        )
      })}

      <div className="mt-4 border-t border-dashboard-outline pt-3">
        <Link
          href="/help/classroom-help"
          onClick={onNavigate}
          className="flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-dashboard-small font-medium text-dashboard-primary hover:bg-dashboard-entity-lesson-tint"
        >
          <Wrench aria-hidden="true" className="size-4 shrink-0" />
          Classroom help (60s fixes)
        </Link>
      </div>
    </nav>
  )
}

/**
 * Persistent docs shell: left sidebar on desktop showing Collections -> Sub-articles,
 * plus a clean mobile "Browse topics" drawer so readers can jump between guides effortlessly.
 */
export function HelpDocsShell({
  activeCollection,
  activeSlug,
  children,
}: {
  activeCollection: HelpCollectionId
  activeSlug?: string
  children: ReactNode
}) {
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Mobile topic switcher button */}
      <div className="mb-4 flex items-center justify-between lg:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface px-3.5 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
        >
          <Menu aria-hidden="true" className="size-4 text-dashboard-muted" />
          Browse topics
        </button>
        <Link
          href="/help"
          className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-primary hover:underline"
        >
          All collections
        </Link>
      </div>

      {/* Mobile slide-over drawer */}
      {drawerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Browse Help Centre topics"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-50 flex bg-black/50 lg:hidden"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex h-full w-80 max-w-[85vw] flex-col bg-dashboard-surface shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-dashboard-outline px-4 py-3">
              <span className="text-sm font-medium text-dashboard-foreground">Help topics</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close topics menu"
                className="flex size-10 items-center justify-center rounded-lg text-dashboard-muted hover:bg-dashboard-surface-hover"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              <SidebarTree
                activeCollection={activeCollection}
                activeSlug={activeSlug}
                onNavigate={() => setDrawerOpen(false)}
              />
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
        <aside className="hidden lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:pr-2">
          <p className="mb-2.5 px-2.5 text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">
            Topics
          </p>
          <SidebarTree activeCollection={activeCollection} activeSlug={activeSlug} />
        </aside>

        <div className="min-w-0">{children}</div>
      </div>
    </div>
  )
}
