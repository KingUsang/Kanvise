import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { HelpArticle, HelpCollection } from '@/content/help'
import { guideIcons } from './guide-icons'
import { HelpDocsShell } from './help-docs-shell'

export function HelpCollectionView({
  collection,
  articles,
}: {
  collection: HelpCollection
  articles: HelpArticle[]
}) {
  const Icon = guideIcons[collection.icon]

  return (
    <HelpDocsShell activeCollection={collection.id}>
      <div className="max-w-3xl">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-dashboard-muted">
          <Link href="/help" className="font-medium text-dashboard-primary hover:underline">
            All collections
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-dashboard-foreground">{collection.title}</span>
        </nav>

        <header className="mt-5">
          <span
            aria-hidden="true"
            className="inline-flex size-12 items-center justify-center rounded-2xl bg-dashboard-entity-lesson-tint text-dashboard-primary"
          >
            <Icon className="size-6" />
          </span>
          <h1 className="mt-4 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-3xl">
            {collection.title}
          </h1>
          <p className="mt-2 text-base leading-7 text-dashboard-muted">
            {collection.description}
          </p>
          <p className="mt-3 text-dashboard-secondary text-dashboard-muted">
            {articles.length} {articles.length === 1 ? 'article' : 'articles'}
          </p>
        </header>

        <ul className="mt-7 divide-y divide-dashboard-outline overflow-hidden rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface">
          {articles.map((article) => (
            <li key={article.slug}>
              <Link
                href={`/help/${article.slug}`}
                className="group flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-dashboard-focus"
              >
                <span className="min-w-0">
                  <span className="block text-base font-medium text-dashboard-foreground group-hover:text-dashboard-primary">
                    {article.title}
                  </span>
                  <span className="mt-1 block text-dashboard-small leading-5 text-dashboard-muted">
                    {article.summary}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-dashboard-muted transition group-hover:translate-x-0.5 group-hover:text-dashboard-primary"
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </HelpDocsShell>
  )
}
