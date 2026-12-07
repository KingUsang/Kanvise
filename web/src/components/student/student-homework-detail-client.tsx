'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { Camera, ChevronLeft, Download, FileText, Trash2, Upload } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import { uploadFileWithProgress } from '@/lib/upload-with-progress'
import { HomeworkFileList } from '@/components/dashboard/homework/homework-file-list'
import { toast } from '@/lib/toast'
import {
  dueDateLabel, getStudentHomework, handInHomework, presignHomeworkDownload, presignHomeworkSubmission,
  studentHomeworkKeys, type StudentSubmissionFile,
} from '@/lib/homework-api'

function DetailSkeleton() {
  return (
    <SkeletonGroup label="Loading homework" className="space-y-4">
      <Skeleton className="h-8 w-64 max-w-full" />
      <Skeleton className="h-5 w-44 max-w-full" />
      <Skeleton className="h-36 w-full rounded-dashboard-panel" />
      <Skeleton className="h-44 w-full rounded-dashboard-panel" />
    </SkeletonGroup>
  )
}

function countdownLine(deadlineAt: string): string {
  const deadline = new Date(deadlineAt)
  const diffMs = deadline.getTime() - Date.now()
  if (diffMs < 0) return 'Past due'
  const diffDays = Math.ceil(diffMs / 86_400_000)
  if (diffDays <= 1) return dueDateLabel(deadlineAt).text
  return `Due in ${diffDays} days`
}

