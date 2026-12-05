import { supabase } from './supabase'
import { loadStudentCourseIds } from './student-course-access'
import { rethrow } from './product-courses'
import { tutorCanManageCourse } from './course-management-access'

/*
 * Resources and the library (15, 20 DM-18). The file table is `notes`.
 *
 * Who sees and changes what:
 *
 * | Who                       | Sees                                          | Changes                       |
 * |---------------------------|-----------------------------------------------|-------------------------------|
 * | admin (agency or owner)   | every file and folder of the account          | any file or folder            |
 * | tutor (and admin in the   | own files, files the team shares, files in a  | own files and folders only    |
 * | tutor view)               | team-shared folder                            |                               |
 * | student                   | only files attached to a course they are on,  | nothing                       |
 * |                           | directly or through an attached folder        |                               |
 *
 * Soft-deleted files (deleted_at set) are invisible to everybody except the
 * "Recently deleted" list of the people who may change them.
 */

const db = supabase as any

export const LIBRARY_FILE_LIMIT_BYTES = 20 * 1024 * 1024
export const LIBRARY_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024 * 1024
export const LIBRARY_STORAGE_WARNING_RATIO = 0.8
export const LIBRARY_UPLOADS_PER_DAY = 200
export const LIBRARY_DELETE_RETENTION_DAYS = 30
export const LIBRARY_CONTEXT_ID = 'library'

export const LIBRARY_CONTENT_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
}

export type FileKind = 'pdf' | 'document' | 'image' | 'video'

export function fileKindOf(fileType: string): FileKind {
  if (fileType === 'pdf') return 'pdf'
  if (fileType === 'jpg' || fileType === 'png') return 'image'
  if (['mp4', 'webm', 'mov'].includes(fileType)) return 'video'
  return 'document'
}

export const TYPE_FILTERS: Record<string, string[]> = {
  pdfs: ['pdf'],
  documents: ['doc', 'docx', 'ppt', 'pptx'],
  images: ['jpg', 'png'],
}

export type Actor = {
  accountId: string
  userId: string
  role: 'admin' | 'tutor' | 'learner'
  independent: boolean
}

export const isAdmin = (actor: Actor) => actor.role === 'admin'
/** Team sharing exists only for agency admins (15 RS-02, RS-03). */
export const canShareWithTeam = (actor: Actor) => actor.role === 'admin' && !actor.independent

export async function loadActor(account: { id: string; role: string }, userId: string): Promise<Actor> {
  const school = rethrow(await db.from('schools').select('account_type').eq('id', account.id).maybeSingle()) as { account_type?: string } | null
  return {
    accountId: account.id,
    userId,
    role: account.role === 'admin' ? 'admin' : account.role === 'tutor' ? 'tutor' : 'learner',
    independent: school?.account_type === 'independent',
  }
}

export type NoteRow = {
  id: string
  school_id: string
  tutor_id: string
  title: string
  file_key: string
  file_name: string
  file_type: string
  file_size_bytes: number
  folder_id: string | null
  team_shared: boolean
  deleted_at: string | null
  created_at: string
  origin: string
}

export type FolderRow = {
  id: string
  school_id: string
  owner_id: string
  name: string
  team_shared: boolean
  created_at: string
}

export const NOTE_COLUMNS = 'id, school_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, folder_id, team_shared, deleted_at, created_at, origin'
export const FOLDER_COLUMNS = 'id, school_id, owner_id, name, team_shared, created_at'

/** Ids of the folders a tutor can see because the team shares them. */
export async function teamFolderIds(accountId: string): Promise<string[]> {
  const rows = (rethrow(await db.from('resource_folders').select('id')
    .eq('school_id', accountId).eq('team_shared', true)) as Array<{ id: string }> | null) || []
  return rows.map((row) => row.id)
}

/** Narrows a notes query to the files the actor may see in the library. */
export function restrictToVisible<T extends { or: (filter: string) => T }>(query: T, actor: Actor, sharedFolders: string[]): T {
  if (isAdmin(actor)) return query
  const parts = [`tutor_id.eq.${actor.userId}`, 'team_shared.eq.true']
  if (sharedFolders.length) parts.push(`folder_id.in.(${sharedFolders.join(',')})`)
  return query.or(parts.join(','))
}

export function canSeeNote(actor: Actor, note: NoteRow, sharedFolders: string[]) {
  if (isAdmin(actor) || note.tutor_id === actor.userId || note.team_shared) return true
  return Boolean(note.folder_id && sharedFolders.includes(note.folder_id))
}

export const canChangeNote = (actor: Actor, note: Pick<NoteRow, 'tutor_id'>) => isAdmin(actor) || note.tutor_id === actor.userId
export const canChangeFolder = (actor: Actor, folder: Pick<FolderRow, 'owner_id'>) => isAdmin(actor) || folder.owner_id === actor.userId
export const canSeeFolder = (actor: Actor, folder: FolderRow) => isAdmin(actor) || folder.owner_id === actor.userId || folder.team_shared

