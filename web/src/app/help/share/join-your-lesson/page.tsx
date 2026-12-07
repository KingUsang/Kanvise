import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HelpArticleView } from '@/components/help/help-article-view'
import { findArticle } from '@/content/help'

export const metadata: Metadata = {
  title: 'How to join your Kanvise lesson | Student Guide',
  description: 'A short, friendly guide for students: opening your lesson link, allowing your microphone, and handing in homework.',
  alternates: { canonical: '/help/share/join-your-lesson' },
}

export default function ShareableStudentJoinPage() {
  const article = findArticle('students-joining')
  if (!article) notFound()
  const related = article.related.map(findArticle).filter((item) => item !== null)
  return (
    <HelpArticleView
      article={article}
      related={related}
      sharePath="/help/share/join-your-lesson"
    />
  )
}
