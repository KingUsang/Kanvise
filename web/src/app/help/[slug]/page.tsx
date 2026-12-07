import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HelpArticleView } from '@/components/help/help-article-view'
import { findArticle, helpArticles } from '@/content/help'

type Props = { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return helpArticles.map((article) => ({ slug: article.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findArticle((await params).slug)
  return article
    ? {
        title: `${article.title} | Kanvise Help`,
        description: article.summary,
        alternates: { canonical: `/help/${article.slug}` },
      }
    : {}
}

export default async function HelpGuidePage({ params }: Props) {
  const article = findArticle((await params).slug)
  if (!article) notFound()
  const related = article.related.map(findArticle).filter((item) => item !== null)
  return (
    <HelpArticleView
      article={article}
      related={related}
      sharePath={article.slug === 'students-joining' ? '/help/share/join-your-lesson' : undefined}
    />
  )
}