/** Course ids a file reaches: attached directly, or through an attached folder it sits in. */
export async function courseIdsOfNote(accountId: string, note: Pick<NoteRow, 'id' | 'folder_id'>): Promise<string[]> {
  const direct = (rethrow(await db.from('course_resources').select('course_id')
    .eq('school_id', accountId).eq('note_id', note.id)) as Array<{ course_id: string }> | null) || []
  const viaFolder = note.folder_id
    ? (rethrow(await db.from('course_resources').select('course_id')
      .eq('school_id', accountId).eq('folder_id', note.folder_id)) as Array<{ course_id: string }> | null) || []
    : []
  return [...new Set([...direct, ...viaFolder].map((row) => row.course_id))]
}

/** The subset of these courses a student may see: active product courses, never archived or sample ones (the rule the student course list applies). */
export async function activeCourseIdsForLearner(accountId: string, courseIds: string[]): Promise<string[]> {
  if (!courseIds.length) return []
  const rows = (rethrow(await db.from('courses').select('id')
    .eq('school_id', accountId).eq('kind', 'course').eq('status', 'active').eq('is_sample', false).in('id', courseIds)) as Array<{ id: string }> | null) || []
  return rows.map((row) => row.id)
}

/**
 * Whether the person may open the file: someone who may see it in the library,
 * a tutor or admin who manages a course it is attached to, or a student on one
 * of those courses. Lookup failures throw so the caller answers 503, never 403.
 */
/**
 * Published homework that links this file (10 HW-01): its course and who it was
 * set for (null means everyone on the course).
 */
export async function homeworkLinksOfNote(accountId: string, noteId: string): Promise<Array<{ course_id: string; for_student_ids: string[] | null }>> {
  const links = (rethrow(await db.from('assignment_resources').select('assignment_id')
    .eq('school_id', accountId).eq('note_id', noteId)) as Array<{ assignment_id: string }> | null) || []
  if (!links.length) return []
  return (rethrow(await db.from('assignments').select('course_id, for_student_ids')
    .eq('school_id', accountId).eq('is_published', true).in('id', links.map((row) => row.assignment_id))) as Array<{ course_id: string; for_student_ids: string[] | null }> | null) || []
}

export async function canOpenNote(actor: Actor, note: NoteRow): Promise<boolean> {
  if (note.school_id !== actor.accountId) return false
  if (actor.role === 'learner') {
    if (note.deleted_at) return false
    const reach = await courseIdsOfNote(actor.accountId, note)
    const homework = await homeworkLinksOfNote(actor.accountId, note.id)
    if (!reach.length && !homework.length) return false
    const mine = new Set(await activeCourseIdsForLearner(actor.accountId, await loadStudentCourseIds(actor.userId, actor.accountId)))
    if (reach.some((id) => mine.has(id))) return true
    // A file on homework set for this student (or for everyone on their course).
    return homework.some((hw) => mine.has(hw.course_id) && (!hw.for_student_ids || hw.for_student_ids.includes(actor.userId)))
  }
  if (note.deleted_at) return canChangeNote(actor, note)
  if (canSeeNote(actor, note, await teamFolderIds(actor.accountId))) return true
  const homeworkCourses = (await homeworkLinksOfNote(actor.accountId, note.id)).map((hw) => hw.course_id)
  for (const courseId of new Set([...(await courseIdsOfNote(actor.accountId, note)), ...homeworkCourses])) {
    const access = await tutorCanManageCourse({ id: actor.userId, school_id: actor.accountId, role: actor.role } as any, courseId)
    if (access.error) throw access.error
    if (access.allowed) return true
  }
  return false
}

export function fileLimitMessage(extension: string, contentType: string, sizeBytes: number): { code: string; message: string } | null {
  if (contentType.startsWith('video/')) {
    return { code: 'VIDEO_NOT_ACCEPTED', message: "Kanvise can't store videos yet. Put a link in the instructions instead." }
  }
  const expected = LIBRARY_CONTENT_TYPES[contentType]
  const ext = extension.toLowerCase()
  const okExtension = expected && (expected === 'jpg' ? ['jpg', 'jpeg'].includes(ext) : ext === expected)
  if (!expected || !okExtension) {
    const shown = ext ? `.${ext}` : 'that kind of'
    return { code: 'INVALID_FILE_TYPE', message: `Kanvise can't use ${shown} files. Upload a PDF, Word, PowerPoint or image file.` }
  }
  if (sizeBytes > LIBRARY_FILE_LIMIT_BYTES) {
    return { code: 'FILE_TOO_LARGE', message: 'That file is too big. The limit is 20 MB.' }
  }
  return null
}

