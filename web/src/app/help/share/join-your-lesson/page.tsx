import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HelpArticleView } from '@/components/help/help-article-view'
import { findArticle, type HelpArticle } from '@/content/help'

export const metadata: Metadata = {
  title: 'Join your Kanvise lesson | Kanvise Help',
  description: 'A quick 2-minute guide for students joining a Kanvise lesson from a link or Student Home.',
}

export default function ShareJoinYourLessonPage() {
  const article = findArticle('students-joining')
  if (!article) notFound()
  const related = article.related
    .map((slug) => findArticle(slug))
    .filter((item): item is HelpArticle => item !== null)
  return <HelpArticleView article={article} related={related} sharePath="/help/share/join-your-lesson" />
}
