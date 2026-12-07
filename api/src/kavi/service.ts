import { randomUUID } from 'node:crypto'
import type { MembershipRole } from '../types'
import {
  type KaviRuntimeConfig,
  loadKaviConfig,
  resolveWritingModelForFeature,
} from './config'
import {
  KAVI_RECORDING_MIN_SECONDS,
  type KaviAccountSettings,
  type KaviDraftMap,
  type KaviDraftStatus,
  type KaviFeature,
  type KaviFeedbackCreate,
  type KaviRelatedEntityType,
  type KaviSettingsPatch,
  type KaviSseDoneEvent,
  type KaviSseErrorEvent,
  type KaviSseItemEvent,
  type KaviSseStatusEvent,
  type KaviStreamFeature,
  type KaviStreamInputMap,
  type KaviSuggestionCardDraft,
  canFeatureReadLessonNotes,
  checkCoursePlanPromptEnough,
  checkLessonNotesEnough,
} from './contracts'
import {
  KAVI_PRICE_TABLE_DATE,
  calculateAudioCostUsd,
  calculateWritingCostUsd,
} from './pricing'
import {
  KaviPrivacyViolationError,
  type LessonNotesAccessGrant,
  assertPrivacySafePromptContext,
  issueLessonNotesAccessGrant,
} from './privacy-guard'
import { AnthropicWritingProvider } from './providers/anthropic'
import { DeepgramTranscriptionProvider } from './providers/deepgram'
import { FakeTranscriptionProvider, FakeWritingProvider } from './providers/fake'
import { OpenAICompatibleWritingProvider } from './providers/openai-compatible'
import {
  type FakeScenario,
  KaviProviderError,
  type KaviVisionImage,
  type TranscriptionProvider,
  type TranscriptionProviderResult,
  type WritingProvider,
} from './providers/types'
import {
  InMemoryKaviStore,
  type KaviDraftRecord,
  type KaviFeedbackRecord,
  type KaviRouteKind,
  type KaviStore,
  type LessonTranscriptRecord,
} from './store'
import type { KaviRelatedResourceAuthorizer } from './resource-auth'
import { getProviderJsonSchemaForTemplate, getTemplateForFeature } from './templates'
import { trackForProfile } from '../lib/analytics'

export interface KaviActor {
  readonly personId: string
  readonly schoolId: string
  readonly role: MembershipRole
}

export type ContextBuildResult =
  | {
      readonly kind: 'ready'
      readonly relatedType: KaviRelatedEntityType
      readonly relatedId: string
      readonly promptContext: Readonly<Record<string, unknown>>
      readonly images?: readonly KaviVisionImage[]
      readonly fixtureHints?: Readonly<Record<string, unknown>>
      readonly readLessonNotes?: boolean
    }
  | {
      readonly kind: 'not_enough'
      readonly relatedType: KaviRelatedEntityType
      readonly relatedId: string
      readonly reason_code: string
    }

export type KaviContextBuilder<K extends KaviStreamFeature = KaviStreamFeature> = (params: {
  actor: KaviActor
  input: KaviStreamInputMap[K]
  settings: KaviAccountSettings
  /** Present ONLY when `feature === 'summary_from_notes'` over `'stream'`. */
  lessonNotesGrant: LessonNotesAccessGrant | null
}) => Promise<ContextBuildResult>

export type KaviContextBuilderRegistry = {
  [K in KaviStreamFeature]?: KaviContextBuilder<K>
}

export class KaviConcurrencyError extends Error {
  constructor(feature: string) {
    super(`A Kavi stream for "${feature}" is already running for this user.`)
    this.name = 'KaviConcurrencyError'
  }
}

export class KaviAccessError extends Error {
  readonly status: 403 | 404
  readonly code: string

  constructor(status: 403 | 404, code: string, message: string) {
    super(message)
    this.name = 'KaviAccessError'
    this.status = status
    this.code = code
  }
}

export class KaviConflictError extends Error {
  readonly status = 409 as const
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'KaviConflictError'
    this.code = code
  }
}

export interface KaviStreamCallbacks {
  onStatus(event: KaviSseStatusEvent): Promise<void> | void
  onItem(event: KaviSseItemEvent): Promise<void> | void
  onDone(event: KaviSseDoneEvent): Promise<void> | void
  onError(event: KaviSseErrorEvent): Promise<void> | void
}

export interface KaviServiceDependencies {
  readonly config?: KaviRuntimeConfig
  readonly store?: KaviStore
  readonly writingProvider?: WritingProvider | null
  readonly transcriptionProvider?: TranscriptionProvider | null
  readonly contextBuilders?: KaviContextBuilderRegistry
  readonly authorizeRelatedResource?: KaviRelatedResourceAuthorizer
  readonly authorizeStudentSuggestions?: (
    actor: KaviActor,
    studentId: string,
  ) => Promise<{ visibleCourseIds: readonly string[] }>
  readonly filterStudentSuggestionCards?: (
    cards: readonly KaviSuggestionCardDraft[],
    visibleCourseIds: readonly string[],
  ) => KaviSuggestionCardDraft[]
  readonly onBackgroundDraftReady?: (params: {
    schoolId: string
    recipientPersonId: string
    feature: KaviFeature
    draftId: string
    relatedId: string
    targetLabel: string
  }) => Promise<void> | void
}

function isFeatureSwitchEnabled(feature: KaviFeature, settings: KaviAccountSettings): boolean {
  if (feature === 'summary_from_recording' || feature === 'summary_from_notes') {
    return settings.draft_lesson_summaries
  }
  if (feature === 'homework_feedback') {
    return settings.read_handed_in_work
  }
  if (feature === 'suggestion_cards') {
    return settings.dashboard_suggestions
  }
  return true
}

function inferRelatedEntityFromInput<K extends KaviStreamFeature>(
  feature: K,
  input: KaviStreamInputMap[K],
  actor: KaviActor,
): { relatedType: KaviRelatedEntityType; relatedId: string } {
  const raw = input as Record<string, unknown>
  switch (feature) {
    case 'course_plan':
    case 'regenerate_untouched_modules':
    case 'starting_check_questions':
    case 'quiz_questions':
      return { relatedType: 'course', relatedId: String(raw.course_id) }
    case 'suggested_topic_order':
      return { relatedType: 'starting_check', relatedId: String(raw.starting_check_id) }
    case 'homework_suggestion':
      return typeof raw.course_id === 'string'
        ? { relatedType: 'course', relatedId: raw.course_id }
        : { relatedType: 'lesson', relatedId: String(raw.lesson_id) }
    case 'lesson_plan':
    case 'summary_from_notes':
      return { relatedType: 'lesson', relatedId: String(raw.lesson_id) }
    case 'homework_feedback':
      return { relatedType: 'submission', relatedId: String(raw.submission_id) }
    case 'ask_kavi':
      return { relatedType: 'student', relatedId: String(raw.student_id) }
    case 'suggestion_cards':
      if (raw.scope === 'student' && typeof raw.student_id === 'string') {
        return { relatedType: 'student', relatedId: raw.student_id }
      }
      return { relatedType: 'account', relatedId: actor.personId }
  }
}