export type Usage = { bytes: number; uploads_today: number }

export async function loadUsage(accountId: string): Promise<Usage> {
  const result = await db.rpc('resource_usage', { p_school_id: accountId })
  if (result.error) throw result.error
  const data = (result.data || {}) as Partial<Usage>
  return { bytes: Number(data.bytes || 0), uploads_today: Number(data.uploads_today || 0) }
}

export function usageOut(usage: Usage) {
  const used = usage.bytes
  return {
    used_bytes: used,
    limit_bytes: LIBRARY_STORAGE_LIMIT_BYTES,
    nearly_full: used >= LIBRARY_STORAGE_LIMIT_BYTES * LIBRARY_STORAGE_WARNING_RATIO,
    full: used >= LIBRARY_STORAGE_LIMIT_BYTES,
    uploads_today: usage.uploads_today,
    uploads_per_day: LIBRARY_UPLOADS_PER_DAY,
  }
}

export function titleFromFileName(fileName: string) {
  const title = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return (title || fileName).slice(0, 200)
}

/**
 * The files a student can open through the given courses: attached directly or
 * through an attached folder. Maps each file id to the first course it reaches
 * them through (soft-deleted files are left out by the caller's query).
 */
export async function loadAttachedNotes(accountId: string, courseIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (!courseIds.length) return result
  const rows = (rethrow(await db.from('course_resources').select('course_id, note_id, folder_id')
    .eq('school_id', accountId).in('course_id', courseIds)) as Array<{ course_id: string; note_id: string | null; folder_id: string | null }> | null) || []
  for (const row of rows) if (row.note_id && !result.has(row.note_id)) result.set(row.note_id, row.course_id)
  const folderCourse = new Map<string, string>()
  for (const row of rows) if (row.folder_id && !folderCourse.has(row.folder_id)) folderCourse.set(row.folder_id, row.course_id)
  if (folderCourse.size) {
    const inFolders = (rethrow(await db.from('notes').select('id, folder_id')
      .eq('school_id', accountId).is('deleted_at', null).in('folder_id', [...folderCourse.keys()])) as Array<{ id: string; folder_id: string }> | null) || []
    for (const note of inFolders) if (!result.has(note.id)) result.set(note.id, folderCourse.get(note.folder_id)!)
  }
  return result
}

export type StudentFile = { id: string; title: string; file_name: string; file_type: string; kind: FileKind; size_bytes: number; created_at: string }
export type StudentResourceItem =
  | { kind: 'file'; file: StudentFile }
  | { kind: 'folder'; folder: { id: string; name: string; files: StudentFile[] } }

/**
 * What a student sees under a course's Resources: files attached to the
 * course and folders attached to it, with the files in them. No owners, keys
 * or other fields. Soft-deleted files are left out.
 */
export async function loadStudentCourseItems(accountId: string, courseId: string): Promise<StudentResourceItem[]> {
  const attachments = (rethrow(await db.from('course_resources').select('note_id, folder_id, created_at')
    .eq('school_id', accountId).eq('course_id', courseId).order('created_at', { ascending: false })) as Array<{ note_id: string | null; folder_id: string | null }> | null) || []
  const noteIds = attachments.flatMap((row) => row.note_id ? [row.note_id] : [])
  const folderIds = attachments.flatMap((row) => row.folder_id ? [row.folder_id] : [])
  const columns = 'id, title, file_name, file_type, file_size_bytes, folder_id, created_at'
  const files = noteIds.length
    ? (rethrow(await db.from('notes').select(columns).eq('school_id', accountId).is('deleted_at', null).in('id', noteIds)) as any[] | null) || []
    : []
  const folders = folderIds.length
    ? (rethrow(await db.from('resource_folders').select('id, name').eq('school_id', accountId).in('id', folderIds)) as Array<{ id: string; name: string }> | null) || []
    : []
  const inFolders = folderIds.length
    ? (rethrow(await db.from('notes').select(columns).eq('school_id', accountId).is('deleted_at', null).in('folder_id', folderIds).order('title', { ascending: true })) as any[] | null) || []
    : []
  const view = (note: any): StudentFile => ({ id: note.id, title: note.title, file_name: note.file_name, file_type: note.file_type, kind: fileKindOf(note.file_type), size_bytes: note.file_size_bytes, created_at: note.created_at })
  const items: StudentResourceItem[] = []
  for (const row of attachments) {
    const file = row.note_id ? files.find((note) => note.id === row.note_id) : undefined
    const folder = row.folder_id ? folders.find((item) => item.id === row.folder_id) : undefined
    if (file) items.push({ kind: 'file', file: view(file) })
    else if (folder) items.push({ kind: 'folder', folder: { id: folder.id, name: folder.name, files: inFolders.filter((note) => note.folder_id === folder.id).map(view) } })
  }
  return items
}
