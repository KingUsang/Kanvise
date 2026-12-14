import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HelpCollectionView } from '@/components/help/help-collection-view'
import { articlesByCollection, helpCollections, type HelpCollectionId } from '@/content/help'

type Params = Promise<{ id: string }>

export function generateStaticParams() {
  return helpCollections
    .filter((collection) => articlesByCollection(collection.id).length > 0)
    .map((collection) => ({ id: collection.id }))
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params
  const collection = helpCollections.find((item) => item.id === id)
  if (!collection) return { title: 'Collection not found | Kanvise Help' }
  return {
    title: `${collection.title} | Kanvise Help`,
    description: collection.description,
  }
}

export default async function HelpCollectionPage({ params }: { params: Params }) {
  const { id } = await params
  const collection = helpCollections.find((item) => item.id === id)
  if (!collection) notFound()
  const articles = articlesByCollection(collection.id as HelpCollectionId)
  if (articles.length === 0) notFound()
  return <HelpCollectionView collection={collection} articles={articles} />
}
