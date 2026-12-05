'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight, Ellipsis, GripVertical, Pencil, Plus, X } from 'lucide-react'
import { Menu, type MenuItem } from '@/components/ui/menu'
import type { ItemKind, PlanModule, PlanStudent, PlanTopic, TopicStatus } from '@/lib/course-plan-api'
import { InlineAdd, InlineEdit } from './plan-editors'
import { lastChangeLine, plural, statusSpokenLabel, STATUS_LABEL } from './plan-model'
import { MiniBar, ModuleStateChip, STATUS_CHIP_CLASS, StudentChip, TopicChip } from './plan-parts'
import { StatusMenu } from './status-menu'
import { useSortable, type Sortable } from './use-sortable'

export const REORDER_HELP_ID = 'plan-reorder-help'

/** Read once by every drag handle (aria-describedby). */
export function ReorderHelp() {
  return <p id={REORDER_HELP_ID} className="sr-only">Press the up or down arrow key to move it. You can also drag the handle, or use Move up and Move down in the menu.</p>
}

export type MoveReason = 'drag' | 'keyboard' | 'menu'

export type PlanRowActions = {
  onAddTopic: (moduleId: string, title: string) => Promise<void>
  onAddObjective: (topicId: string, text: string) => Promise<void>
  onEdit: (kind: ItemKind, id: string, values: Record<string, string>) => Promise<void>
  onMove: (kind: 'module' | 'topic', id: string, toIndex: number, reason: MoveReason) => void
  onRemove: (kind: ItemKind, id: string, label: string) => void
  onSetStatus: (topicId: string, input: { studentId: string; status: TopicStatus; why: string | null }) => Promise<void>
}

export type PlanRowContext = {
  everyone: boolean
  viewedStudentId: string | null
  students: PlanStudent[]
  /** Add, rename, reorder and remove. */
  canEdit: boolean
  /** Set statuses by hand. */
  canSetStatus: boolean
  offlineReason?: string
}

const iconButton = 'inline-flex size-11 shrink-0 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:cursor-not-allowed disabled:opacity-60'
const textButton = 'inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:cursor-not-allowed disabled:opacity-60'
const rowShadow = 'shadow-dashboard-overlay'

/** Menu items that need the server: off with the reason as text while offline. */
function whileOnline(items: MenuItem[], offlineReason?: string): MenuItem[] {
  if (!offlineReason) return items
  return items.map((item, index) => (item.type === 'separator' || item.type === 'heading' ? item : { ...item, disabled: true, onSelect: undefined, reason: index === 0 ? offlineReason : undefined }))
}

function Handle({ label, disabled, ...props }: { label: string; disabled: boolean } & ReturnType<Sortable['handleProps']>) {
  return (
    <button type="button" aria-label={label} aria-describedby={REORDER_HELP_ID} disabled={disabled} {...props} className={`${iconButton} cursor-grab touch-none active:cursor-grabbing`}>
      <GripVertical aria-hidden="true" className="size-4" />
    </button>
  )
}

