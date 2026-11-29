import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { parseOffsetPagination } from '../lib/api-contract'
import { reachProductCourse } from '../lib/course-reach'
import { UUID_PATTERN, rethrow } from '../lib/product-courses'
import { loadStudentCourseIds } from '../lib/student-course-access'
import {
  canChangeFolder,
  canChangeNote,
  canOpenNote,
  canSeeFolder,
  canSeeNote,
  canShareWithTeam,
  courseIdsOfNote,
  FOLDER_COLUMNS,
  fileKindOf,
  fileLimitMessage,
  isAdmin,
  LIBRARY_CONTEXT_ID,
  LIBRARY_DELETE_RETENTION_DAYS,
  LIBRARY_STORAGE_LIMIT_BYTES,
  LIBRARY_UPLOADS_PER_DAY,
  loadActor,
  loadUsage,
  NOTE_COLUMNS,
  restrictToVisible,
  teamFolderIds,
  titleFromFileName,
  TYPE_FILTERS,
  usageOut,
  type Actor,
  type FolderRow,
  type NoteRow,
} from '../lib/resources'
import {
  assertPrivateFileKey,
  createPresignedDownload,
  createPresignedUpload,
  StorageError,
  verifyPrivateUpload,
  materialFileType,
} from '../storage/r2'
import { consumeUploadIntent, recordUploadIntent, releaseUploadIntent } from '../storage/upload-intents'
import type { AccountContext, TenantVariables } from '../types'

/*
 * Resources and the library (15). Mounted at /resources.
 *
 * | Route                                         | Who                              |
 * |-----------------------------------------------|----------------------------------|
 * | GET  /library, folders, files, deleted        | admin, tutor (see lib/resources) |
 * | POST /uploads/presign, POST /files            | admin, tutor                     |
 * | PATCH, DELETE /files/:id, /folders/:id        | the owner, or an admin           |
 * | PUT  /files/:id/courses                       | whoever can see the file         |
 * | GET  /files/:id/download                      | whoever may open the file        |
 * | GET  /courses/:courseId                       | staff of the course, its students |
 * | POST, DELETE /courses/:courseId/attachments   | staff of the course              |
 *
 * Files are in `notes`; attachments to courses are in `course_resources`.
 * Unknown ids, other accounts' ids and files the caller may not see all answer
 * 404, so nothing reveals what exists. A tutor attaches only to courses they
 * teach, an admin to any course of the account.
 */

export const resourcesRouter = new Hono<{ Variables: TenantVariables }>()

resourcesRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')
const anyMember = requireMembershipRole('admin', 'tutor', 'learner')

const db = supabase as any
const uuid = z.string().regex(UUID_PATTERN)
const accountOf = (c: any) => c.get('account') as AccountContext

