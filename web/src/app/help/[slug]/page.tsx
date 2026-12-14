import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HelpArticleView } from '@/components/help/help-article-view'
import { findArticle, helpArticles, type HelpArticle } from '@/content/help'

type Params = Promise<{ slug: string }>

export function generateStaticParams() {
  return helpArticles.map((article) => ({ slug: article.slug }))
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params
  const article = findArticle(slug)
  if (!article) return { title: 'Guide not found | Kanvise Help' }
  return {
    title: `${article.title} | Kanvise Help`,
    description: article.summary,
  }
}

export default async function HelpArticlePage({ params }: { params: Params }) {
  const { slug } = await params
  const article = findArticle(slug)
  if (!article) notFound()
  const related = article.related
    .map((relatedSlug) => findArticle(relatedSlug))
    .filter((item): item is HelpArticle => item !== null)
  return <HelpArticleView article={article} related={related} />
}