/**
 * Fallback context builder used before a feature's dedicated DB context builder
 * is wired in Phases 4–6, enforcing core pre-flight floors and strict input scoping.
 */
function buildDefaultContext<K extends KaviStreamFeature>(
  feature: K,
  actor: KaviActor,
  input: KaviStreamInputMap[K],
  lessonNotesGrant: LessonNotesAccessGrant | null,
): ContextBuildResult {
  const { relatedType, relatedId } = inferRelatedEntityFromInput(feature, input, actor)
  const raw = input as Record<string, unknown>

  if (feature === 'course_plan') {
    const check = checkCoursePlanPromptEnough(String(raw.prompt ?? ''))
    if (!check.ok) {
      return { kind: 'not_enough', relatedType, relatedId, reason_code: check.reason_code }
    }
    return {
      kind: 'ready',
      relatedType,
      relatedId,
      promptContext: {
        course_id: raw.course_id,
        prompt: raw.prompt,
        level: raw.level ?? null,
      },
      fixtureHints: { courseId: raw.course_id },
    }
  }

  if (feature === 'summary_from_notes') {
    if (!lessonNotesGrant) {
      throw new KaviPrivacyViolationError(
        'missing_lesson_notes_grant',
        'summary_from_notes requires an explicit LessonNotesAccessGrant.',
      )
    }
    // Without a wired lesson_notes DB reader, default context treats notes as empty (fail-closed).
    const check = checkLessonNotesEnough('')
    return {
      kind: 'not_enough',
      relatedType,
      relatedId,
      reason_code: check.ok ? 'empty_lesson_notes' : check.reason_code,
    }
  }

  const topicIds = Array.isArray(raw.topic_ids) ? (raw.topic_ids as string[]) : undefined
  return {
    kind: 'ready',
    relatedType,
    relatedId,
    promptContext: { ...raw },
    fixtureHints: {
      courseId: raw.course_id,
      lessonId: raw.lesson_id,
      topicIds,
      questionCount: typeof raw.count === 'number' ? raw.count : undefined,
      singleQuestion: Boolean(raw.regenerate_single),
    },
  }
}

interface ActiveStreamEntry {
  readonly requestId: string
  readonly schoolId: string
  readonly personId: string
  readonly feature: KaviStreamFeature
  readonly relatedId: string | null
  readonly controller: AbortController
  readonly continueInBackground: boolean
  explicitCancel: boolean
}

export class KaviService {
  readonly config: KaviRuntimeConfig
  readonly store: KaviStore
  readonly writingProvider: WritingProvider | null
  readonly transcriptionProvider: TranscriptionProvider | null
  private readonly contextBuilders = new Map<KaviStreamFeature, KaviContextBuilder<any>>()
  private readonly authorizeRelatedResource?: KaviRelatedResourceAuthorizer
  private readonly authorizeStudentSuggestions?: KaviServiceDependencies['authorizeStudentSuggestions']
  private readonly filterStudentSuggestionCards?: KaviServiceDependencies['filterStudentSuggestionCards']
  private readonly onBackgroundDraftReady?: KaviServiceDependencies['onBackgroundDraftReady']
  private readonly activeStreamsByUserFeature = new Map<string, ActiveStreamEntry>()
  private readonly activeStreamsByRequestId = new Map<string, ActiveStreamEntry>()

  constructor(deps: KaviServiceDependencies = {}) {
    this.config = deps.config ?? loadKaviConfig()
    this.store = deps.store ?? new InMemoryKaviStore()

    if (deps.writingProvider !== undefined) {
      this.writingProvider = deps.writingProvider
    } else if (this.config.mode === 'fake') {
      this.writingProvider = new FakeWritingProvider({ tickMs: this.config.fakeTickMs })
    } else if (this.config.mode === 'live') {
      if (this.config.writingVendor === 'anthropic' && this.config.anthropicApiKey) {
        this.writingProvider = new AnthropicWritingProvider({
          apiKey: this.config.anthropicApiKey,
          baseUrl: this.config.anthropicBaseUrl,
          timeoutMs: this.config.streamTimeoutMs,
        })
      } else if (this.config.writingVendor === 'groq' && this.config.groqApiKey) {
        this.writingProvider = new OpenAICompatibleWritingProvider({
          vendor: 'groq',
          apiKey: this.config.groqApiKey,
          baseUrl: this.config.groqBaseUrl,
          timeoutMs: this.config.streamTimeoutMs,
        })
      } else if (this.config.writingVendor === 'openai' && this.config.openaiApiKey) {
        this.writingProvider = new OpenAICompatibleWritingProvider({
          vendor: 'openai',
          apiKey: this.config.openaiApiKey,
          baseUrl: this.config.openaiBaseUrl,
          timeoutMs: this.config.streamTimeoutMs,
        })
      } else if (this.config.writingVendor === 'openrouter' && this.config.openrouterApiKey) {
        this.writingProvider = new OpenAICompatibleWritingProvider({
          vendor: 'openrouter',
          apiKey: this.config.openrouterApiKey,
          baseUrl: this.config.openrouterBaseUrl,
          timeoutMs: this.config.streamTimeoutMs,
        })
      } else {
        this.writingProvider = null
      }
    } else {
      this.writingProvider = null
    }

    if (deps.transcriptionProvider !== undefined) {
      this.transcriptionProvider = deps.transcriptionProvider
    } else if (this.config.mode === 'fake') {
      this.transcriptionProvider = new FakeTranscriptionProvider()
    } else if (this.config.mode === 'live' && this.config.deepgramApiKey) {
      this.transcriptionProvider = new DeepgramTranscriptionProvider({
        apiKey: this.config.deepgramApiKey,
        baseUrl: this.config.deepgramBaseUrl,
        timeoutMs: this.config.transcribeTimeoutMs,
      })
    } else {
      this.transcriptionProvider = null
    }

    if (deps.contextBuilders) {
      for (const [key, fn] of Object.entries(deps.contextBuilders)) {
        if (fn) this.contextBuilders.set(key as KaviStreamFeature, fn)
      }
    }
    this.authorizeRelatedResource = deps.authorizeRelatedResource
    this.authorizeStudentSuggestions = deps.authorizeStudentSuggestions
    this.filterStudentSuggestionCards = deps.filterStudentSuggestionCards
    this.onBackgroundDraftReady = deps.onBackgroundDraftReady
  }

  registerContextBuilder<K extends KaviStreamFeature>(
    feature: K,
    builder: KaviContextBuilder<K>,
  ): void {
    this.contextBuilders.set(feature, builder)
  }

  assertTutorOrAdmin(actor: KaviActor): void {
    if (actor.role !== 'admin' && actor.role !== 'tutor') {
      throw new KaviAccessError(
        403,
        'INSUFFICIENT_ROLE',
        'Kavi is available only to tutors and admins.',
      )
    }
  }

