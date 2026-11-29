import { getApiUrl } from '@/config/api'
import { apiRequest, ApiRequestError } from '@/lib/api-request'
import { uploadFileWithProgress } from '@/lib/upload-with-progress'

/*
 * Resources and the library (15). Files and folders live in the library; a
 * course's Resources tab lists what is attached to it. The upload limits are
 * the one table in 15 "Upload limits"; the API checks them again.
 */

export type FileKind = 'pdf' | 'document' | 'image' | 'video'

export type CourseChip = { id: string; name: string; colour: string | null }

export type LibraryFile = {
  id: string
  title: string
  file_name: string
  file_type: string
  kind: FileKind
  size_bytes: number
  created_at: string
  folder: { id: string; name: string } | null
  courses: CourseChip[]
  team_shared: boolean
  owner_name: string
  is_mine: boolean
  can_change: boolean
}

export type LibraryFolder = {
  id: string
  name: string
  team_shared: boolean
  file_count: number
  owner_name: string
  can_change: boolean
}

export type LibraryUsage = {
  used_bytes: number
  limit_bytes: number
  nearly_full: boolean
  full: boolean
  uploads_today: number
  uploads_per_day: number
}

export type Library = {
  folder: { id: string; name: string; team_shared: boolean; can_change: boolean } | null
  folders: LibraryFolder[]
  files: LibraryFile[]
  usage: LibraryUsage
  canShareWithTeam: boolean
  hasMore: boolean
  page: number
}

export type LibraryType = '' | 'pdfs' | 'documents' | 'images'
export type LibraryVisibility = '' | 'team' | 'not_shared'
export type LibrarySort = 'uploaded' | 'name' | 'size'

export type LibraryFilters = {
  q: string
  folder: string
  all: boolean
  type: LibraryType
  visibility: LibraryVisibility
  course: string
  from: string
  to: string
  sort: LibrarySort
  dir: 'asc' | 'desc'
  page: number
}

export const emptyLibraryFilters: LibraryFilters = {
  q: '', folder: '', all: false, type: '', visibility: '', course: '', from: '', to: '', sort: 'uploaded', dir: 'desc', page: 1,
}

export type DeletedFile = { id: string; title: string; file_name: string; kind: FileKind; size_bytes: number; deleted_at: string; days_left: number }

export type CourseResourceFile = {
  id: string
  title: string
  file_name: string
  file_type: string
  kind: FileKind
  size_bytes: number
  created_at: string
  owner_name?: string
}

export type CourseResourceItem =
  | { kind: 'file'; attachment_id?: string; file: CourseResourceFile }
  | { kind: 'folder'; attachment_id?: string; folder: { id: string; name: string; files: CourseResourceFile[] } }

export type CourseResources = { course: { id: string; name: string }; items: CourseResourceItem[]; can_edit: boolean }

export const libraryQueryKeys = {
  all: (accountId: string | null | undefined) => ['resources', accountId ?? null] as const,
  library: (accountId: string | null | undefined, filters: LibraryFilters) => ['resources', accountId ?? null, 'library', filters] as const,
  deleted: (accountId: string | null | undefined) => ['resources', accountId ?? null, 'deleted'] as const,
  course: (accountId: string | null | undefined, courseId: string) => ['resources', accountId ?? null, 'course', courseId] as const,
  picker: (accountId: string | null | undefined) => ['resources', accountId ?? null, 'picker'] as const,
}

const base = () => `${getApiUrl()}/resources`
const enc = encodeURIComponent
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})

function send<T>(path: string, fallback: string, init?: RequestInit) {
  return apiRequest<T>(`${base()}${path}`, fallback, init)
}

export function libraryQueryString(filters: LibraryFilters) {
  const params = new URLSearchParams()
  if (filters.q) params.set('q', filters.q)
  if (filters.folder) params.set('folder_id', filters.folder)
  else if (filters.all) params.set('all', '1')
  if (filters.type) params.set('type', filters.type)
  if (filters.visibility) params.set('visibility', filters.visibility)
  if (filters.course) params.set('course_id', filters.course)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  params.set('sort', filters.sort)
  params.set('dir', filters.dir)
  params.set('page', String(filters.page))
  return params.toString()
}

type LibraryResponse = {
  data: {
    folder: Library['folder']
    folders: LibraryFolder[]
    files: LibraryFile[]
    usage: LibraryUsage
    can_share_with_team: boolean
  }
  pagination: { page: number; has_more: boolean }
}

export async function fetchLibrary(filters: LibraryFilters): Promise<Library> {
  const body = await send<LibraryResponse>(`/library?${libraryQueryString(filters)}`, "We couldn't load your files.")
  return {
    folder: body.data.folder,
    folders: body.data.folders,
    files: body.data.files,
    usage: body.data.usage,
    canShareWithTeam: body.data.can_share_with_team,
    hasMore: body.pagination.has_more,
    page: body.pagination.page,
  }
}

export async function createFolder(input: { name: string; team_shared?: boolean }) {
  return (await send<{ data: LibraryFolder }>('/folders', "We couldn't create the folder. Try again.", json('POST', input))).data
}

export async function changeFolder(id: string, input: { name?: string; team_shared?: boolean }) {
  return (await send<{ data: { id: string; name: string } }>(`/folders/${enc(id)}`, "We couldn't change the folder. Try again.", json('PATCH', input))).data
}

