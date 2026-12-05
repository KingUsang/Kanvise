'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, CircleAlert, GripVertical, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { dashboardQueryKeys } from '@/lib/dashboard-session'
import { useActiveAccountId } from '@/lib/account-preference'
import { classQueryKeys } from '@/lib/class-query-keys'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { readApiBody, responseErrorMessage } from '@/lib/safe-api-error'
import { startNavigationProgress } from '@/components/navigation/NavigationProgress'

type Tutor = { id: string; first_name?: string | null; last_name?: string | null; email?: string | null; role?: string }
type Viewer = { id: string; role?: string; school_id?: string | null }
type SubjectRow = { id: string; name: string; tutorId: string }
type ClassKind = 'single' | 'multiple'

const newSubject = (tutorId = ''): SubjectRow => ({ id: crypto.randomUUID(), name: '', tutorId })

function tutorName(tutor: Tutor) {
  return [tutor.first_name, tutor.last_name].filter(Boolean).join(' ') || tutor.email || 'Unnamed tutor'
}

export function ClassBuilder() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const apiUrl = process.env.NEXT_PUBLIC_API_URL
  const [viewer, setViewer] = useState<Viewer | null>(null)
  const [tutors, setTutors] = useState<Tutor[]>([])
  const [accountType, setAccountType] = useState<'centre' | 'independent'>('centre')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('0')
  const [payoutReady, setPayoutReady] = useState<boolean | null>(null)
  const [payoutError, setPayoutError] = useState(false)
  const [kind, setKind] = useState<ClassKind>('single')
  const [studentMode, setStudentMode] = useState<'group' | 'one_to_one'>('group')
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [retryToken, setRetryToken] = useState(0)
  const [accessDenied, setAccessDenied] = useState(false)
  const [submissionAction, setSubmissionAction] = useState<'draft' | 'publish' | null>(null)
  const submissionLock = useRef(false)
  const creationKey = useRef(crypto.randomUUID())
  const firstInputRef = useRef<HTMLInputElement>(null)

  const independent = accountType === 'independent'

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const request = (input: RequestInfo | URL, init: RequestInit = {}) => authenticatedApiFetch(input, { ...init, signal: controller.signal })
    async function load() {
      if (active) {
        setLoading(true)
        setLoadError(false)
        setPayoutError(false)
      }
      try {
        const profileResponse = await request(`${apiUrl}/auth/me`)
        const profileBody = await readApiBody<{ user?: Viewer; code?: string }>(profileResponse)
        if (profileResponse.status === 401 && profileBody?.code === 'SESSION_EXPIRED') return router.replace('/auth/login')
        if (!profileResponse.ok) throw new Error(responseErrorMessage(profileResponse, 'Could not verify class permissions'))
        if (profileBody?.user?.role !== 'admin') { if (active) setAccessDenied(true); return }
        const [tutorsResponse, schoolResponse, payoutResponse] = await Promise.all([
          request(`${apiUrl}/users?roles=admin,tutor`),
          request(`${apiUrl}/schools/me`),
          request(`${apiUrl}/payments/summary`),
        ])
        const [tutorsBody, schoolBody] = await Promise.all([
          readApiBody<{ data?: Tutor[] }>(tutorsResponse),
          readApiBody<{ data?: { account_type?: string } }>(schoolResponse),
        ])
        if (!tutorsResponse.ok || !schoolResponse.ok) {
          const failedResponse = !tutorsResponse.ok ? tutorsResponse : schoolResponse
          throw new Error(responseErrorMessage(failedResponse, 'Could not load the people available for this class'))
        }
        if (!active) return
        const currentViewer = profileBody?.user
        if (!currentViewer) throw new Error('Could not verify class permissions')
        const mode = schoolBody?.data?.account_type === 'independent' ? 'independent' : 'centre'
        setViewer(currentViewer)
        setAccountType(mode)
        setTutors((tutorsBody?.data || []).filter((person: Tutor) => person.role === 'admin' || person.role === 'tutor'))
        setSubjects([newSubject(mode === 'independent' ? currentViewer.id : '')])
        if (payoutResponse.ok) {
          const payoutBody = await readApiBody<{ data?: { subaccount?: { subaccount_code?: string } } }>(payoutResponse)
          setPayoutReady(Boolean(payoutBody?.data?.subaccount?.subaccount_code))
        } else {
          setPayoutReady(null)
          setPayoutError(true)
        }
      } catch {
        if (active) setLoadError(true)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false; controller.abort() }
  }, [accountId, apiUrl, retryToken, router])

  useEffect(() => {
    if (kind === 'single' && subjects.length > 1) setSubjects(current => [current[0]])
  }, [kind, subjects.length])

  const updateSubject = (id: string, changes: Partial<SubjectRow>) => setSubjects(current => current.map(subject => subject.id === id ? { ...subject, ...changes } : subject))
  const addSubject = () => {
    const subject = newSubject(independent ? viewer?.id || '' : '')
    setSubjects(current => [...current, subject])
    window.setTimeout(() => document.getElementById(`subject-${subject.id}`)?.focus(), 0)
  }
  const removeSubject = (id: string) => setSubjects(current => current.length === 1 ? current : current.filter(subject => subject.id !== id))

  const names = subjects.map(subject => subject.name.trim().toLowerCase()).filter(Boolean)
  const subjectNamesValid = subjects.length > 0 && subjects.every(subject => subject.name.trim()) && new Set(names).size === names.length
  const isPaid = price.trim() !== '0'
  const feeIsValid = price.trim() !== '' && Number.isFinite(Number(price)) && Number(price) >= 0
  const isReady = Boolean(name.trim()) && subjectNamesValid && feeIsValid

  async function saveClass(publish = false) {
    if (submissionLock.current) return
    if (!name.trim()) return toast.error('Give this class a name')
    if (!subjectNamesValid) return toast.error('Add a name to every subject and remove duplicates')
    if (!feeIsValid) return toast.error('Enter a valid class fee')
    if (isPaid && payoutError) return toast.error('Payout service is temporarily unavailable', { description: 'Retry the payout check before creating a paid class.' })
    if (isPaid && payoutReady === false) return toast.error('Set up your payout account before creating a paid class', { description: 'Learners cannot pay until you add where your earnings should be sent.' })
    if (publish && !independent && subjects.some(subject => !subject.tutorId)) return toast.error('Assign a tutor to every subject before publishing')
    submissionLock.current = true
    setSubmissionAction(publish ? 'publish' : 'draft')
    try {
      const response = await authenticatedApiFetch(`${apiUrl}/classes/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': creationKey.current },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          teaching_mode: studentMode,
          price: Number(price),
          subjects: subjects.map(subject => ({
            name: subject.name.trim(),
            tutor_ids: independent ? [viewer?.id].filter(Boolean) : subject.tutorId ? [subject.tutorId] : [],
          })),
        }),
      })
      const body = await readApiBody<{ code?: string; existing_class_id?: string; data?: { programme?: { id?: string } } }>(response)
      if (!response.ok) {
        if (response.status === 409 && body?.code === 'CLASS_NAME_TAKEN' && body?.existing_class_id) {
          toast.error('A class with this name already exists', {
            description: 'Open the existing class or choose a different name.',
            action: { label: 'Open class', onClick: () => { startNavigationProgress(); router.push(`/dashboard/classes/${body.existing_class_id}`) } },
          })
          return
        }
        throw new Error(responseErrorMessage(response, 'Could not create this class'))
      }
      const classId = body?.data?.programme?.id as string | undefined
      if (!classId) throw new Error('Could not create this class')
      if (publish) {
        const publishResponse = await authenticatedApiFetch(`${apiUrl}/classes/${classId}/publish`, {
          method: 'POST',
        })
        if (!publishResponse.ok) {
          toast.error('Class saved as a draft', { description: responseErrorMessage(publishResponse, 'It could not be published yet. Finish the missing setup in the class workspace.') })
        } else {
          toast.success('Class published', { description: 'Learners can now enrol and access it.' })
        }
      } else {
        toast.success('Draft class saved', { description: 'Learners cannot see it yet. Add learners, sessions and teaching materials before publishing.' })
      }
      startNavigationProgress()
      router.push(`/dashboard/classes/${classId}${studentMode === 'one_to_one' ? '?tab=learners&add_student=true' : ''}`)
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: classQueryKeys.programmes(accountId) }),
        queryClient.invalidateQueries({ queryKey: classQueryKeys.dashboardSchedule(accountId) }),
        queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.timetable }),
        queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary }),
      ])
    } catch {
      toast.error('Could not save class', { description: 'Please check your connection and try again.' })
    } finally {
      submissionLock.current = false
      setSubmissionAction(null)
    }
  }

  if (loading) return <div className="mx-auto max-w-3xl rounded-2xl border border-dashboard-outline bg-white p-10 text-center text-sm text-dashboard-muted">Preparing class setup…</div>
  if (loadError) return <div className="max-w-2xl"><section className="rounded-2xl border border-[#f0c7c1] bg-[#fff8f7] p-7 shadow-dashboard-card"><p className="text-xs font-medium uppercase tracking-[.14em] text-[#8d2f22]">Class setup unavailable</p><h1 className="mt-2 text-2xl font-medium text-[#180d62]">We could not load the class prerequisites</h1><p className="mt-3 text-sm leading-6 text-dashboard-muted">Your profile, teaching team or account details could not be verified. Nothing has been created. Try again when the dependency is available.</p><button type="button" onClick={() => setRetryToken(value => value + 1)} className="mt-6 rounded-lg bg-[#312783] px-4 py-2.5 text-sm font-medium text-white">Try again</button></section></div>
  if (accessDenied) return <div className="max-w-2xl"><section className="rounded-2xl border border-dashboard-outline bg-white p-7 shadow-dashboard-card"><p className="text-xs font-medium uppercase tracking-[.14em] text-dashboard-accent">Class setup</p><h1 className="mt-2 text-2xl font-medium text-[#180d62]">Your tutoring agency admin creates classes</h1><p className="mt-3 max-w-xl text-sm leading-6 text-dashboard-muted">Once you are assigned to a subject, you can schedule sessions, publish materials, and assign assessments for that subject.</p><Link href="/dashboard/classes" className="mt-6 inline-flex rounded-lg bg-[#312783] px-4 py-2.5 text-sm font-medium text-white">Back to classes</Link></section></div>

  // DashboardShell already supplies the responsive page gutter. This route
  // must not add a second one or it becomes visibly inset versus Classes.
  return <div className="w-full md:-mt-3">
    <Link href="/dashboard/classes" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#514b5b] hover:text-[#211969]"><ArrowLeft size={17} /> Back to classes</Link>
    <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className="overflow-hidden rounded-2xl border border-dashboard-outline bg-white shadow-dashboard-card">
        <header className="border-b border-dashboard-outline px-5 py-5 sm:px-8 sm:py-7">
          <p className="text-xs font-medium uppercase tracking-[.16em] text-dashboard-accent">New class</p>
          <h1 className="mt-2 text-2xl font-medium tracking-tight text-[#180d62] sm:text-3xl">Set up the teaching space</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-dashboard-muted">Save it as a draft to finish later, or publish it immediately when it is ready for learners.</p>
        </header>

        <div className="space-y-8 p-5 sm:p-8">
          <div>
            <label htmlFor="class-name" className="text-sm font-medium text-[#27242d]">Class name</label>
            <p className="mt-1 text-sm text-dashboard-muted">Give this class a name your learners will recognise.</p>
            <input ref={firstInputRef} id="class-name" autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="e.g. JAMB 2027 preparation" className="mt-3 min-h-12 w-full rounded-xl border border-[#beb8c5] bg-white px-4 text-base text-[#27242d] outline-none transition focus:border-[#312783] focus:ring-4 focus:ring-[#312783]/10" />
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-[#27242d]">How should learners join this class?</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setPrice('0')} className={`rounded-xl border p-4 text-left transition ${!isPaid ? 'border-[#312783] bg-[#f1efff] ring-1 ring-[#312783]' : 'border-[#ded9e0] bg-white hover:border-[#8e87bd]'}`}><span className={`flex h-6 w-6 items-center justify-center rounded-full border ${!isPaid ? 'border-[#312783] bg-[#312783] text-white' : 'border-[#9c96a0] text-transparent'}`}><Check size={15}/></span><span className="mt-3 block text-base font-medium text-[#27242d]">Free</span><span className="mt-1 block text-sm leading-5 text-dashboard-muted">Learners can enrol without paying.</span></button>
              <button type="button" onClick={() => setPrice(current => current === '0' ? '' : current)} className={`rounded-xl border p-4 text-left transition ${isPaid ? 'border-[#312783] bg-[#f1efff] ring-1 ring-[#312783]' : 'border-[#ded9e0] bg-white hover:border-[#8e87bd]'}`}><span className={`flex h-6 w-6 items-center justify-center rounded-full border ${isPaid ? 'border-[#312783] bg-[#312783] text-white' : 'border-[#9c96a0] text-transparent'}`}><Check size={15}/></span><span className="mt-3 block text-base font-medium text-[#27242d]">Paid</span><span className="mt-1 block text-sm leading-5 text-dashboard-muted">Learners pay once to enrol.</span></button>
            </div>
            {isPaid && <div className="mt-4 max-w-sm"><label htmlFor="class-fee" className="text-sm font-medium text-[#27242d]">Class fee</label><div className="mt-2 flex rounded-lg border border-[#beb8c5] bg-white focus-within:border-[#312783] focus-within:ring-4 focus-within:ring-[#312783]/10"><span className="border-r border-[#beb8c5] bg-[#f5f3f2] px-3 py-3 text-sm text-[#514b5b]">₦</span><input id="class-fee" type="number" min="1" inputMode="numeric" value={price} onChange={event => setPrice(event.target.value)} placeholder="e.g. 15000" className="min-h-11 min-w-0 flex-1 rounded-r-lg px-3 text-sm outline-none" /></div>{payoutError ? <p className="mt-3 text-sm leading-5 text-[#8a5b16]">Payout status could not be checked. Retry before creating a paid class; your account is not being treated as unconfigured.</p> : payoutReady === false ? <p className="mt-3 text-sm leading-5 text-[#8a5b16]">Set up your payout account before creating a paid class. <Link href="/dashboard/payments" className="font-medium underline">Set up payments</Link></p> : payoutReady ? <p className="mt-3 text-sm text-[#1e6234]">Your payout account is ready.</p> : null}</div>}
          </fieldset>

          <fieldset>
            <legend className="text-sm font-medium text-[#27242d]">Who will you teach?</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setStudentMode('one_to_one')} className={`rounded-xl border p-4 text-left transition ${studentMode === 'one_to_one' ? 'border-[#312783] bg-[#f1efff] ring-1 ring-[#312783]' : 'border-[#ded9e0] bg-white hover:border-[#8e87bd]'}`}><span className={`flex h-6 w-6 items-center justify-center rounded-full border ${studentMode === 'one_to_one' ? 'border-[#312783] bg-[#312783] text-white' : 'border-[#9c96a0] text-transparent'}`}><Check size={15}/></span><span className="mt-3 block text-base font-medium text-[#27242d]">One learner</span><span className="mt-1 block text-sm leading-5 text-dashboard-muted">We’ll take you straight to add the learner after saving.</span></button>
              <button type="button" onClick={() => setStudentMode('group')} className={`rounded-xl border p-4 text-left transition ${studentMode === 'group' ? 'border-[#312783] bg-[#f1efff] ring-1 ring-[#312783]' : 'border-[#ded9e0] bg-white hover:border-[#8e87bd]'}`}><span className={`flex h-6 w-6 items-center justify-center rounded-full border ${studentMode === 'group' ? 'border-[#312783] bg-[#312783] text-white' : 'border-[#9c96a0] text-transparent'}`}><Check size={15}/></span><span className="mt-3 block text-base font-medium text-[#27242d]">A group of learners</span><span className="mt-1 block text-sm leading-5 text-dashboard-muted">You can add learners from the class workspace when you are ready.</span></button>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-medium text-[#27242d]">What will you teach in this class?</legend>
            <p className="mt-1 text-sm text-dashboard-muted">This only sets the starting structure. You can manage subjects later.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setKind('single')} className={`min-h-[118px] rounded-xl border p-4 text-left transition ${kind === 'single' ? 'border-[#312783] bg-[#f1efff] ring-1 ring-[#312783]' : 'border-[#ded9e0] bg-white hover:border-[#8e87bd]'}`}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${kind === 'single' ? 'border-[#312783] bg-[#312783] text-white' : 'border-[#9c96a0] text-transparent'}`}><Check size={15}/></span>
                <span className="mt-3 block text-base font-medium text-[#27242d]">One subject</span>
              </button>
              <button type="button" onClick={() => setKind('multiple')} className={`min-h-[118px] rounded-xl border p-4 text-left transition ${kind === 'multiple' ? 'border-[#312783] bg-[#f1efff] ring-1 ring-[#312783]' : 'border-[#ded9e0] bg-white hover:border-[#8e87bd]'}`}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${kind === 'multiple' ? 'border-[#312783] bg-[#312783] text-white' : 'border-[#9c96a0] text-transparent'}`}><Check size={15}/></span>
                <span className="mt-3 block text-base font-medium text-[#27242d]">Several subjects</span>
              </button>
            </div>
          </fieldset>

          <section aria-labelledby="subjects-title">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="subjects-title" className="text-sm font-medium text-[#27242d]">{kind === 'single' ? 'Subject' : 'Subjects'}</h2>{kind === 'multiple' ? <p className="mt-1 text-sm text-dashboard-muted">Add every subject taught in this class.</p> : null}</div>{kind === 'multiple' && <button type="button" onClick={addSubject} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#312783] px-3 text-sm font-medium text-[#312783] hover:bg-[#f1efff]"><Plus size={17}/> Add subject</button>}</div>
            <div className="mt-4 space-y-3">
              {subjects.map((subject, index) => <article key={subject.id} className="rounded-xl border border-[#ded9e0] bg-[#fcfbff] p-3.5 sm:p-4">
                <div className={`grid gap-3 sm:items-end ${independent ? 'sm:grid-cols-[24px_minmax(0,1fr)_40px]' : 'sm:grid-cols-[24px_minmax(0,1fr)_minmax(190px,.7fr)_40px]'}`}>
                  <div className="hidden pb-3 text-[#928b97] sm:block"><GripVertical size={18}/></div>
                  <div><label htmlFor={`subject-${subject.id}`} className="text-xs font-medium uppercase tracking-[.12em] text-[#625e69]">Subject {kind === 'multiple' ? index + 1 : ''}</label><input id={`subject-${subject.id}`} value={subject.name} onChange={event => updateSubject(subject.id, { name: event.target.value })} placeholder="e.g. Physics" className="mt-2 min-h-11 w-full rounded-lg border border-[#beb8c5] bg-white px-3 text-sm outline-none focus:border-[#312783] focus:ring-4 focus:ring-[#312783]/10" /></div>
                  {!independent && <div><label htmlFor={`tutor-${subject.id}`} className="text-xs font-medium uppercase tracking-[.12em] text-[#625e69]">Assigned tutor <span className="normal-case font-medium">(optional)</span></label><select id={`tutor-${subject.id}`} value={subject.tutorId} onChange={event => updateSubject(subject.id, { tutorId: event.target.value })} className="mt-2 min-h-11 w-full rounded-lg border border-[#beb8c5] bg-white px-3 text-sm outline-none focus:border-[#312783] focus:ring-4 focus:ring-[#312783]/10"><option value="">Assign later</option>{tutors.map(tutor => <option key={tutor.id} value={tutor.id}>{tutorName(tutor)}{tutor.id === viewer?.id ? ' (you)' : ''}</option>)}</select></div>}
                  <button type="button" disabled={subjects.length === 1} onClick={() => removeSubject(subject.id)} aria-label={`Remove ${subject.name || `subject ${index + 1}`}`} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-transparent text-[#9c3341] transition hover:border-[#f5c7ce] hover:bg-[#fff4f5] disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={18}/></button>
                </div>
                {!independent && !subject.tutorId && <p className="mt-3 flex items-start gap-2 rounded-lg bg-[#fff8e8] px-3 py-2 text-xs leading-5 text-[#765a13]"><CircleAlert size={15} className="mt-0.5 shrink-0"/>You can save this draft without a tutor. Assign one before scheduling or publishing work for this subject.</p>}
              </article>)}
            </div>
          </section>

          <details className="rounded-xl border border-[#ded9e0] bg-[#fcfbff] p-4"><summary className="cursor-pointer text-sm font-medium text-[#312783]">Add a description <span className="font-normal text-dashboard-muted">(optional)</span></summary><textarea value={description} onChange={event => setDescription(event.target.value)} rows={4} placeholder="What are your learners preparing for?" className="mt-4 w-full rounded-lg border border-[#beb8c5] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#312783] focus:ring-4 focus:ring-[#312783]/10" /></details>
        </div>
        <footer className="flex flex-col-reverse gap-3 border-t border-dashboard-outline bg-[#fbf9f8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8"><Link href="/dashboard/classes" className="inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium text-[#514b5b] hover:bg-white">Cancel</Link><div className="flex flex-col gap-2 sm:flex-row"><button type="button" disabled={!isReady || submissionAction !== null} onClick={() => void saveClass(false)} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#312783] bg-white px-5 text-sm font-medium text-[#312783] transition hover:bg-[#f1efff] disabled:cursor-not-allowed disabled:opacity-45">{submissionAction === 'draft' ? 'Saving…' : 'Save draft'}</button><button type="button" disabled={!isReady || submissionAction !== null} onClick={() => void saveClass(true)} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#312783] px-5 text-sm font-medium text-white transition hover:bg-[#241c70] disabled:cursor-not-allowed disabled:opacity-45">{submissionAction === 'publish' ? 'Publishing…' : 'Publish class'}</button></div></footer>
      </section>

      <aside className="h-fit rounded-2xl border border-[#ded9e0] bg-[#f8f7ff] p-5 lg:sticky lg:top-6"><p className="text-xs font-medium uppercase tracking-[.14em] text-[#6d61ab]">What happens next</p><ol className="mt-4 space-y-4 text-sm text-[#514b5b]"><li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#312783] text-xs font-medium text-white">1</span><span><strong className="block text-[#27242d]">Save the draft</strong>It is visible only to your team.</span></li><li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#a8a1d0] text-xs font-medium text-[#312783]">2</span><span><strong className="block text-[#27242d]">Set up the class</strong>Add learners, schedule sessions, and organise materials.</span></li><li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#a8a1d0] text-xs font-medium text-[#312783]">3</span><span><strong className="block text-[#27242d]">Publish when ready</strong>Learners can then enrol and access the class.</span></li></ol></aside>
    </div>
  </div>
}
