'use client'

import Link from 'next/link'
import { useState } from 'react'
import { HelpCircle, Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { NewQuizDialog } from './new-quiz-dialog'
import { listQuizzes, type QuizListItem } from '@/lib/quizzes-api'

type Tab = 'sent' | 'drafts' | 'closed'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'sent', label: 'Sent' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'closed', label: 'Closed' },
]

function QuizRow({ item }: { item: QuizListItem }) {
  return (
    <tr className="border-t border-dashboard-outline first:border-t-0 hover:bg-dashboard-surface-subtle">
      <td className="px-4 py-3">
        <Link href={`/dashboard/quizzes/${item.id}`} className="inline-flex min-h-11 items-center font-medium text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          {item.title || 'Untitled quiz'}
        </Link>
      </td>
      <td className="hidden px-4 py-3 text-dashboard-small text-dashboard-muted md:table-cell">
        {item.due_at ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(item.due_at)) : ''}
      </td>
      <td className="hidden px-4 py-3 text-dashboard-small text-dashboard-foreground md:table-cell">
        {item.attempts.done} of {item.attempts.total} done
      </td>
      <td className="px-4 py-3 text-right">
        <Badge tone={item.status === 'closed' ? 'neutral' : item.status === 'draft' ? 'neutral' : 'info'}>
          {item.status === 'closed' ? 'Closed' : item.status === 'draft' ? 'Draft' : 'Sent'}
        </Badge>
      </td>
    </tr>
  )
}

export function QuizzesListClient() {
  const accountId = useActiveAccountId()
  const [tab, setTab] = useState<Tab>('sent')
  const [newOpen, setNewOpen] = useState(false)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['quizzes-list', accountId ?? null, tab],
    queryFn: () => listQuizzes(tab),
    staleTime: 30_000,
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quizzes"
        description="Short multiple-choice checks for your students."
        primaryAction={
          <Button variant="primary" onClick={() => setNewOpen(true)}>
            <Plus aria-hidden="true" className="size-4" />
            New quiz
          </Button>
        }
        phonePrimary="full-width"
        tabs={
          <UnderlineTabs
            label="Quizzes"
            idPrefix="quizzes"
            items={TABS}
            value={tab}
            onChange={(id) => setTab(id as Tab)}
          />
        }
      />

      <Card padding="none" className="overflow-hidden">
        {isLoading ? (
          <SkeletonGroup label="Loading quizzes" className="p-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="mt-3 h-12 w-full" />
          </SkeletonGroup>
        ) : isError ? (
          <div className="p-4"><ErrorState message="We couldn't load quizzes." onRetry={() => void refetch()} /></div>
        ) : (data ?? []).length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
            <HelpCircle className="size-10 text-dashboard-muted" aria-hidden="true" />
            <div>
              <p className="font-medium text-dashboard-foreground">No quizzes yet.</p>
              <p className="mt-1 text-dashboard-small text-dashboard-muted">Write a short check of what your students know.</p>
            </div>
            <Button variant="primary" onClick={() => setNewOpen(true)}>New quiz</Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="hidden md:table-header-group">
                <tr className="border-b border-dashboard-outline bg-dashboard-surface-subtle">
                  <th className="h-11 px-4 text-dashboard-small font-medium text-dashboard-muted">Title</th>
                  <th className="h-11 px-4 text-dashboard-small font-medium text-dashboard-muted hidden md:table-cell">Due</th>
                  <th className="h-11 px-4 text-dashboard-small font-medium text-dashboard-muted hidden md:table-cell">Progress</th>
                  <th className="h-11 px-4 text-right text-dashboard-small font-medium text-dashboard-muted">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((item) => <QuizRow key={item.id} item={item} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {newOpen ? (
        <NewQuizDialog open onClose={() => setNewOpen(false)} onCreated={(id) => { setNewOpen(false); window.location.assign(`/dashboard/quizzes/${id}`) }} />
      ) : null}
    </div>
  )
}
