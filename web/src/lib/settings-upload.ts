import { getApiUrl } from '@/config/api'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const IMAGE_ERROR = 'Choose a JPG, PNG or WebP image up to 10MB.'

export function imageProblem(file: { type: string; size: number }) {
  return IMAGE_TYPES.includes(file.type) && file.size <= IMAGE_MAX_BYTES ? null : IMAGE_ERROR
}

/** Uploads a public image (profile photo or logo) and returns its public URL. The API saves it on the profile or the account. */
export async function uploadPublicImage(entityType: 'profile_photo' | 'logo', contextId: string, file: File) {
  const problem = imageProblem(file)
  if (problem) throw new Error(problem)
  const headers = { 'Content-Type': 'application/json' }
  const metadata = { file_name: file.name, content_type: file.type, file_size_bytes: file.size, entity_type: entityType, context_id: contextId }
  const presign = await authenticatedApiFetch(`${getApiUrl()}/storage/presign/public`, { method: 'POST', headers, body: JSON.stringify(metadata) })
  const prepared = await presign.json().catch(() => null)
  if (!presign.ok || !prepared?.data) throw new Error("We couldn't upload that image. Try again.")
  const sent = await fetch(prepared.data.presigned_url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
  if (!sent.ok) throw new Error("We couldn't upload that image. Try again.")
  const confirm = await authenticatedApiFetch(`${getApiUrl()}/storage/public/confirm`, { method: 'POST', headers, body: JSON.stringify({ ...metadata, file_key: prepared.data.file_key }) })
  const result = await confirm.json().catch(() => null)
  if (!confirm.ok || !result?.public_url) throw new Error("We couldn't save that image. Try again.")
  return String(result.public_url)
}