  isWritingConfigured(): boolean {
    return this.config.mode !== 'off' && this.writingProvider !== null
  }

  isTranscriptionConfigured(): boolean {
    return (
      this.config.mode !== 'off' &&
      this.transcriptionProvider !== null &&
      this.config.recordingSummaryEnabled
    )
  }

  async getAvailability(actor: KaviActor) {
    this.assertTutorOrAdmin(actor)
    const settings = await this.store.getAccountSettings(actor.schoolId)
    const writingReady = this.isWritingConfigured()
    const transcriptionReady = this.isTranscriptionConfigured()
    const features = {
      course_plan: writingReady,
      regenerate_untouched_modules: writingReady,
      starting_check_questions: writingReady,
      suggested_topic_order: writingReady,
      lesson_plan: writingReady,
      summary_from_recording:
        writingReady && transcriptionReady && settings.draft_lesson_summaries,
      summary_from_notes: writingReady && settings.draft_lesson_summaries,
      homework_suggestion: writingReady,
      homework_feedback: writingReady && settings.read_handed_in_work,
      quiz_questions: writingReady,
      ask_kavi: writingReady,
      suggestion_cards: writingReady && settings.dashboard_suggestions,
    }
    return {
      configured: writingReady,
      transcription_configured: transcriptionReady,
      can_manage_settings: actor.role === 'admin',
      features,
      settings,
    }
  }

  getActiveStreamInfo(params: {
    actor: KaviActor
    feature: KaviFeature
    relatedId: string
  }): { in_progress: boolean; active_request_id: string | null } {
    for (const entry of this.activeStreamsByRequestId.values()) {
      if (
        entry.schoolId === params.actor.schoolId &&
        entry.feature === params.feature &&
        (entry.relatedId === null || entry.relatedId === params.relatedId) &&
        (params.actor.role === 'admin' || entry.personId === params.actor.personId)
      ) {
        return { in_progress: true, active_request_id: entry.requestId }
      }
    }
    return { in_progress: false, active_request_id: null }
  }

  async updateSettings(actor: KaviActor, patch: KaviSettingsPatch) {
    this.assertTutorOrAdmin(actor)
    if (actor.role !== 'admin') {
      throw new KaviAccessError(
        403,
        'INSUFFICIENT_ROLE',
        'Only an account admin can update Kavi account settings.',
      )
    }
    return this.store.updateAccountSettings(actor.schoolId, patch)
  }

  /**
   * Reserves an active stream slot BEFORE opening the HTTP SSE response so a
   * duplicate stream immediately receives HTTP 409 (`DM-23`).
   */
  reserveStreamSlot(params: {
    actor: KaviActor
    feature: KaviStreamFeature
    continueInBackground: boolean
    relatedId?: string | null
  }): {
    requestId: string
    signal: AbortSignal
    notifyClientDisconnected: () => void
    wasExplicitlyCancelled: () => boolean
    release: () => void
  } {
    this.assertTutorOrAdmin(params.actor)
    const slotKey = `${params.actor.schoolId}:${params.actor.personId}:${params.feature}`
    if (this.activeStreamsByUserFeature.has(slotKey)) {
      throw new KaviConcurrencyError(params.feature)
    }

    const requestId = randomUUID()
    const controller = new AbortController()
    const entry: ActiveStreamEntry = {
      requestId,
      schoolId: params.actor.schoolId,
      personId: params.actor.personId,
      feature: params.feature,
      relatedId: params.relatedId ?? null,
      controller,
      continueInBackground: params.continueInBackground,
      explicitCancel: false,
    }

    this.activeStreamsByUserFeature.set(slotKey, entry)
    this.activeStreamsByRequestId.set(requestId, entry)

    return {
      requestId,
      signal: controller.signal,
      notifyClientDisconnected: () => {
        if (!entry.continueInBackground) {
          controller.abort()
        }
      },
      wasExplicitlyCancelled: () => entry.explicitCancel,
      release: () => {
        this.activeStreamsByUserFeature.delete(slotKey)
        this.activeStreamsByRequestId.delete(requestId)
      },
    }
  }

  /**
   * Explicit **Stop** button (`POST /kavi/requests/:id/cancel`, DM-23).
   * Aborts even background-continuable `course_plan` streams immediately.
   */
  async cancelRequest(actor: KaviActor, requestId: string): Promise<{ id: string; status: 'cancelled' }> {
    this.assertTutorOrAdmin(actor)
    const live = this.activeStreamsByRequestId.get(requestId)
    if (live) {
      if (live.schoolId !== actor.schoolId) {
        throw new KaviAccessError(404, 'NOT_FOUND', 'Request not found.')
      }
      if (actor.role !== 'admin' && live.personId !== actor.personId) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot cancel another user’s request.')
      }
      live.explicitCancel = true
      live.controller.abort()
      await this.store.completeRequest({
        school_id: actor.schoolId,
        id: requestId,
        status: 'cancelled',
        failure_code: 'user_cancelled',
      })
      return { id: requestId, status: 'cancelled' }
    }

