# Kavi — Frontend Integration Handoff Guide

**Status:** Ready for Frontend (`web/`) Integration (29 Nov 2026)  
**Backend Router:** `api/src/routes/kavi.ts` (mounted at `/kavi` in `api/src/index.ts`)  
**Canonical Schemas & Types:** `api/src/kavi/contracts.ts`  
**Companion Spec & DB Migration Reference:** `docs/design/kavi/contract.md`  
**Standards Followed:** `03-auth-authorization-tenancy.md`, `05-backend-api.md`, `06-frontend.md`, `08-integrations-storage-async.md`

---

## 1. What Has Been Completed on the Backend (`api/`)

The entire Kavi backend is implemented, tested, and mounted at `/kavi` without touching `web/`:

1. **Unified `/kavi` HTTP & SSE Surface (9 routes covering all 12 Kavi features):**
   - Feature availability + `CFG-K` settings (`GET /kavi/availability`, `PATCH /kavi/settings`).
   - Single typed SSE streaming endpoint (`POST /kavi/:feature/stream`) for all **11 interactive tutor features**, emitting only Zod-validated items (`status` → `item` → `done` | `error`) — never raw partial JSON tokens.
   - Instant **Stop** cancellation (`POST /kavi/requests/:id/cancel`) paired with an exposed `X-Kavi-Request-Id` response header so cancellation works even before the first SSE chunk parses.
   - Reload recovery, live `in_progress` detection, and recording-summary status polling (`GET /kavi/drafts/latest`).
   - Draft adoption tracking (`PATCH /kavi/drafts/:id/status` → `used` | `partly_used` | `discarded`).
   - Non-blocking ahead-of-time & on-demand suggestion cards (`GET /kavi/suggestions`, `POST /kavi/suggestions/refresh`).
   - Tutor thumbs-up / thumbs-down / `not_now` feedback on both Kavi `draft_id`s and deterministic `rule_card_key`s (`POST /kavi/feedback`).
