import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { eventUuid, trackForProfile } from '../lib/analytics'
import {
  type KaviAccountSettings,
  type KaviAudience,
  type KaviDraftStatus,
  type KaviFeature,
  type KaviFeedbackRating,
  type KaviFeedbackReasonChip,
  type KaviRelatedEntityType,
  type KaviRequestStatus,
  type KaviSettingsPatch,
  type KaviTranscriptSkipReason,
  type KaviTranscriptStatus,
  kaviAccountSettingsSchema,
} from './contracts'

export type KaviRouteKind = 'stream' | 'job' | 'refresh'

export interface KaviRequestRecord {
  id: string
  school_id: string
  requested_by: string | null
  feature: KaviFeature | 'transcribe_recording'
  route_kind: KaviRouteKind
  read_lesson_notes: boolean
  template_id: string
  template_version: number
  provider: string
  model: string
  related_type: KaviRelatedEntityType
  related_id: string
  status: KaviRequestStatus
  retried: boolean
  failure_code: string | null
  input_tokens: number
  output_tokens: number
  audio_seconds: number
  estimated_cost_usd: string
  currency: 'USD'
  price_table_date: string
  durable_job_id: string | null
  started_at: string
  finished_at: string | null
}

export interface KaviDraftRecord {
  id: string
  school_id: string
  request_id: string
  feature: KaviFeature
  related_type: KaviRelatedEntityType
  related_id: string
  recording_version: number | null
  transcript_id: string | null
  output: unknown
  status: KaviDraftStatus
  used_by: string | null
  used_at: string | null
  expires_at: string
  created_at: string
}

export interface KaviFeedbackRecord {
  id: string
  school_id: string
  draft_id: string | null
  rule_card_key: string | null
  feature: KaviFeature
  template_id: string
  template_version: number
  person_id: string
  rating: KaviFeedbackRating
  reason_chip: KaviFeedbackReasonChip | null
  comment: string | null
  created_at: string
}

export interface LessonTranscriptRecord {
  id: string
  school_id: string
  lesson_id: string
  recording_id: string
  recording_version: number
  storage_key: string | null
  provider: string | null
  model: string | null
  language: string
  audio_seconds: number | null
  speaker_count: number | null
  status: KaviTranscriptStatus
  skipped_reason: KaviTranscriptSkipReason | null
  delete_after: string | null
  ready_at: string | null
  deleted_at: string | null
  created_at: string
}

export interface KaviUsageDailyRecord {
  school_id: string
  usage_date: string
  feature: KaviFeature | 'transcribe_recording'
  requests_count: number
  succeeded_count: number
  failed_count: number
  input_tokens: number
  output_tokens: number
  audio_seconds: number
  estimated_cost_usd: string
  updated_at: string
}

export interface CreateKaviRequestInput {
  id?: string
  school_id: string
  requested_by: string | null
  feature: KaviFeature | 'transcribe_recording'
  route_kind: KaviRouteKind
  read_lesson_notes: boolean
  template_id: string
  template_version: number
  provider: string
  model: string
  related_type: KaviRelatedEntityType
  related_id: string
  status: KaviRequestStatus
  price_table_date: string
  durable_job_id?: string | null
  started_at?: string
}

export interface CompleteKaviRequestInput {
  school_id: string
  id: string
  status: Exclude<KaviRequestStatus, 'running'>
  provider?: string
  model?: string
  retried?: boolean
  failure_code?: string | null
  input_tokens?: number
  output_tokens?: number
  audio_seconds?: number
  estimated_cost_usd?: string
  finished_at?: string
}

export interface CreateKaviDraftInput {
  id?: string
  school_id: string
  request_id: string
  feature: KaviFeature
  related_type: KaviRelatedEntityType
  related_id: string
  recording_version?: number | null
  transcript_id?: string | null
  output: unknown
  status?: KaviDraftStatus
  expires_at?: string
  created_at?: string
}

export interface CreateKaviFeedbackInput {
  school_id: string
  draft_id?: string | null
  rule_card_key?: string | null
  feature: KaviFeature
  template_id: string
  template_version: number
  person_id: string
  rating: KaviFeedbackRating
  reason_chip?: KaviFeedbackReasonChip | null
  comment?: string | null
}

export interface UpsertLessonTranscriptInput {
  school_id: string
  lesson_id: string
  recording_id: string
  recording_version: number
  storage_key?: string | null
  provider?: string | null
  model?: string | null
  language?: string
  audio_seconds?: number | null
  speaker_count?: number | null
  status: KaviTranscriptStatus
  skipped_reason?: KaviTranscriptSkipReason | null
  delete_after?: string | null
  ready_at?: string | null
}

export interface KaviStore {
  getAccountSettings(schoolId: string): Promise<KaviAccountSettings>
  updateAccountSettings(schoolId: string, patch: KaviSettingsPatch): Promise<KaviAccountSettings>

