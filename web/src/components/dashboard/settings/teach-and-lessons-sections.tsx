'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { LinkButton } from '@/components/dashboard/action-controls'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import type { AccountSettings, TeachingAnswers } from '@/lib/settings-api'
import { AutoChoiceRow, AutoToggleRow, RowStatusMark, SettingRow, SettingsCard, Toggle, useRowSave } from './setting-controls'
import { ClassroomLinkButton } from '@/components/classroom/classroom-link'

const AUDIENCE_OPTIONS: Array<{ value: TeachingAnswers['audience']; label: string }> = [
  { value: 'children_teens', label: 'Children and teens' },
  { value: 'adults', label: 'Adults' },
  { value: 'both', label: 'Both' },
]
const FORMAT_OPTIONS: Array<{ value: TeachingAnswers['class_format']; label: string }> = [
  { value: 'one_to_one', label: 'One-to-one' },
  { value: 'small_groups', label: 'Small groups' },
  { value: 'both', label: 'Both' },
]
export const MAX_SUBJECTS = 10

function SubjectsRow({ subjects, save, highlight }: { subjects: string[]; save: (next: string[]) => Promise<unknown>; highlight: boolean }) {
  const { status, shown, change } = useRowSave(subjects, save)
  const [draft, setDraft] = useState('')
  const add = () => {
    const name = draft.trim()
    if (!name || shown.length >= MAX_SUBJECTS || shown.some((subject) => subject.toLowerCase() === name.toLowerCase())) return
    setDraft('')
    void change([...shown, name])
  }
  return (
    <SettingRow id="subjects" title="Subjects" line="Suggested first in the New course wizard's Subject field." status={status} highlight={highlight}>
      <div className="flex max-w-md flex-col gap-2 sm:items-end">
        {shown.length ? (
          <ul aria-label="Your subjects" className="flex flex-wrap gap-2 sm:justify-end">
            {shown.map((subject) => (
              <li key={subject} className="inline-flex items-center gap-1 rounded-full border border-dashboard-outline px-3 py-1 text-sm">
                {subject}
                <button type="button" aria-label={`Remove ${subject}`} onClick={() => void change(shown.filter((other) => other !== subject))} className="group -my-2.5 -mr-3 inline-flex size-11 items-center justify-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-dashboard-focus"><span className="inline-flex size-6 items-center justify-center rounded-full group-hover:bg-dashboard-surface-hover"><X aria-hidden="true" className="size-3.5" /></span></button>
              </li>
            ))}
          </ul>
        ) : <p className="text-dashboard-small text-dashboard-muted">No subjects yet.</p>}
        <form onSubmit={(event) => { event.preventDefault(); add() }} className="flex gap-2">
          <input aria-label="Add a subject" className={`${fieldControlClassName} min-w-0`} placeholder="e.g. Maths" value={draft} maxLength={40} disabled={shown.length >= MAX_SUBJECTS} onChange={(event) => setDraft(event.target.value)} />
          <Button type="submit" variant="outline" disabled={!draft.trim() || shown.length >= MAX_SUBJECTS}>Add</Button>
        </form>
      </div>
    </SettingRow>
  )
}

/** CFG-T: How you teach. The account type is chosen once and is not shown as a setting (02 ONB-02). */
export function TeachSection({ teaching, save, highlight }: { teaching: TeachingAnswers; save: (patch: Partial<TeachingAnswers>) => Promise<unknown>; highlight?: string | null }) {
  return (
    <SettingsCard id="teach" title="How you teach" details="Your answers from setup. They change your defaults and what Kanvise suggests.">
      <AutoChoiceRow id="audience" title="Who you mostly teach" line="Sets the default lesson length (45 minutes for children and teens, otherwise an hour) and the reading level of what Kavi writes for students." value={teaching.audience} options={AUDIENCE_OPTIONS} save={(audience) => save({ audience })} highlight={highlight === 'audience'} />
      <AutoChoiceRow id="class-format" title="How you usually teach" line="Sets how the People step of the New course wizard starts." value={teaching.class_format} options={FORMAT_OPTIONS} save={(class_format) => save({ class_format })} highlight={highlight === 'class-format'} />
      <SubjectsRow subjects={teaching.subjects} save={(subjects) => save({ subjects })} highlight={highlight === 'subjects'} />
      <p className="px-5 py-3 text-dashboard-small text-dashboard-muted sm:px-6">These change your defaults and what Kanvise suggests. They never delete anything.</p>
    </SettingsCard>
  )
}