2. **Background Recording → Lesson Summary Pipeline (Feature #6):**
   - Consented PlugNMeet recordings (`>= 5` minutes) automatically enqueue `kavi_transcribe` (Deepgram `nova-3` with `mip_opt_out=true` and diarized utterances) → `kavi_summary_draft`, then send tutor notification **`NTF-305` (`kavi_draft_ready`)** linking to `/lessons/:lessonId/summary`.
3. **Ahead-of-Time Dashboard Suggestions (`kavi_suggestion_refresh`):**
   - Completing a lesson summary, marking homework, or finishing a starting check enqueues background suggestion generation scoped per tutor (`related_type: 'account', related_id: personId`) so agency tutors never see cards for courses they do not teach.
4. **Hard Server-Side Safety & Privacy Walls:**
   - **Tutor/Admin only:** Students (`learner` role) receive `403 INSUFFICIENT_ROLE` on every `/kavi/*` route.
   - **Private notes protection:** `student_notes` is never queried anywhere in Kavi. `lesson_notes` is read **only** by `POST /kavi/summary_from_notes/stream` on explicit tutor action.
   - **Human-in-the-loop outputs:** Kavi schemas forbid pre-ticked checkboxes, numerical homework scores/marks, student pass/fail decisions, or pre-selected module replacements. Nothing changes student-visible records until the tutor saves/confirms via normal domain endpoints.
5. **Legacy AI Routes Retired (`410 Gone`):**
   - `POST /mocks/import/*` now returns `410` (`code: "MOCK_IMPORT_RETIRED"`). Remove or hide legacy PDF mock-import triggers in `web/`.
   - `GET | POST | PATCH /live-classes/:id/recap*` now returns `410` (`code: "RECAP_ROUTE_RETIRED"`). Replace live-class recap panels in `web/` with Kavi Lesson Summary (`GET /kavi/drafts/latest?feature=summary_from_recording&related_type=lesson&related_id=<lessonId>` and `POST /kavi/summary_from_notes/stream`).
6. **Multi-Provider Support + `$0` Deterministic Fake Mode:**
   - Supports Anthropic (`claude-haiku-5-5`), Groq (`qwen/qwen3.8-27b`), OpenAI (`gpt-5-mini`), OpenRouter, plus a zero-cost `KAVI_PROVIDER_MODE=fake` mode with fault-injection headers for frontend development and Playwright/Vitest tests.

> [!IMPORTANT]
> **Database Migration Prerequisite:** Before testing against a live Supabase database, ensure the Lead Developer has applied the Kavi tables and columns specified in `docs/design/kavi/contract.md` (§5.1–§5.8: `kavi_requests`, `kavi_transcripts`, `kavi_drafts`, `kavi_feedback`, `kavi_usage`, `schools.kavi_settings`, and `live_classes` recording consent columns).

---

## 2. Zero-Cost Local Frontend Development (`KAVI_PROVIDER_MODE=fake`)

You do **not** need paid AI API keys to build or test the Kavi UI in `web/`. Set the following in `api/.env`:

```dotenv
KAVI_PROVIDER_MODE=fake
KAVI_FAKE_TICK_MS=120
KAVI_RECORDING_SUMMARY_ENABLED=true
```

When `KAVI_PROVIDER_MODE=fake`, every `/kavi/*` route runs through the exact same auth, Zod validation, SSE framing, and draft persistence pipeline using realistic British-English tutoring fixtures at **`$0` cost**.

To test every UI edge case deterministically from the browser or tests, pass the `X-Kavi-Fake-Scenario` request header on `POST /kavi/:feature/stream` or `POST /kavi/suggestions/refresh`:

| `X-Kavi-Fake-Scenario` | Simulated Backend Behavior | UI State to Verify |
| :--- | :--- | :--- |
| `happy` *(default)* | Streams valid items (`120ms` apart) and emits `done` | Normal streaming skeleton → progressive item cards → confirmation bar |
| `retry_once` | Fails schema check once (`status` with `state: "retrying", clear_items: true`), then succeeds | Clears partial items cleanly without flickering error UI, then renders final items |
| `slow` | Streams slowly (~`800ms` per tick) | **Stop** button (`POST /kavi/requests/:id/cancel`) + `409` duplicate-click guard |
| `unreadable_work` | Vision model flags blurry photo on `homework_feedback` | `event: error` (`kind: "not_enough", reason_code: "unreadable_work"`) |
| `couldnt_generate` | Both attempts fail validation / upstream 5xx | `event: error` (`kind: "couldnt_generate", retryable: true`) — preserves tutor input |
| `rate_limited` | Upstream provider returns `429` | `event: error` (`kind: "rate_limited", retryable: true`) — calm "try again shortly" message |

---

## 3. Standard `web/` Client Setup (`06-frontend.md`)

Per `docs/engineering/standards/06-frontend.md`:
- **All JSON calls** (`/kavi/availability`, `/kavi/settings`, `/kavi/drafts/latest`, `/kavi/drafts/:id/status`, `/kavi/requests/:id/cancel`, `/kavi/suggestions`, `/kavi/suggestions/refresh`, `/kavi/feedback`) use `apiRequest` from `@/lib/api-request`.
- **All SSE calls** (`POST /kavi/:feature/stream`) use `authenticatedApiFetch` from `@/lib/authenticated-fetch` (never `new EventSource(...)`, because `EventSource` only supports `GET` and cannot attach `Authorization: Bearer` or `X-Kanvise-Account-Id`).
- **CORS headers are already exposed:** `api/src/index.ts` exposes both `X-Request-Id` and `X-Kavi-Request-Id` to browser `fetch()` calls.

### 3.1 TanStack Query Key Factory (`web/src/lib/kavi-query-keys.ts` pattern)

Always include `activeAccountId` in every query key so account switches never leak cached Kavi state across schools/agencies:

```ts
export const kaviQueryKeys = {
  all: (accountId: string | null) => ['kavi', accountId] as const,
  availability: (accountId: string | null) =>
    ['kavi', accountId, 'availability'] as const,
  latestDraft: (
    accountId: string | null,
    feature: string,
    relatedType: string,
    relatedId: string,
  ) => ['kavi', accountId, 'draft', feature, relatedType, relatedId] as const,
  suggestions: (
    accountId: string | null,
    scope: 'dashboard' | 'student',
    studentId?: string,
  ) => ['kavi', accountId, 'suggestions', scope, studentId ?? 'all'] as const,
}
```

### 3.2 Drop-In SSE Stream Client + Stop Helper (`authenticatedApiFetch`)

Pre-stream failures (`400` invalid input, `401` session expired, `403` learner/unassigned course, `404` wrong account, `409` stream already running) return standard JSON error responses **before** opening the SSE stream, so `parseApiResponse` handles them identically to every other Hono endpoint.

Once HTTP `200 text/event-stream` opens, read frames from `response.body`:

```ts
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { apiRequest, parseApiResponse } from '@/lib/api-request'

export interface KaviStreamHandlers<TDraft = unknown> {
  onRequestId?: (requestId: string) => void
  onStatus?: (ev: {
    request_id: string
    feature: string
    state: 'preparing' | 'retrying'
    clear_items: boolean
    expected_items?: number
    completed_items?: number
  }) => void
  onItem?: (ev: {
    request_id: string
    feature: string
    index: number
    item_kind: string
    item: unknown
  }) => void
  onDone?: (ev: {
    request_id: string
    draft_id: string
    feature: string
    model: string
    draft: TDraft
  }) => void
  onError?: (ev: {
    request_id: string
    code: string
    kind: 'not_enough' | 'couldnt_generate' | 'not_available' | 'conflict' | 'rate_limited'
    error: string
    reason_code?: string
    retryable: boolean
  }) => void
}

export async function streamKaviFeature<TDraft = unknown>(params: {
  apiBaseUrl: string
  feature: string
  body: Record<string, unknown>
  signal?: AbortSignal
  fakeScenario?: string
  handlers: KaviStreamHandlers<TDraft>
}): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (params.fakeScenario) {
    headers['X-Kavi-Fake-Scenario'] = params.fakeScenario
  }

  const response = await authenticatedApiFetch(
    `${params.apiBaseUrl}/kavi/${params.feature}/stream`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(params.body),
      signal: params.signal,
    },
  )

  if (!response.ok) {
    // Throws typed ApiRequestError (400, 401, 403, 404, 409 KAVI_STREAM_IN_PROGRESS)
    await parseApiResponse(response, 'Kavi could not start drafting right now.')
    return
  }

  const headerRequestId = response.headers.get('X-Kavi-Request-Id')
  if (headerRequestId) {
    params.handlers.onRequestId?.(headerRequestId)
  }

  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const processBlock = (block: string) => {
    const trimmed = block.trim()
    if (!trimmed) return
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (dataLines.length === 0) return
    const payload = JSON.parse(dataLines.join('\n'))

    if (eventName === 'status') {
      params.handlers.onRequestId?.(payload.request_id)
      params.handlers.onStatus?.(payload)
    } else if (eventName === 'item') {
      params.handlers.onItem?.(payload)
    } else if (eventName === 'done') {
      params.handlers.onDone?.(payload)
    } else if (eventName === 'error') {
      params.handlers.onError?.(payload)
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split(/\r?\n\r?\n/)
      buffer = parts.pop() ?? ''
      for (const part of parts) processBlock(part)
    }
    if (buffer.trim()) processBlock(buffer)
  } finally {
    reader.releaseLock()
  }
}

/** Explicit Stop button: call this AND abort your local AbortController. */
export async function stopKaviRequest(apiBaseUrl: string, requestId: string) {
  return apiRequest<{ data: { id: string; status: 'cancelled' } }>(
    `${apiBaseUrl}/kavi/requests/${requestId}/cancel`,
    'Could not stop Kavi request.',
    { method: 'POST' },
  )
}
```

> [!TIP]
> **Critical UI Rules During Streaming:**
> 1. **When `status.clear_items === true`:** Reset your local `streamedItems` array to `[]` while keeping the loading indicator visible (this happens if attempt 1 failed Zod validation and Kavi automatically ran its single repair retry).
> 2. **Explicit Stop vs Closing Dialog on `course_plan`:** `course_plan` defaults to `continue_in_background: true`. If the tutor closes the modal or navigates away **without** clicking **Stop**, do *not* call `/cancel` — Kavi will finish in the background and trigger notification **`NTF-305` ("Kavi's plan is ready")**. Only call `stopKaviRequest()` when the tutor explicitly clicks **Stop**.

---

## 4. Complete Endpoint Reference (All 9 Routes)

### 4.1 `GET /kavi/availability`
Fetch once per session/account in your dashboard shell (`staleTime: 60_000`). Pre-computes every feature's effective availability so components never have to combine server flags and `CFG-K` toggles manually.

```json
{
  "data": {
    "configured": true,
    "transcription_configured": true,
    "can_manage_settings": true,
    "features": {
      "course_plan": true,
      "regenerate_untouched_modules": true,
      "starting_check_questions": true,
      "suggested_topic_order": true,
      "lesson_plan": true,
      "summary_from_recording": true,
      "summary_from_notes": true,
      "homework_suggestion": true,
      "homework_feedback": true,
      "quiz_questions": true,
      "ask_kavi": true,
      "suggestion_cards": true
    },
    "settings": {
      "writing_style": "structured",
      "language": "en-GB",
      "level_scheme": "none",
      "audience": "both",
      "draft_lesson_summaries": true,
      "dashboard_suggestions": true,
      "read_handed_in_work": true
    }
  }
}
```
- `can_manage_settings` is `true` for `admin` (solo tutors & agency admins) and `false` for agency `tutor`s (render Settings → Kavi as read-only when `false`).

---

### 4.2 `PATCH /kavi/settings`
Admin / solo tutor only (`403 INSUFFICIENT_ROLE` for agency tutors). Partial update (`>= 1` field required):

```json
{
  "writing_style": "detailed" | "structured" | "concise",
  "level_scheme": "none" | "jss_ss" | "year_1_13" | "grade_1_12",
  "draft_lesson_summaries": true,
  "dashboard_suggestions": true,
  "read_handed_in_work": true
}
```
*(Note: `audience` comes from the account's Teaching Profile `CFG-T`, and `language` is fixed to `"en-GB"` in v1.)*  
On `200`, invalidate `kaviQueryKeys.availability(accountId)` and `kaviQueryKeys.suggestions(accountId, 'dashboard')`.

---

### 4.3 `GET /kavi/drafts/latest`
Used on mount for **reload recovery** (e.g. tutor generated a draft or started a background `course_plan`, refreshed the page, and hasn't applied/discarded it yet) AND for **polling `summary_from_recording`**.

Query parameters (all required):
- `feature`: any of the 12 `KaviFeature` names
- `related_type`: `'course' | 'lesson' | 'homework' | 'submission' | 'quiz' | 'starting_check' | 'student' | 'account'`
- `related_id`: UUID of the entity

**Response (`200`):**
```json
{
  "data": {
    "recording_state": "ready",
    "in_progress": false,
    "active_request_id": null,
    "draft": {
      "id": "91a8c300-...",
      "request_id": "6f9d2b10-...",
      "feature": "summary_from_recording",
      "related_type": "lesson",
      "related_id": "44444444-...",
      "recording_version": 1,
      "transcript_id": "77777777-...",
      "output": { "...feature draft object..." },
      "draft": { "...same feature draft object (alias of output)..." },
      "status": "ready",
      "expires_at": "2026-12-29T18:00:00.000Z",
      "created_at": "2026-11-29T18:00:00.000Z"
    }
  }
}
```
- `recording_state` is present when `feature=summary_from_recording&related_type=lesson`:
  - `'preparing'` — poll every `4–5s` (`refetchInterval: (q) => q.state.data?.data.in_progress ? 4000 : false`)
  - `'ready'` — show the pre-filled review draft (`data.draft.draft`)
  - `'no_consent'` — at least one student did not consent to recording AI processing; hide/explain calmly and offer `summary_from_notes`
  - `'too_short'` — recording was `< 5` minutes (`300s`)
  - `'kavi_off'` — `draft_lesson_summaries` or server flag was off when the recording arrived
  - `'failed'` — transcription or drafting failed; tutor writes manually or drafts from lesson notes
  - `'none'` — no recording received yet
- For interactive features (especially `course_plan`), if `in_progress === true`, Kavi is still finishing in the background: show the preparing state with a **Stop** button wired to `active_request_id` and poll every `2–3s` until `in_progress` becomes `false`.

---

### 4.4 `PATCH /kavi/drafts/:id/status`
Call this right after the tutor acts on a Kavi draft so Kanvise measures real adoption (`DM-28`):
- Tutor applies the draft untouched → `{ "status": "used" }`
- Tutor edits items/text or keeps only part of the draft before saving → `{ "status": "partly_used" }`
- Tutor clicks **Discard** / **Start over** → `{ "status": "discarded" }` *(once discarded, `GET /kavi/drafts/latest` returns `draft: null`)*

---

### 4.5 `GET /kavi/suggestions` & `POST /kavi/suggestions/refresh`
- **Dashboard (`03 DB-06`):** Call `GET /kavi/suggestions?scope=dashboard` on load. It returns `{ "data": { "draft_id": uuid | null, "cards": KaviSuggestionCardDraft[] } }` immediately from pre-generated cache without calling an LLM or slowing down dashboard load.
  - **Important UX rule (`03 DB-06`):** If `cards` is `[]` or the request fails, **never show an error card** — deterministic rule cards still render normally.
- **Student Page (`06 STU-05`):** Call `GET /kavi/suggestions?scope=student&student_id=<uuid>`, or call `POST /kavi/suggestions/refresh` with `{ "scope": "student", "student_id": "<uuid>", "max_cards": 3, "mode": "sync" }` (or stream via `POST /kavi/suggestion_cards/stream`).

---

### 4.6 `POST /kavi/feedback`
Works for **both** Kavi drafts (`draft_id`) and deterministic rule cards (`rule_card_key`) — provide **exactly one** of `draft_id` or `rule_card_key`:

```json
{
  "draft_id": "91a8c300-...",
  "feature": "lesson_plan",
  "rating": "down",
  "reason_chip": "wrong_level",
  "text": "Optional tutor comment up to 500 chars"
}
```
- `rating`: `'up' | 'down' | 'not_now'` (`'not_now'` is used when dismissing suggestion/rule cards)
- `reason_chip` *(optional)*: `'wrong_facts' | 'not_what_we_did' | 'wrong_level' | 'too_long' | 'already_planned' | 'not_accurate' | 'not_relevant' | 'other'`

---

## 5. All 12 Kavi Features — Payloads, Stream Items, & Output Shapes

> **Strict Input Rule:** Every `POST /kavi/:feature/stream` body is validated with `z.strictObject`. Do **not** include extra keys (`school_id`, `role`, `notes`, etc.) or Hono will return `400 VALIDATION_ERROR`.

| # | Feature (`:feature`) | Screen / Spec | `related_type` (`drafts/latest`) | Request Body | Stream `item_kind`(s) | `not_enough` `reason_code`(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `course_plan` | Course Plan (`04 CRS-06`) | `course` | `{ course_id, prompt, level?, continue_in_background? }` | `module` | `prompt_too_short` (`< 20` chars or `< 3` words) |
| **2** | `regenerate_untouched_modules` | Tidy Plan (`04 CRS-04`) | `course` | `{ course_id, guidance? }` | `module_proposal` | `no_untouched_modules` |
| **3** | `starting_check_questions` | Starting Check (`04 DIAG-P`) | `course` | `{ course_id, topic_ids, regenerate_single?: { topic_id, question_index: 1\|2, avoid_stems? } }` | `skipped_topic`, `question` | `topics_lack_detail` (all topics lacked objectives) |
| **4** | `suggested_topic_order` | Check Results (`04 DIAG-R`) | `starting_check` | `{ starting_check_id, attempt_id }` | `topic_order` | `attempt_not_finished`, `no_topics_need_teaching` |
| **5** | `lesson_plan` | Lesson Prep (`05 LP-01`) | `lesson` | `{ lesson_id, extra_context? }` | `lesson_plan_section` | `no_lesson_context` |
| **6** | `summary_from_recording` | Lesson Summary (`08 SM-01`) | `lesson` | *(Background webhook job — poll `GET /kavi/drafts/latest`)* | *(N/A — background)* | `recording_state`: `no_consent`, `too_short`, `kavi_off` |
| **7** | `summary_from_notes` | Lesson Summary (`08 SM-01`) | `lesson` | `{ lesson_id }` | `summary_section`, `homework_suggestion` | `empty_lesson_notes`, `lesson_notes_too_short` (`< 20` chars) |
| **8** | `homework_suggestion` | Set Homework (`10 HW-01`) | `lesson` | `{ lesson_id, summary_draft_id? }` | `homework_suggestion` | `no_lesson_context` |
| **9** | `homework_feedback` | Mark Homework (`10 HW-05`) | `submission` | `{ homework_id, submission_id }` | `homework_feedback` | `empty_submission`, `unsupported_attachment`, `unreadable_work` |
| **10** | `quiz_questions` | Quiz Builder (`11 QZ-01`) | `course` | `{ course_id, topic_ids, count?: 1\|5\|10\|15, difficulty?: "easier"\|"mixed"\|"harder", regenerate_single?: { topic_id, avoid_stems? } }` | `skipped_topic`, `question` | `topics_lack_detail` |
| **11** | `ask_kavi` | Student Page (`06 STU-05`) | `student` | `{ student_id, question, course_id? }` | `answer`, `suggestion_card` | `fewer_than_two_summaries` |
| **12** | `suggestion_cards` | Dashboard / Student (`03 DB-06`) | `account` *(personId)* or `student` | `{ scope: "dashboard"\|"student", student_id?, course_id?, max_cards?: 1..3 }` | `suggestion_card` | `fewer_than_two_summaries`, `insufficient_teaching_history` |

### Exact `done.draft` (and `drafts/latest` `draft.draft`) Shapes

```ts
// 1. course_plan
interface CoursePlanDraft {
  modules: Array<{
    title: string
    description: string
    why_this_order: string
    topics: Array<{ title: string; objectives: string[] }>
  }>
}

// 2. regenerate_untouched_modules
// UI rule: Render explicit Replace / Keep radio or toggle per module (none pre-selected!)
interface RegenerateUntouchedModulesDraft {
  kept_module_count: number
  modules: Array<{
    source_module_id: string
    original_title: string
    replacement: CoursePlanDraft['modules'][number]
  }>
}

// 3. starting_check_questions
// UI rule: Kavi returns 4 distinct options (correct_index 0..3). Student UI appends 5th "Not sure" option automatically.
interface StartingCheckQuestionsDraft {
  questions: Array<{
    topic_id: string
    question_index: 1 | 2
    stem: string
    options: [string, string, string, string]
    correct_index: 0 | 1 | 2 | 3
  }>
  skipped_topics: Array<{
    topic_id: string
    topic_title: string
    reason_code: 'topic_lacks_detail'
  }>
}

// 4. suggested_topic_order
interface SuggestedTopicOrderDraft {
  ordered_topic_ids: string[]
  summary_line: string
  rationale: string
}

// 5. lesson_plan
interface LessonPlanDraft {
  objectives: string[]
  timed_structure: Array<{ title: string; minutes: number; details: string }>
  activities: string[]
  check_for_understanding: string[]
}

// 6 & 7. summary_from_recording & summary_from_notes
// UI rule: covered_topic_picks are UN-TICKED suggestions; tutor ticks covered topics & chooses Got it / Needs more work.
interface LessonSummaryDraft {
  covered_topic_picks: Array<{
    topic_id: string | null
    label: string
    evidence: string
  }>
  what_went_well: string
  what_to_work_on: string
  student_work_on_overrides: Array<{
    student_id: string
    what_to_work_on: string
  }>
  homework_suggestion: HomeworkSuggestionDraft | null
}

// 8. homework_suggestion
interface HomeworkSuggestionDraft {
  title: string
  instructions: string
  topic_ids: string[]
}

// 9. homework_feedback
// UI rule: Plain constructive feedback text only — never contains a score/mark. Tutor sets mark & status separately.
interface HomeworkFeedbackDraft {
  feedback: string
}

// 10. quiz_questions
interface QuizQuestionsDraft {
  suggested_title: string
  questions: Array<{
    topic_id: string
    stem: string
    options: [string, string, string, string]
    correct_index: 0 | 1 | 2 | 3
    explanation: string
  }>
  skipped_topics: Array<{
    topic_id: string
    topic_title: string
    reason_code: 'topic_lacks_detail'
  }>
}

// Shared Citations & Suggestion Cards (11 & 12)
interface KaviCitation {
  source_type: 'lesson_summary' | 'homework' | 'quiz' | 'starting_check' | 'attendance' | 'topic_status'
  source_id: string
  label: string
  occurred_at?: string | null
}

type KaviSuggestionAction =
  | { kind: 'set_lesson_topic'; lesson_id: string; topic_id: string; topic_title: string }
  | { kind: 'schedule_lesson'; course_id: string; topic_id: string | null }
  | { kind: 'set_homework'; course_id: string; student_id: string | null; title: string; instructions: string; topic_ids: string[] }
  | { kind: 'make_topic_next'; course_id: string; student_id: string | null; topic_id: string }

interface KaviSuggestionCardDraft {
  card_key: string
  headline: string
  evidence_label: string
  based_on: KaviCitation[]
  action: KaviSuggestionAction
}

// 11. ask_kavi
interface AskKaviDraft {
  answer: string
  based_on: KaviCitation[]
  suggestions: KaviSuggestionCardDraft[]
}

// 12. suggestion_cards
interface SuggestionCardsDraft {
  cards: KaviSuggestionCardDraft[]
}
```

---

## 6. Error & Edge-Case Handling Matrix for Frontend Components

Never render raw `Error.message` unless it came from `ApiRequestError` (`< 500`) or your feature's mapped Kavi copy:

| Where It Arrives | `status` / `kind` / `code` | Required Frontend Behavior |
| :--- | :--- | :--- |
| Pre-stream HTTP `401` | `SESSION_EXPIRED` / `TOKEN_EXPIRED` | Handled automatically by `authenticatedApiFetch` (token refresh or `kanvise:session-ended` banner). |
| Pre-stream HTTP `409` | `ACCOUNT_SELECTION_REQUIRED` | Handled automatically by `authenticatedApiFetch` (redirects to account picker). |
| Pre-stream HTTP `409` | `KAVI_STREAM_IN_PROGRESS` | Disable duplicate clicks while streaming; if `409` occurs (e.g. second tab), show *"Kavi is already drafting this — wait for it to finish or press Stop."* |
| Pre-stream HTTP `403` / `404` | `INSUFFICIENT_ROLE` / `FORBIDDEN` / `NOT_FOUND` | Hide Kavi trigger or show standard resource permission message. |
| SSE `event: status` | `state: "retrying", clear_items: true` | Clear partial `streamedItems` array in state; keep showing the preparing skeleton. |
| SSE `event: error` | `kind: "not_enough"` + `reason_code` | Show the specific helper prompt for `reason_code` (e.g. *"Add a sentence or two to your lesson notes first"*, *"fewer_than_two_summaries"* → disable/explain Ask Kavi until 2 summaries are completed, *"unreadable_work"* → *"This photo wasn't clear enough to read"*). |
| SSE `event: error` | `kind: "not_available"` | Feature toggle or Kavi provider is off; hide Kavi panel or prompt admin to check Settings → Kavi. |
| SSE `event: error` | `kind: "rate_limited"` | Show calm retryable notice (*"Kavi is busy right now. Please try again in a moment."*) and keep everything the tutor typed intact. |
| SSE `event: error` | `kind: "couldnt_generate"` | Discard partial Kavi items, preserve everything the tutor already wrote, and show a **Try again** button. |
| Notification `NTF-305` | `event: "kavi_draft_ready"` | Deep-links to `/courses/:id` (`course_plan`) or `/lessons/:id/summary` (`summary_from_recording`), where `GET /kavi/drafts/latest` immediately hydrates the ready draft. |

---

## 7. Recommended Frontend Implementation Order

1. **Foundation (`web/src/lib/kavi/`):**
   - Add `kavi-query-keys.ts`, `useKaviAvailability()`, `streamKaviFeature()`, `stopKaviRequest()`, and shared `<KaviDraftFooter />` (👍 / 👎 reason chips + **Discard** / **Use draft** status updater).
2. **Settings (`CFG-K`):**
   - Wire Settings → Kavi panel to `GET /kavi/availability` and `PATCH /kavi/settings` (read-only when `!can_manage_settings`).
3. **Courses & Diagnostics (`04`):**
   - `course_plan`, `regenerate_untouched_modules` (explicit Replace/Keep per module), `starting_check_questions`, and `suggested_topic_order`.
4. **Lessons, Summaries & Retire Legacy Recap (`05`, `08`):**
   - `lesson_plan`, `summary_from_recording` (`GET /kavi/drafts/latest` polling + `recording_state` states) + `summary_from_notes`, and remove legacy `/live-classes/:id/recap*` calls.
5. **Homework, Quizzes & Retire Legacy Mock PDF Import (`10`, `11`):**
   - `homework_suggestion`, `homework_feedback`, `quiz_questions`, and remove legacy `/mocks/import/*` UI.
6. **Dashboard & Student Insights (`03`, `06`):**
   - `GET /kavi/suggestions` on Dashboard (silent fallback to rule cards only) + Student Page **Ask Kavi** (`ask_kavi` + citation pills + action buttons).