  createRequest(input: CreateKaviRequestInput): Promise<KaviRequestRecord>
  completeRequest(input: CompleteKaviRequestInput): Promise<KaviRequestRecord | null>
  getRequest(schoolId: string, requestId: string): Promise<KaviRequestRecord | null>
  listRequests(schoolId: string): Promise<KaviRequestRecord[]>

  createDraft(input: CreateKaviDraftInput): Promise<KaviDraftRecord>
  getDraft(schoolId: string, draftId: string): Promise<KaviDraftRecord | null>
  getLatestDraft(params: {
    schoolId: string
    feature: KaviFeature
    relatedType: KaviRelatedEntityType
    relatedId: string
  }): Promise<KaviDraftRecord | null>
  updateDraftStatus(params: {
    schoolId: string
    draftId: string
    status: KaviDraftStatus
    usedBy?: string | null
  }): Promise<KaviDraftRecord | null>
  expireOlderRecordingDrafts(params: {
    schoolId: string
    lessonId: string
    beforeRecordingVersion: number
  }): Promise<number>
  getLatestRecordingDraft(params: {
    schoolId: string
    lessonId: string
    recordingVersion?: number
  }): Promise<KaviDraftRecord | null>
  purgeUnusedRecordingDrafts(params: {
    schoolId: string
    lessonId: string
    preserveUsedDrafts: boolean
  }): Promise<number>

  createFeedback(input: CreateKaviFeedbackInput): Promise<KaviFeedbackRecord>
  listFeedback(schoolId: string): Promise<KaviFeedbackRecord[]>

  upsertLessonTranscript(input: UpsertLessonTranscriptInput): Promise<LessonTranscriptRecord>
  getLatestLessonTranscript(schoolId: string, lessonId: string): Promise<LessonTranscriptRecord | null>
  getLessonTranscriptById(schoolId: string, transcriptId: string): Promise<LessonTranscriptRecord | null>
  listLessonTranscripts(schoolId: string, lessonId: string): Promise<LessonTranscriptRecord[]>
  markLessonTranscriptDeleted(
    schoolId: string,
    transcriptId: string,
    deletedAt?: string,
  ): Promise<LessonTranscriptRecord | null>

  rollupDailyUsage(schoolId: string, usageDate: string): Promise<KaviUsageDailyRecord[]>
}

function assertLessonNotesConstraint(input: {
  feature: KaviFeature | 'transcribe_recording'
  route_kind: KaviRouteKind
  read_lesson_notes: boolean
}) {
  if (
    input.read_lesson_notes &&
    !(input.feature === 'summary_from_notes' && input.route_kind === 'stream')
  ) {
    throw new Error(
      `Privacy invariant violation: read_lesson_notes=true is forbidden for feature=${input.feature} route_kind=${input.route_kind}`,
    )
  }
}

