'use client'

import { FormEvent, useEffect, useState } from 'react'
import { Copy, Link2 } from 'lucide-react'
import { createBrowserClient } from '@supabase/ssr'
import { toast } from 'sonner'
import { accountContextHeaders } from '@/lib/account-preference'
import { accountScopedFetch } from '@/lib/authenticated-fetch'
import { DashboardPageHeader } from '@/components/dashboard/page-header'

type Assignment = { id: string; title: string; description: string; deadline_at: string; revoked_at: string | null; submission_count: number; is_active: boolean; share_token?: string | null }
export default function DirectAssignmentsPage() {
  const [items, setItems] = useState<Assignment[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [deadline, setDeadline] = useState('')
  const [saving, setSaving] = useState(false)
  const [lastCreatedUrl, setLastCreatedUrl] = useState<string | null>(null)
  const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const api = process.env.NEXT_PUBLIC_API_URL
  async function request(path: string, options: RequestInit = {}) {
    const { data } = await supabase.auth.getSession()
    return accountScopedFetch(`${api}${path}`, { ...options, headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json', ...accountContextHeaders(), ...(options.headers || {}) } })
  }
  async function load() {
    const r = await request('/direct-assignments')
    const body = await r.json().catch(() => null)
    if (r.ok) setItems(body?.data || [])
    else toast.error(body?.error || 'Could not load direct assignments')
  }
  useEffect(() => { void load() }, [])
  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Assignment link copied')
    } catch {
      toast.info('Copy the link from the box above.')
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const r = await request('/direct-assignments', { method: 'POST', body: JSON.stringify({ title, description, deadline_at: new Date(deadline).toISOString() }) })
      const body = await r.json().catch(() => null)
      if (!r.ok) throw new Error(body?.error || 'Could not create assignment')
      const url = `${window.location.origin}/direct-assignment/${body.share_token}`
      setLastCreatedUrl(url)
      setTitle('')
      setDescription('')
      setDeadline('')
      await load()
      try {
        await navigator.clipboard.writeText(url)
        toast.success('Assignment link created and copied')
      } catch {
        toast.success('Assignment link created — copy it below')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create assignment')
    } finally {
      setSaving(false)
    }
  }
  return <div className="mx-auto max-w-6xl px-4 py-7 lg:px-8"><DashboardPageHeader title="Direct assignments" description="Send a private assignment link. Students can submit without creating an account."/>{lastCreatedUrl ? <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9d5e8] bg-[#f6f5ff] p-4"><div className="min-w-0 flex-1"><p className="text-xs font-medium uppercase tracking-wide text-[#2e2877]">Latest assignment link</p><p className="mt-1 truncate text-sm text-[#1b1c1c]">{lastCreatedUrl}</p></div><button type="button" onClick={() => void copyUrl(lastCreatedUrl)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2e2877] px-4 text-sm font-medium text-white"><Copy size={15} aria-hidden="true" />Copy link</button></div> : null}<div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"><section className="rounded-2xl border border-[#e5e1dd] bg-white p-5 shadow-sm sm:p-6"><h2 className="font-medium text-[#180d62]">Create an assignment link</h2><form onSubmit={create} className="mt-5 space-y-4"><label className="block text-sm font-medium">Title<input required value={title} onChange={e=>setTitle(e.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-[#8b8580] px-3 font-normal" placeholder="e.g. Algebra practice"/></label><label className="block text-sm font-medium">Instructions<textarea required value={description} onChange={e=>setDescription(e.target.value)} rows={7} className="mt-2 w-full rounded-lg border border-[#8b8580] p-3 font-normal" placeholder="Write the task your student should complete…"/></label><label className="block text-sm font-medium">Deadline<input required type="datetime-local" value={deadline} onChange={e=>setDeadline(e.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-[#8b8580] px-3 font-normal"/></label><button disabled={saving} className="min-h-12 w-full rounded-xl bg-[#2e2877] text-sm font-medium text-white disabled:opacity-50">{saving ? 'Creating…' : 'Create and copy link'}</button></form></section><section className="rounded-2xl border border-[#e5e1dd] bg-white shadow-sm"><div className="border-b border-[#e5e1dd] p-5"><h2 className="font-medium text-[#180d62]">Recent links</h2></div><div className="divide-y divide-[#eeeae6]">{items.length ? items.map(item=><div key={item.id} className="p-5"><div className="flex justify-between gap-3"><div><p className="font-medium">{item.title}</p><p className="mt-1 text-xs text-[#66616c]">Due {new Date(item.deadline_at).toLocaleString()}</p></div><span className={`rounded-full px-2 py-1 text-xs font-medium ${item.is_active ? 'bg-[#e7f5eb] text-[#196b37]' : 'bg-[#f0eded] text-[#66616c]'}`}>{item.is_active ? 'Active' : 'Closed'}</span></div><div className="mt-3 flex items-center justify-between gap-3"><p className="text-sm text-[#66616c]">{item.submission_count} submission{item.submission_count === 1 ? '' : 's'}</p>{item.share_token ? <button type="button" onClick={() => void copyUrl(`${window.location.origin}/direct-assignment/${item.share_token}`)} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-[#2e2877] hover:underline"><Copy size={14} aria-hidden="true" />Copy link</button> : null}</div></div>) : <div className="p-8 text-center text-sm text-[#66616c]"><Link2 className="mx-auto mb-3"/>No direct assignments yet.</div>}</div></section></div></div>
}
