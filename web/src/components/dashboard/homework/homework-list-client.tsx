'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ClipboardList, Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { SetHomeworkDialog } from './set-homework-dialog'
import { listHomework, dueDateLabel, type HomeworkListItem } from '@/lib/homework-api'

type Tab = 'all' | 'to_mark' | 'past_due'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'to_mark', label: 'To mark' },
  { id: 'all', label: 'All' },
  { id: 'past_due', label: 'Past due' },
]

function HomeworkRow({ item }: { item: HomeworkListItem }) {
  const { text: dueText, overdue } = dueDateLabel(item.deadline_at)
  return (
    <tr className="border-t border-dashboard-outline first:border-t-0">
      <td className="py-3 pr-4">
        <Link href={`/dashboard/homework/${item.id}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          {item.title}
        </Link>
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-muted md:table-cell">
        <span className={overdue ? 'text-dashboard-danger font-semibold' : ''}>{dueText}</span>
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-foreground md:table-cell">
        {item.handed_in}
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-foreground lg:table-cell">
        {item.to_mark > 0 ? <span className="font-semibold text-dashboard-primary">{item.to_mark}</span> : <span className="text-dashboard-muted">0</span>}
      </td>
      <td className="py-3 text-right">
        <Badge tone={item.status === 'closed' ? 'neutral' : item.status === 'past_due' ? 'warning' : 'info'}>
          {item.status === 'closed' ? 'Closed' : item.status === 'past_due' ? 'Past due' : 'Open'}
        </Badge>
      </td>
    </tr>
  )
}

function HomeworkTable({ items }: { items: HomeworkListItem[] }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <ClipboardList className="size-10 text-dashboard-muted" aria-hidden="true" />
        <div>
          <p className="font-semibold text-dashboard-foreground">No homework set yet.</p>
          <p className="mt-1 text-dashboard-small text-dashboard-muted">Set homework and your students hand in their work here, instead of by email or WhatsApp.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead className="hidden md:table-header-group">
          <tr className="border-b border-dashboard-outline">
            <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted">Title</th>
            <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden md:table-cell">Due</th>
            <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden md:table-cell">Handed in</th>
            <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden lg:table-cell">To mark</th>
            <th className="pb-2 text-right text-dashboard-small font-semibold text-dashboard-muted">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => <HomeworkRow key={item.id} item={item} />)}
        </tbody>
      </table>
    </div>
  )
}

export function HomeworkListClient() {
  const accountId = useActiveAccountId()
  const [tab, setTab] = useState<Tab>('to_mark')
  const [setOpen, setSetOpen] = useState(false)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['homework-list', accountId ?? null, tab],
    queryFn: () => listHomework(tab),
    staleTime: 30_000,
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Homework"
        description="Everything you've set, and what's waiting to be marked."
        primaryAction={
          <Button variant="primary" onClick={() => setSetOpen(true)}>
            <Plus aria-hidden="true" className="size-4" />
            Set homework
          </Button>
        }
        phonePrimary="full-width"
        tabs={
          <UnderlineTabs
            label="Homework"
            idPrefix="homework"
            items={TABS}
            value={tab}
            onChange={(id) => setTab(id as Tab)}
          />
        }
      />

      <Card>
        {isLoading ? (
          <SkeletonGroup label="Loading homework">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="mt-3 h-12 w-full" />
          </SkeletonGroup>
        ) : isError ? (
          <ErrorState message="We couldn't load homework." onRetry={() => void refetch()} />
        ) : (
          <HomeworkTable items={data ?? []} />
        )}
      </Card>

      {setOpen ? (
        <SetHomeworkDialog
          open
          onClose={() => setSetOpen(false)}
          onSuccess={() => { void refetch(); setSetOpen(false) }}
        />
      ) : null}
    </div>
  )
}