function formatMoment(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

/** HW-04: Student views homework, uploads photo/files or types an answer, confirms, and views marks/feedback. */
export function StudentHomeworkDetailClient({ homeworkId }: { homeworkId: string }) {
  const accountId = useActiveAccountId()
  const online = useOnline()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: studentHomeworkKeys.detail(accountId, homeworkId),
    queryFn: () => getStudentHomework(homeworkId),
  })

  const [editing, setEditing] = useState(false)
  const [answerText, setAnswerText] = useState<string | null>(null)
  const [files, setFiles] = useState<StudentSubmissionFile[] | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [openingFileKey, setOpeningFileKey] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const submitMutation = useMutation({
    mutationFn: (payload: { answer_text?: string | null; files?: StudentSubmissionFile[] }) =>
      handInHomework(homeworkId, payload),
    onSuccess: () => {
      setConfirmOpen(false)
      setEditing(false)
      setAnswerText(null)
      setFiles(null)
      toast.success('Homework handed in.')
      void queryClient.invalidateQueries({ queryKey: studentHomeworkKeys.all })
    },
    onError: (err) => {
      setConfirmOpen(false)
      setFormError(err instanceof Error ? err.message : "We couldn't hand in your work. Try again.")
    },
  })

  const back = (
    <Link
      href="/dashboard/student/homework"
      className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />Homework
    </Link>
  )
  const frame = (children: React.ReactNode) => (
    <div className="w-full max-w-6xl space-y-5 px-dashboard-gutter py-4 sm:py-6">
      {back}
      {children}
    </div>
  )

  if (query.isPending) return frame(<DetailSkeleton />)
  if (query.isError && query.error instanceof Error && query.error.message === 'NOT_FOUND') {
    return frame(<EmptyState entity="homework" title="We couldn't find that homework." body="It may have been removed, or it isn't one of yours." />)
  }
  if (query.isError && !query.data) {
    return frame(
      <ErrorState
        message={online ? "We couldn't load this homework." : "You're offline. Connect to see this homework."}
        onRetry={() => void query.refetch()}
      />,
    )
  }

  const hw = query.data!
  const sub = hw.submission
  const currentText = answerText ?? sub?.answer_text ?? ''
  const currentFiles = files ?? sub?.files ?? []
  const isMarked = hw.submission_status === 'marked'
  const isHandedIn = hw.submission_status === 'handed_in' && !editing
  const isClosed = hw.status === 'closed'
  const canEdit = !isMarked && !isClosed && (hw.submission_status !== 'handed_in' || editing)

  async function handleFileSelect(selected: FileList | null, input?: HTMLInputElement | null) {
    if (!selected?.length) return
    const picked = Array.from(selected)
    if (input) input.value = ''
    setUploadError(null)
    setFormError(null)
    setUploading(true)
    const nextList = [...currentFiles]
    try {
      for (const file of picked) {
        if (nextList.length >= 10) {
          setUploadError('You can attach up to 10 files.')
          break
        }
        try {
          setUploadProgress(0)
          const presign = await presignHomeworkSubmission(hw.id, file)
          await uploadFileWithProgress(presign.presigned_url, file, (pct) => setUploadProgress(pct))
          nextList.push({
            file_key: presign.file_key,
            file_name: file.name,
            content_type: file.type || 'application/octet-stream',
            size_bytes: file.size,
          })
          setFiles([...nextList])
        } catch {
          setUploadError(`Couldn't upload "${file.name}". Check your connection and try again.`)
          break
        } finally {
          setUploadProgress(null)
        }
      }
    } finally {
      setUploading(false)
    }
  }

  async function openSubmittedFile(fileKey: string) {
    setOpeningFileKey(fileKey)
    try {
      const url = await presignHomeworkDownload(fileKey)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      toast.info("We couldn't open that file. Try again.")
    } finally {
      setOpeningFileKey(null)
    }
  }

  async function openTutorAttachment() {
    if (!hw.attachment_file_key) return
    try {
      const url = await presignHomeworkDownload(hw.attachment_file_key)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      toast.info("We couldn't open that file. Try again.")
    }
  }

  function requestHandIn() {
    setFormError(null)
    const needsText = hw.hand_in_mode === 'text'
    const needsFiles = hw.hand_in_mode === 'files'
    const hasText = currentText.trim().length > 0
    const hasFiles = currentFiles.length > 0
    if (needsText && !hasText) {
      setFormError('Write your answer before handing in.')
      return
    }
    if (needsFiles && !hasFiles) {
      setFormError('Attach at least one file or photo before handing in.')
      return
    }
    if (!hasText && !hasFiles) {
      setFormError('Add a photo, file, or typed answer before handing in.')
      return
    }
    setConfirmOpen(true)
  }

  return frame(
    <>
      {!online ? (
        <p role="status" className="text-dashboard-secondary text-dashboard-warning">
          You&apos;re offline. Connect to hand in or update your work.
        </p>
      ) : null}
      {query.isError && query.data && online ? <StaleDataNotice onRetry={() => void query.refetch()} /> : null}

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">
            {hw.title}
          </h1>
          {hw.submission_status === 'redo_asked' ? <Badge tone="warning">Redo asked</Badge> : null}
          {isClosed ? <Badge tone="neutral">Closed</Badge> : null}
        </div>
        <p className="text-dashboard-small text-dashboard-muted">
          {countdownLine(hw.deadline_at)} · Due {formatMoment(hw.deadline_at)}
        </p>
      </header>

      {hw.status === 'past_due' && !isMarked && !isClosed ? (
        <Alert tone="warning">This is past the due date. You can still hand it in.</Alert>
      ) : null}

      <Card aria-label="Instructions" className="space-y-3">
        <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Instructions</h2>
        <p className="whitespace-pre-wrap text-dashboard-small text-dashboard-foreground">
          {hw.description?.trim() || 'No extra instructions added.'}
        </p>
        {hw.attachment_file_key && hw.attachment_file_name ? (
          <div className="flex items-center justify-between gap-3 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface-subtle px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-dashboard-small font-medium text-dashboard-foreground">
              <FileText aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
              <span className="truncate">{hw.attachment_file_name}</span>
            </span>
            <Button variant="secondary" onClick={() => void openTutorAttachment()}>
              <Download aria-hidden="true" className="mr-1.5 size-4" />Open
            </Button>
          </div>
        ) : null}
        <HomeworkFileList files={hw.files ?? []} />
      </Card>

      {isMarked && sub ? (
        <Card aria-label="Mark and feedback" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Mark &amp; feedback</h2>
            {hw.marking_mode === 'mark' && sub.score != null ? (
              <Badge tone="success">{sub.score} / {hw.max_mark}</Badge>
            ) : (
              <Badge tone="success">Marked</Badge>
            )}
          </div>
          {sub.feedback ? (
            <p className="whitespace-pre-wrap text-dashboard-small text-dashboard-foreground">{sub.feedback}</p>
          ) : (
            <p className="text-dashboard-small text-dashboard-muted">No written feedback added.</p>
          )}
        </Card>
      ) : null}

      {hw.submission_status === 'redo_asked' && sub?.feedback ? (
        <Card aria-label="Tutor feedback" className="space-y-2 border-dashboard-warning/40">
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Feedback for your redo</h2>
          <p className="whitespace-pre-wrap text-dashboard-small text-dashboard-foreground">{sub.feedback}</p>
        </Card>
      ) : null}

      {(isHandedIn || isMarked) && sub ? (
        <Card aria-label="Your submission" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Your work</h2>
              <p className="text-dashboard-small text-dashboard-muted">
                Handed in · {formatMoment(sub.submitted_at)}{sub.is_late ? ' · Late' : ''}
              </p>
            </div>
            {isHandedIn && !isClosed ? (
              <Button variant="secondary" onClick={() => setEditing(true)}>Change my work</Button>
            ) : null}
          </div>
          {sub.answer_text ? (
            <p className="whitespace-pre-wrap rounded-dashboard-control bg-dashboard-surface-subtle p-3 text-dashboard-small text-dashboard-foreground">
              {sub.answer_text}
            </p>
          ) : null}
          {sub.files?.length ? (
            <ul className="space-y-2">
              {sub.files.map((f) => (
                <li key={f.file_key} className="flex items-center justify-between gap-2 rounded-dashboard-control border border-dashboard-outline px-3 py-2 text-dashboard-small">
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
                    <span className="truncate">{f.file_name}</span>
                  </span>
                  <Button variant="secondary" disabled={openingFileKey === f.file_key} onClick={() => void openSubmittedFile(f.file_key)}>
                    <Download aria-hidden="true" className="mr-1.5 size-4" />Open
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      {canEdit ? (
        <Card aria-label="Your answer" className="space-y-4">
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Your answer</h2>
          {formError ? <Alert role="alert">{formError}</Alert> : null}
          {uploadError ? <Alert role="alert">{uploadError}</Alert> : null}

          {hw.hand_in_mode !== 'files' ? (
            <div>
              <label htmlFor="hw-answer-text" className="mb-1.5 block text-dashboard-small font-medium text-dashboard-foreground">
                Written answer
              </label>
              <textarea
                id="hw-answer-text"
                rows={5}
                value={currentText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder="Write your answer here…"
                className="w-full rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface p-3 text-dashboard-small text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"
              />
            </div>
          ) : null}

          {hw.hand_in_mode !== 'text' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => void handleFileSelect(e.target.files, e.currentTarget)}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(e) => void handleFileSelect(e.target.files, e.currentTarget)}
                />
                <Button variant="secondary" onClick={() => photoInputRef.current?.click()} disabled={uploading}>
                  <Camera aria-hidden="true" className="mr-1.5 size-4" />Take a photo
                </Button>
                <Button variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  <Upload aria-hidden="true" className="mr-1.5 size-4" />Choose files
                </Button>
              </div>
              {uploading ? (
                <p className="text-dashboard-small text-dashboard-muted">
                  {uploadProgress !== null ? `Uploading… ${uploadProgress}%` : 'Uploading…'}
                </p>
              ) : null}
              {currentFiles.length > 0 ? (
                <ul className="space-y-2">
                  {currentFiles.map((f, idx) => (
                    <li key={`${f.file_key}-${idx}`} className="flex items-center justify-between gap-2 rounded-dashboard-control border border-dashboard-outline px-3 py-2 text-dashboard-small">
                      <span className="flex min-w-0 items-center gap-2">
                        <FileText aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
                        <span className="truncate">{f.file_name}</span>
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${f.file_name}`}
                        onClick={() => setFiles(currentFiles.filter((_, i) => i !== idx))}
                        className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:text-dashboard-danger"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            {editing ? (
              <Button variant="outline" onClick={() => { setEditing(false); setAnswerText(null); setFiles(null) }}>
                Cancel
              </Button>
            ) : null}
            <OnlineOnlyButton
              variant="primary"
              offlineReason="You're offline. Connect to hand in your work."
              pending={submitMutation.isPending}
              disabled={uploading}
              onClick={requestHandIn}
            >
              Hand in
            </OnlineOnlyButton>
          </div>
        </Card>
      ) : null}

      <ModalDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        busy={submitMutation.isPending}
        size="sm"
        title="Hand in your work?"
        subtitle={hw.title}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={submitMutation.isPending}>Cancel</Button>
            <Button
              variant="primary"
              pending={submitMutation.isPending}
              onClick={() => submitMutation.mutate({ answer_text: currentText.trim() || null, files: currentFiles })}
            >
              Hand in
            </Button>
          </>
        }
      >
        <p className="text-dashboard-small text-dashboard-muted">
          You can still change it until your tutor marks it.
        </p>
      </ModalDialog>
    </>,
  )
}
