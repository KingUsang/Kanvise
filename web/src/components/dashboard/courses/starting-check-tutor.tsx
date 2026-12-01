'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { ErrorState } from '@/components/dashboard/async-states'
import { fetchCoursePlan } from '@/lib/course-plan-api'
import { createStartingCheck, fetchStartingCheckResults, saveStartingCheck, sendStartingCheck, type StartingCheckQuestion } from '@/lib/starting-checks-api'
import { toast } from '@/lib/toast'
import type { CourseStudent } from '@/lib/courses-api'

type Topic = { id: string; title: string; module: string }
type DraftQuestion = StartingCheckQuestion & { id: string }
type Props = { courseId: string; courseName: string; students: CourseStudent[]; disabled?: boolean }

const blankQuestion = (topic: Topic, position: number): DraftQuestion => ({
  id: `${topic.id}-${position}`,
  topic_id: topic.id,
  position,
  body: '',
  options: ['', '', '', ''],
  correct_option: 0,
})

function topicsFromPlan(data: Awaited<ReturnType<typeof fetchCoursePlan>> | undefined): Topic[] {
  return (data?.modules ?? []).flatMap((module) => module.topics.map((topic) => ({ id: topic.id, title: topic.title, module: module.title })))
}

export function StartingCheckCard({ courseId, courseName, students, disabled }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Card aria-labelledby="starting-check-card" className="border-dashboard-primary/30 bg-dashboard-primary/5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="starting-check-card" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Find out what they know</h2>
          <p className="mt-1 max-w-prose text-dashboard-small text-dashboard-muted">Send a short starting check so you can see what each Student already knows before the first lesson.</p>
        </div>
        <Button type="button" variant="primary" onClick={() => setOpen(true)} disabled={disabled || students.length === 0} className="shrink-0">Send a starting check</Button>
      </div>
      {students.length === 0 ? <p className="mt-3 text-dashboard-small text-dashboard-muted">Add a Student to this course before sending a check.</p> : null}
      <StartingCheckFlow open={open} onClose={() => setOpen(false)} courseId={courseId} courseName={courseName} students={students} />
    </Card>
  )
}

