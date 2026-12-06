export type EmailPayload = {
  from: string
  to: string[]
  subject: string
  html: string
  text: string
  replyTo?: string
  /** Extra message headers, for example List-Unsubscribe (18 NTF-04). */
  headers?: Record<string, string>
  /** Files sent with the message, for example a calendar invite. `content` is plain text; senders encode it. */
  attachments?: Array<{ filename: string; content: string; contentType: string }>
}

export type EmailTransport = {
  send(payload: EmailPayload, options?: { idempotencyKey?: string }): Promise<{
    data: { id: string } | null
    error: { message: string } | null
  }>
}
