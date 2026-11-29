'use client'

import { Ellipsis, GripVertical, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Menu, type MenuItem } from '@/components/ui/menu'
import type { NextItem } from '@/lib/course-plan-api'
import { REORDER_HELP_ID } from './plan-modules'
import { useSortable } from './use-sortable'

const iconButton = 'inline-flex size-11 shrink-0 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:cursor-not-allowed disabled:opacity-60'

/**
 * The Next strip (04 CRS-04): the topics marked Next for the viewed student,
 * in order, up to 5. Each can be taken off (the topic goes back to no status)
 * or moved by its handle, its ⋯ menu or the arrow keys on the handle.
 * `differs` adds the line for a group whose students have different topics.
 */
export function NextStrip({ items, differsLine, canChange, offlineReason, onRemove, onMove }: {
  items: NextItem[]
  /** "Casey and Alex have different next topics." in the Everyone view, or null. */
  differsLine: string | null
  canChange: boolean
  offlineReason?: string
  onRemove: (item: NextItem) => void
  onMove: (topicId: string, toIndex: number, reason: 'drag' | 'keyboard' | 'menu') => void
}) {
  const sortable = useSortable({
    ids: items.map((item) => item.topic_id),
    disabled: !canChange || Boolean(offlineReason),
    onMove: (id, toIndex, reason) => onMove(id, toIndex, reason),
  })
  return (
    <Card aria-labelledby="plan-next-title" data-slot="next-strip">
      <h3 id="plan-next-title" className="text-dashboard-small font-semibold text-dashboard-foreground">Next</h3>
      {items.length === 0 ? (
        <p className="mt-1 text-dashboard-small text-dashboard-muted">Nothing is marked Next yet. Choose Next on a topic to plan it for an upcoming lesson.</p>
      ) : (
        <ol className="mt-2 space-y-1.5">
          {items.map((item, index) => {
            const menu: MenuItem[] = [
              ...(index > 0 ? [{ label: 'Move up', onSelect: () => onMove(item.topic_id, index - 1, 'menu') }] : []),
              ...(index < items.length - 1 ? [{ label: 'Move down', onSelect: () => onMove(item.topic_id, index + 1, 'menu') }] : []),
            ]
            const props = sortable.itemProps(item.topic_id)
            return (
              <li
                key={item.topic_id}
                {...props}
                className={`flex items-center gap-1 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface pl-1 pr-1 transition-transform motion-reduce:transition-none ${props['data-dragging'] !== undefined ? 'shadow-dashboard-overlay' : ''}`}
              >
                {canChange ? (
                  <button type="button" aria-label={`Reorder ${item.title}`} aria-describedby={REORDER_HELP_ID} disabled={Boolean(offlineReason)} className={`${iconButton} cursor-grab touch-none active:cursor-grabbing`} {...sortable.handleProps(item.topic_id)}>
                    <GripVertical aria-hidden="true" className="size-4" />
                  </button>
                ) : null}
                <span aria-hidden="true" className="w-5 text-center text-dashboard-secondary font-semibold text-dashboard-muted">{index + 1}</span>
                <span className="min-w-0 flex-1 py-2">
                  <span className="block truncate text-dashboard-small font-medium text-dashboard-foreground">{item.title}</span>
                  <span className="block truncate text-dashboard-secondary text-dashboard-muted">{item.module_title}</span>
                </span>
                {canChange ? (
                  <>
                    {menu.length > 0 ? <Menu label={`More for ${item.title}`} items={menu} trigger={<Ellipsis aria-hidden="true" className="size-5" />} /> : null}
                    <button type="button" aria-label={`Take ${item.title} off Next`} disabled={Boolean(offlineReason)} onClick={() => onRemove(item)} className={iconButton}>
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
      {differsLine ? <p className="mt-2 text-dashboard-secondary text-dashboard-muted">{differsLine}</p> : null}
      {offlineReason && canChange ? <p className="mt-2 text-dashboard-secondary text-dashboard-muted">{offlineReason}</p> : null}
    </Card>
  )
}