function failed(c: any, error: unknown, what: string) {
  console.error(`[resources] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'RESOURCES_UNAVAILABLE' }, 503)
}

const invalid = (c: any, field: string, message: string) => c.json({ error: message, code: 'VALIDATION_ERROR', details: { field } }, 400)
const notFound = (c: any, what = 'File') => c.json({ error: `${what} not found`, code: 'NOT_FOUND' }, 404)
const actorOf = (c: any) => loadActor(accountOf(c), c.get('user').id)

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

async function loadNote(accountId: string, id: string): Promise<NoteRow | null> {
  if (!UUID_PATTERN.test(id)) return null
  return rethrow(await db.from('notes').select(NOTE_COLUMNS).eq('school_id', accountId).eq('id', id).maybeSingle()) as NoteRow | null
}

async function loadFolder(accountId: string, id: string): Promise<FolderRow | null> {
  if (!UUID_PATTERN.test(id)) return null
  return rethrow(await db.from('resource_folders').select(FOLDER_COLUMNS).eq('school_id', accountId).eq('id', id).maybeSingle()) as FolderRow | null
}

type PersonName = { id: string; first_name: string | null; last_name: string | null }

async function loadOwners(ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map<string, string>()
  const rows = (rethrow(await db.from('user_profiles').select('id, first_name, last_name').in('id', unique)) as PersonName[] | null) || []
  return new Map(rows.map((row) => [row.id, `${row.first_name || ''} ${row.last_name || ''}`.trim()]))
}

type CourseChip = { id: string; name: string; colour: string | null }

async function loadCourseChips(accountId: string, ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map<string, CourseChip>()
  const rows = (rethrow(await db.from('courses').select('id, name, colour').eq('school_id', accountId).in('id', unique)) as CourseChip[] | null) || []
  return new Map(rows.map((row) => [row.id, row]))
}

/** For each file, the courses it is attached to directly or through its folder. */
async function coursesByNote(accountId: string, notes: Array<Pick<NoteRow, 'id' | 'folder_id'>>) {
  const noteIds = notes.map((note) => note.id)
  const folderIds = [...new Set(notes.flatMap((note) => note.folder_id ? [note.folder_id] : []))]
  const direct = noteIds.length
    ? (rethrow(await db.from('course_resources').select('course_id, note_id').eq('school_id', accountId).in('note_id', noteIds)) as Array<{ course_id: string; note_id: string }> | null) || []
    : []
  const viaFolder = folderIds.length
    ? (rethrow(await db.from('course_resources').select('course_id, folder_id').eq('school_id', accountId).in('folder_id', folderIds)) as Array<{ course_id: string; folder_id: string }> | null) || []
    : []
  const chips = await loadCourseChips(accountId, [...direct, ...viaFolder].map((row) => row.course_id))
  const result = new Map<string, CourseChip[]>()
  for (const note of notes) {
    const ids = new Set<string>()
    for (const row of direct) if (row.note_id === note.id) ids.add(row.course_id)
    for (const row of viaFolder) if (row.folder_id === note.folder_id) ids.add(row.course_id)
    result.set(note.id, [...ids].flatMap((id) => chips.get(id) ? [chips.get(id)!] : []).sort((a, b) => a.name.localeCompare(b.name)))
  }
  return result
}

function fileOut(note: NoteRow, extra: Record<string, unknown> = {}) {
  return {
    id: note.id,
    title: note.title,
    file_name: note.file_name,
    file_type: note.file_type,
    kind: fileKindOf(note.file_type),
    size_bytes: note.file_size_bytes,
    created_at: note.created_at,
    ...extra,
  }
}

// ---------------------------------------------------------------------------
// Library (RS-01)
// ---------------------------------------------------------------------------

const SORTS: Record<string, string> = { name: 'title', size: 'file_size_bytes', uploaded: 'created_at' }
const DATE = /^\d{4}-\d{2}-\d{2}$/

resourcesRouter.get('/library', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const pagination = parseOffsetPagination(c.req.query('page'), c.req.query('page_size') ?? '50')
    if (!pagination) return invalid(c, 'page', 'Invalid page')
    const folderId = c.req.query('folder_id')
    const showAll = c.req.query('all') === '1'
    const q = (c.req.query('q') || '').trim().slice(0, 100)
    const type = c.req.query('type')
    const visibility = c.req.query('visibility')
    const courseId = c.req.query('course_id')
    const from = c.req.query('from')
    const to = c.req.query('to')
    const sort = SORTS[c.req.query('sort') || 'uploaded']
    if (!sort) return invalid(c, 'sort', 'Unknown sort')
    if (type && !TYPE_FILTERS[type]) return invalid(c, 'type', 'Unknown type')
    if (visibility && !['team', 'not_shared'].includes(visibility)) return invalid(c, 'visibility', 'Unknown visibility')
    if (courseId && !UUID_PATTERN.test(courseId)) return invalid(c, 'course_id', 'Unknown course')
    if ((from && !DATE.test(from)) || (to && !DATE.test(to))) return invalid(c, 'from', 'Use a date like 2026-12-08')
    if (folderId && !UUID_PATTERN.test(folderId)) return notFound(c, 'Folder')

    const shared = await teamFolderIds(actor.accountId)
    let folder: FolderRow | null = null
    if (folderId) {
      folder = await loadFolder(actor.accountId, folderId)
      if (!folder || !canSeeFolder(actor, folder)) return notFound(c, 'Folder')
    }

    let query = db.from('notes').select(NOTE_COLUMNS)
      .eq('school_id', actor.accountId).is('deleted_at', null)
    query = restrictToVisible(query, actor, shared)
    if (folder) query = query.eq('folder_id', folder.id)
    else if (!showAll) query = query.is('folder_id', null)
    if (q) query = query.ilike('title', `%${escapeLike(q)}%`)
    if (type) query = query.in('file_type', TYPE_FILTERS[type])
    if (visibility && !actor.independent) query = query.eq('team_shared', visibility === 'team')
    if (from) query = query.gte('created_at', `${from}T00:00:00.000Z`)
    if (to) query = query.lte('created_at', `${to}T23:59:59.999Z`)
    if (courseId) {
      const ids = (rethrow(await db.from('course_resources').select('note_id, folder_id')
        .eq('school_id', actor.accountId).eq('course_id', courseId)) as Array<{ note_id: string | null; folder_id: string | null }> | null) || []
      const noteIds = ids.flatMap((row) => row.note_id ? [row.note_id] : [])
      const folderIds = ids.flatMap((row) => row.folder_id ? [row.folder_id] : [])
      const parts = [noteIds.length ? `id.in.(${noteIds.join(',')})` : '', folderIds.length ? `folder_id.in.(${folderIds.join(',')})` : ''].filter(Boolean)
      query = parts.length ? query.or(parts.join(',')) : query.eq('id', '00000000-0000-0000-0000-000000000000')
    }
    const ascending = c.req.query('dir') === 'asc'
    const result = await query
      .order(sort, { ascending })
      .order('id', { ascending: true })
      .range(pagination.offset, pagination.offset + pagination.pageSize)
    const rows = (rethrow(result) as NoteRow[] | null) || []
    const hasMore = rows.length > pagination.pageSize
    const notes = rows.slice(0, pagination.pageSize)

    const [owners, courses, folderNames] = await Promise.all([
      loadOwners(notes.map((note) => note.tutor_id)),
      coursesByNote(actor.accountId, notes),
      notes.some((note) => note.folder_id)
        ? db.from('resource_folders').select('id, name').eq('school_id', actor.accountId).in('id', [...new Set(notes.flatMap((n) => n.folder_id ? [n.folder_id] : []))])
        : { data: [] },
    ])
    const folderNameById = new Map<string, string>(((folderNames.data as Array<{ id: string; name: string }>) || []).map((row) => [row.id, row.name]))

    let folders: unknown[] = []
    if (!folder) {
      let folderQuery = db.from('resource_folders').select(FOLDER_COLUMNS).eq('school_id', actor.accountId)
      if (!isAdmin(actor)) folderQuery = folderQuery.or(`owner_id.eq.${actor.userId},team_shared.eq.true`)
      const folderRows = (rethrow(await folderQuery.order('name', { ascending: true }).limit(200)) as FolderRow[] | null) || []
      const counts = new Map<string, number>()
      if (folderRows.length) {
        let countQuery = db.from('notes').select('folder_id').eq('school_id', actor.accountId).is('deleted_at', null)
          .in('folder_id', folderRows.map((row) => row.id))
        countQuery = restrictToVisible(countQuery, actor, shared)
        const inFolders = (rethrow(await countQuery.limit(5000)) as Array<{ folder_id: string }> | null) || []
        for (const row of inFolders) counts.set(row.folder_id, (counts.get(row.folder_id) || 0) + 1)
      }
      const folderOwners = await loadOwners(folderRows.map((row) => row.owner_id))
      folders = folderRows.map((row) => ({
        id: row.id, name: row.name, team_shared: row.team_shared, file_count: counts.get(row.id) || 0,
        owner_name: folderOwners.get(row.owner_id) || '', can_change: canChangeFolder(actor, row),
      }))
    }

    const usage = await loadUsage(actor.accountId)
    return c.json({
      data: {
        folder: folder ? { id: folder.id, name: folder.name, team_shared: folder.team_shared, can_change: canChangeFolder(actor, folder) } : null,
        folders,
        files: notes.map((note) => fileOut(note, {
          folder: note.folder_id ? { id: note.folder_id, name: folderNameById.get(note.folder_id) || '' } : null,
          courses: courses.get(note.id) || [],
          team_shared: note.team_shared,
          owner_name: owners.get(note.tutor_id) || '',
          is_mine: note.tutor_id === actor.userId,
          can_change: canChangeNote(actor, note),
        })),
        usage: usageOut(usage),
        can_share_with_team: canShareWithTeam(actor),
      },
      pagination: { page: pagination.page, page_size: pagination.pageSize, has_more: hasMore },
    })
  } catch (error) {
    return failed(c, error, 'load your files')
  }
})

// ---------------------------------------------------------------------------
// Folders (RS-03)
// ---------------------------------------------------------------------------

const folderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  team_shared: z.boolean().optional(),
})

const duplicateFolder = (c: any) => c.json({ error: 'You already have a folder with that name.', code: 'FOLDER_EXISTS' }, 409)
const teamForbidden = (c: any) => c.json({ error: 'Only an agency admin can share with the team.', code: 'FORBIDDEN' }, 403)

resourcesRouter.post('/folders', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const parsed = folderSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(c, 'name', 'Enter a name for the folder.')
    if (parsed.data.team_shared && !canShareWithTeam(actor)) return teamForbidden(c)
    const { data, error } = await db.from('resource_folders')
      .insert({ school_id: actor.accountId, owner_id: actor.userId, name: parsed.data.name, team_shared: Boolean(parsed.data.team_shared) })
      .select(FOLDER_COLUMNS).single()
    if (error?.code === '23505') return duplicateFolder(c)
    if (error) throw error
    return c.json({ data: { id: data.id, name: data.name, team_shared: data.team_shared, file_count: 0, can_change: true } }, 201)
  } catch (error) {
    return failed(c, error, 'create the folder')
  }
})

resourcesRouter.patch('/folders/:id', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const folder = await loadFolder(actor.accountId, (c.req.param('id') ?? ''))
    if (!folder || !canSeeFolder(actor, folder)) return notFound(c, 'Folder')
    if (!canChangeFolder(actor, folder)) return c.json({ error: 'You can only change your own folders.', code: 'FORBIDDEN' }, 403)
    const parsed = folderSchema.partial().safeParse(await c.req.json().catch(() => null))
    if (!parsed.success || (parsed.data.name === undefined && parsed.data.team_shared === undefined)) return invalid(c, 'name', 'Enter a name for the folder.')
    if (parsed.data.team_shared !== undefined && parsed.data.team_shared !== folder.team_shared && !canShareWithTeam(actor)) return teamForbidden(c)
    const { data, error } = await db.from('resource_folders').update(parsed.data)
      .eq('school_id', actor.accountId).eq('id', folder.id).select(FOLDER_COLUMNS).single()
    if (error?.code === '23505') return duplicateFolder(c)
    if (error) throw error
    return c.json({ data: { id: data.id, name: data.name, team_shared: data.team_shared } })
  } catch (error) {
    return failed(c, error, 'change the folder')
  }
})

// Deleting a folder keeps its files: they go back to the library. The folder's
// attachments to courses go with it, so the dialog shows both counts first.
resourcesRouter.delete('/folders/:id', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const folder = await loadFolder(actor.accountId, (c.req.param('id') ?? ''))
    if (!folder || !canSeeFolder(actor, folder)) return notFound(c, 'Folder')
    if (!canChangeFolder(actor, folder)) return c.json({ error: 'You can only delete your own folders.', code: 'FORBIDDEN' }, 403)
    const files = await db.from('notes').select('id', { count: 'exact', head: true })
      .eq('school_id', actor.accountId).eq('folder_id', folder.id).is('deleted_at', null)
    const courses = await db.from('course_resources').select('id', { count: 'exact', head: true })
      .eq('school_id', actor.accountId).eq('folder_id', folder.id)
    if (files.error || courses.error) throw files.error || courses.error
    if ((files.count || courses.count) && c.req.query('confirm') !== '1') {
      return c.json({
        error: 'This folder has files or is attached to courses.', code: 'FOLDER_IN_USE',
        details: { files: files.count || 0, courses: courses.count || 0 },
      }, 409)
    }
    rethrow(await db.from('resource_folders').delete().eq('school_id', actor.accountId).eq('id', folder.id))
    return c.json({ data: { id: folder.id } })
  } catch (error) {
    return failed(c, error, 'delete the folder')
  }
})

// ---------------------------------------------------------------------------
// Uploads (RS-02, 15 Upload limits)
// ---------------------------------------------------------------------------

const presignSchema = z.object({
  file_name: z.string().trim().min(1).max(255),
  content_type: z.string().trim().min(1).max(127),
  file_size_bytes: z.coerce.number().int().positive(),
})

function limitResponse(c: any, limit: { code: string; message: string }) {
  return c.json({ error: limit.message, code: limit.code }, limit.code === 'FILE_TOO_LARGE' ? 413 : 400)
}

function quotaResponse(c: any, usage: { bytes: number; uploads_today: number }, incoming: number) {
  if (usage.uploads_today >= LIBRARY_UPLOADS_PER_DAY) {
    return c.json({ error: "You've uploaded a lot today. Try again tomorrow.", code: 'DAILY_LIMIT_REACHED' }, 429)
  }
  if (usage.bytes + incoming > LIBRARY_STORAGE_LIMIT_BYTES) {
    return c.json({ error: "Your account's storage is full. Delete files you no longer need to upload more.", code: 'STORAGE_FULL' }, 409)
  }
  return null
}

resourcesRouter.post('/uploads/presign', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const parsed = presignSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(c, 'file_name', 'Choose a file to upload.')
    const { file_name, content_type, file_size_bytes } = parsed.data
    const limit = fileLimitMessage(file_name.split('.').pop() || '', content_type, file_size_bytes)
    if (limit) return limitResponse(c, limit)
    const blocked = quotaResponse(c, await loadUsage(actor.accountId), file_size_bytes)
    if (blocked) return blocked
    const result = await createPresignedUpload({
      schoolId: actor.accountId, entityType: 'note', contextId: LIBRARY_CONTEXT_ID,
      fileName: file_name, contentType: content_type, fileSizeBytes: file_size_bytes,
    })
    await recordUploadIntent({
      schoolId: actor.accountId, requesterId: actor.userId, fileKey: result.fileKey, scope: 'private',
      entityType: 'note', contextId: LIBRARY_CONTEXT_ID, contentType: content_type, fileSizeBytes: file_size_bytes,
    })
    return c.json({ data: { presigned_url: result.presignedUrl, file_key: result.fileKey, expires_in_seconds: result.expiresInSeconds } })
  } catch (error) {
    if (error instanceof StorageError) return c.json({ error: error.message, code: error.code }, error.status)
    return failed(c, error, 'start the upload')
  }
})

const registerSchema = z.object({
  file_key: z.string().min(1).max(512),
  file_name: z.string().trim().min(1).max(255),
  content_type: z.string().trim().min(1).max(127),
  file_size_bytes: z.coerce.number().int().positive(),
  title: z.string().trim().min(1).max(200).optional(),
  folder_id: uuid.nullish(),
  team_shared: z.boolean().optional(),
  course_ids: z.array(uuid).max(50).optional(),
})

/** The courses the caller may attach to; returns the first one they may not. */
async function reachAll(c: any, courseIds: string[]) {
  for (const id of courseIds) {
    if (!(await reachProductCourse(c, id))) return id
  }
  return null
}

async function attachNoteToCourses(accountId: string, userId: string, noteId: string, courseIds: string[]) {
  if (!courseIds.length) return
  const existing = (rethrow(await db.from('course_resources').select('course_id')
    .eq('school_id', accountId).eq('note_id', noteId).in('course_id', courseIds)) as Array<{ course_id: string }> | null) || []
  const have = new Set(existing.map((row) => row.course_id))
  const rows = courseIds.filter((id) => !have.has(id)).map((courseId) => ({ school_id: accountId, course_id: courseId, note_id: noteId, attached_by: userId }))
  if (rows.length) rethrow(await db.from('course_resources').insert(rows))
}

resourcesRouter.post('/files', staff, async (c) => {
  let intent: { schoolId: string; requesterId: string; fileKey: string } | null = null
  let consumed = false
  try {
    const actor = await actorOf(c)
    const parsed = registerSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(c, 'file_key', 'Missing or invalid file details.')
    const body = parsed.data
    const limit = fileLimitMessage(body.file_name.split('.').pop() || '', body.content_type, body.file_size_bytes)
    if (limit) return limitResponse(c, limit)
    if (body.team_shared && !canShareWithTeam(actor)) return teamForbidden(c)
    assertPrivateFileKey(body.file_key, actor.accountId, 'note', LIBRARY_CONTEXT_ID)

    if (body.folder_id) {
      const folder = await loadFolder(actor.accountId, body.folder_id)
      if (!folder || !canChangeFolder(actor, folder)) return notFound(c, 'Folder')
    }
    const courseIds = [...new Set(body.course_ids || [])]
    if (await reachAll(c, courseIds)) return c.json({ error: 'You can only attach files to courses you teach.', code: 'COURSE_NOT_ALLOWED' }, 403)

    await verifyPrivateUpload({
      fileKey: body.file_key, schoolId: actor.accountId, entityType: 'note', contextId: LIBRARY_CONTEXT_ID,
      contentType: body.content_type, fileSizeBytes: body.file_size_bytes,
    })
    const reused = rethrow(await db.from('notes').select('id').eq('school_id', actor.accountId).eq('file_key', body.file_key).maybeSingle())
    if (reused) return c.json({ error: 'File has already been registered', code: 'FILE_ALREADY_REGISTERED' }, 409)

    intent = { schoolId: actor.accountId, requesterId: actor.userId, fileKey: body.file_key }
    await consumeUploadIntent(intent)
    consumed = true
    const { data: note, error } = await db.from('notes').insert({
      school_id: actor.accountId,
      tutor_id: actor.userId,
      course_id: null,
      title: body.title || titleFromFileName(body.file_name),
      file_key: body.file_key,
      file_name: body.file_name,
      file_type: materialFileType(body.content_type),
      file_size_bytes: body.file_size_bytes,
      folder_id: body.folder_id || null,
      team_shared: Boolean(body.team_shared),
      origin: 'library',
    }).select(NOTE_COLUMNS).single()
    if (error) {
      await releaseUploadIntent(intent)
      if (error.code === '23505') return c.json({ error: 'File has already been registered', code: 'FILE_ALREADY_REGISTERED' }, 409)
      throw error
    }
    // The file is saved and the upload is used up. If sharing fails, report it
    // instead of an error, so the tutor shares the saved file and does not upload it again.
    let attachFailed = false
    try {
      await attachNoteToCourses(actor.accountId, actor.userId, note.id, courseIds)
    } catch (attachError) {
      attachFailed = true
      console.error('resources.attach_after_upload_failed', { noteId: note.id })
    }
    return c.json({
      data: fileOut(note, { team_shared: note.team_shared, folder: null, courses: [], can_change: true, is_mine: true }),
      ...(attachFailed ? { attach_failed: true, message: 'The file was saved, but it could not be shared with the courses. Share it again from the library.' } : {}),
    }, 201)
  } catch (error) {
    if (intent && consumed && error instanceof StorageError) await releaseUploadIntent(intent).catch(() => undefined)
    if (error instanceof StorageError) return c.json({ error: error.message, code: error.code }, error.status)
    return failed(c, error, 'save the file')
  }
})

// ---------------------------------------------------------------------------
// One file: rename, move, share with the team, delete, restore (RS-06)
// ---------------------------------------------------------------------------

const patchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  folder_id: uuid.nullable().optional(),
  team_shared: z.boolean().optional(),
})

async function loadChangeable(c: any, actor: Actor) {
  const note = await loadNote(actor.accountId, (c.req.param('id') ?? ''))
  if (!note) return { error: notFound(c) as Response }
  if (!canSeeNote(actor, note, await teamFolderIds(actor.accountId))) return { error: notFound(c) as Response }
  // Someone else's deleted file is not visible to this person at all.
  if (note.deleted_at && !canChangeNote(actor, note)) return { error: notFound(c) as Response }
  if (!canChangeNote(actor, note)) return { error: c.json({ error: 'You can only change your own files.', code: 'FORBIDDEN' }, 403) as Response }
  return { note }
}

resourcesRouter.patch('/files/:id', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const found = await loadChangeable(c, actor)
    if ('error' in found) return found.error
    if (found.note.deleted_at) return notFound(c)
    const parsed = patchSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success || !Object.keys(parsed.data).length) return invalid(c, 'title', 'Enter a name for the file.')
    if (parsed.data.team_shared !== undefined && parsed.data.team_shared !== found.note.team_shared && !canShareWithTeam(actor)) return teamForbidden(c)
    if (parsed.data.folder_id) {
      const folder = await loadFolder(actor.accountId, parsed.data.folder_id)
      if (!folder || !canChangeFolder(actor, folder)) return notFound(c, 'Folder')
    }
    const { data, error } = await db.from('notes').update(parsed.data)
      .eq('school_id', actor.accountId).eq('id', found.note.id).select(NOTE_COLUMNS).single()
    if (error) throw error
    return c.json({ data: fileOut(data, { team_shared: data.team_shared, folder_id: data.folder_id }) })
  } catch (error) {
    return failed(c, error, 'change the file')
  }
})

resourcesRouter.delete('/files/:id', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const found = await loadChangeable(c, actor)
    if ('error' in found) return found.error
    if (found.note.deleted_at) return notFound(c)
    const courseIds = await courseIdsOfNote(actor.accountId, found.note)
    if (courseIds.length && c.req.query('confirm') !== '1') {
      return c.json({
        error: `It is attached to ${courseIds.length === 1 ? '1 course' : `${courseIds.length} courses`}.`, code: 'RESOURCE_IN_USE',
        details: { courses: courseIds.length },
      }, 409)
    }
    rethrow(await db.from('notes').update({ deleted_at: new Date().toISOString() }).eq('school_id', actor.accountId).eq('id', found.note.id))
    return c.json({ data: { id: found.note.id, courses: courseIds.length } })
  } catch (error) {
    return failed(c, error, 'delete the file')
  }
})

resourcesRouter.post('/files/:id/restore', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const found = await loadChangeable(c, actor)
    if ('error' in found) return found.error
    if (!found.note.deleted_at) return notFound(c)
    rethrow(await db.from('notes').update({ deleted_at: null }).eq('school_id', actor.accountId).eq('id', found.note.id))
    return c.json({ data: { id: found.note.id } })
  } catch (error) {
    return failed(c, error, 'restore the file')
  }
})

resourcesRouter.get('/deleted', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    let query = db.from('notes').select(NOTE_COLUMNS).eq('school_id', actor.accountId).not('deleted_at', 'is', null)
    if (!isAdmin(actor)) query = query.eq('tutor_id', actor.userId)
    const rows = (rethrow(await query.order('deleted_at', { ascending: false }).limit(200)) as NoteRow[] | null) || []
    const now = Date.now()
    return c.json({
      data: rows.map((note) => {
        const purgeAt = new Date(note.deleted_at!).getTime() + LIBRARY_DELETE_RETENTION_DAYS * 86_400_000
        return fileOut(note, { deleted_at: note.deleted_at, days_left: Math.max(0, Math.ceil((purgeAt - now) / 86_400_000)) })
      }),
    })
  } catch (error) {
    return failed(c, error, 'load the deleted files')
  }
})

// Replaces the courses a file is attached to. Courses the caller cannot reach
// are left as they are, so a tutor never removes another tutor's course.
resourcesRouter.put('/files/:id/courses', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const note = await loadNote(actor.accountId, (c.req.param('id') ?? ''))
    if (!note || note.deleted_at || !canSeeNote(actor, note, await teamFolderIds(actor.accountId))) return notFound(c)
    const parsed = z.object({ course_ids: z.array(uuid).max(50) }).safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(c, 'course_ids', 'Choose the courses.')
    const wanted = [...new Set(parsed.data.course_ids)]
    if (await reachAll(c, wanted)) return c.json({ error: 'You can only attach files to courses you teach.', code: 'COURSE_NOT_ALLOWED' }, 403)

    const current = (rethrow(await db.from('course_resources').select('id, course_id')
      .eq('school_id', actor.accountId).eq('note_id', note.id)) as Array<{ id: string; course_id: string }> | null) || []
    for (const row of current) {
      if (wanted.includes(row.course_id)) continue
      if (await reachProductCourse(c, row.course_id)) {
        rethrow(await db.from('course_resources').delete().eq('school_id', actor.accountId).eq('id', row.id))
      }
    }
    await attachNoteToCourses(actor.accountId, actor.userId, note.id, wanted)
    const courses = await coursesByNote(actor.accountId, [note])
    return c.json({ data: { courses: courses.get(note.id) || [] } })
  } catch (error) {
    return failed(c, error, 'change where the file is shared')
  }
})

resourcesRouter.get('/files/:id/download', anyMember, async (c) => {
  try {
    const actor = await actorOf(c)
    const note = await loadNote(actor.accountId, (c.req.param('id') ?? ''))
    if (!note || !(await canOpenNote(actor, note))) return notFound(c)
    const asAttachment = c.req.query('download') === '1'
    const downloadUrl = await createPresignedDownload(note.file_key, actor.accountId, 900, asAttachment
      ? { responseContentDisposition: `attachment; filename="${note.file_name.replace(/[^\w. -]/g, '_')}"` }
      : undefined)
    return c.json({ data: { download_url: downloadUrl, expires_in_seconds: 900, file_name: note.file_name } })
  } catch (error) {
    if (error instanceof StorageError) return c.json({ error: error.message, code: error.code }, error.status)
    return failed(c, error, 'open the file')
  }
})

// ---------------------------------------------------------------------------
// A course's Resources (RS-04, 09 student Resources)
// ---------------------------------------------------------------------------

async function courseItems(accountId: string, courseId: string, forStaff: boolean) {
  const attachments = (rethrow(await db.from('course_resources').select('id, note_id, folder_id, created_at')
    .eq('school_id', accountId).eq('course_id', courseId).order('created_at', { ascending: false })) as Array<{ id: string; note_id: string | null; folder_id: string | null }> | null) || []
  const noteIds = attachments.flatMap((row) => row.note_id ? [row.note_id] : [])
  const folderIds = attachments.flatMap((row) => row.folder_id ? [row.folder_id] : [])
  const files = noteIds.length
    ? (rethrow(await db.from('notes').select(NOTE_COLUMNS).eq('school_id', accountId).is('deleted_at', null).in('id', noteIds)) as NoteRow[] | null) || []
    : []
  const folders = folderIds.length
    ? (rethrow(await db.from('resource_folders').select(FOLDER_COLUMNS).eq('school_id', accountId).in('id', folderIds)) as FolderRow[] | null) || []
    : []
  const inFolders = folderIds.length
    ? (rethrow(await db.from('notes').select(NOTE_COLUMNS).eq('school_id', accountId).is('deleted_at', null).in('folder_id', folderIds).order('title', { ascending: true })) as NoteRow[] | null) || []
    : []
  const owners = forStaff ? await loadOwners([...files, ...inFolders].map((note) => note.tutor_id)) : new Map<string, string>()
  const fileView = (note: NoteRow) => fileOut(note, forStaff ? { owner_name: owners.get(note.tutor_id) || '' } : {})
  const fileById = new Map(files.map((note) => [note.id, note]))
  const folderById = new Map(folders.map((folder) => [folder.id, folder]))
  const items: unknown[] = []
  for (const row of attachments) {
    const base = forStaff ? { attachment_id: row.id } : {}
    if (row.note_id && fileById.has(row.note_id)) {
      items.push({ ...base, kind: 'file', file: fileView(fileById.get(row.note_id)!) })
    } else if (row.folder_id && folderById.has(row.folder_id)) {
      const folder = folderById.get(row.folder_id)!
      items.push({ ...base, kind: 'folder', folder: { id: folder.id, name: folder.name, files: inFolders.filter((note) => note.folder_id === folder.id).map(fileView) } })
    }
  }
  return items
}

resourcesRouter.get('/courses/:courseId', anyMember, async (c) => {
  try {
    const account = accountOf(c)
    const courseId = (c.req.param('courseId') ?? '')
    if (!UUID_PATTERN.test(courseId)) return notFound(c, 'Course')
    if (account.role === 'learner') {
      const mine = await loadStudentCourseIds(c.get('user').id, account.id)
      if (!mine.includes(courseId)) return notFound(c, 'Course')
      // Archived, sample and non-course targets are hidden from students, as on /students/me/courses.
      const course = rethrow(await db.from('courses').select('id, name').eq('school_id', account.id).eq('id', courseId)
        .eq('kind', 'course').eq('status', 'active').eq('is_sample', false).maybeSingle()) as { id: string; name: string } | null
      if (!course) return notFound(c, 'Course')
      return c.json({ data: { course, items: await courseItems(account.id, courseId, false), can_edit: false } })
    }
    const course = await reachProductCourse(c, courseId)
    if (!course) return notFound(c, 'Course')
    return c.json({ data: { course: { id: course.id, name: course.name }, items: await courseItems(account.id, courseId, true), can_edit: true } })
  } catch (error) {
    return failed(c, error, 'load the course resources')
  }
})

const attachSchema = z.object({
  note_ids: z.array(uuid).max(100).optional(),
  folder_ids: z.array(uuid).max(50).optional(),
})

resourcesRouter.post('/courses/:courseId/attachments', staff, async (c) => {
  try {
    const actor = await actorOf(c)
    const course = await reachProductCourse(c, (c.req.param('courseId') ?? ''))
    if (!course) return notFound(c, 'Course')
    const parsed = attachSchema.safeParse(await c.req.json().catch(() => null))
    const noteIds = [...new Set(parsed.success ? parsed.data.note_ids || [] : [])]
    const folderIds = [...new Set(parsed.success ? parsed.data.folder_ids || [] : [])]
    if (!parsed.success || (!noteIds.length && !folderIds.length)) return invalid(c, 'note_ids', 'Choose a file or a folder.')

    const shared = await teamFolderIds(actor.accountId)
    const notes = noteIds.length
      ? (rethrow(await db.from('notes').select(NOTE_COLUMNS).eq('school_id', actor.accountId).is('deleted_at', null).in('id', noteIds)) as NoteRow[] | null) || []
      : []
    if (notes.length !== noteIds.length || notes.some((note) => !canSeeNote(actor, note, shared))) return notFound(c)
    const folders = folderIds.length
      ? (rethrow(await db.from('resource_folders').select(FOLDER_COLUMNS).eq('school_id', actor.accountId).in('id', folderIds)) as FolderRow[] | null) || []
      : []
    if (folders.length !== folderIds.length || folders.some((folder) => !canSeeFolder(actor, folder))) return notFound(c, 'Folder')

    if (noteIds.length) {
      const have = new Set(((rethrow(await db.from('course_resources').select('note_id').eq('school_id', actor.accountId).eq('course_id', course.id).in('note_id', noteIds)) as Array<{ note_id: string }> | null) || []).map((row) => row.note_id))
      const rows = noteIds.filter((id) => !have.has(id)).map((id) => ({ school_id: actor.accountId, course_id: course.id, note_id: id, attached_by: actor.userId }))
      if (rows.length) rethrow(await db.from('course_resources').insert(rows))
    }
    if (folderIds.length) {
      const have = new Set(((rethrow(await db.from('course_resources').select('folder_id').eq('school_id', actor.accountId).eq('course_id', course.id).in('folder_id', folderIds)) as Array<{ folder_id: string }> | null) || []).map((row) => row.folder_id))
      const rows = folderIds.filter((id) => !have.has(id)).map((id) => ({ school_id: actor.accountId, course_id: course.id, folder_id: id, attached_by: actor.userId }))
      if (rows.length) rethrow(await db.from('course_resources').insert(rows))
    }
    return c.json({ data: { items: await courseItems(actor.accountId, course.id, true) } }, 201)
  } catch (error) {
    return failed(c, error, 'attach to the course')
  }
})

// Removes the attachment only; the file or folder stays in the library.
resourcesRouter.delete('/courses/:courseId/attachments/:attachmentId', staff, async (c) => {
  try {
    const account = accountOf(c)
    const course = await reachProductCourse(c, (c.req.param('courseId') ?? ''))
    if (!course) return notFound(c, 'Course')
    const attachmentId = (c.req.param('attachmentId') ?? '')
    if (!UUID_PATTERN.test(attachmentId)) return notFound(c, 'Attachment')
    const row = rethrow(await db.from('course_resources').select('id').eq('school_id', account.id).eq('course_id', course.id).eq('id', attachmentId).maybeSingle())
    if (!row) return notFound(c, 'Attachment')
    rethrow(await db.from('course_resources').delete().eq('school_id', account.id).eq('id', attachmentId))
    return c.json({ data: { id: attachmentId } })
  } catch (error) {
    return failed(c, error, 'remove it from the course')
  }
})