function thirtyDaysFrom(isoNow: string): string {
  return new Date(new Date(isoNow).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
}

export function aggregateDailyUsageRows(
  schoolId: string,
  usageDate: string,
  requests: readonly KaviRequestRecord[],
): KaviUsageDailyRecord[] {
  const byFeature = new Map<
    KaviFeature | 'transcribe_recording',
    {
      requests: number
      succeeded: number
      failed: number
      inputTokens: number
      outputTokens: number
      audioSeconds: number
      costMicros: number
    }
  >()

  for (const req of requests) {
    if (req.school_id !== schoolId) continue
    if (!req.started_at.startsWith(usageDate)) continue

    const bucket = byFeature.get(req.feature) ?? {
      requests: 0,
      succeeded: 0,
      failed: 0,
      inputTokens: 0,
      outputTokens: 0,
      audioSeconds: 0,
      costMicros: 0,
    }
    bucket.requests += 1
    if (req.status === 'succeeded') bucket.succeeded += 1
    if (req.status === 'failed') bucket.failed += 1
    bucket.inputTokens += req.input_tokens
    bucket.outputTokens += req.output_tokens
    bucket.audioSeconds += Number(req.audio_seconds ?? 0)
    bucket.costMicros += Math.round(Number(req.estimated_cost_usd ?? 0) * 1_000_000)
    byFeature.set(req.feature, bucket)
  }

  const nowIso = new Date().toISOString()
  return Array.from(byFeature.entries()).map(([feature, b]) => ({
    school_id: schoolId,
    usage_date: usageDate,
    feature,
    requests_count: b.requests,
    succeeded_count: b.succeeded,
    failed_count: b.failed,
    input_tokens: b.inputTokens,
    output_tokens: b.outputTokens,
    audio_seconds: Number(b.audioSeconds.toFixed(2)),
    estimated_cost_usd: (b.costMicros / 1_000_000).toFixed(6),
    updated_at: nowIso,
  }))
}

/**
 * Deterministic, tenant-isolated in-memory store enforcing the exact composite-FK
 * and privacy constraints specified in `docs/design/kavi/contract.md` §5.
 */
export class InMemoryKaviStore implements KaviStore {
  private readonly settings = new Map<string, KaviAccountSettings>()
  private readonly requests = new Map<string, KaviRequestRecord>()
  private readonly drafts = new Map<string, KaviDraftRecord>()
  private readonly feedback: KaviFeedbackRecord[] = []
  private readonly transcripts = new Map<string, LessonTranscriptRecord>()
  private readonly usage = new Map<string, KaviUsageDailyRecord>()

  async getAccountSettings(schoolId: string): Promise<KaviAccountSettings> {
    return this.settings.get(schoolId) ?? kaviAccountSettingsSchema.parse({})
  }

  async updateAccountSettings(
    schoolId: string,
    patch: KaviSettingsPatch,
  ): Promise<KaviAccountSettings> {
    const current = await this.getAccountSettings(schoolId)
    const next = kaviAccountSettingsSchema.parse({ ...current, ...patch })
    this.settings.set(schoolId, next)
    return next
  }

  seedAudience(schoolId: string, audience: KaviAudience): void {
    const current = this.settings.get(schoolId) ?? kaviAccountSettingsSchema.parse({})
    this.settings.set(schoolId, { ...current, audience })
  }

  async createRequest(input: CreateKaviRequestInput): Promise<KaviRequestRecord> {
    assertLessonNotesConstraint(input)
    const now = input.started_at ?? new Date().toISOString()
    const record: KaviRequestRecord = {
      id: input.id ?? randomUUID(),
      school_id: input.school_id,
      requested_by: input.requested_by,
      feature: input.feature,
      route_kind: input.route_kind,
      read_lesson_notes: input.read_lesson_notes,
      template_id: input.template_id,
      template_version: input.template_version,
      provider: input.provider,
      model: input.model,
      related_type: input.related_type,
      related_id: input.related_id,
      status: input.status,
      retried: false,
      failure_code: null,
      input_tokens: 0,
      output_tokens: 0,
      audio_seconds: 0,
      estimated_cost_usd: '0.000000',
      currency: 'USD',
      price_table_date: input.price_table_date,
      durable_job_id: input.durable_job_id ?? null,
      started_at: now,
      finished_at: input.status === 'running' ? null : now,
    }
    this.requests.set(`${record.school_id}:${record.id}`, record)
    return { ...record }
  }

  async completeRequest(input: CompleteKaviRequestInput): Promise<KaviRequestRecord | null> {
    const key = `${input.school_id}:${input.id}`
    const existing = this.requests.get(key)
    if (!existing) return null
    const updated: KaviRequestRecord = {
      ...existing,
      status: input.status,
      provider: input.provider ?? existing.provider,
      model: input.model ?? existing.model,
      retried: input.retried ?? existing.retried,
      failure_code: input.failure_code ?? existing.failure_code,
      input_tokens: input.input_tokens ?? existing.input_tokens,
      output_tokens: input.output_tokens ?? existing.output_tokens,
      audio_seconds: input.audio_seconds ?? existing.audio_seconds,
      estimated_cost_usd: input.estimated_cost_usd ?? existing.estimated_cost_usd,
      finished_at: input.finished_at ?? new Date().toISOString(),
    }
    this.requests.set(key, updated)
    return { ...updated }
  }

  async getRequest(schoolId: string, requestId: string): Promise<KaviRequestRecord | null> {
    const row = this.requests.get(`${schoolId}:${requestId}`)
    return row ? { ...row } : null
  }

  async listRequests(schoolId: string): Promise<KaviRequestRecord[]> {
    return Array.from(this.requests.values())
      .filter((r) => r.school_id === schoolId)
      .map((r) => ({ ...r }))
  }

  async createDraft(input: CreateKaviDraftInput): Promise<KaviDraftRecord> {
    const parentReq = this.requests.get(`${input.school_id}:${input.request_id}`)
    if (!parentReq) {
      throw new Error('Composite FK violation: kavi_drafts (school_id, request_id) missing in kavi_requests')
    }
    const now = input.created_at ?? new Date().toISOString()
    const record: KaviDraftRecord = {
      id: input.id ?? randomUUID(),
      school_id: input.school_id,
      request_id: input.request_id,
      feature: input.feature,
      related_type: input.related_type,
      related_id: input.related_id,
      recording_version: input.recording_version ?? null,
      transcript_id: input.transcript_id ?? null,
      output: input.output,
      status: input.status ?? 'ready',
      used_by: null,
      used_at: null,
      expires_at: input.expires_at ?? thirtyDaysFrom(now),
      created_at: now,
    }
    this.drafts.set(`${record.school_id}:${record.id}`, record)
    return { ...record }
  }

  async getDraft(schoolId: string, draftId: string): Promise<KaviDraftRecord | null> {
    const row = this.drafts.get(`${schoolId}:${draftId}`)
    return row ? { ...row } : null
  }

  async getLatestDraft(params: {
    schoolId: string
    feature: KaviFeature
    relatedType: KaviRelatedEntityType
    relatedId: string
  }): Promise<KaviDraftRecord | null> {
    const nowMs = Date.now()
    const matches = Array.from(this.drafts.values()).filter(
      (d) =>
        d.school_id === params.schoolId &&
        d.feature === params.feature &&
        d.related_type === params.relatedType &&
        d.related_id === params.relatedId &&
        d.status === 'ready' &&
        new Date(d.expires_at).getTime() > nowMs,
    )
    if (matches.length === 0) return null
    matches.sort((a, b) => b.created_at.localeCompare(a.created_at))
    return { ...matches[0] }
  }

  async updateDraftStatus(params: {
    schoolId: string
    draftId: string
    status: KaviDraftStatus
    usedBy?: string | null
  }): Promise<KaviDraftRecord | null> {
    const key = `${params.schoolId}:${params.draftId}`
    const existing = this.drafts.get(key)
    if (!existing) return null
    const now = new Date().toISOString()
    const isUsed = params.status === 'used' || params.status === 'partly_used'
    const updated: KaviDraftRecord = {
      ...existing,
      status: params.status,
      used_by: isUsed ? (params.usedBy ?? existing.used_by) : existing.used_by,
      used_at: isUsed ? now : existing.used_at,
    }
    this.drafts.set(key, updated)
    return { ...updated }
  }

  async expireOlderRecordingDrafts(params: {
    schoolId: string
    lessonId: string
    beforeRecordingVersion: number
  }): Promise<number> {
    let count = 0
    for (const [key, draft] of this.drafts.entries()) {
      if (
        draft.school_id === params.schoolId &&
        draft.feature === 'summary_from_recording' &&
        draft.related_type === 'lesson' &&
        draft.related_id === params.lessonId &&
        draft.recording_version !== null &&
        draft.recording_version < params.beforeRecordingVersion &&
        draft.status === 'ready'
      ) {
        this.drafts.set(key, { ...draft, status: 'expired' })
        count += 1
      }
    }
    return count
  }

  async getLatestRecordingDraft(params: {
    schoolId: string
    lessonId: string
    recordingVersion?: number
  }): Promise<KaviDraftRecord | null> {
    const matches = Array.from(this.drafts.values()).filter(
      (d) =>
        d.school_id === params.schoolId &&
        d.feature === 'summary_from_recording' &&
        d.related_type === 'lesson' &&
        d.related_id === params.lessonId &&
        (params.recordingVersion === undefined || d.recording_version === params.recordingVersion) &&
        d.status !== 'expired' &&
        d.status !== 'discarded',
    )
    if (matches.length === 0) return null
    matches.sort((a, b) => b.created_at.localeCompare(a.created_at))
    return { ...matches[0] }
  }

  async purgeUnusedRecordingDrafts(params: {
    schoolId: string
    lessonId: string
    preserveUsedDrafts: boolean
  }): Promise<number> {
    let deleted = 0
    for (const [key, draft] of this.drafts.entries()) {
      if (
        draft.school_id !== params.schoolId ||
        draft.feature !== 'summary_from_recording' ||
        draft.related_type !== 'lesson' ||
        draft.related_id !== params.lessonId
      ) {
        continue
      }
      if (params.preserveUsedDrafts && (draft.status === 'used' || draft.status === 'partly_used')) {
        continue
      }
      this.drafts.delete(key)
      deleted += 1
    }
    return deleted
  }

  async createFeedback(input: CreateKaviFeedbackInput): Promise<KaviFeedbackRecord> {
    const hasDraft = Boolean(input.draft_id)
    const hasRule = Boolean(input.rule_card_key)
    if (hasDraft === hasRule) {
      throw new Error('Provide exactly one of draft_id or rule_card_key.')
    }
    if (input.draft_id && !this.drafts.has(`${input.school_id}:${input.draft_id}`)) {
      throw new Error('Composite FK violation: kavi_feedback (school_id, draft_id) missing in kavi_drafts')
    }
    const record: KaviFeedbackRecord = {
      id: randomUUID(),
      school_id: input.school_id,
      draft_id: input.draft_id ?? null,
      rule_card_key: input.rule_card_key ?? null,
      feature: input.feature,
      template_id: input.template_id,
      template_version: input.template_version,
      person_id: input.person_id,
      rating: input.rating,
      reason_chip: input.reason_chip ?? null,
      comment: input.comment ?? null,
      created_at: new Date().toISOString(),
    }
    this.feedback.push(record)
    return { ...record }
  }

  async listFeedback(schoolId: string): Promise<KaviFeedbackRecord[]> {
    return this.feedback.filter((f) => f.school_id === schoolId).map((f) => ({ ...f }))
  }

  async upsertLessonTranscript(input: UpsertLessonTranscriptInput): Promise<LessonTranscriptRecord> {
    const uniqueKey = `${input.school_id}:${input.lesson_id}:${input.recording_version}`
    const existing = this.transcripts.get(uniqueKey)
    const now = new Date().toISOString()
    const record: LessonTranscriptRecord = {
      id: existing?.id ?? randomUUID(),
      school_id: input.school_id,
      lesson_id: input.lesson_id,
      recording_id: input.recording_id,
      recording_version: input.recording_version,
      storage_key: input.storage_key ?? existing?.storage_key ?? null,
      provider: input.provider ?? existing?.provider ?? null,
      model: input.model ?? existing?.model ?? null,
      language: input.language ?? existing?.language ?? 'en',
      audio_seconds: input.audio_seconds ?? existing?.audio_seconds ?? null,
      speaker_count: input.speaker_count ?? existing?.speaker_count ?? null,
      status: input.status,
      skipped_reason: input.skipped_reason ?? null,
      delete_after: input.delete_after ?? existing?.delete_after ?? null,
      ready_at: input.ready_at ?? existing?.ready_at ?? null,
      deleted_at: existing?.deleted_at ?? null,
      created_at: existing?.created_at ?? now,
    }
    this.transcripts.set(uniqueKey, record)
    return { ...record }
  }

  async getLatestLessonTranscript(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonTranscriptRecord | null> {
    const matches = Array.from(this.transcripts.values()).filter(
      (t) => t.school_id === schoolId && t.lesson_id === lessonId && t.deleted_at === null,
    )
    if (matches.length === 0) return null
    matches.sort((a, b) => b.recording_version - a.recording_version)
    return { ...matches[0] }
  }

  async getLessonTranscriptById(
    schoolId: string,
    transcriptId: string,
  ): Promise<LessonTranscriptRecord | null> {
    for (const row of this.transcripts.values()) {
      if (row.school_id === schoolId && row.id === transcriptId) {
        return { ...row }
      }
    }
    return null
  }

  async listLessonTranscripts(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonTranscriptRecord[]> {
    return Array.from(this.transcripts.values())
      .filter((t) => t.school_id === schoolId && t.lesson_id === lessonId)
      .sort((a, b) => b.recording_version - a.recording_version)
      .map((t) => ({ ...t }))
  }

  async markLessonTranscriptDeleted(
    schoolId: string,
    transcriptId: string,
    deletedAt = new Date().toISOString(),
  ): Promise<LessonTranscriptRecord | null> {
    for (const [key, row] of this.transcripts.entries()) {
      if (row.school_id === schoolId && row.id === transcriptId) {
        const updated: LessonTranscriptRecord = {
          ...row,
          storage_key: null,
          deleted_at: deletedAt,
        }
        this.transcripts.set(key, updated)
        return { ...updated }
      }
    }
    return null
  }

  async rollupDailyUsage(schoolId: string, usageDate: string): Promise<KaviUsageDailyRecord[]> {
    const rows = aggregateDailyUsageRows(
      schoolId,
      usageDate,
      Array.from(this.requests.values()),
    )
    for (const row of rows) {
      this.usage.set(`${row.school_id}:${row.usage_date}:${row.feature}`, row)
    }
    return rows.map((r) => ({ ...r }))
  }
}

/**
 * Production Supabase-backed KaviStore.
 * Every read and write is explicitly scoped by `school_id` (Standard 03, 04, 05).
 */
export class SupabaseKaviStore implements KaviStore {
  private readonly db: SupabaseClient<any>

  constructor(client: SupabaseClient<any>) {
    this.db = client
  }

  async getAccountSettings(schoolId: string): Promise<KaviAccountSettings> {
    const [{ data: onboarding }, { data: kaviSettings }] = await Promise.all([
      this.db
        .from('account_onboarding_answers')
        .select('audience')
        .eq('school_id', schoolId)
        .maybeSingle(),
      this.db
        .from('account_kavi_settings')
        .select(
          'writing_style, level_scheme, draft_lesson_summaries, dashboard_suggestions, read_handed_in_work',
        )
        .eq('school_id', schoolId)
        .maybeSingle(),
    ])

    return kaviAccountSettingsSchema.parse({
      writing_style: kaviSettings?.writing_style ?? 'structured',
      language: 'en-GB',
      level_scheme: kaviSettings?.level_scheme ?? 'none',
      audience: onboarding?.audience ?? 'both',
      draft_lesson_summaries: kaviSettings?.draft_lesson_summaries ?? true,
      dashboard_suggestions: kaviSettings?.dashboard_suggestions ?? true,
      read_handed_in_work: kaviSettings?.read_handed_in_work ?? true,
    })
  }

  async updateAccountSettings(
    schoolId: string,
    patch: KaviSettingsPatch,
  ): Promise<KaviAccountSettings> {
    const { error } = await this.db.from('account_kavi_settings').upsert(
      {
        school_id: schoolId,
        ...patch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'school_id' },
    )
    if (error) {
      throw new Error(`Failed to update Kavi settings (${error.code ?? 'db_error'})`)
    }
    return this.getAccountSettings(schoolId)
  }

  async createRequest(input: CreateKaviRequestInput): Promise<KaviRequestRecord> {
    assertLessonNotesConstraint(input)
    const now = input.started_at ?? new Date().toISOString()
    const payload = {
      ...(input.id ? { id: input.id } : {}),
      school_id: input.school_id,
      requested_by: input.requested_by,
      feature: input.feature,
      route_kind: input.route_kind,
      read_lesson_notes: input.read_lesson_notes,
      template_id: input.template_id,
      template_version: input.template_version,
      provider: input.provider,
      model: input.model,
      related_type: input.related_type,
      related_id: input.related_id,
      status: input.status,
      price_table_date: input.price_table_date,
      durable_job_id: input.durable_job_id ?? null,
      started_at: now,
      finished_at: input.status === 'running' ? null : now,
    }
    const { data, error } = await this.db
      .from('kavi_requests')
      .insert(payload)
      .select('*')
      .single()
    if (error || !data) {
      throw new Error(`Failed to create kavi_requests row (${error?.code ?? 'db_error'})`)
    }
    return data as KaviRequestRecord
  }

  async completeRequest(input: CompleteKaviRequestInput): Promise<KaviRequestRecord | null> {
    const updatePayload: Record<string, unknown> = {
      status: input.status,
      finished_at: input.finished_at ?? new Date().toISOString(),
    }
    if (input.provider !== undefined) updatePayload.provider = input.provider
    if (input.model !== undefined) updatePayload.model = input.model
    if (input.retried !== undefined) updatePayload.retried = input.retried
    if (input.failure_code !== undefined) updatePayload.failure_code = input.failure_code
    if (input.input_tokens !== undefined) updatePayload.input_tokens = input.input_tokens
    if (input.output_tokens !== undefined) updatePayload.output_tokens = input.output_tokens
    if (input.audio_seconds !== undefined) updatePayload.audio_seconds = input.audio_seconds
    if (input.estimated_cost_usd !== undefined) {
      updatePayload.estimated_cost_usd = input.estimated_cost_usd
    }

    const { data, error } = await this.db
      .from('kavi_requests')
      .update(updatePayload)
      .eq('school_id', input.school_id)
      .eq('id', input.id)
      .select('*')
      .maybeSingle()
    if (error) {
      throw new Error(`Failed to complete kavi_requests row (${error.code ?? 'db_error'})`)
    }
    const completed = (data as KaviRequestRecord | null) ?? null
    if (completed) {
      // Every Kavi request ends here, so this is the one place to report usage.
      // The failure code is a fixed identifier, never provider text.
      trackForProfile('kavi_generation', completed.requested_by, {
        account_id: completed.school_id,
        feature: completed.feature,
        model: completed.model || null,
        input_tokens: completed.input_tokens ?? null,
        output_tokens: completed.output_tokens ?? null,
        cost_usd: completed.estimated_cost_usd == null ? null : Number(completed.estimated_cost_usd),
        duration_ms: completed.finished_at ? Math.max(0, Date.parse(completed.finished_at) - Date.parse(completed.started_at)) : null,
        ok: completed.status === 'succeeded',
        error_code: completed.failure_code ?? null,
      }, { uuid: eventUuid('kavi_generation', completed.id) })
    }
    return completed
  }

  async getRequest(schoolId: string, requestId: string): Promise<KaviRequestRecord | null> {
    const { data, error } = await this.db
      .from('kavi_requests')
      .select('*')
      .eq('school_id', schoolId)
      .eq('id', requestId)
      .maybeSingle()
    if (error) throw new Error(`Failed to load kavi_requests row (${error.code ?? 'db_error'})`)
    return (data as KaviRequestRecord | null) ?? null
  }

  async listRequests(schoolId: string): Promise<KaviRequestRecord[]> {
    const { data, error } = await this.db
      .from('kavi_requests')
      .select('*')
      .eq('school_id', schoolId)
      .order('started_at', { ascending: false })
      .limit(100)
    if (error) throw new Error(`Failed to list kavi_requests (${error.code ?? 'db_error'})`)
    return (data as KaviRequestRecord[]) ?? []
  }

  async createDraft(input: CreateKaviDraftInput): Promise<KaviDraftRecord> {
    const now = input.created_at ?? new Date().toISOString()
    const { data, error } = await this.db
      .from('kavi_drafts')
      .insert({
        ...(input.id ? { id: input.id } : {}),
        school_id: input.school_id,
        request_id: input.request_id,
        feature: input.feature,
        related_type: input.related_type,
        related_id: input.related_id,
        recording_version: input.recording_version ?? null,
        transcript_id: input.transcript_id ?? null,
        output: input.output,
        status: input.status ?? 'ready',
        expires_at: input.expires_at ?? thirtyDaysFrom(now),
        created_at: now,
      })
      .select('*')
      .single()
    if (error || !data) {
      throw new Error(`Failed to create kavi_drafts row (${error?.code ?? 'db_error'})`)
    }
    return data as KaviDraftRecord
  }

  async getDraft(schoolId: string, draftId: string): Promise<KaviDraftRecord | null> {
    const { data, error } = await this.db
      .from('kavi_drafts')
      .select('*')
      .eq('school_id', schoolId)
      .eq('id', draftId)
      .maybeSingle()
    if (error) throw new Error(`Failed to load kavi_drafts row (${error.code ?? 'db_error'})`)
    return (data as KaviDraftRecord | null) ?? null
  }

  async getLatestDraft(params: {
    schoolId: string
    feature: KaviFeature
    relatedType: KaviRelatedEntityType
    relatedId: string
  }): Promise<KaviDraftRecord | null> {
    const { data, error } = await this.db
      .from('kavi_drafts')
      .select('*')
      .eq('school_id', params.schoolId)
      .eq('feature', params.feature)
      .eq('related_type', params.relatedType)
      .eq('related_id', params.relatedId)
      .eq('status', 'ready')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error(`Failed to load latest kavi_drafts row (${error.code ?? 'db_error'})`)
    return (data as KaviDraftRecord | null) ?? null
  }

  async updateDraftStatus(params: {
    schoolId: string
    draftId: string
    status: KaviDraftStatus
    usedBy?: string | null
  }): Promise<KaviDraftRecord | null> {
    const isUsed = params.status === 'used' || params.status === 'partly_used'
    const patch: Record<string, unknown> = { status: params.status }
    if (isUsed) {
      patch.used_by = params.usedBy ?? null
      patch.used_at = new Date().toISOString()
    }
    const { data, error } = await this.db
      .from('kavi_drafts')
      .update(patch)
      .eq('school_id', params.schoolId)
      .eq('id', params.draftId)
      .select('*')
      .maybeSingle()
    if (error) throw new Error(`Failed to update kavi_drafts status (${error.code ?? 'db_error'})`)
    return (data as KaviDraftRecord | null) ?? null
  }

  async expireOlderRecordingDrafts(params: {
    schoolId: string
    lessonId: string
    beforeRecordingVersion: number
  }): Promise<number> {
    const { data, error } = await this.db
      .from('kavi_drafts')
      .update({ status: 'expired' })
      .eq('school_id', params.schoolId)
      .eq('feature', 'summary_from_recording')
      .eq('related_type', 'lesson')
      .eq('related_id', params.lessonId)
      .lt('recording_version', params.beforeRecordingVersion)
      .eq('status', 'ready')
      .select('id')
    if (error) throw new Error(`Failed to expire recording drafts (${error.code ?? 'db_error'})`)
    return data?.length ?? 0
  }

  async getLatestRecordingDraft(params: {
    schoolId: string
    lessonId: string
    recordingVersion?: number
  }): Promise<KaviDraftRecord | null> {
    let query = this.db
      .from('kavi_drafts')
      .select('*')
      .eq('school_id', params.schoolId)
      .eq('feature', 'summary_from_recording')
      .eq('related_type', 'lesson')
      .eq('related_id', params.lessonId)
      .not('status', 'in', '("expired","discarded")')

    if (params.recordingVersion !== undefined) {
      query = query.eq('recording_version', params.recordingVersion)
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) {
      throw new Error(`Failed to load latest recording draft (${error.code ?? 'db_error'})`)
    }
    return (data as KaviDraftRecord | null) ?? null
  }

  async purgeUnusedRecordingDrafts(params: {
    schoolId: string
    lessonId: string
    preserveUsedDrafts: boolean
  }): Promise<number> {
    let query = this.db
      .from('kavi_drafts')
      .delete()
      .eq('school_id', params.schoolId)
      .eq('feature', 'summary_from_recording')
      .eq('related_type', 'lesson')
      .eq('related_id', params.lessonId)

    if (params.preserveUsedDrafts) {
      query = query.not('status', 'in', '("used","partly_used")')
    }

    const { data, error } = await query.select('id')
    if (error) {
      throw new Error(`Failed to purge recording drafts (${error.code ?? 'db_error'})`)
    }
    return data?.length ?? 0
  }

  async createFeedback(input: CreateKaviFeedbackInput): Promise<KaviFeedbackRecord> {
    const { data, error } = await this.db
      .from('kavi_feedback')
      .insert({
        school_id: input.school_id,
        draft_id: input.draft_id ?? null,
        rule_card_key: input.rule_card_key ?? null,
        feature: input.feature,
        template_id: input.template_id,
        template_version: input.template_version,
        person_id: input.person_id,
        rating: input.rating,
        reason_chip: input.reason_chip ?? null,
        comment: input.comment ?? null,
      })
      .select('*')
      .single()
    if (error || !data) {
      throw new Error(`Failed to save kavi_feedback (${error?.code ?? 'db_error'})`)
    }
    return data as KaviFeedbackRecord
  }

  async listFeedback(schoolId: string): Promise<KaviFeedbackRecord[]> {
    const { data, error } = await this.db
      .from('kavi_feedback')
      .select('*')
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) throw new Error(`Failed to list kavi_feedback (${error.code ?? 'db_error'})`)
    return (data as KaviFeedbackRecord[]) ?? []
  }

  async upsertLessonTranscript(input: UpsertLessonTranscriptInput): Promise<LessonTranscriptRecord> {
    const { data, error } = await this.db
      .from('lesson_transcripts')
      .upsert(
        {
          school_id: input.school_id,
          lesson_id: input.lesson_id,
          recording_id: input.recording_id,
          recording_version: input.recording_version,
          storage_key: input.storage_key ?? null,
          provider: input.provider ?? null,
          model: input.model ?? null,
          language: input.language ?? 'en',
          audio_seconds: input.audio_seconds ?? null,
          speaker_count: input.speaker_count ?? null,
          status: input.status,
          skipped_reason: input.skipped_reason ?? null,
          delete_after: input.delete_after ?? null,
          ready_at: input.ready_at ?? null,
        },
        { onConflict: 'school_id,lesson_id,recording_version' },
      )
      .select('*')
      .single()
    if (error || !data) {
      throw new Error(`Failed to upsert lesson_transcripts (${error?.code ?? 'db_error'})`)
    }
    return data as LessonTranscriptRecord
  }

  async getLatestLessonTranscript(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonTranscriptRecord | null> {
    const { data, error } = await this.db
      .from('lesson_transcripts')
      .select('*')
      .eq('school_id', schoolId)
      .eq('lesson_id', lessonId)
      .is('deleted_at', null)
      .order('recording_version', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error(`Failed to load lesson_transcripts (${error.code ?? 'db_error'})`)
    return (data as LessonTranscriptRecord | null) ?? null
  }

  async getLessonTranscriptById(
    schoolId: string,
    transcriptId: string,
  ): Promise<LessonTranscriptRecord | null> {
    const { data, error } = await this.db
      .from('lesson_transcripts')
      .select('*')
      .eq('school_id', schoolId)
      .eq('id', transcriptId)
      .maybeSingle()
    if (error) {
      throw new Error(`Failed to load lesson_transcripts by id (${error.code ?? 'db_error'})`)
    }
    return (data as LessonTranscriptRecord | null) ?? null
  }

  async listLessonTranscripts(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonTranscriptRecord[]> {
    const { data, error } = await this.db
      .from('lesson_transcripts')
      .select('*')
      .eq('school_id', schoolId)
      .eq('lesson_id', lessonId)
      .order('recording_version', { ascending: false })
    if (error) {
      throw new Error(`Failed to list lesson_transcripts (${error.code ?? 'db_error'})`)
    }
    return (data as LessonTranscriptRecord[]) ?? []
  }

  async markLessonTranscriptDeleted(
    schoolId: string,
    transcriptId: string,
    deletedAt = new Date().toISOString(),
  ): Promise<LessonTranscriptRecord | null> {
    const { data, error } = await this.db
      .from('lesson_transcripts')
      .update({
        storage_key: null,
        deleted_at: deletedAt,
      })
      .eq('school_id', schoolId)
      .eq('id', transcriptId)
      .select('*')
      .maybeSingle()
    if (error) {
      throw new Error(`Failed to mark lesson_transcripts deleted (${error.code ?? 'db_error'})`)
    }
    return (data as LessonTranscriptRecord | null) ?? null
  }

  async rollupDailyUsage(schoolId: string, usageDate: string): Promise<KaviUsageDailyRecord[]> {
    const dayStart = `${usageDate}T00:00:00.000Z`
    const dayEnd = `${usageDate}T23:59:59.999Z`
    const { data, error } = await this.db
      .from('kavi_requests')
      .select('*')
      .eq('school_id', schoolId)
      .gte('started_at', dayStart)
      .lte('started_at', dayEnd)
    if (error) {
      throw new Error(`Failed to read kavi_requests for usage rollup (${error.code ?? 'db_error'})`)
    }

    const rows = aggregateDailyUsageRows(
      schoolId,
      usageDate,
      (Array.isArray(data) ? data : []) as KaviRequestRecord[],
    )
    if (rows.length > 0) {
      const { error: upsertErr } = await this.db
        .from('kavi_usage')
        .upsert(rows, { onConflict: 'school_id,usage_date,feature' })
      if (upsertErr) {
        throw new Error(`Failed to upsert kavi_usage (${upsertErr.code ?? 'db_error'})`)
      }
    }
    return rows
  }
}