const LENGTH_OPTIONS = [30, 45, 60, 90].map((value) => ({ value, label: `${value} min` }))
const OPENS_OPTIONS = [5, 10, 15, 30].map((value) => ({ value, label: `${value} minutes before` }))
const AUTO_END_OPTIONS = [5, 10, 15, 30].map((value) => ({ value, label: `${value} minutes` }))
const KEEP_OPTIONS = [{ value: 30, label: '30 days' }, { value: 90, label: '90 days' }, { value: 365, label: '365 days' }]

/** CFG-L: Lessons and classroom. Kavi and Apply to existing recordings wait for their steps. */
export function LessonsSection({ settings, save, highlight }: { settings: AccountSettings; save: (patch: Partial<AccountSettings>) => Promise<unknown>; highlight?: string | null }) {
  const autoEndSave = useRowSave(settings.end_lessons_automatically, (next: boolean) => save({ end_lessons_automatically: next }))
  return (
    <div className="space-y-6">
      <SettingsCard id="lessons" title="Lessons" details="How long lessons last by default, when students can come in, and when a lesson ends by itself.">
        <AutoChoiceRow id="lesson-length" title="Default lesson length" line="Used when you schedule a new lesson." value={settings.default_lesson_minutes} options={LENGTH_OPTIONS} save={(default_lesson_minutes) => save({ default_lesson_minutes })} highlight={highlight === 'lesson-length'} />
        <AutoChoiceRow id="classroom-opens" title="Classroom opens for students" line="Tutors and admins can always go in early to set up. The amber Starting soon status starts at the same time." value={settings.classroom_opens_minutes} options={OPENS_OPTIONS} save={(classroom_opens_minutes) => save({ classroom_opens_minutes })} highlight={highlight === 'classroom-opens'} />
        <AutoToggleRow id="reminders" title="Remind students" line="Students always get a reminder 30 minutes before. Turn this on to add one 24 hours before." value={settings.remind_students_24h} save={(remind_students_24h) => save({ remind_students_24h })} highlight={highlight === 'reminders'} />
        <SettingRow id="auto-end" title="End lessons automatically" line="After everyone leaves, wait this long before the lesson ends. You can restart it for 60 minutes." status={autoEndSave.status} highlight={highlight === 'auto-end'}>
          <AutoEndDelay settings={settings} save={save} enabled={autoEndSave.shown} />
          <Toggle checked={autoEndSave.shown} label="End lessons automatically" disabled={autoEndSave.status === 'saving'} onChange={(next) => void autoEndSave.change(next)} />
        </SettingRow>
        <SettingRow id="test-classroom" title="Test classroom" line="Check your camera, microphone and speakers in a private room. Nobody else can join and nothing is recorded.">
          <ClassroomLinkButton href="/class/test" variant="secondary">Test classroom</ClassroomLinkButton>
        </SettingRow>
        <p className="px-5 py-3 text-dashboard-small text-dashboard-muted sm:px-6">Cameras are off when anyone joins a lesson. There is no setting to change that.</p>
      </SettingsCard>
      <SettingsCard id="recordings" title="Recordings" details="Recording rules for your lessons and how long recordings are kept.">
        <AutoToggleRow id="record-lessons" title="Record lessons" line="Lessons are recorded only when every student has consent. Recordings let Kavi draft your lesson summary and let students watch the lesson again." value={settings.record_lessons} save={(record_lessons) => save({ record_lessons })} highlight={highlight === 'record-lessons'} />
        <AutoToggleRow id="watch-recordings" title="Students can watch recordings" line="Students can play back the lessons they were in." value={settings.students_can_watch_recordings} save={(students_can_watch_recordings) => save({ students_can_watch_recordings })} highlight={highlight === 'watch-recordings'} />
        <AutoChoiceRow id="keep-recordings" title="Keep recordings for" line="Recordings are deleted after this. Summaries are kept." value={settings.keep_recordings_days} options={KEEP_OPTIONS} save={(keep_recordings_days) => save({ keep_recordings_days })} highlight={highlight === 'keep-recordings'} />
      </SettingsCard>
    </div>
  )
}

function AutoEndDelay({ settings, save, enabled }: { settings: AccountSettings; save: (patch: Partial<AccountSettings>) => Promise<unknown>; enabled: boolean }) {
  const { status, shown, change } = useRowSave(settings.auto_end_minutes, (next: number) => save({ auto_end_minutes: next }))
  return (
    <span className="inline-flex items-center gap-2">
      <select aria-label="Wait before ending" value={String(shown)} disabled={!enabled || status === 'saving'} onChange={(event) => void change(Number(event.target.value))} className={`${fieldControlClassName} min-h-11 w-auto min-w-28`}>
        {AUTO_END_OPTIONS.map((option) => <option key={option.value} value={String(option.value)}>{option.label}</option>)}
      </select>
      <RowStatusMark status={status} />
    </span>
  )
}