export function StartingCheckFlow({ open, onClose, courseId, courseName, students }: Props & { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const plan = useQuery({ queryKey: ['starting-check-plan', courseId], queryFn: () => fetchCoursePlan(courseId), enabled: open })
  const [step, setStep] = useState<'send' | 'questions' | 'results'>('send')
  const [length, setLength] = useState<'quick' | 'standard' | 'full'>('standard')
  const [studentIds, setStudentIds] = useState<string[]>(students.filter((student) => student.state === 'enrolled' && !student.is_demo).map((student) => student.id))
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [questions, setQuestions] = useState<DraftQuestion[]>([])
  const [checkId, setCheckId] = useState<string | null>(null)
  const [sentLinks, setSentLinks] = useState<Array<{ name: string; link: string | null }>>([])
  const [selectedQuestion, setSelectedQuestion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const topics = useMemo(() => topicsFromPlan(plan.data), [plan.data])
  const selectedTopics = topics.filter((topic) => topicIds.includes(topic.id))
  const complete = questions.length === topicIds.length * 2 && questions.every((question) => question.body.trim() && question.options.every(Boolean))

  function reset() {
    setStep('send'); setCheckId(null); setSentLinks([]); setError(null); setQuestions([]); setTopicIds([]); setSelectedQuestion(0)
  }
  function close() { if (!busy) { reset(); onClose() } }
  function chooseTopics(ids: string[]) {
    setTopicIds(ids)
    setQuestions(ids.flatMap((id) => { const topic = topics.find((item) => item.id === id); return topic ? [blankQuestion(topic, 1), blankQuestion(topic, 2)] : [] }))
  }
  function updateQuestion(next: Partial<DraftQuestion>) { setQuestions((current) => current.map((question, index) => index === selectedQuestion ? { ...question, ...next } : question)) }
  function updateOption(index: number, value: string) { const current = questions[selectedQuestion]; if (!current) return; updateQuestion({ options: current.options.map((option, optionIndex) => optionIndex === index ? value : option) }) }

  async function saveAndSend() {
    if (!complete || studentIds.length === 0 || topicIds.length === 0) return
    setBusy(true); setError(null)
    try {
      const input = { course_id: courseId, topic_ids: topicIds, student_ids: studentIds, length, questions }
      const saved = checkId ? await saveStartingCheck(checkId, input) : await createStartingCheck(input)
      // Retain the draft identity before delivery starts. A failed send must
      // retry the same draft instead of creating a duplicate check.
      setCheckId(saved.id)
      const delivery = await sendStartingCheck(saved.id)
      setSentLinks(delivery.students.map((student) => ({ name: student.name, link: student.link }))); setStep('results')
      toast.success('Starting check sent.')
      void queryClient.invalidateQueries({ queryKey: ['starting-check-results', saved.id] })
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We couldn't send the check. Your questions are saved. Try again.") } finally { setBusy(false) }
  }

  const resultQuery = useQuery({ queryKey: ['starting-check-results', checkId], queryFn: () => fetchStartingCheckResults(checkId as string), enabled: step === 'results' && Boolean(checkId) })
  const selected = questions[selectedQuestion]
  const subtitle = step === 'send' ? 'Find out what each Student already knows before you teach it.' : step === 'questions' ? 'Write two questions for each topic. Students will see four answers and Not sure.' : 'Review responses and send a reminder when a Student has not finished.'

  return <ModalDialog open={open} onClose={close} title={step === 'questions' ? 'Write the questions' : step === 'results' ? 'Starting check sent' : 'Send a starting check'} subtitle={subtitle} size="lg" busy={busy}>
    {step === 'send' ? <SendStep courseName={courseName} students={students} studentIds={studentIds} setStudentIds={setStudentIds} topics={topics} topicIds={topicIds} chooseTopics={chooseTopics} length={length} setLength={setLength} plan={plan} error={error} onWrite={() => setStep('questions')} /> : null}
    {step === 'questions' ? <QuestionStep topics={selectedTopics} questions={questions} selected={selected} selectedIndex={selectedQuestion} setSelectedIndex={setSelectedQuestion} updateQuestion={updateQuestion} updateOption={updateOption} complete={complete} error={error} onBack={() => setStep('send')} onSend={() => void saveAndSend()} /> : null}
    {step === 'results' ? <ResultsStep links={sentLinks} results={resultQuery.data ?? []} loading={resultQuery.isPending} error={resultQuery.isError ? "We couldn't load responses yet. Try again." : null} onClose={close} onRetry={() => void resultQuery.refetch()} /> : null}
  </ModalDialog>
}

function SendStep({ courseName, students, studentIds, setStudentIds, topics, topicIds, chooseTopics, length, setLength, plan, error, onWrite }: any) {
  const toggle = (id: string) => setStudentIds((current: string[]) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  return <div className="space-y-6">
    {plan.isPending ? <div role="status" aria-busy="true" className="text-dashboard-muted">Loading course topics…</div> : null}
    {plan.isError ? <ErrorState message="We couldn't load the course topics." onRetry={() => void plan.refetch()} /> : null}
    <fieldset className="space-y-2"><legend className="text-dashboard-small font-semibold text-dashboard-foreground">Students</legend><p className="text-dashboard-small text-dashboard-muted">For {courseName}. All selected Students are on this course.</p>{students.filter((student: CourseStudent) => !student.is_demo).map((student: CourseStudent) => <label key={student.id} className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={studentIds.includes(student.id)} onChange={() => toggle(student.id)} className="size-5" /><span>{[student.first_name, student.last_name].filter(Boolean).join(' ') || 'Student'}</span>{!student.has_email ? <span className="text-dashboard-small text-dashboard-muted">No email · link</span> : null}</label>)}</fieldset>
    <fieldset className="space-y-2"><legend className="text-dashboard-small font-semibold text-dashboard-foreground">Topics</legend><p className="text-dashboard-small text-dashboard-muted">Choose the topics to check, in course-plan order.</p><div className="max-h-48 space-y-1 overflow-y-auto rounded-dashboard-panel border border-dashboard-outline p-2">{topics.map((topic: Topic) => <label key={topic.id} className="flex min-h-11 items-center gap-3 px-2"><input type="checkbox" checked={topicIds.includes(topic.id)} onChange={() => chooseTopics(topicIds.includes(topic.id) ? topicIds.filter((id: string) => id !== topic.id) : [...topicIds, topic.id])} className="size-5" /><span><span className="block">{topic.title}</span><span className="text-dashboard-small text-dashboard-muted">{topic.module}</span></span></label>)}</div></fieldset>
    <Field label="Check length" hint="Standard checks about 12 topics and 24 questions."><select className={fieldControlClassName} value={length} onChange={(event) => setLength(event.target.value)}><option value="quick">Quick · about 10 minutes</option><option value="standard">Standard · about 20 minutes</option><option value="full">Full · about 35 minutes</option></select></Field>
    {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="primary" onClick={onWrite} disabled={studentIds.length === 0 || topicIds.length === 0}>Write the questions</Button></div>
  </div>
}

function QuestionStep({ topics, questions, selected, selectedIndex, setSelectedIndex, updateQuestion, updateOption, complete, error, onBack, onSend }: any) {
  return <div className="space-y-5">
    <div className="grid gap-4 md:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.4fr)]">
      <nav aria-label="Questions" className="space-y-1 rounded-dashboard-panel border border-dashboard-outline p-2">{topics.map((topic: Topic) => <div key={topic.id}><p className="px-2 py-1 text-dashboard-small font-semibold text-dashboard-muted">{topic.module} · {topic.title}</p>{questions.filter((question: DraftQuestion) => question.topic_id === topic.id).map((question: DraftQuestion) => { const index = questions.indexOf(question); return <button type="button" key={question.id} onClick={() => setSelectedIndex(index)} className={`flex min-h-11 w-full items-center gap-2 rounded-dashboard-control px-2 text-left text-dashboard-small focus-visible:outline-2 focus-visible:outline-dashboard-focus ${index === selectedIndex ? 'bg-dashboard-primary/10 font-semibold text-dashboard-primary' : 'text-dashboard-foreground'}`}><span className={`size-2 rounded-full ${question.body && question.options.every(Boolean) ? 'bg-dashboard-success' : 'bg-dashboard-warning'}`} aria-hidden="true" />Question {question.position}</button> })}</div>)}</nav>
      {selected ? <div className="space-y-4"><p className="text-dashboard-small text-dashboard-muted">{selected.topic_id && topics.find((topic: Topic) => topic.id === selected.topic_id)?.title}</p><Field label="Question"><textarea className={`${fieldControlClassName} min-h-24`} value={selected.body} onChange={(event) => updateQuestion({ body: event.target.value })} placeholder="What should the Student think about?" /></Field><fieldset className="space-y-2"><legend className="text-sm font-semibold text-dashboard-foreground">Four answer options</legend>{selected.options.map((option: string, index: number) => <div key={index} className="flex items-center gap-2"><input aria-label={`Answer option ${index + 1}`} className={`${fieldControlClassName} flex-1`} value={option} onChange={(event) => updateOption(index, event.target.value)} /><label className="flex min-h-11 items-center gap-1 text-dashboard-small text-dashboard-muted"><input type="radio" name={`correct-${selected.id}`} checked={selected.correct_option === index} onChange={() => updateQuestion({ correct_option: index })} />Correct</label></div>)}</fieldset><p className="rounded-dashboard-panel bg-dashboard-surface-subtle p-3 text-dashboard-small text-dashboard-muted"><strong>Not sure</strong> is added automatically for Students.</p></div> : <p className="text-dashboard-muted">Choose a question to begin.</p>}
    </div>
    {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
    <div className="flex flex-col-reverse gap-2 border-t border-dashboard-outline pt-4 sm:flex-row sm:justify-between"><Button type="button" variant="outline" onClick={onBack}>Back</Button><Button type="button" variant="primary" onClick={onSend} disabled={!complete}>Send starting check</Button></div>
  </div>
}

function ResultsStep({ links, results, loading, error, onClose, onRetry }: any) {
  return <div className="space-y-5"><div role="status" aria-live="polite" className="rounded-dashboard-panel bg-dashboard-surface-subtle p-4 text-dashboard-small">The check is ready. Students with no email have a personal link to copy.</div>{links.length ? <ul className="space-y-2">{links.map((item: { name: string; link: string | null }) => { const link = item.link; return <li key={item.name} className="flex flex-wrap items-center justify-between gap-3 rounded-dashboard-panel border border-dashboard-outline p-3"><span className="font-semibold">{item.name}</span>{link ? <button type="button" className="min-h-11 rounded-dashboard-control px-3 text-dashboard-primary underline focus-visible:outline-2 focus-visible:outline-dashboard-focus" onClick={() => void navigator.clipboard?.writeText(link).then(() => toast.success('Link copied.')).catch(() => toast.info("We couldn't copy the link. Try again."))}>Copy link</button> : <span className="text-dashboard-small text-dashboard-muted">Email delivery queued</span>}</li> })}</ul> : null}<section aria-labelledby="starting-results-heading" className="space-y-2"><h3 id="starting-results-heading" className="font-semibold">Results</h3>{loading ? <p role="status" aria-busy="true" className="text-dashboard-muted">Waiting for responses…</p> : error ? <div role="alert" className="space-y-2 text-dashboard-danger"><p>{error}</p><Button type="button" variant="outline" onClick={onRetry}>Try again</Button></div> : results.length ? <p className="text-dashboard-muted">Results are ready to review.</p> : <p className="text-dashboard-muted">No responses yet. Results appear when a Student finishes.</p>}</section><div className="flex justify-end"><Button type="button" variant="primary" onClick={onClose}>Done</Button></div></div>
}
