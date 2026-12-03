import { fetchDownloadUrl } from '@/lib/resources-api'
import { toast } from '@/lib/toast'

/**
 * Opens a signed link to a file. The window opens first so the browser does
 * not block it as a pop-up; a download replaces the page with the file.
 */
export async function openResource(id: string, asDownload = false) {
  const popup = asDownload ? null : window.open('about:blank', '_blank')
  try {
    const url = await fetchDownloadUrl(id, asDownload)
    if (popup) { popup.opener = null; popup.location.href = url } else window.location.assign(url)
  } catch (error) {
    popup?.close()
    toast.info(error instanceof Error ? error.message : "We couldn't open the file. Try again.")
  }
}
