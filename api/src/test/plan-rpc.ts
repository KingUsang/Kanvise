import { randomUUID } from 'node:crypto'
import type { MemoryDb, Row } from './memory-db'

/*
 * A JavaScript model of the course plan database functions
 * (supabase/migrations/20261207090000_course_plans.sql) over the in-memory
 * tables, so route tests can follow a change from request to stored rows. It
 * models the rules each function states in its header. The functions
 * themselves are proved against a real database by
 * supabase/tests/course_plans.sql; this file only keeps the route tests honest
 * about what the API sends and reads back.
 */

const COVERED = ['taught', 'knows_it']
const error = (message: string) => ({ error: { code: 'P0001', message } })

export function installPlanRpc(db: MemoryDb) {
  const rows = (name: string) => db.rows(name)
  const keep = (name: string, test: (row: Row) => boolean) => { db.tables[name] = rows(name).filter(test) }
  const byPosition = (a: Row, b: Row) => a.position - b.position

  const kinds: Record<string, { table: string; parent: string; limit: number }> = {
    module: { table: 'plan_modules', parent: 'plan_id', limit: 50 },
    topic: { table: 'plan_topics', parent: 'module_id', limit: 100 },
    objective: { table: 'plan_objectives', parent: 'topic_id', limit: 30 },
  }

  function insertNodes(school: string, kind: string, parentId: string, at: number | null, nodes: any[]) {
    const cfg = kinds[kind]
    if (!cfg) return error('INVALID_KIND')
    let course: string | undefined
    if (kind === 'module') {
      const plan = rows('course_plans').find((row) => row.id === parentId && row.school_id === school)
      if (!plan) return error('PARENT_NOT_FOUND')
      course = plan.course_id
    } else if (kind === 'topic') {
      const module = rows('plan_modules').find((row) => row.id === parentId && row.school_id === school)
      if (!module) return error('PARENT_NOT_FOUND')
      course = rows('course_plans').find((row) => row.id === module.plan_id)?.course_id
    } else if (!rows('plan_topics').some((row) => row.id === parentId && row.school_id === school)) return error('PARENT_NOT_FOUND')

    const siblings = rows(cfg.table).filter((row) => row[cfg.parent] === parentId)
    if (siblings.length + nodes.length > cfg.limit) return error('LIMIT_REACHED')
    const start = Math.min(Math.max(at ?? siblings.length + 1, 1), siblings.length + 1)
    for (const row of siblings) if (row.position >= start) row.position += nodes.length
    const ids: string[] = []
    nodes.forEach((node, index) => {
      const id = randomUUID()
      ids.push(id)
      const base = { id, school_id: school, position: start + index, created_at: new Date().toISOString() }
      if (kind === 'objective') { rows('plan_objectives').push({ ...base, topic_id: parentId, text: String(node).trim() }); return }
      if (kind === 'topic') {
        rows('plan_topics').push({ ...base, module_id: parentId, course_id: course, title: node.title.trim(), seed_key: node.seed_key ?? null })
        ;(node.objectives || []).forEach((text: string, i: number) => rows('plan_objectives').push({ id: randomUUID(), school_id: school, topic_id: id, text, position: i + 1 }))
        return
      }
      rows('plan_modules').push({ ...base, plan_id: parentId, title: node.title.trim(), description: node.description?.trim() || null })
      ;(node.topics || []).forEach((topic: any, ti: number) => {
        const topicId = randomUUID()
        rows('plan_topics').push({ id: topicId, school_id: school, module_id: id, course_id: course, title: topic.title.trim(), position: ti + 1, seed_key: topic.seed_key ?? null })
        ;(topic.objectives || []).forEach((text: string, oi: number) => rows('plan_objectives').push({ id: randomUUID(), school_id: school, topic_id: topicId, text, position: oi + 1 }))
      })
    })
    return { data: ids }
  }

  db.rpcHandlers.plan_insert_nodes = (a) => insertNodes(a.p_school_id, a.p_kind, a.p_parent_id, a.p_position, a.p_nodes)

  db.rpcHandlers.create_course_plan = (a) => {
    if (!rows('courses').some((row) => row.id === a.p_course_id && row.school_id === a.p_school_id && row.kind === 'course')) return error('COURSE_NOT_FOUND')
    if (a.p_copied_from && !rows('course_plans').some((row) => row.id === a.p_copied_from && row.school_id === a.p_school_id)) return error('SOURCE_NOT_FOUND')
    if (rows('course_plans').some((row) => row.course_id === a.p_course_id)) return error('PLAN_EXISTS')
    const id = randomUUID()
    rows('course_plans').push({ id, school_id: a.p_school_id, course_id: a.p_course_id, status: a.p_status, copied_from_plan_id: a.p_copied_from, created_by: a.p_created_by, created_at: new Date().toISOString() })
    if (Array.isArray(a.p_modules) && a.p_modules.length) {
      const result = insertNodes(a.p_school_id, 'module', id, null, a.p_modules)
      if ('error' in result) return result
    }
    return { data: id }
  }

  db.rpcHandlers.plan_move_item = (a) => {
    const cfg = kinds[a.p_kind]
    const item = rows(cfg.table).find((row) => row.id === a.p_item_id && row.school_id === a.p_school_id)
    if (!item) return { data: null }
    const group = rows(cfg.table).filter((row) => row[cfg.parent] === item[cfg.parent]).sort(byPosition)
    const target = Math.min(Math.max(a.p_position ?? item.position, 1), group.length)
    group.splice(group.indexOf(item), 1)
    group.splice(target - 1, 0, item)
    group.forEach((row, index) => { row.position = index + 1 })
    return { data: target }
  }

  db.rpcHandlers.plan_remove_item = (a) => {
    const cfg = kinds[a.p_kind]
    const item = rows(cfg.table).find((row) => row.id === a.p_item_id && row.school_id === a.p_school_id)
    if (!item) return { data: { result: 'not_found', students: 0 } }
    const topicIds = a.p_kind === 'topic' ? [item.id] : a.p_kind === 'module' ? rows('plan_topics').filter((row) => row.module_id === item.id).map((row) => row.id) : []
    const students = new Set(rows('topic_statuses').filter((row) => topicIds.includes(row.topic_id) && row.status !== 'none').map((row) => row.student_id))
    if (students.size > 0 && !a.p_force) return { data: { result: 'in_use', students: students.size } }
    const gone = new Set(topicIds)
    keep(cfg.table, (row) => row.id !== item.id)
    if (a.p_kind === 'module') keep('plan_topics', (row) => row.module_id !== item.id)
    keep('plan_objectives', (row) => !gone.has(row.topic_id) && row.topic_id !== item.id)
    keep('topic_statuses', (row) => !gone.has(row.topic_id))
    keep('topic_status_proposals', (row) => !gone.has(row.topic_id))
    for (const row of rows(cfg.table)) if (row[cfg.parent] === item[cfg.parent] && row.position > item.position) row.position -= 1
    return { data: { result: 'removed', students: students.size } }
  }

  db.rpcHandlers.apply_topic_status_changes = (a) => {
    const course = a.p_course_id
    let changed = 0
    let unchanged = 0
    // All or nothing: work on a copy and keep it only when every change passes.
    const before = { statuses: structuredClone(rows('topic_statuses')), events: structuredClone(rows('topic_status_events')), proposals: structuredClone(rows('topic_status_proposals')) }
    const restore = () => { db.tables.topic_statuses = before.statuses; db.tables.topic_status_events = before.events; db.tables.topic_status_proposals = before.proposals }
    for (const change of a.p_changes) {
      const topic = rows('plan_topics').find((row) => row.id === change.topic_id && row.course_id === course && row.school_id === a.p_school_id)
      if (!topic) { restore(); return error('TOPIC_NOT_FOUND') }
      if (!rows('enrolments').some((row) => row.school_id === a.p_school_id && row.student_id === change.student_id && row.course_id === course)) { restore(); return error('STUDENT_NOT_ON_COURSE') }
      const source = change.source || 'by_hand'
      const why = change.why?.trim() || null
      const current = rows('topic_statuses').find((row) => row.topic_id === change.topic_id && row.student_id === change.student_id)
      const old = current?.status ?? 'none'
      const oldNext: number | null = current?.next_position ?? null
      const same = old === change.status && !why && (source !== 'by_hand' || current?.source === 'by_hand' || (!current && change.status === 'none'))
      if (same) unchanged += 1
      else {
        const nexts = rows('topic_statuses').filter((row) => row.course_id === course && row.student_id === change.student_id && row.status === 'next')
        let place: number | null = null
        if (change.status === 'next') {
          if (old === 'next') place = oldNext
          else if (nexts.length >= 5) { restore(); return error('NEXT_FULL') }
          else place = Math.max(0, ...nexts.map((row) => row.next_position)) + 1
        }
        const next = { topic_id: change.topic_id, student_id: change.student_id, school_id: a.p_school_id, course_id: course, status: change.status, source, source_id: change.source_id ?? null, next_position: place, why, changed_by: a.p_actor, changed_at: new Date().toISOString() }
        if (current) Object.assign(current, next)
        else rows('topic_statuses').push(next)
        if (old === 'next' && change.status !== 'next') for (const row of nexts) if (row !== current && row.next_position > (oldNext as number)) row.next_position -= 1
        rows('topic_status_events').push({ id: randomUUID(), school_id: a.p_school_id, course_id: course, topic_id: change.topic_id, topic_title: topic.title, student_id: change.student_id, event_type: 'changed', old_status: old, new_status: change.status, source, source_id: change.source_id ?? null, changed_by: a.p_actor, changed_at: new Date().toISOString(), why })
        changed += 1
      }
      const close = (ids: string[] | undefined, state: string) => {
        for (const proposal of rows('topic_status_proposals')) {
          if (ids?.includes(proposal.id) && proposal.state === 'pending' && proposal.topic_id === change.topic_id && proposal.student_id === change.student_id) Object.assign(proposal, { state, decided_by: a.p_actor, decided_at: new Date().toISOString() })
        }
      }
      close(change.proposal_ids, 'accepted')
      close(change.withdraw_ids, 'withdrawn')
    }
    return { data: { changed, unchanged } }
  }

  db.rpcHandlers.set_next_order = (a) => {
    for (const student of new Set<string>(a.p_student_ids)) {
      const nexts = rows('topic_statuses').filter((row) => row.course_id === a.p_course_id && row.student_id === student && row.status === 'next')
      if (!a.p_topic_ids.every((id: string) => nexts.some((row) => row.topic_id === id))) return error('NOT_NEXT')
      const rank = (row: Row) => (a.p_topic_ids.includes(row.topic_id) ? a.p_topic_ids.indexOf(row.topic_id) : 1e6 + row.next_position)
      nexts.sort((x, y) => rank(x) - rank(y)).forEach((row, index) => { row.next_position = index + 1 })
    }
    return { data: new Set(a.p_student_ids).size }
  }

  db.rpcHandlers.create_topic_status_proposals = (a) => {
    let added = 0
    for (const row of a.p_rows) {
      if (!rows('plan_topics').some((topic) => topic.id === row.topic_id && topic.course_id === a.p_course_id)) return error('TOPIC_NOT_FOUND')
      if (!rows('enrolments').some((e) => e.school_id === a.p_school_id && e.student_id === row.student_id && e.course_id === a.p_course_id)) return error('STUDENT_NOT_ON_COURSE')
      if (rows('topic_statuses').some((s) => s.topic_id === row.topic_id && s.student_id === row.student_id && s.status === row.status)) continue
      if (row.source_id && rows('topic_status_proposals').some((p) => p.state === 'pending' && p.source === row.source && p.source_id === row.source_id && p.topic_id === row.topic_id && p.student_id === row.student_id)) continue
      rows('topic_status_proposals').push({ id: randomUUID(), school_id: a.p_school_id, course_id: a.p_course_id, topic_id: row.topic_id, student_id: row.student_id, proposed_status: row.status, source: row.source, source_id: row.source_id ?? null, state: 'pending', decided_by: null, decided_at: null, created_at: new Date().toISOString() })
      added += 1
    }
    return { data: added }
  }

  db.rpcHandlers.expire_topic_status_proposals = (a) => {
    const limit = Date.now() - 30 * 86_400_000
    let dropped = 0
    for (const proposal of rows('topic_status_proposals')) {
      if (proposal.school_id !== a.p_school_id || proposal.course_id !== a.p_course_id || proposal.state !== 'pending' || Date.parse(proposal.created_at) >= limit) continue
      Object.assign(proposal, { state: 'expired', decided_at: new Date().toISOString() })
      const current = rows('topic_statuses').find((row) => row.topic_id === proposal.topic_id && row.student_id === proposal.student_id)
      const topic = rows('plan_topics').find((row) => row.id === proposal.topic_id)
      rows('topic_status_events').push({ id: randomUUID(), school_id: a.p_school_id, course_id: a.p_course_id, topic_id: proposal.topic_id, topic_title: topic?.title ?? '', student_id: proposal.student_id, event_type: 'not_reviewed', old_status: current?.status ?? 'none', new_status: current?.status ?? 'none', source: proposal.source, source_id: proposal.source_id, changed_by: null, changed_at: new Date().toISOString(), why: null })
      dropped += 1
    }
    return { data: dropped }
  }

  db.rpcHandlers.course_plan_stats = (a) => ({
    data: rows('course_plans').filter((plan) => plan.school_id === a.p_school_id && a.p_course_ids.includes(plan.course_id)).map((plan) => {
      const topics = rows('plan_topics').filter((row) => row.course_id === plan.course_id)
      const students = [...new Set(rows('enrolments').filter((row) => row.school_id === a.p_school_id && row.course_id === plan.course_id).map((row) => row.student_id))]
      return {
        course_id: plan.course_id,
        plan_id: plan.id,
        plan_status: plan.status,
        modules: rows('plan_modules').filter((row) => row.plan_id === plan.id).length,
        topics: topics.length,
        objectives: rows('plan_objectives').filter((row) => topics.some((topic) => topic.id === row.topic_id)).length,
        students: students.map((student) => ({
          student_id: student,
          covered: rows('topic_statuses').filter((row) => row.course_id === plan.course_id && row.student_id === student && COVERED.includes(row.status)).length,
        })),
      }
    }),
  })

  db.rpcHandlers.count_courses_with_active_plan = (a) => ({
    data: rows('course_plans').filter((plan) => plan.school_id === a.p_school_id && plan.status === 'active'
      && rows('courses').some((course) => course.id === plan.course_id && course.kind === 'course' && !course.is_sample)
      && rows('plan_topics').some((topic) => topic.course_id === plan.course_id)).length,
  })

  return db
}