    const existing = await this.store.getRequest(actor.schoolId, requestId)
    if (!existing) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Request not found.')
    }
    if (actor.role !== 'admin' && existing.requested_by !== actor.personId) {
      throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot cancel another user’s request.')
    }
    if (existing.status === 'running') {
      await this.store.completeRequest({
        school_id: actor.schoolId,
        id: requestId,
        status: 'cancelled',
        failure_code: 'user_cancelled',
      })
    }
    return { id: requestId, status: 'cancelled' }
  }

  /**
   * Reserves an active stream slot AND runs resource authorization + context
   * building BEFORE the HTTP SSE response opens, so 403/404/409 errors return
   * proper HTTP status envelopes instead of failing inside an open 200 stream.
   */
  async prepareFeatureStream<K extends KaviStreamFeature>(params: {
    actor: KaviActor
    feature: K
    input: KaviStreamInputMap[K]
  }): Promise<{
    slot: ReturnType<KaviService['reserveStreamSlot']>
    settings: KaviAccountSettings
    available: boolean
    contextResult: ContextBuildResult | null
  }> {
    const continueInBackground =
      params.feature === 'course_plan' &&
      (params.input as { continue_in_background?: boolean }).continue_in_background !== false

    const inferred = inferRelatedEntityFromInput(params.feature, params.input, params.actor)
    const slot = this.reserveStreamSlot({
      actor: params.actor,
      feature: params.feature,
      continueInBackground,
      relatedId: inferred.relatedId,
    })

    try {
      const settings = await this.store.getAccountSettings(params.actor.schoolId)
      const available =
        this.isWritingConfigured() && isFeatureSwitchEnabled(params.feature, settings)

      // Always run custom context builders first when present so 403/404/409
      // resource authorization runs even when Kavi is switched off (Standard 08:
      // "Provider availability never changes Kanvise's authorization rules.")
      const lessonNotesGrant = canFeatureReadLessonNotes(params.feature)
        ? issueLessonNotesAccessGrant({
            feature: params.feature,
            routeKind: 'stream',
            schoolId: params.actor.schoolId,
            lessonId: (params.input as { lesson_id: string }).lesson_id,
          })
        : null

      const customBuilder = this.contextBuilders.get(params.feature) as
        | KaviContextBuilder<K>
        | undefined
      const contextResult = customBuilder
        ? await customBuilder({
            actor: params.actor,
            input: params.input,
            settings,
            lessonNotesGrant,
          })
        : available
          ? buildDefaultContext(params.feature, params.actor, params.input, lessonNotesGrant)
          : null

      return {
        slot,
        settings,
        available,
        contextResult,
      }
    } catch (err) {
      slot.release()
      throw err
    }
  }

  async runFeatureStream<K extends KaviStreamFeature>(params: {
    actor: KaviActor
    feature: K
    input: KaviStreamInputMap[K]
    callbacks: KaviStreamCallbacks
    fakeScenario?: FakeScenario
    preReservedSlot?: ReturnType<KaviService['reserveStreamSlot']>
    prepared?: Awaited<ReturnType<KaviService['prepareFeatureStream']>>
  }): Promise<void> {
    this.assertTutorOrAdmin(params.actor)

    const continueInBackground =
      params.feature === 'course_plan' &&
      (params.input as { continue_in_background?: boolean }).continue_in_background !== false

    const slot =
      params.prepared?.slot ??
      params.preReservedSlot ??
      this.reserveStreamSlot({
        actor: params.actor,
        feature: params.feature,
        continueInBackground,
      })

    let clientDisconnected = false
    const safeEmit = async (fn: () => Promise<void> | void) => {
      if (clientDisconnected) return
      try {
        await fn()
      } catch {
        clientDisconnected = true
        slot.notifyClientDisconnected()
      }
    }

    const template = getTemplateForFeature(params.feature)
    const configuredModel = resolveWritingModelForFeature(this.config, params.feature)
    const providerName = this.writingProvider?.providerName ?? 'none'
    const fallbackEntity = inferRelatedEntityFromInput(
      params.feature,
      params.input,
      params.actor,
    )

    try {
      const settings =
        params.prepared?.settings ?? (await this.store.getAccountSettings(params.actor.schoolId))
      const isAvailable =
        params.prepared !== undefined
          ? params.prepared.available
          : this.isWritingConfigured() && isFeatureSwitchEnabled(params.feature, settings)

      // 1. Check availability & CFG-K switches (DM-21)
      if (!isAvailable) {
        await this.store.createRequest({
          id: slot.requestId,
          school_id: params.actor.schoolId,
          requested_by: params.actor.personId,
          feature: params.feature,
          route_kind: 'stream',
          read_lesson_notes: false,
          template_id: template.id,
          template_version: template.version,
          provider: providerName,
          model: configuredModel,
          related_type: fallbackEntity.relatedType,
          related_id: fallbackEntity.relatedId,
          status: 'not_available',
          price_table_date: KAVI_PRICE_TABLE_DATE,
        })
        await safeEmit(() =>
          params.callbacks.onError({
            request_id: slot.requestId,
            code: 'KAVI_NOT_AVAILABLE',
            kind: 'not_available',
            error: 'Kavi is switched off or unavailable for this feature.',
            retryable: false,
          }),
        )
        return
      }

      await safeEmit(() =>
        params.callbacks.onStatus({
          request_id: slot.requestId,
          feature: params.feature,
          state: 'preparing',
          clear_items: false,
        }),
      )

      // 2. Build feature context (or reuse prepared pre-stream context)
      let contextResult: ContextBuildResult
      if (params.prepared?.contextResult) {
        contextResult = params.prepared.contextResult
      } else {
        const lessonNotesGrant = canFeatureReadLessonNotes(params.feature)
          ? issueLessonNotesAccessGrant({
              feature: params.feature,
              routeKind: 'stream',
              schoolId: params.actor.schoolId,
              lessonId: (params.input as { lesson_id: string }).lesson_id,
            })
          : null

        const customBuilder = this.contextBuilders.get(params.feature) as
          | KaviContextBuilder<K>
          | undefined
        contextResult = customBuilder
          ? await customBuilder({
              actor: params.actor,
              input: params.input,
              settings,
              lessonNotesGrant,
            })
          : buildDefaultContext(params.feature, params.actor, params.input, lessonNotesGrant)
      }

      if (contextResult.kind === 'not_enough') {
        await this.store.createRequest({
          id: slot.requestId,
          school_id: params.actor.schoolId,
          requested_by: params.actor.personId,
          feature: params.feature,
          route_kind: 'stream',
          read_lesson_notes: false,
          template_id: template.id,
          template_version: template.version,
          provider: providerName,
          model: configuredModel,
          related_type: contextResult.relatedType,
          related_id: contextResult.relatedId,
          status: 'not_enough',
          price_table_date: KAVI_PRICE_TABLE_DATE,
        })
        await safeEmit(() =>
          params.callbacks.onError({
            request_id: slot.requestId,
            code: 'KAVI_NOT_ENOUGH',
            kind: 'not_enough',
            reason_code: contextResult.reason_code,
            error: 'Not enough information yet to generate this draft.',
            retryable: false,
          }),
        )
        return
      }

      // 3. Enforce hard privacy invariant before creating request or calling provider (DM-25)
      const routeKind: KaviRouteKind = 'stream'
      assertPrivacySafePromptContext({
        feature: params.feature,
        routeKind,
        context: contextResult.promptContext,
      })
      const didReadLessonNotes = Boolean(contextResult.readLessonNotes)
      if (didReadLessonNotes && !canFeatureReadLessonNotes(params.feature)) {
        throw new KaviPrivacyViolationError(
          'illegal_lesson_notes_flag',
          `Feature "${params.feature}" attempted to flag readLessonNotes=true.`,
        )
      }

      await this.store.createRequest({
        id: slot.requestId,
        school_id: params.actor.schoolId,
        requested_by: params.actor.personId,
        feature: params.feature,
        route_kind: routeKind,
        read_lesson_notes: didReadLessonNotes,
        template_id: template.id,
        template_version: template.version,
        provider: providerName,
        model: configuredModel,
        related_type: contextResult.relatedType,
        related_id: contextResult.relatedId,
        status: 'running',
        price_table_date: KAVI_PRICE_TABLE_DATE,
      })

      // 4. Call WritingProvider with Zod validation + at most 1 schema-repair retry (DM-22, DM-23)
      const jsonSchema = getProviderJsonSchemaForTemplate(template)
      const effectiveScenario =
        this.config.mode === 'fake' ? params.fakeScenario : undefined

      let totalInputTokens = 0
      let totalOutputTokens = 0
      let usedModel = configuredModel
      let retriedAny = false
      let repairError: string | undefined
      let validatedDraft: KaviDraftMap[K] | null = null

      for (let schemaAttempt = 0; schemaAttempt < 2; schemaAttempt += 1) {
        if (schemaAttempt === 1) {
          retriedAny = true
          await safeEmit(() =>
            params.callbacks.onStatus({
              request_id: slot.requestId,
              feature: params.feature,
              state: 'retrying',
              clear_items: true,
            }),
          )
        }

        const assembled = template.buildPrompt({
          context: contextResult.promptContext,
          settings,
          repairError,
        })

        const providerRes = await this.writingProvider!.streamStructured({
          feature: params.feature,
          model: configuredModel,
          systemPrompt: assembled.systemPrompt,
          userPrompt: assembled.userPrompt,
          images: contextResult.images,
          jsonSchema,
          maxOutputTokens: template.maxOutputTokens,
          temperature: template.temperature,
          signal: slot.signal,
          fakeScenario: effectiveScenario,
          fixtureHints: contextResult.fixtureHints,
        })

        totalInputTokens += providerRes.inputTokens
        totalOutputTokens += providerRes.outputTokens
        usedModel = providerRes.model
        if (providerRes.retriedUpstream) retriedAny = true

        let parsedJson: unknown
        try {
          parsedJson = JSON.parse(providerRes.rawText)
        } catch {
          repairError = 'Output was not valid JSON.'
          continue
        }

        const providerValidated = template.providerOutputSchema.safeParse(parsedJson)
        if (!providerValidated.success) {
          const firstIssue = providerValidated.error.issues[0]
          repairError = `${firstIssue?.path.join('.') || 'root'}: ${firstIssue?.message ?? 'invalid field'}`
          continue
        }

        if (template.finalizeDraft) {
          const finalized = template.finalizeDraft(
            providerValidated.data,
            contextResult.promptContext,
          )
          if (!finalized.ok) {
            if (finalized.kind === 'not_enough') {
              const cost = calculateWritingCostUsd({
                model: usedModel,
                provider: providerName,
                inputTokens: totalInputTokens,
                outputTokens: totalOutputTokens,
              })
              await this.store.completeRequest({
                school_id: params.actor.schoolId,
                id: slot.requestId,
                status: 'not_enough',
                model: usedModel,
                retried: retriedAny,
                failure_code: finalized.reason_code,
                input_tokens: totalInputTokens,
                output_tokens: totalOutputTokens,
                estimated_cost_usd: cost.estimatedCostUsd,
              })
              await safeEmit(() =>
                params.callbacks.onError({
                  request_id: slot.requestId,
                  code: 'KAVI_NOT_ENOUGH',
                  kind: 'not_enough',
                  reason_code: finalized.reason_code,
                  error: 'Kavi could not read enough detail from the submitted work.',
                  retryable: false,
                }),
              )
              return
            }
            repairError = finalized.message
            continue
          }
          validatedDraft = finalized.draft
          break
        }

        const draftChecked = template.draftSchema.safeParse(providerValidated.data)
        if (!draftChecked.success) {
          const firstIssue = draftChecked.error.issues[0]
          repairError = `${firstIssue?.path.join('.') || 'root'}: ${firstIssue?.message ?? 'invalid draft'}`
          continue
        }

        validatedDraft = draftChecked.data as KaviDraftMap[K]
        break
      }

      const cost = calculateWritingCostUsd({
        model: usedModel,
        provider: providerName,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
      })

      if (!validatedDraft) {
        await this.store.completeRequest({
          school_id: params.actor.schoolId,
          id: slot.requestId,
          status: 'failed',
          model: usedModel,
          retried: retriedAny,
          failure_code: 'schema_validation_failed',
          input_tokens: totalInputTokens,
          output_tokens: totalOutputTokens,
          estimated_cost_usd: cost.estimatedCostUsd,
        })
        await safeEmit(() =>
          params.callbacks.onError({
            request_id: slot.requestId,
            code: 'KAVI_COULDNT_GENERATE',
            kind: 'couldnt_generate',
            reason_code: 'schema_validation_failed',
            error: "Kavi couldn't generate a valid draft right now.",
            retryable: true,
          }),
        )
        return
      }

      if (slot.wasExplicitlyCancelled()) {
        await this.store.completeRequest({
          school_id: params.actor.schoolId,
          id: slot.requestId,
          status: 'cancelled',
          model: usedModel,
          retried: retriedAny,
          failure_code: 'user_cancelled',
          input_tokens: totalInputTokens,
          output_tokens: totalOutputTokens,
          estimated_cost_usd: cost.estimatedCostUsd,
        })
        return
      }

      // 5. Persist draft BEFORE emitting `item` / `done` so reload shows saved draft (DM-23)
      const savedDraft = await this.store.createDraft({
        school_id: params.actor.schoolId,
        request_id: slot.requestId,
        feature: params.feature,
        related_type: contextResult.relatedType,
        related_id: contextResult.relatedId,
        output: validatedDraft,
        status: 'ready',
      })

      await this.store.completeRequest({
        school_id: params.actor.schoolId,
        id: slot.requestId,
        status: 'succeeded',
        model: usedModel,
        retried: retriedAny,
        input_tokens: totalInputTokens,
        output_tokens: totalOutputTokens,
        estimated_cost_usd: cost.estimatedCostUsd,
      })

      const streamItems = template.extractStreamItems(validatedDraft, contextResult.promptContext)
      for (let idx = 0; idx < streamItems.length; idx += 1) {
        const descriptor = streamItems[idx]
        await safeEmit(() =>
          params.callbacks.onItem({
            request_id: slot.requestId,
            feature: params.feature,
            index: idx,
            item_kind: descriptor.item_kind,
            item: descriptor.item,
          }),
        )
      }

      if (clientDisconnected && continueInBackground && this.onBackgroundDraftReady) {
        const label =
          typeof contextResult.promptContext.course_name === 'string'
            ? contextResult.promptContext.course_name
            : 'your course'
        await this.onBackgroundDraftReady({
          schoolId: params.actor.schoolId,
          recipientPersonId: params.actor.personId,
          feature: params.feature,
          draftId: savedDraft.id,
          relatedId: contextResult.relatedId,
          targetLabel: label,
        })
        return
      }

      await safeEmit(() =>
        params.callbacks.onDone({
          request_id: slot.requestId,
          draft_id: savedDraft.id,
          feature: params.feature,
          template_id: template.id,
          template_version: template.version,
          model: usedModel,
          draft: validatedDraft,
        }),
      )
    } catch (err) {
      if (
        err instanceof KaviPrivacyViolationError ||
        err instanceof KaviAccessError ||
        err instanceof KaviConflictError
      ) {
        throw err
      }

      if (err instanceof KaviProviderError && err.kind === 'aborted') {
        await this.store.completeRequest({
          school_id: params.actor.schoolId,
          id: slot.requestId,
          status: 'cancelled',
          failure_code: slot.wasExplicitlyCancelled() ? 'user_cancelled' : 'stream_closed',
        })
        return
      }

      const isRateLimited = err instanceof KaviProviderError && err.kind === 'rate_limited'
      const safeFailureCode =
        err instanceof KaviProviderError ? err.safeCode : 'unexpected_kavi_error'

      await this.store.completeRequest({
        school_id: params.actor.schoolId,
        id: slot.requestId,
        status: 'failed',
        failure_code: safeFailureCode,
      })

      await safeEmit(() =>
        params.callbacks.onError({
          request_id: slot.requestId,
          code: isRateLimited ? 'RATE_LIMITED' : 'KAVI_COULDNT_GENERATE',
          kind: isRateLimited ? 'rate_limited' : 'couldnt_generate',
          reason_code: safeFailureCode,
          error: isRateLimited
            ? 'Kavi is busy right now. Please try again shortly.'
            : "Kavi couldn't generate this draft right now.",
          retryable: true,
        }),
      )
    } finally {
      slot.release()
    }
  }

  /**
   * Consent- and duration-gated transcription pipeline core (`DM-24`, `DM-25`).
   * Re-verifies consent, >= 300s duration, and `draft_lesson_summaries` before
   * sending a single byte of audio to Deepgram.
   */
  async transcribeRecordingWithGates(params: {
    schoolId: string
    lessonId: string
    recordingId: string
    recordingVersion: number
    allStudentsConsented: boolean
    durationSeconds: number
    audio: Uint8Array | ReadableStream<Uint8Array>
    contentType: string
    keyterms?: readonly string[]
    deleteAfter?: string | null
    durableJobId?: string | null
    signal?: AbortSignal
    fakeScenario?: FakeScenario
    storeTranscriptPayload?: (result: TranscriptionProviderResult) => Promise<string>
  }): Promise<{
    outcome: 'ready' | 'skipped'
    transcriptRecord: LessonTranscriptRecord
    transcriptText?: string
    transcriptionResult?: TranscriptionProviderResult
  }> {
    const settings = await this.store.getAccountSettings(params.schoolId)

    // Gate 1: All students on the lesson must have recording consent (00 §14d, DM-24, DM-25)
    if (!params.allStudentsConsented) {
      const row = await this.store.upsertLessonTranscript({
        school_id: params.schoolId,
        lesson_id: params.lessonId,
        recording_id: params.recordingId,
        recording_version: params.recordingVersion,
        status: 'skipped',
        skipped_reason: 'consent_missing',
        delete_after: params.deleteAfter ?? null,
      })
      return { outcome: 'skipped', transcriptRecord: row }
    }

    // Gate 2: Recording must be at least 5 minutes (300 seconds) (DM-24, DM-25)
    if (params.durationSeconds < KAVI_RECORDING_MIN_SECONDS) {
      const row = await this.store.upsertLessonTranscript({
        school_id: params.schoolId,
        lesson_id: params.lessonId,
        recording_id: params.recordingId,
        recording_version: params.recordingVersion,
        audio_seconds: params.durationSeconds,
        status: 'skipped',
        skipped_reason: 'too_short',
        delete_after: params.deleteAfter ?? null,
      })
      return { outcome: 'skipped', transcriptRecord: row }
    }

    // Gate 3: Account Kavi summaries switch, accuracy gate, & transcription adapter must be active (12 CFG-K, 20 DM-27)
    if (
      !settings.draft_lesson_summaries ||
      !this.config.recordingSummaryEnabled ||
      !this.transcriptionProvider ||
      this.config.mode === 'off'
    ) {
      const row = await this.store.upsertLessonTranscript({
        school_id: params.schoolId,
        lesson_id: params.lessonId,
        recording_id: params.recordingId,
        recording_version: params.recordingVersion,
        audio_seconds: params.durationSeconds,
        status: 'skipped',
        skipped_reason: 'kavi_off',
        delete_after: params.deleteAfter ?? null,
      })
      return { outcome: 'skipped', transcriptRecord: row }
    }

    const effectiveScenario = this.config.mode === 'fake' ? params.fakeScenario : undefined

    const requestRecord = await this.store.createRequest({
      school_id: params.schoolId,
      requested_by: null,
      feature: 'transcribe_recording',
      route_kind: 'job',
      read_lesson_notes: false,
      template_id: 'transcribe_recording',
      template_version: 1,
      provider: this.transcriptionProvider.providerName,
      model: this.config.transcribeModel,
      related_type: 'lesson',
      related_id: params.lessonId,
      status: 'running',
      price_table_date: KAVI_PRICE_TABLE_DATE,
      durable_job_id: params.durableJobId ?? null,
    })

    try {
      const res = await this.transcriptionProvider.transcribe({
        audio: params.audio,
        contentType: params.contentType,
        model: this.config.transcribeModel,
        language: 'en',
        keyterms: params.keyterms,
        signal: params.signal,
        fakeScenario: effectiveScenario,
      })

      const billedSeconds = res.durationSeconds > 0 ? res.durationSeconds : params.durationSeconds
      const cost = calculateAudioCostUsd({
        model: res.model,
        provider: res.provider,
        audioSeconds: billedSeconds,
      })

      const storageKey = params.storeTranscriptPayload
        ? await params.storeTranscriptPayload(res)
        : null

      await this.store.completeRequest({
        school_id: params.schoolId,
        id: requestRecord.id,
        status: 'succeeded',
        provider: res.provider,
        model: res.model,
        retried: res.retriedUpstream,
        audio_seconds: billedSeconds,
        estimated_cost_usd: cost.estimatedCostUsd,
      })

      const readyRecord = await this.store.upsertLessonTranscript({
        school_id: params.schoolId,
        lesson_id: params.lessonId,
        recording_id: params.recordingId,
        recording_version: params.recordingVersion,
        storage_key: storageKey,
        provider: res.provider,
        model: res.model,
        language: res.language,
        audio_seconds: billedSeconds,
        speaker_count: res.speakerCount,
        status: 'ready',
        delete_after: params.deleteAfter ?? null,
        ready_at: new Date().toISOString(),
      })

      return {
        outcome: 'ready',
        transcriptRecord: readyRecord,
        transcriptText: res.transcript,
        transcriptionResult: res,
      }
    } catch (err) {
      const safeCode = err instanceof KaviProviderError ? err.safeCode : 'transcribe_failed'
      await this.store.completeRequest({
        school_id: params.schoolId,
        id: requestRecord.id,
        status: 'failed',
        failure_code: safeCode,
      })
      await this.store.upsertLessonTranscript({
        school_id: params.schoolId,
        lesson_id: params.lessonId,
        recording_id: params.recordingId,
        recording_version: params.recordingVersion,
        status: 'failed',
        delete_after: params.deleteAfter ?? null,
      })
      throw err
    }
  }

  /**
   * Executes non-streamed background or refresh draft generation (`kavi_summary_draft`,
   * `kavi_suggestion_refresh`) with the exact same privacy guard, Zod schema
   * validation, 1 repair retry (`DM-22`), and USD cost accounting (`DM-27`).
   *
   * Privacy invariant (`DM-25`): `read_lesson_notes` is unconditionally `false`.
   */
  async generateBackgroundDraft<K extends KaviFeature>(params: {
    schoolId: string
    requestedBy?: string | null
    feature: K
    routeKind: Extract<KaviRouteKind, 'job' | 'refresh'>
    relatedType: KaviRelatedEntityType
    relatedId: string
    promptContext: Readonly<Record<string, unknown>>
    fixtureHints?: Readonly<Record<string, unknown>>
    recordingVersion?: number | null
    transcriptId?: string | null
    durableJobId?: string | null
    recordFailedDraftOnTerminalFailure?: boolean
    signal?: AbortSignal
    fakeScenario?: FakeScenario
  }): Promise<
    | { outcome: 'ready'; draftRecord: KaviDraftRecord; draft: KaviDraftMap[K] }
    | { outcome: 'skipped'; reason: 'not_available' | 'feature_disabled' }
  > {
    assertPrivacySafePromptContext({
      feature: params.feature,
      routeKind: params.routeKind,
      context: params.promptContext,
    })

    const settings = await this.store.getAccountSettings(params.schoolId)
    const template = getTemplateForFeature(params.feature)
    const configuredModel = resolveWritingModelForFeature(this.config, params.feature)
    const providerName = this.writingProvider?.providerName ?? 'none'

    if (
      (params.feature === 'summary_from_recording' &&
        (!settings.draft_lesson_summaries || !this.config.recordingSummaryEnabled)) ||
      (params.feature === 'suggestion_cards' && !settings.dashboard_suggestions)
    ) {
      return { outcome: 'skipped', reason: 'feature_disabled' }
    }

    if (!this.isWritingConfigured() || !this.writingProvider) {
      return { outcome: 'skipped', reason: 'not_available' }
    }

    const requestRecord = await this.store.createRequest({
      school_id: params.schoolId,
      requested_by: params.requestedBy ?? null,
      feature: params.feature,
      route_kind: params.routeKind,
      read_lesson_notes: false,
      template_id: template.id,
      template_version: template.version,
      provider: providerName,
      model: configuredModel,
      related_type: params.relatedType,
      related_id: params.relatedId,
      status: 'running',
      price_table_date: KAVI_PRICE_TABLE_DATE,
      durable_job_id: params.durableJobId ?? null,
    })

    const jsonSchema = getProviderJsonSchemaForTemplate(template)
    const effectiveScenario = this.config.mode === 'fake' ? params.fakeScenario : undefined
    const maxSchemaAttempts = 2

    let totalInputTokens = 0
    let totalOutputTokens = 0
    let retriedAny = false
    let usedModel = configuredModel
    let repairError: string | undefined
    let validatedDraft: KaviDraftMap[K] | null = null

    try {
      for (let attempt = 1; attempt <= maxSchemaAttempts; attempt += 1) {
        if (attempt > 1) retriedAny = true

        const assembled = template.buildPrompt({
          context: params.promptContext,
          settings,
          repairError,
        })

        const providerRes = await this.writingProvider.generateStructured({
          feature: params.feature,
          model: configuredModel,
          systemPrompt: assembled.systemPrompt,
          userPrompt: assembled.userPrompt,
          jsonSchema,
          maxOutputTokens: template.maxOutputTokens,
          temperature: template.temperature,
          signal: params.signal,
          fakeScenario: effectiveScenario,
          fixtureHints: params.fixtureHints,
        })

        totalInputTokens += providerRes.inputTokens
        totalOutputTokens += providerRes.outputTokens
        usedModel = providerRes.model
        if (providerRes.retriedUpstream) retriedAny = true

        let parsedJson: unknown
        try {
          parsedJson = JSON.parse(providerRes.rawText)
        } catch {
          repairError = 'Output was not valid JSON.'
          continue
        }

        const providerValidated = template.providerOutputSchema.safeParse(parsedJson)
        if (!providerValidated.success) {
          const firstIssue = providerValidated.error.issues[0]
          repairError = `${firstIssue?.path.join('.') || 'root'}: ${firstIssue?.message ?? 'invalid field'}`
          continue
        }

        if (template.finalizeDraft) {
          const finalized = template.finalizeDraft(providerValidated.data, params.promptContext)
          if (!finalized.ok) {
            if (finalized.kind === 'not_enough') {
              repairError = finalized.reason_code
              continue
            }
            repairError = finalized.message
            continue
          }
          validatedDraft = finalized.draft
          break
        }

        const draftChecked = template.draftSchema.safeParse(providerValidated.data)
        if (!draftChecked.success) {
          const firstIssue = draftChecked.error.issues[0]
          repairError = `${firstIssue?.path.join('.') || 'root'}: ${firstIssue?.message ?? 'invalid draft'}`
          continue
        }

        validatedDraft = draftChecked.data as KaviDraftMap[K]
        break
      }

      const cost = calculateWritingCostUsd({
        model: usedModel,
        provider: providerName,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
      })

      if (!validatedDraft) {
        await this.store.completeRequest({
          school_id: params.schoolId,
          id: requestRecord.id,
          status: 'failed',
          model: usedModel,
          retried: retriedAny,
          failure_code: 'schema_validation_failed',
          input_tokens: totalInputTokens,
          output_tokens: totalOutputTokens,
          estimated_cost_usd: cost.estimatedCostUsd,
        })
        if (params.recordFailedDraftOnTerminalFailure) {
          await this.store.createDraft({
            school_id: params.schoolId,
            request_id: requestRecord.id,
            feature: params.feature,
            related_type: params.relatedType,
            related_id: params.relatedId,
            recording_version: params.recordingVersion ?? null,
            transcript_id: params.transcriptId ?? null,
            output: {},
            status: 'failed',
          })
        }
        throw new KaviProviderError({
          kind: 'invalid_response',
          safeCode: 'schema_validation_failed',
          message: `Kavi background draft failed schema validation (${repairError ?? 'invalid'}).`,
          retryable: true,
        })
      }

      const savedDraft = await this.store.createDraft({
        school_id: params.schoolId,
        request_id: requestRecord.id,
        feature: params.feature,
        related_type: params.relatedType,
        related_id: params.relatedId,
        recording_version: params.recordingVersion ?? null,
        transcript_id: params.transcriptId ?? null,
        output: validatedDraft,
        status: 'ready',
      })

      await this.store.completeRequest({
        school_id: params.schoolId,
        id: requestRecord.id,
        status: 'succeeded',
        model: usedModel,
        retried: retriedAny,
        input_tokens: totalInputTokens,
        output_tokens: totalOutputTokens,
        estimated_cost_usd: cost.estimatedCostUsd,
      })

      return {
        outcome: 'ready',
        draftRecord: savedDraft,
        draft: validatedDraft,
      }
    } catch (err) {
      if (err instanceof KaviProviderError && err.safeCode === 'schema_validation_failed') {
        throw err
      }
      const safeCode = err instanceof KaviProviderError ? err.safeCode : 'unexpected_kavi_error'
      await this.store.completeRequest({
        school_id: params.schoolId,
        id: requestRecord.id,
        status: 'failed',
        failure_code: safeCode,
      })
      if (params.recordFailedDraftOnTerminalFailure) {
        await this.store.createDraft({
          school_id: params.schoolId,
          request_id: requestRecord.id,
          feature: params.feature,
          related_type: params.relatedType,
          related_id: params.relatedId,
          recording_version: params.recordingVersion ?? null,
          transcript_id: params.transcriptId ?? null,
          output: {},
          status: 'failed',
        })
      }
      throw err
    }
  }

  async getLatestDraftWithState(params: {
    actor: KaviActor
    feature: KaviFeature
    relatedType: KaviRelatedEntityType
    relatedId: string
  }) {
    this.assertTutorOrAdmin(params.actor)
    if (this.authorizeRelatedResource) {
      await this.authorizeRelatedResource({
        actor: params.actor,
        relatedType: params.relatedType,
        relatedId: params.relatedId,
      })
    }
    const draft = await this.store.getLatestDraft({
      schoolId: params.actor.schoolId,
      feature: params.feature,
      relatedType: params.relatedType,
      relatedId: params.relatedId,
    })

    if (params.feature !== 'summary_from_recording' || params.relatedType !== 'lesson') {
      return { draft }
    }

    if (draft) {
      return { recording_state: 'ready' as const, draft }
    }

    const latestRecDraft = await this.store.getLatestRecordingDraft({
      schoolId: params.actor.schoolId,
      lessonId: params.relatedId,
    })
    if (latestRecDraft?.status === 'failed') {
      return { recording_state: 'failed' as const, draft: null }
    }

    const transcript = await this.store.getLatestLessonTranscript(
      params.actor.schoolId,
      params.relatedId,
    )
    if (!transcript) {
      return { recording_state: 'none' as const, draft: null }
    }
    if (transcript.status === 'skipped') {
      const mapped =
        transcript.skipped_reason === 'consent_missing'
          ? ('no_consent' as const)
          : transcript.skipped_reason === 'too_short'
            ? ('too_short' as const)
            : ('kavi_off' as const)
      return { recording_state: mapped, draft: null }
    }
    if (transcript.status === 'failed') {
      return { recording_state: 'failed' as const, draft: null }
    }
    return { recording_state: 'preparing' as const, draft: null }
  }

  async updateDraftStatus(params: {
    actor: KaviActor
    draftId: string
    status: Extract<KaviDraftStatus, 'used' | 'partly_used' | 'discarded'>
  }): Promise<KaviDraftRecord> {
    this.assertTutorOrAdmin(params.actor)
    const existing = await this.store.getDraft(params.actor.schoolId, params.draftId)
    if (!existing) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Draft not found.')
    }
    if (this.authorizeRelatedResource) {
      await this.authorizeRelatedResource({
        actor: params.actor,
        relatedType: existing.related_type,
        relatedId: existing.related_id,
      })
    }
    const updated = await this.store.updateDraftStatus({
      schoolId: params.actor.schoolId,
      draftId: params.draftId,
      status: params.status,
      usedBy: params.actor.personId,
    })
    if (!updated) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Draft not found.')
    }
    trackForProfile('kavi_draft_resolved', params.actor.personId, {
      account_id: params.actor.schoolId,
      feature: updated.feature,
      outcome: params.status === 'used' ? 'kept' : params.status === 'partly_used' ? 'edited' : 'discarded',
    })
    return updated
  }

  async getReadySuggestions(params: {
    actor: KaviActor
    scope: 'dashboard' | 'student'
    studentId?: string
  }): Promise<{ draft_id: string | null; cards: KaviSuggestionCardDraft[] }> {
    this.assertTutorOrAdmin(params.actor)
    const settings = await this.store.getAccountSettings(params.actor.schoolId)
    if (!this.isWritingConfigured() || (params.scope === 'dashboard' && !settings.dashboard_suggestions)) {
      return { draft_id: null, cards: [] }
    }

    let visibleCourseIds: readonly string[] | null = null
    if (params.scope === 'student' && params.studentId && this.authorizeStudentSuggestions) {
      const auth = await this.authorizeStudentSuggestions(params.actor, params.studentId)
      visibleCourseIds = auth.visibleCourseIds
    }

    const relatedType: KaviRelatedEntityType = params.scope === 'student' ? 'student' : 'account'
    const relatedId =
      params.scope === 'student' && params.studentId ? params.studentId : params.actor.personId

    const draft = await this.store.getLatestDraft({
      schoolId: params.actor.schoolId,
      feature: 'suggestion_cards',
      relatedType,
      relatedId,
    })
    if (!draft) return { draft_id: null, cards: [] }

    const output = draft.output as { cards?: KaviSuggestionCardDraft[] } | null
    const rawCards = Array.isArray(output?.cards) ? output.cards : []
    const cards =
      visibleCourseIds !== null && this.filterStudentSuggestionCards
        ? this.filterStudentSuggestionCards(rawCards, visibleCourseIds)
        : rawCards

    return {
      draft_id: cards.length > 0 || rawCards.length === 0 ? draft.id : null,
      cards,
    }
  }

  async submitFeedback(params: {
    actor: KaviActor
    body: KaviFeedbackCreate
  }): Promise<KaviFeedbackRecord> {
    this.assertTutorOrAdmin(params.actor)

    let templateId = 'rule_card'
    let templateVersion = 1

    if (params.body.draft_id) {
      const draft = await this.store.getDraft(params.actor.schoolId, params.body.draft_id)
      if (!draft) {
        throw new KaviAccessError(404, 'NOT_FOUND', 'Draft not found.')
      }
      if (this.authorizeRelatedResource) {
        await this.authorizeRelatedResource({
          actor: params.actor,
          relatedType: draft.related_type,
          relatedId: draft.related_id,
        })
      }
      const req = await this.store.getRequest(params.actor.schoolId, draft.request_id)
      if (req) {
        templateId = req.template_id
        templateVersion = req.template_version
      } else {
        const tpl = getTemplateForFeature(draft.feature)
        templateId = tpl.id
        templateVersion = tpl.version
      }
    }

    return this.store.createFeedback({
      school_id: params.actor.schoolId,
      draft_id: params.body.draft_id ?? null,
      rule_card_key: params.body.rule_card_key ?? null,
      feature: params.body.feature,
      template_id: templateId,
      template_version: templateVersion,
      person_id: params.actor.personId,
      rating: params.body.rating,
      reason_chip: params.body.reason_chip ?? null,
      comment: params.body.text ?? null,
    })
  }
}