export async function deleteFolder(id: string, confirm: boolean) {
  await send(`/folders/${enc(id)}${confirm ? '?confirm=1' : ''}`, "We couldn't delete the folder. Try again.", json('DELETE'))
}

export async function changeFile(id: string, input: { title?: string; folder_id?: string | null; team_shared?: boolean }) {
  return (await send<{ data: { id: string } }>(`/files/${enc(id)}`, "We couldn't change the file. Try again.", json('PATCH', input))).data
}

export async function deleteFile(id: string, confirm: boolean) {
  await send(`/files/${enc(id)}${confirm ? '?confirm=1' : ''}`, "We couldn't delete the file. Try again.", json('DELETE'))
}

export async function restoreFile(id: string) {
  await send(`/files/${enc(id)}/restore`, "We couldn't restore the file. Try again.", json('POST'))
}

export async function fetchDeletedFiles() {
  return (await send<{ data: DeletedFile[] }>('/deleted', "We couldn't load the deleted files.")).data
}

export async function setFileCourses(id: string, courseIds: string[]) {
  return (await send<{ data: { courses: CourseChip[] } }>(`/files/${enc(id)}/courses`, "We couldn't share the file. Try again.", json('PUT', { course_ids: courseIds }))).data.courses
}

export async function fetchDownloadUrl(id: string, asDownload = false) {
  return (await send<{ data: { download_url: string } }>(`/files/${enc(id)}/download${asDownload ? '?download=1' : ''}`, "We couldn't open the file. Try again.")).data.download_url
}

export async function fetchCourseResources(courseId: string) {
  return (await send<{ data: CourseResources }>(`/courses/${enc(courseId)}`, "We couldn't load the resources.")).data
}

export async function attachToCourse(courseId: string, input: { note_ids?: string[]; folder_ids?: string[] }) {
  return (await send<{ data: { items: CourseResourceItem[] } }>(`/courses/${enc(courseId)}/attachments`, "We couldn't attach that. Try again.", json('POST', input))).data.items
}

export async function removeFromCourse(courseId: string, attachmentId: string) {
  await send(`/courses/${enc(courseId)}/attachments/${enc(attachmentId)}`, "We couldn't remove that. Try again.", json('DELETE'))
}

// ---------------------------------------------------------------------------
// Upload limits (15 "Upload limits")
// ---------------------------------------------------------------------------

export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const ACCEPT_ATTRIBUTE = '.png,.jpg,.jpeg,.pdf,.doc,.docx,.ppt,.pptx,image/png,image/jpeg,application/pdf'

const EXTENSION_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v'])

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/** The content type the upload uses: the browser's when it is on the list, otherwise from the name. */
export function contentTypeOf(file: Pick<File, 'name' | 'type'>) {
  return EXTENSION_TYPES[extensionOf(file.name)] ?? file.type
}

/** The reason a file cannot go in, in the words of 15 "Upload limits", or null. */
export function fileProblem(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  const extension = extensionOf(file.name)
  if (file.type.startsWith('video/') || VIDEO_EXTENSIONS.has(extension)) return "Kanvise can't store videos yet. Put a link in the instructions instead."
  if (!EXTENSION_TYPES[extension]) return `Kanvise can't use ${extension ? `.${extension}` : 'that kind of'} files. Upload a PDF, Word, PowerPoint or image file.`
  if (file.size > MAX_FILE_BYTES) return 'That file is too big. The limit is 20 MB.'
  if (file.size <= 0) return "That file is empty. Choose another one."
  return null
}

export function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

export type UploadInput = {
  file: File
  title: string
  folderId: string | null
  teamShared: boolean
  courseIds: string[]
}

export const UPLOAD_FAILED = "Couldn't upload. Try again."

/** A file that was saved in the library but could not be shared with the course picked for it. */
export type UnsharedFile = { id: string; title: string; courseId: string; courseName: string }

export type UploadResult = { id: string; attachFailed: boolean }

/** Asks for a link, sends the file to storage with progress, then saves it in the library. */
export async function uploadToLibrary(input: UploadInput, onProgress: (progress: number | null) => void) {
  const type = contentTypeOf(input.file)
  const presign = await send<{ data: { presigned_url: string; file_key: string } }>(
    '/uploads/presign',
    UPLOAD_FAILED,
    json('POST', { file_name: input.file.name, content_type: type, file_size_bytes: input.file.size }),
  )
  const body = presign.data
  try {
    await uploadFileWithProgress(body.presigned_url, new File([input.file], input.file.name, { type }), onProgress)
  } catch {
    throw new ApiRequestError(0, UPLOAD_FAILED)
  }
  const saved = await send<{ data: { id: string }; attach_failed?: boolean }>('/files', UPLOAD_FAILED, json('POST', {
    file_key: body.file_key,
    file_name: input.file.name,
    content_type: type,
    file_size_bytes: input.file.size,
    title: input.title.trim() || undefined,
    folder_id: input.folderId,
    team_shared: input.teamShared || undefined,
    course_ids: input.courseIds.length ? input.courseIds : undefined,
  }))
  // The file is saved either way. attach_failed means only the sharing step did not work.
  return { id: saved.data.id, attachFailed: saved.attach_failed === true } satisfies UploadResult
}
