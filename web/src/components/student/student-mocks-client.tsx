'use client'

import Link from 'next/link'
import { BookOpen, Calculator, CheckCircle2, Clock3, PlayCircle, Search, SearchX } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { QueryErrorState, RefreshWarning } from '@/components/common/query-error-state'
import { createClient } from '@/lib/supabase/client'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'
import type { StudentMockCard, StudentMockGroups } from '@/lib/student-mocks'
import { authenticatedFetch } from '@/lib/authenticated-fetch'

type Tab = keyof StudentMockGroups

const tabs: Array<{ key: Tab; label: string }> = [
  { key: 'available', label: 'Available' },
  { key: 'in_progress', label: 'Continue' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
]

function dateTime(value: string | null) {
  return value ? new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : null
}

function Card({ item, state }: { item: StudentMockCard; state: Tab }) {
  const href = state === 'in_progress' && item.attempt ? `/dashboard/student/mocks/attempt/${item.attempt.id}`
    : state === 'completed' && item.attempt ? `/dashboard/student/mocks/result/${item.attempt.id}` : `/dashboard/student/mocks/${item.id}`
  const action = state === 'available' ? 'View instructions' : state === 'in_progress' ? 'Continue quiz'
    : state === 'completed' ? 'View result' : 'View details'
  return <article className="flex h-full flex-col rounded-2xl border border-[#e4dfda] bg-white p-5 shadow-[0_1px_2px_rgba(35,31,38,0.04)]">
    <div className="flex items-start justify-between gap-3"><span className="rounded-full bg-[#f0edff] px-3 py-1 text-[11px] font-medium text-[#2e2877]">{item.course?.name || 'Subject'}</span>{state === 'completed' && <CheckCircle2 size={19} className="text-[#29724b]" />}</div>
    <h2 className="mt-4 text-lg font-medium leading-6 text-[#29262f]">{item.title}</h2>
    {item.description && <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#716c76]">{item.description}</p>}
    <div className="mt-5 grid grid-cols-2 gap-3 text-xs text-[#716c76]">
      <span className="flex items-center gap-1.5"><BookOpen size={14} />{item.version.total_questions} questions</span>
      <span className="flex items-center gap-1.5"><Clock3 size={14} />{item.time_limit_minutes ? `${item.time_limit_minutes} mins` : 'Untimed'}</span>
      {item.calculator_mode !== 'none' && <span className="flex items-center gap-1.5 capitalize"><Calculator size={14} />{item.calculator_mode}</span>}
      <span>{item.attempts_used}/{item.attempts_allowed} attempt{item.attempts_allowed === 1 ? '' : 's'}</span>
    </div>
    {state === 'upcoming' && item.available_from && <p className="mt-4 rounded-lg bg-[#f8f4ee] px-3 py-2 text-xs font-medium text-[#994704]">Opens {dateTime(item.available_from)}</p>}
    {state === 'in_progress' && item.attempt?.deadline_at && <p className="mt-4 rounded-lg bg-[#fff4e8] px-3 py-2 text-xs font-medium text-[#994704]">Your timer continues until {dateTime(item.attempt.deadline_at)}</p>}
    {state === 'completed' && item.attempt && <p className="mt-4 text-sm font-medium text-[#2e2877]">{item.attempt.total_score ?? '—'} / {item.attempt.total_marks ?? item.version.total_marks} marks</p>}
    <Link href={href} className={`mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 pt-3 text-sm font-medium ${state === 'upcoming' ? 'border border-[#d9d3cf] text-[#2e2877]' : 'bg-[#2e2877] text-white hover:bg-[#211b68]'}`}><PlayCircle size={17} />{action}</Link>
  </article>
}

export function StudentMocksClient({ initialGroups, groups: legacyGroups }: { initialGroups?: StudentMockGroups; groups?: StudentMockGroups }) {
  const accountId = useActiveAccountId()
  const seededGroups = initialGroups || legacyGroups
  const groupsQuery = useQuery<StudentMockGroups>({
    queryKey: ['student-mocks', accountId ?? null],
    initialData: seededGroups,
    queryFn: async () => {
      const response = await authenticatedFetch(createClient(), `${getApiUrl()}/students/me/mocks`, { cache: 'no-store' })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.error || 'Could not load your quizzes')
      return body.data
    },
  })
  const groups = groupsQuery.data || { available: [], in_progress: [], upcoming: [], completed: [] }
  const defaultTab: Tab = groups.in_progress.length ? 'in_progress' : groups.available.length ? 'available' : groups.upcoming.length ? 'upcoming' : 'completed'
  const [selectedTab, setSelectedTab] = useState<Tab | null>(seededGroups ? defaultTab : null)
  const tab = selectedTab ?? defaultTab
  const setTab = (next: Tab) => setSelectedTab(next)
  const [search, setSearch] = useState('')
  const items = useMemo(() => groups[tab].filter(item => {
    const value = search.trim().toLowerCase()
    return !value || item.title.toLowerCase().includes(value) || item.course?.name?.toLowerCase().includes(value)
  }), [groups, search, tab])

  if (groupsQuery.isPending) return <div className="mx-auto max-w-[1440px] px-4 py-10 text-center text-sm text-[#716c76]">Loading quizzes…</div>
  if (groupsQuery.isError && !seededGroups && !groupsQuery.data) return <div className="mx-auto max-w-[1440px] px-4 py-10"><QueryErrorState error={groupsQuery.error} onRetry={() => { void groupsQuery.refetch() }} retrying={groupsQuery.isFetching} fallback="Could not load your quizzes." /></div>

  return <div className="mx-auto min-w-0 max-w-[1440px] px-4 py-7 pb-28 sm:px-6 lg:px-10 lg:py-10">
    {groupsQuery.isError ? <RefreshWarning onRetry={() => { void groupsQuery.refetch() }} retrying={groupsQuery.isFetching} /> : null}
    <header><p className="text-sm font-medium text-[#994704]">Practice and assessment</p><h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">Quizzes</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#716c76]">Quizzes from your Classes are kept together here.</p></header>
    <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div role="group" aria-label="Filter quizzes by status" className="grid grid-cols-2 gap-1 rounded-xl bg-[#eeeae6] p-1 sm:flex">{tabs.map(item => <button type="button" key={item.key} aria-pressed={tab === item.key} onClick={() => setTab(item.key)} className={`min-h-10 min-w-0 rounded-lg px-3 py-2 text-sm font-medium sm:px-4 ${tab === item.key ? 'bg-white text-[#2e2877] shadow-sm' : 'text-[#716c76]'}`}>{item.label}<span className="ml-2 rounded-full bg-black/5 px-1.5 py-0.5 text-[10px]">{groups[item.key].length}</span></button>)}</div>
      <label className="relative block lg:w-80"><Search className="absolute left-3 top-3 text-[#8b858f]" size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search quizzes or subjects" className="w-full rounded-xl border border-[#ddd7d2] bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#2e2877]" /></label>
    </div>
    {items.length ? <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(item => <Card key={`${tab}-${item.id}`} item={item} state={tab} />)}</section>
      : <section className="mt-6 rounded-2xl border border-[#e5e1dd] bg-white px-5 py-14 text-center">{search ? <SearchX className="mx-auto text-[#aaa4ad]" /> : <BookOpen className="mx-auto text-[#aaa4ad]" />}<h2 className="mt-4 text-lg font-medium">{search ? 'No quizzes match your search' : `No ${tabs.find(item => item.key === tab)?.label.toLowerCase()} quizzes`}</h2><p className="mt-1 text-sm text-[#716c76]">{search ? 'Try a different quiz title or subject.' : 'Quizzes from your Classes will appear here when they match this stage.'}</p></section>}
  </div>
}