function ObjectiveList({ topic, ctx, actions, open }: { topic: PlanTopic; ctx: PlanRowContext; actions: PlanRowActions; open: boolean }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  if (!open) return null
  return (
    <div className="animate-dashboard-expand-in pb-2 pl-3 sm:pl-12">
      <ul aria-label={`Objectives of ${topic.title}`} className="space-y-0.5">
        {topic.objectives.map((objective) => (
          <li key={objective.id} className="flex items-start gap-1">
            <span aria-hidden="true" className="mt-4 size-1.5 shrink-0 rounded-full bg-dashboard-outline-strong" />
            {editing === objective.id ? (
              <div className="min-w-0 flex-1 py-1">
                <InlineEdit
                  fields={[{ key: 'text', label: 'Objective', value: objective.text, maxLength: 300 }]}
                  disabledReason={ctx.offlineReason}
                  onCancel={() => setEditing(null)}
                  onSave={async (values) => {
                    await actions.onEdit('objective', objective.id, values)
                    setEditing(null)
                  }}
                />
              </div>
            ) : (
              <>
                <span className="min-w-0 flex-1 break-words py-2.5 text-dashboard-small text-dashboard-foreground">{objective.text}</span>
                {ctx.canEdit ? (
                  <>
                    <button type="button" aria-label={`Edit objective: ${objective.text}`} disabled={Boolean(ctx.offlineReason)} onClick={() => setEditing(objective.id)} className={iconButton}><Pencil aria-hidden="true" className="size-4" /></button>
                    <button type="button" aria-label={`Remove objective: ${objective.text}`} disabled={Boolean(ctx.offlineReason)} onClick={() => actions.onRemove('objective', objective.id, objective.text)} className={iconButton}><X aria-hidden="true" className="size-4" /></button>
                  </>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>
      {ctx.canEdit ? (
        adding ? (
          <InlineAdd
            label="Objective"
            maxLength={300}
            addLabel="Add objective"
            disabledReason={ctx.offlineReason}
            onAdd={(text) => actions.onAddObjective(topic.id, text)}
            onDone={() => setAdding(false)}
            className="mt-1"
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} disabled={Boolean(ctx.offlineReason)} className={textButton}><Plus aria-hidden="true" className="size-4" />Objective</button>
        )
      ) : null}
      {!ctx.canEdit && topic.objectives.length === 0 ? <p className="py-2 text-dashboard-small text-dashboard-muted">No objectives yet.</p> : null}
    </div>
  )
}

/** The status part of a topic row: the chip button, or the per-student chips in the Everyone view. */
function TopicStatusCell({ topic, ctx, actions }: { topic: PlanTopic; ctx: PlanRowContext; actions: PlanRowActions }) {
  if (ctx.students.length === 0) return null

  if (ctx.everyone) {
    const statuses = topic.statuses ?? []
    const summary = statuses.map((entry) => {
      const student = ctx.students.find((person) => person.id === entry.student_id)
      return `${student ? student.first_name : 'Student'}: ${statusSpokenLabel(entry.status)}`
    }).join(', ')
    return (
      <span className="flex flex-wrap items-center justify-end gap-1.5">
        <span className="flex flex-wrap items-center gap-1">
          {statuses.map((entry) => {
            const student = ctx.students.find((person) => person.id === entry.student_id)
            return student ? <StudentChip key={entry.student_id} student={student} status={entry.status} /> : null
          })}
        </span>
        <span className="text-dashboard-secondary text-dashboard-muted">{topic.covered_count ?? 0} of {topic.student_count ?? ctx.students.length} covered</span>
        {ctx.canSetStatus ? (
          <StatusMenu
            topicTitle={topic.title}
            triggerLabel={`Change status of ${topic.title}`}
            trigger={<>Change<ChevronDown aria-hidden="true" className="size-4" /></>}
            triggerClassName="inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            students={ctx.students}
            everyone
            studentId={null}
            statusOf={(id) => statuses.find((entry) => entry.student_id === id)?.status ?? 'none'}
            offlineReason={ctx.offlineReason}
            onChoose={(input) => actions.onSetStatus(topic.id, input)}
          />
        ) : null}
        <span className="sr-only">{summary}</span>
      </span>
    )
  }

  const status = topic.status ?? 'none'
  if (!ctx.canSetStatus) {
    return status === 'none' ? <span className="sr-only">No status</span> : <TopicChip status={status} />
  }
  const hint = lastChangeLine(status, topic.last_change)
  return (
    <StatusMenu
      topicTitle={topic.title}
      triggerLabel={`${topic.title}: ${statusSpokenLabel(status)}. Change status`}
      hint={hint}
      trigger={status === 'none'
        ? (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-dashboard-secondary font-medium opacity-0 transition-opacity group-hover/topic:opacity-100 group-focus-within/topic:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100 ${STATUS_CHIP_CLASS.none}`}>
            {STATUS_LABEL.none}
          </span>
        )
        : <TopicChip status={status} />}
      triggerClassName="inline-flex min-h-11 items-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-dashboard-focus"
      students={ctx.students}
      everyone={false}
      studentId={ctx.viewedStudentId}
      statusOf={() => status}
      offlineReason={ctx.offlineReason}
      onChoose={(input) => actions.onSetStatus(topic.id, input)}
    />
  )
}

function TopicRow({ topic, index, count, ctx, actions, sortable }: {
  topic: PlanTopic
  index: number
  count: number
  ctx: PlanRowContext
  actions: PlanRowActions
  sortable: Sortable
}) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const props = sortable.itemProps(topic.id)
  const dragging = props['data-dragging'] !== undefined
  const menu = whileOnline([
    { label: 'Rename', onSelect: () => setEditing(true) },
    ...(index > 0 ? [{ label: 'Move up', onSelect: () => actions.onMove('topic', topic.id, index - 1, 'menu') }] : []),
    ...(index < count - 1 ? [{ label: 'Move down', onSelect: () => actions.onMove('topic', topic.id, index + 1, 'menu') }] : []),
    { label: 'Remove', tone: 'danger' as const, onSelect: () => actions.onRemove('topic', topic.id, topic.title) },
  ], ctx.offlineReason)

  return (
    <li {...props} className={`group/topic relative rounded-dashboard-control bg-dashboard-surface transition-transform motion-reduce:transition-none ${dragging ? rowShadow : ''}`}>
      {editing ? (
        <div className="p-2">
          <InlineEdit
            fields={[{ key: 'title', label: 'Topic name', value: topic.title, maxLength: 160 }]}
            disabledReason={ctx.offlineReason}
            onCancel={() => setEditing(false)}
            onSave={async (values) => {
              await actions.onEdit('topic', topic.id, values)
              setEditing(false)
            }}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-1">
          {ctx.canEdit && count > 1 ? <Handle label={`Reorder ${topic.title}`} disabled={Boolean(ctx.offlineReason)} {...sortable.handleProps(topic.id)} /> : <span className="hidden size-2 sm:block" />}
          <div className="min-w-0 flex-1 basis-40">
            <p className="break-words py-1 text-dashboard-body font-medium text-dashboard-foreground">{topic.title}</p>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
              className="-ml-1 inline-flex -mt-1 min-h-9 items-center gap-1 rounded-dashboard-control px-1 text-dashboard-secondary text-dashboard-muted hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              <ChevronRight aria-hidden="true" className={`size-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
              {plural(topic.objectives.length, 'objective')}
              <span className="sr-only"> of {topic.title}</span>
            </button>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <TopicStatusCell topic={topic} ctx={ctx} actions={actions} />
            {ctx.canEdit ? <Menu label={`More for ${topic.title}`} items={menu} trigger={<Ellipsis aria-hidden="true" className="size-5" />} /> : null}
          </div>
        </div>
      )}
      <ObjectiveList topic={topic} ctx={ctx} actions={actions} open={open && !editing} />
    </li>
  )
}

function TopicList({ module, ctx, actions, startAdding }: { module: PlanModule; ctx: PlanRowContext; actions: PlanRowActions; startAdding: boolean }) {
  const [adding, setAdding] = useState(startAdding)
  const sortable = useSortable({
    ids: module.topics.map((topic) => topic.id),
    disabled: !ctx.canEdit || Boolean(ctx.offlineReason),
    onMove: (id, toIndex, reason) => actions.onMove('topic', id, toIndex, reason),
  })
  return (
    <div className="border-t border-dashboard-outline px-2 pb-2 pt-1 sm:px-3">
      {module.topics.length === 0 && !adding ? <p className="py-2 text-dashboard-small text-dashboard-muted">No topics yet.</p> : (
        <ul aria-label={`Topics in ${module.title}`} className="divide-y divide-dashboard-outline/60">
          {module.topics.map((topic, index) => (
            <TopicRow key={topic.id} topic={topic} index={index} count={module.topics.length} ctx={ctx} actions={actions} sortable={sortable} />
          ))}
        </ul>
      )}
      {ctx.canEdit ? (
        adding ? (
          <InlineAdd
            label="Topic name"
            maxLength={160}
            addLabel="Add topic"
            disabledReason={ctx.offlineReason}
            onAdd={(title) => actions.onAddTopic(module.id, title)}
            onDone={() => setAdding(false)}
            className="mt-2"
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} disabled={Boolean(ctx.offlineReason)} aria-label={`Add topic to ${module.title}`} className={textButton}><Plus aria-hidden="true" className="size-4" />Topic</button>
        )
      ) : null}
    </div>
  )
}

function ModuleRow({ module, index, count, expanded, onToggle, ctx, actions, sortable, startAdding }: {
  module: PlanModule
  index: number
  count: number
  expanded: boolean
  onToggle: () => void
  ctx: PlanRowContext
  actions: PlanRowActions
  sortable: Sortable
  startAdding: boolean
}) {
  const [editing, setEditing] = useState(false)
  const props = sortable.itemProps(module.id)
  const dragging = props['data-dragging'] !== undefined
  const bodyId = `module-${module.id}-topics`
  const menu = whileOnline([
    { label: 'Rename', onSelect: () => setEditing(true) },
    ...(index > 0 ? [{ label: 'Move up', onSelect: () => actions.onMove('module', module.id, index - 1, 'menu') }] : []),
    ...(index < count - 1 ? [{ label: 'Move down', onSelect: () => actions.onMove('module', module.id, index + 1, 'menu') }] : []),
    { label: 'Remove', tone: 'danger' as const, onSelect: () => actions.onRemove('module', module.id, module.title) },
  ], ctx.offlineReason)

  return (
    <li {...props} data-module="" className={`rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface transition-transform motion-reduce:transition-none ${dragging ? rowShadow : ''}`}>
      {editing ? (
        <div className="p-3">
          <InlineEdit
            fields={[
              { key: 'title', label: 'Module name', value: module.title, maxLength: 120 },
              { key: 'description', label: 'One-line description', value: module.description ?? '', maxLength: 300 },
              ...(module.why_this_order
                ? [{ key: 'why_this_order', label: 'Why this order', value: module.why_this_order, maxLength: 500 }]
                : []),
            ]}
            disabledReason={ctx.offlineReason}
            onCancel={() => setEditing(false)}
            onSave={async (values) => {
              await actions.onEdit('module', module.id, values)
              setEditing(false)
            }}
          />
        </div>
      ) : (
        <div className="flex items-start gap-1 p-1 sm:p-2">
          {ctx.canEdit && count > 1 ? <Handle label={`Reorder ${module.title}`} disabled={Boolean(ctx.offlineReason)} {...sortable.handleProps(module.id)} /> : null}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={onToggle}
            className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-dashboard-control px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            <span aria-hidden="true" className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-dashboard-surface-subtle text-dashboard-secondary font-medium text-dashboard-foreground">{index + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-dashboard-body font-medium text-dashboard-foreground">{module.title}</span>
              {module.description ? <span className="block break-words text-dashboard-small text-dashboard-muted">{module.description}</span> : null}
              <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <ModuleStateChip state={module.state} />
                <span className="text-dashboard-secondary text-dashboard-muted">{module.covered_count} of {module.topic_count}<span className="sr-only"> topics covered</span></span>
                <MiniBar covered={module.covered_count} count={module.topic_count} />
              </span>
            </span>
            <ChevronRight aria-hidden="true" className={`mt-1 size-5 shrink-0 text-dashboard-muted transition-transform duration-200 motion-reduce:transition-none ${expanded ? 'rotate-90' : ''}`} />
          </button>
          {ctx.canEdit ? <Menu label={`More for ${module.title}`} items={menu} trigger={<Ellipsis aria-hidden="true" className="size-5" />} /> : null}
        </div>
      )}
      <div id={bodyId} hidden={!expanded || editing}>
        {expanded && !editing ? (
          <div className="animate-dashboard-expand-in">
            {module.why_this_order ? (
              <p className="border-t border-dashboard-outline px-4 py-2 text-dashboard-secondary text-dashboard-muted">
                <span className="font-medium text-dashboard-foreground">Why this order:</span> {module.why_this_order}
              </p>
            ) : null}
            <TopicList module={module} ctx={ctx} actions={actions} startAdding={startAdding} />
          </div>
        ) : null}
      </div>
    </li>
  )
}

/** The numbered, expandable module rows (04 CRS-04). */
export function ModuleList({ modules, expanded, onToggle, ctx, actions, addTopicFor }: {
  modules: PlanModule[]
  expanded: Set<string>
  onToggle: (moduleId: string) => void
  ctx: PlanRowContext
  actions: PlanRowActions
  /** A module just added: its topic form opens with the cursor in it. */
  addTopicFor: string | null
}) {
  const sortable = useSortable({
    ids: modules.map((module) => module.id),
    disabled: !ctx.canEdit || Boolean(ctx.offlineReason),
    onMove: (id, toIndex, reason) => actions.onMove('module', id, toIndex, reason),
  })
  return (
    <ol aria-label="Modules" className="space-y-2">
      {modules.map((module, index) => (
        <ModuleRow
          key={module.id}
          module={module}
          index={index}
          count={modules.length}
          expanded={expanded.has(module.id)}
          onToggle={() => onToggle(module.id)}
          ctx={ctx}
          actions={actions}
          sortable={sortable}
          startAdding={addTopicFor === module.id}
        />
      ))}
    </ol>
  )
}
