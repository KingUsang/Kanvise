# Kavi: Frontend & Database Contract

**Status:** Draft v1 (29 Nov 2026)
**Executable schemas:** `api/src/kavi/contracts.ts` (Zod v4 + TypeScript types + JSON Schema export)
**Standards followed:** `03` (auth & tenancy), `04` (database & migrations), `05` (backend API), `08` (integrations & durable jobs), `09` (testing)
**Product specs:** `00-decisions.md` (§9, §14d, §16, §17, §19), `20-data-model.md` (`DM-21` to `DM-30`), `12-settings-and-team.md` (`CFG-K`, `CFG-T`), `18-notifications.md` (`NTF-305`)

This document is the single contract between the Kavi backend (`api/src/kavi/`) and:
1. the frontend (`web/`), which owns all UI rendering, copy, and confirmation flows; and
2. the database migrations (`supabase/migrations/`), which create the Kavi tables and settings columns.

The API never changes UI styles, colours, or text formatting, and never returns pre-ticked, pre-accepted, or pre-scored choices.

---

## 1. Authentication, Tenancy, and Privacy Walls

Every `/kavi/*` endpoint sits behind the standard protected-account middleware sequence (`jwtVerificationMiddleware` → `profileResolutionMiddleware` → `accountContextMiddleware`):

- **Headers required:**
  - `Authorization: Bearer <supabase_access_token>`
  - `X-Kanvise-Account-Id: <school_id>` (optional only when the caller has a single active membership, matching `accountContextMiddleware`)
  - `X-Request-Id: <id>` (optional; generated and echoed when omitted)
- **Role gate:** Only active `admin` and `tutor` memberships may call `/kavi/*`. Learners receive `403 INSUFFICIENT_ROLE` (`09`, `DM-25`).
- **Resource scope:** Agency admins may act on courses/lessons/students in their agency per each spec's Permissions table; agency tutors may act only on their assigned courses and the students enrolled in them. Cross-account IDs return `404 NOT_FOUND` (`05`).
- **Request bodies are strict (`z.strictObject`):** Any unknown key — including client-supplied `school_id`, `role`, `student_notes`, or `lesson_notes` — fails immediately with `400 VALIDATION_ERROR`.
- **Hard privacy boundaries (`00` §16, `DM-25`):**
  - `student_notes` is never queried by any Kavi context builder.
  - `lesson_notes` is queried **only** by `summary_from_notes`, for that single lesson, on explicit tutor request. No other feature (including `summary_from_recording`) can read `lesson_notes`.
  - Student emails, phone numbers, and credentials are never sent to any provider. Student first names are included only in `summary_from_recording`, `summary_from_notes`, `homework_feedback`, and `ask_kavi`.

---

## 2. HTTP Endpoints Overview

| Method & Path | Purpose | Success Status & Shape |
|---|---|---|
| `GET /kavi/availability` | Check if Kavi writing/transcription are configured, `can_manage_settings`, per-feature booleans, + `CFG-K` settings | `200 { "data": KaviAvailabilityResponse }` |
| `PATCH /kavi/settings` | Update `CFG-K` writing style, level scheme, or switches (admin / independent tutor) | `200 { "data": KaviAccountSettings }` |
| `POST /kavi/:feature/stream` | Stream any of the 11 interactive Kavi features over SSE (`DM-23`) | `200 text/event-stream` (`X-Kavi-Request-Id` exposed; pre-stream errors return JSON envelope) |
| `POST /kavi/requests/:id/cancel` | Explicit **Stop** button: aborts upstream provider call and marks request `cancelled` | `200 { "data": { "id": uuid, "status": "cancelled" } }` |
| `GET /kavi/drafts/latest` | Reload recovery (`?feature=&related_type=&related_id=`), live `in_progress` check, + recording summary status (`DM-23`, `DM-24`) | `200 { "data": { "recording_state"?: ..., "in_progress": boolean, "active_request_id": uuid \| null, "draft": KaviPublicDraft \| null } }` |
| `PATCH /kavi/drafts/:id/status` | Mark a draft `used`, `partly_used`, or `discarded` when the tutor acts on it | `200 { "data": { "id": uuid, "status": ... } }` |
| `GET /kavi/suggestions` | Read ready ahead-of-time Kavi suggestion cards (`?scope=dashboard\|student&student_id=`) without blocking load | `200 { "data": { "draft_id": uuid \| null, "cards": KaviSuggestionCardDraft[] } }` |
| `POST /kavi/suggestions/refresh` | Trigger on-demand or background suggestion-card generation when fresh data exists | `200 { "data": ... }` or `202 { "data": { "status": "queued" } }` |
| `POST /kavi/feedback` | Save 👍 (`up`), 👎 (`down`), or `not_now` + optional `reason_chip` and `text` (`<= 500` chars) against a `draft_id` or `rule_card_key` | `201 { "data": { "id": uuid } }` |

Standard JSON errors before a stream opens (or on any non-SSE route) use the repository envelope (`api/src/lib/api-contract.ts`):

```json
{
  "error": "Safe human-readable message",
  "code": "VALIDATION_ERROR",
  "details": { "field": "course_id" },
  "request_id": "9f8c1d40-..."
}
```

---

## 3. SSE Stream Wire Protocol (`POST /kavi/:feature/stream`)

Response headers (with `X-Request-Id` and `X-Kavi-Request-Id` exposed via CORS):
- `Content-Type: text/event-stream`
- `Cache-Control: no-cache, no-transform`
- `Connection: keep-alive`
- `X-Accel-Buffering: no`
- `X-Request-Id: <uuid>`
- `X-Kavi-Request-Id: <uuid>`

### Concurrency, Timeout, Stop vs Leaving the Page
- **Concurrency (`DM-23`):** At most **1 active stream per person per feature**. Starting a second returns HTTP `409` `{ "code": "KAVI_STREAM_IN_PROGRESS", ... }`.
- **Deadline (`DM-23`):** Hard **60-second** server deadline (`AbortSignal.timeout(60_000)`).
- **Explicit Stop (`DM-23`):** Pressing **Stop** calls `POST /kavi/requests/:id/cancel` (using `request_id` from the first `status` event) and closes the client reader. The upstream provider call is aborted, status becomes `cancelled`, and no draft is saved.
- **Passive disconnect (`04 CRS-06` + `18 NTF-305`):**
  - Default (`continue_in_background` false/omitted): passive socket close aborts the provider call and marks the request `cancelled`.
  - Course plan (`course_plan` with `continue_in_background: true`, the default for `CRS-06`): if the tutor closes the dialog or leaves the page without pressing **Stop**, Kavi finishes within the 60s budget, saves the `kavi_drafts` row, and fires **`NTF-305` ("Kavi's plan is ready")**.

### Event Types

Every SSE frame uses `event: <name>` and `data: <JSON>`. Items are emitted **only after passing their Zod item schema** (`DM-23`), so the frontend never receives partial JSON.

#### 1. `event: status`
Sent immediately on stream start, on progress updates, and if schema validation triggers the single repair retry (`DM-22`).
```json
{
  "request_id": "6f9d2b10-...",
  "feature": "course_plan",
  "state": "preparing",
  "clear_items": false,
  "expected_items": 8,
  "completed_items": 0
}
```
> **Retry rule (`DM-22`, `DM-23`):** If attempt 1 fails Zod validation, the server retries once with the validation error fed back. Before attempt 2 streams, it emits `{ "state": "retrying", "clear_items": true }`. The UI clears items received so far while keeping its visible copy on the spec's *preparing* line.

#### 2. `event: item`
Emitted for each validated unit (`module`, `module_proposal`, `question`, `skipped_topic`, `lesson_plan_section`, `summary_section`, `suggestion_card`, etc.):
```json
{
  "request_id": "6f9d2b10-...",
  "feature": "quiz_questions",
  "index": 0,
  "item_kind": "question",
  "item": {
    "topic_id": "22222222-...",
    "stem": "Factorise x^2 + 5x + 6 completely.",
    "options": ["(x + 2)(x + 3)", "(x + 1)(x + 6)", "(x - 2)(x - 3)", "(x + 2)(x - 3)"],
    "correct_index": 0,
    "explanation": "2 and 3 multiply to 6 and add to 5."
  }
}
```

#### 3. `event: done`
Persisted to `kavi_drafts` **before** this event is flushed (`DM-23`), so a page reload immediately sees the same draft:
```json
{
  "request_id": "6f9d2b10-...",
  "draft_id": "91a8c300-...",
  "feature": "quiz_questions",
  "template_id": "quiz_questions",
  "template_version": 1,
  "model": "claude-haiku-5-5",
  "draft": { "...full validated KaviDraftMap[feature]..." }
}
```

#### 4. `event: error`
Emitted when a pre-flight check fails (`not_enough`, \$0 cost), a feature switch or provider is off (`not_available`), or generation/validation fails (`couldnt_generate`):
```json
{
  "request_id": "6f9d2b10-...",
  "code": "KAVI_NOT_ENOUGH",
  "kind": "not_enough",
  "reason_code": "lesson_notes_too_short",
  "error": "Not enough context to generate this draft.",
  "retryable": false
}
```
The frontend maps `kind` + `reason_code` directly to the exact copy in the owning spec's `### Kavi` block, discards any partial Kavi items from the screen, and leaves everything the tutor typed untouched (`DM-23`).

---

## 4. Per-Feature Contract (All 12 Features)

 Exact TypeScript types and Zod schemas live in `api/src/kavi/contracts.ts`.

### 4.1 `course_plan` (`04 CRS-06`)
- **Stream input:** `{ course_id: uuid, prompt: string (1..4000), level?: string | null (<=40), continue_in_background?: boolean }`
- **Context read by server:** Course subject & description, `account_onboarding_answers` (`audience`, `class_format`, `subjects`), `CFG-K` (`writing_style`, `level_scheme`). Never student data or notes.
- **Pre-flight `not_enough` (`prompt_too_short`):** `prompt.trim().length < 20` or `< 3` words.
- **Streamed `item` (`item_kind: "module"`):** `CoursePlanModuleDraft` (`{ title, description, why_this_order, topics: [{ title, objectives: string[] }] }`)
- **`done.draft`:** `{ modules: CoursePlanModuleDraft[] }`
- **Tutor confirmation:** Saved as a `Draft` plan; becomes `Active` only when the tutor presses **Use this plan**.

### 4.2 `regenerate_untouched_modules` (`04 CRS-04`, "tidying a plan")
- **Stream input:** `{ course_id: uuid, guidance?: string | null (<=1000) }`
- **Untouched rule (`04 CRS-04`):** Server selects only modules where **no** topic has a status for any student, **no** lesson is linked to any topic in the module, and the module has not been edited by hand (`is_edited = false`).
- **Pre-flight `not_enough` (`no_untouched_modules`):** `0` modules qualify as untouched.
- **Failure state contract (fills the missing `CRS-04` spec block, aligned with `CRS-06` & `LP-01`):**
  - *Preparing:* `"Kavi is redrafting your unused modules…"` with **Stop**.
  - *Not enough (`no_untouched_modules`):* `"Every module in this plan is already in use or edited, so Kavi left them as they are."`
  - *Couldn't generate:* `"Kavi couldn't redraft these modules right now. Your plan is unchanged."` with **Try again**.
- **Streamed `item` (`item_kind: "module_proposal"`):** `{ source_module_id: uuid, original_title: string, replacement: CoursePlanModuleDraft }` *(no `decision` field — nothing is preselected).*
- **`done.draft`:** `{ kept_module_count: number, modules: RegeneratedModuleProposal[] }`
- **Tutor confirmation (`DM-25`):** Confirm payload (`ModuleReplacementConfirm`) must supply an explicit `'replace' | 'keep'` decision for every `source_module_id` in the draft (`validateExplicitModuleDecisions`).

### 4.3 `starting_check_questions` (`04 DIAG-D, DIAG-P`)
- **Stream input:** `{ course_id: uuid, topic_ids: uuid[] (1..24, unique), regenerate_single?: { topic_id: uuid, question_index: 1 | 2, avoid_stems?: string[] } }`
- **Context read by server:** Chosen topics & objectives, course subject & level, `CFG-K` level scheme, `CFG-T` audience reading level. Never student data or notes.
- **Per-topic `not_enough` (`topic_lacks_detail`):** Any topic with a 1-word title and `0` objectives is not sent to the model; it emits an `item` with `item_kind: "skipped_topic"` (`{ topic_id, topic_title, reason_code: "topic_lacks_detail" }`) so the UI shows `"Kavi couldn't write questions for \"{topic}\". Add an objective or write them yourself."` on that topic only. If **every** chosen topic lacks detail, the stream ends with `error` (`kind: "not_enough"`, `reason_code: "all_topics_lack_detail"`).
- **Streamed `item` (`item_kind: "question"`):** `{ topic_id: uuid, question_index: 1 | 2, stem: string, options: [string, string, string, string], correct_index: 0..3 }` (4 distinct options; UI appends greyed 5th **Not sure**; no explanation).
- **`done.draft`:** `{ questions: StartingCheckQuestionDraft[], skipped_topics: SkippedTopic[] }`
- **Tutor confirmation:** Reviewing in `DIAG-P` and pressing **Send**.

### 4.4 `suggested_topic_order` (`04 DIAG-R`)
- **Stream input:** `{ starting_check_id: uuid, attempt_id: uuid }`
- **Context read by server:** Course plan module/topic sequence and the finished attempt's rule-computed per-topic results (`knew`, `didnt_know`, `not_sure_yet`, `skipped`). Never notes.
- **Pre-flight `not_enough` (`no_actionable_topics`):** Attempt is not finished or has `0` topics needing teaching/ordering.
- **`done.draft`:** `{ ordered_topic_ids: uuid[], summary_line: string, rationale: string }` *(never outputs topic statuses; statuses come strictly from deterministic rules in `04`).*
- **Tutor confirmation:** Pressing **Use this order** on the card (and accepting status rows individually in `CRS-08`).

### 4.5 `lesson_plan` (`05 LP-01`)
- **Stream input:** `{ lesson_id: uuid, extra_context?: string | null (<=1000) }`
- **Context read by server:** Lesson topic & duration (or `CFG-L` default length), linked course plan topic & objectives, neighbouring plan topics, last completed lesson summary's `what_we_covered` and `what_to_work_on`, `CFG-K` style. **Never `lesson_notes` or `student_notes`.**
- **Pre-flight `not_enough` (`lesson_topic_too_thin`):** Lesson topic + `extra_context` is `<= 2` words **and** no plan topic is linked **and** no prior completed summary exists.
- **`done.draft` (`LessonPlanDraft`):**
  - `objectives: string[]`
  - `timed_structure: [{ title: string, minutes: number, details: string }]`
  - `activities: string[]`
  - `check_for_understanding: string[]`
- **Tutor confirmation:** Pressing **Keep this plan** (tutor/admin only; students never see lesson plans).

### 4.6 `summary_from_recording` (`08 SM-01, SM-02` — Durable Background Jobs, `DM-24`)
- **Not an SSE route.** Triggered automatically on `durable_jobs` when a lesson recording becomes `ready`:
  1. `kavi_transcribe` (dedupe key `kavi_transcribe:<lesson_id>:<recording_version>`): re-verifies in DB that **every** student on the lesson had recording consent, `duration_seconds >= 300`, and `CFG-K.draft_lesson_summaries === true`. Sends audio stream to transcription adapter (`model=nova-3`, `diarize_model=latest`, `utterances=true`, `mip_opt_out=true`, `Authorization: Token <key>` header only), stores private R2 transcript + `lesson_transcripts` row, and enqueues step 2.
  2. `kavi_summary_draft` (dedupe key `kavi_summary_draft:<lesson_id>:<recording_version>:<template_version>`): reads transcript + lesson objectives/topics + classroom ticked objectives + quick-check totals + last summary's `what_to_work_on` (**never `lesson_notes` or `student_notes`**). Writes `LessonSummaryDraft` to `kavi_drafts` and triggers `NTF-305` (**Kavi's draft is ready**) to the tutor.
- **Polling / status read:** `GET /kavi/drafts/latest?feature=summary_from_recording&related_type=lesson&related_id=<lesson_id>` returns `recording_state` (`preparing | ready | no_consent | too_short | kavi_off | failed | none`) and `draft` when `ready`.
- **Lesson restart (`07 CR-06`, `DM-24`):** Incrementing `recording_version` cancels queued/running jobs for older versions and marks any earlier `kavi_drafts` row `expired`.

### 4.7 `summary_from_notes` (`08 SM-01, SM-02`)
- **Stream input:** `{ lesson_id: uuid }`
- **Gate:** Allowed only when `CFG-K.draft_lesson_summaries === true` and there is no usable recording draft (not recorded, `< 300s`, recording failed, or recording summary job exhausted retries).
- **Context read by server:** **That lesson's `lesson_notes`** (the **only** Kavi feature permitted to read `lesson_notes`), plus lesson objectives/topics, classroom ticked objectives, quick-check totals, and last summary's `what_to_work_on`. **Never `student_notes` and never another lesson's notes.**
- **Pre-flight `not_enough`:** `empty_lesson_notes` when empty; `lesson_notes_too_short` when trimmed length `< 20` characters (`08 SM-02`).
- **`done.draft` (`LessonSummaryDraft`, identical shape to 4.6):**
  - `covered_topic_picks: [{ topic_id: uuid | null, label: string, evidence: string }]` *(always unticked; no `selected` or `got_it` / `needs_more_work` field)*
  - `what_went_well: string`
  - `what_to_work_on: string`
  - `student_work_on_overrides: [{ student_id: uuid, what_to_work_on: string }]`
  - `homework_suggestion: { title: string, instructions: string, topic_ids: uuid[] } | null`
- **Tutor confirmation:** Ticking chosen picks, editing text, choosing any **Got it** / **Needs more work** outcomes by hand, and pressing **Complete**.

### 4.8 `homework_suggestion` (`10 HW-01`)
- **Stream input:** `{ lesson_id: uuid, summary_draft_id?: uuid }`
- **Context read by server:** Lesson topics/objectives and the lesson's completed summary or summary draft. Never notes.
- **`done.draft` (`HomeworkSuggestionDraft`):** `{ title: string (2..120), instructions: string, topic_ids: uuid[] }`
- **Tutor confirmation:** **Use this** copies fields into `HW-01`; nothing reaches students until **Set homework** is pressed.

### 4.9 `homework_feedback` (`10 HW-05`)
- **Stream input:** `{ homework_id: uuid, submission_id: uuid }`
- **Gate:** Requires `CFG-K.read_handed_in_work === true` (otherwise returns `not_available`).
- **Context read by server:** Homework title, instructions, linked topics, and **this student's** typed answer + hand-in images (inline bytes, never cached on provider). **Never `student_notes`, `lesson_notes`, or other students' submissions.**
- **Pre-flight / readability `not_enough`:**
  - `empty_submission` before calling provider when both typed answer and image list are empty.
  - `unreadable_work` when the vision model reports `readable: false` (blurry/blank photo).
- **`done.draft` (`HomeworkFeedbackDraft`):** `{ feedback: string }` *(schema strictly forbids `score`, `mark`, or topic status choices).*
- **Tutor confirmation:** **Use this** copies text into the feedback editor, then the tutor enters their own mark and presses **Save**.

### 4.10 `quiz_questions` (`11 QZ-01, QZ-02`)
- **Stream input:** `{ course_id: uuid, topic_ids: uuid[] (1..24, unique), count: 1 | 5 | 10 | 15, difficulty: 'easier' | 'mixed' | 'harder', regenerate_single?: { topic_id: uuid, avoid_stems?: string[] } }`
  - Covers initial generation (`5`/`10`/`15`), **Add 5 more with Kavi** (`count: 5`), and single-question **Regenerate** (`count: 1` + `regenerate_single`).
- **Context read by server:** Ticked topics & objectives, course subject & level, `CFG-K` level scheme, `CFG-T` reading level. **Never student names, student answers, or notes.**
- **Per-topic `not_enough` (`topic_lacks_detail`):** Same rule as 4.3 (`skipped_topics` emitted per one-word objective-less topic).
- **Streamed `item` (`item_kind: "question"`):** `{ topic_id: uuid, stem: string, options: [string, string, string, string], correct_index: 0..3, explanation: string }`
- **`done.draft` (`QuizQuestionsDraft`):** `{ suggested_title: string, questions: QuizQuestionDraft[], skipped_topics: SkippedTopic[] }`
- **Tutor confirmation:** Checking each **Kavi**-labelled question in `QZ-02` and pressing **Send to students**.

### 4.11 `ask_kavi` (`06 STU-05`)
- **Stream input:** `{ student_id: uuid, question: string (2..500), course_id?: uuid }`
- **Context read by server:** Student first name & goal, topic statuses, completed lesson summaries, marked homework, quiz results, starting check results, and attendance **scoped strictly to courses in this account that the caller may see**. **Never `student_notes` or `lesson_notes`.**
- **Pre-flight `not_enough` (`fewer_than_two_summaries`):** Student has `< 2` completed lesson summaries in visible courses (`06` Kavi block).
- **`done.draft` (`AskKaviDraft`):**
  - `answer: string`
  - `based_on: KaviCitation[]` (`>= 1`; server verifies every `source_id` belongs to the context snapshot fed into the prompt, rejecting hallucinated IDs!)
  - `suggestions: KaviSuggestionCardDraft[]` (`0..3`)
- **Tutor confirmation:** Answers mutate nothing; suggestion cards act only when **Use this** is pressed.

### 4.12 `suggestion_cards` (`03 DB-06`, `06 STU-05`)
Supports **both ahead-of-time and on-demand** generation:
1. **Ahead-of-time (background, `08 SM-04` & `03 DB-06`):** Completing a lesson summary, marking homework, or finishing a starting check enqueues `kavi_suggestion_refresh` on `durable_jobs` (when `CFG-K.dashboard_suggestions === true`). Ready cards are stored in `kavi_drafts` (`feature = 'suggestion_cards'`). `GET /kavi/suggestions?scope=dashboard` reads the latest non-expired `ready` cards immediately at zero LLM latency/cost, and returns `cards: []` if Kavi is still preparing or failed (`03 DB-06`: *"if Kavi is preparing or fails, its cards are simply not shown"*).
2. **On-demand (`06 STU-05` & explicit refresh):** `POST /kavi/suggestion_cards/stream` (or `POST /kavi/suggestions/refresh`) generates up to 3 `KaviSuggestionCardDraft` items for `{ scope: 'dashboard' | 'student', student_id?, course_id?, max_cards? }`.
- **Context read by server:** Completed summaries, topic statuses, starting check results, marked homework, and upcoming schedule for courses the caller teaches. **Never `student_notes` or `lesson_notes`.**
- **Card shape (`KaviSuggestionCardDraft`):** `{ card_key, headline, evidence_label, based_on: KaviCitation[], action: KaviSuggestionAction }` (actions: `set_lesson_topic`, `schedule_lesson`, `set_homework`, `make_topic_next`).

---

## 5. Database Migration Specification (For the Lead)

Per Standard `04`:
- Every table lives in `public`, has **RLS enabled**, revokes all from `PUBLIC`, `anon`, and `authenticated`, and grants to `service_role` (matching `20261129090000_account_onboarding_answers.sql`).
- Every table carries `school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE` and uses composite `(school_id, id)` uniqueness so child tables (`kavi_drafts`, `kavi_feedback`) enforce **composite tenant-safe foreign keys** (Standard `04` "Tenant integrity and membership").
- Money uses exact `numeric(12, 6)` in `USD` alongside `price_table_date date`, never floating point.

### 5.1 `public.kavi_requests` (`DM-28`)
One row per call (or pre-flight `not_enough` / `not_available` check). **Never stores prompt inputs or model outputs.**

| Column | Type & Constraints | Notes |
|---|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Unique `(school_id, id)` for composite FKs |
| `school_id` | `uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE` | Tenant scope |
| `requested_by` | `uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL` | `NULL` only for system-triggered background jobs |
| `feature` | `text NOT NULL CHECK (feature IN (...12 KAVI_FEATURES...))` | Plus `'transcribe_recording'` if transcription calls are logged here |
| `route_kind` | `text NOT NULL CHECK (route_kind IN ('stream', 'job', 'refresh'))` | Lets tests prove only `summary_from_notes` (`stream`) ever read `lesson_notes` (`DM-25`) |
| `read_lesson_notes` | `boolean NOT NULL DEFAULT false` | `CHECK (NOT read_lesson_notes OR (feature = 'summary_from_notes' AND route_kind = 'stream'))` — **DB-enforced privacy invariant!** |
| `template_id` | `text NOT NULL` | e.g. `'course_plan'` |
| `template_version` | `integer NOT NULL CHECK (template_version >= 1)` | Versioned prompt |
| `provider` | `text NOT NULL` | `'anthropic'`, `'deepgram'`, `'fake'`, etc. |
| `model` | `text NOT NULL` | Exact configured model ID used (`DM-21`) |
| `related_type` | `text NOT NULL CHECK (related_type IN ('course','lesson','homework','submission','quiz','starting_check','student','account'))` | Polymorphic scope kind |
| `related_id` | `uuid NOT NULL` | Target entity UUID |
| `status` | `text NOT NULL CHECK (status IN ('running','succeeded','failed','not_enough','cancelled','not_available'))` | Request lifecycle |
| `retried` | `boolean NOT NULL DEFAULT false` | True when schema/upstream retry ran |
| `failure_code` | `text` | Short machine reason (`prompt_too_short`, `schema_invalid`, `provider_timeout`, etc.; never raw content) |
| `input_tokens` | `integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0)` | Prompt tokens |
| `output_tokens` | `integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0)` | Completion + thinking tokens (`DM-27`) |
| `audio_seconds` | `numeric(10, 2) NOT NULL DEFAULT 0 CHECK (audio_seconds >= 0)` | Deepgram billed audio duration |
| `estimated_cost_usd` | `numeric(12, 6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0)` | Exact `numeric` cost |
| `currency` | `text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD')` | Price table currency |
| `price_table_date` | `date NOT NULL` | Date of code price table used (`DM-27`) |
| `durable_job_id` | `uuid` | Link to `durable_jobs.id` for `DM-24` |
| `started_at` | `timestamptz NOT NULL DEFAULT now()` | UTC start |
| `finished_at` | `timestamptz` | UTC finish |

**Indexes:**
- `UNIQUE (school_id, id)`
- `(school_id, started_at DESC)`
- `(school_id, feature, status, started_at DESC)`
- Partial active-stream guard index or lookup: `(school_id, requested_by, feature) WHERE status = 'running'`

### 5.2 `public.kavi_drafts` (`DM-28`)
Keeps Kavi's validated JSON output completely separate from student-visible tables.

| Column | Type & Constraints | Notes |
|---|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Unique `(school_id, id)` |
| `school_id` | `uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE` | Tenant scope |
| `request_id` | `uuid NOT NULL` | Composite FK `(school_id, request_id) REFERENCES public.kavi_requests(school_id, id) ON DELETE CASCADE` |
| `feature` | `text NOT NULL CHECK (feature IN (...12 KAVI_FEATURES...))` | Feature |
| `related_type` | `text NOT NULL CHECK (related_type IN (...))` | Target entity kind |
| `related_id` | `uuid NOT NULL` | Target entity ID |
| `recording_version` | `integer CHECK (recording_version IS NULL OR recording_version >= 1)` | Populated for `summary_from_recording` so lesson restarts expire older versions (`DM-24`) |
| `transcript_id` | `uuid` | Composite FK `(school_id, transcript_id) REFERENCES public.lesson_transcripts(school_id, id) ON DELETE SET NULL` (or deleted when transcript is purged unless `status IN ('used','partly_used')`, `DM-25`) |
| `output` | `jsonb NOT NULL` | Validated `KaviDraftMap[feature]` payload |
| `status` | `text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','used','partly_used','discarded','failed','expired'))` | Draft lifecycle |
| `used_by` | `uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL` | Tutor/admin who confirmed |
| `used_at` | `timestamptz` | Confirmation timestamp |
| `expires_at` | `timestamptz NOT NULL DEFAULT (now() + interval '30 days')` | Unused drafts purged after 30 days (`DM-28`) |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Created |

**Indexes:**
- `UNIQUE (school_id, id)`
- `(school_id, feature, related_type, related_id, created_at DESC)`
- `(status, expires_at) WHERE status = 'ready'` (for 30-day cleanup sweep)

### 5.3 `public.kavi_feedback` (`DM-27`, `DM-28`)
Stores 👍 / 👎 / **Not now** for both Kavi drafts and deterministic rule suggestion cards.

| Column | Type & Constraints | Notes |
|---|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | PK |
| `school_id` | `uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE` | Tenant scope |
| `draft_id` | `uuid` | Composite FK `(school_id, draft_id) REFERENCES public.kavi_drafts(school_id, id) ON DELETE CASCADE` |
| `rule_card_key` | `text` | Stable key for pre-Kavi rule suggestion cards (`03 DB-06`); `CHECK ((draft_id IS NOT NULL) <> (rule_card_key IS NOT NULL))` |
| `feature` | `text NOT NULL CHECK (feature IN (...12 KAVI_FEATURES...))` | Feature |
| `template_id` | `text NOT NULL` | `'rule_card'` for rule cards, otherwise Kavi template ID |
| `template_version` | `integer NOT NULL DEFAULT 1 CHECK (template_version >= 1)` | Prompt/rule version |
| `person_id` | `uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE` | Tutor/admin giving feedback |
| `rating` | `text NOT NULL CHECK (rating IN ('up','down','not_now'))` | Rating |
| `reason_chip` | `text CHECK (reason_chip IN ('wrong_facts','not_what_we_did','wrong_level','too_long','already_planned','not_accurate','not_relevant','other'))` | Optional chip |
| `comment` | `text CHECK (comment IS NULL OR char_length(comment) <= 500)` | Optional text (`<= 500` chars) |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Created |

**Indexes:**
- `(school_id, person_id, draft_id)`
- `(template_id, template_version, rating, created_at DESC)`

### 5.4 `public.kavi_usage` (`DM-27`, `DM-28`)
Daily rollup per account per feature built idempotently from `kavi_requests`.

| Column | Type & Constraints | Notes |
|---|---|---|
| `school_id` | `uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE` | Account |
| `usage_date` | `date NOT NULL` | UTC calendar day |
| `feature` | `text NOT NULL` | Feature |
| `requests_count` | `integer NOT NULL DEFAULT 0` | Total requests |
| `succeeded_count` | `integer NOT NULL DEFAULT 0` | Succeeded |
| `failed_count` | `integer NOT NULL DEFAULT 0` | Failed |
| `input_tokens` | `bigint NOT NULL DEFAULT 0` | Sum of input tokens |
| `output_tokens` | `bigint NOT NULL DEFAULT 0` | Sum of output tokens |
| `audio_seconds` | `numeric(12, 2) NOT NULL DEFAULT 0` | Sum of transcribed seconds |
| `estimated_cost_usd` | `numeric(12, 6) NOT NULL DEFAULT 0` | Sum of cost |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Rollup timestamp |

**Primary key:** `PRIMARY KEY (school_id, usage_date, feature)`

### 5.5 `public.lesson_transcripts` (`DM-24`, `DM-25`, `DM-28`)
Metadata pointer to the private R2 transcript JSON object; deleted alongside its recording or on `STU-11` student data deletion.

| Column | Type & Constraints | Notes |
|---|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Unique `(school_id, id)` |
| `school_id` | `uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE` | Tenant scope |
| `lesson_id` | `uuid NOT NULL REFERENCES public.live_classes(id) ON DELETE CASCADE` | Lesson |
| `recording_id` | `uuid NOT NULL` | Recording row reference |
| `recording_version` | `integer NOT NULL DEFAULT 1 CHECK (recording_version >= 1)` | Matches restart counter |
| `storage_key` | `text` | Private R2 key (`NULL` when `skipped`, `failed`, or purged) |
| `provider` | `text` | e.g. `'deepgram'` |
| `model` | `text` | e.g. `'nova-3'` |
| `language` | `text NOT NULL DEFAULT 'en'` | Detected/configured language |
| `audio_seconds` | `numeric(10, 2) CHECK (audio_seconds IS NULL OR audio_seconds >= 0)` | Duration |
| `speaker_count` | `integer CHECK (speaker_count IS NULL OR speaker_count >= 0)` | Diarized speaker count |
| `status` | `text NOT NULL CHECK (status IN ('pending','ready','skipped','failed'))` | Lifecycle |
| `skipped_reason` | `text CHECK (skipped_reason IN ('consent_missing','too_short','kavi_off'))` | Required when `status = 'skipped'` |
| `delete_after` | `timestamptz` | Copied from recording retention (`12 CFG-L`) |
| `ready_at` | `timestamptz` | Used to measure recording-ready → draft-ready turnaround (`DM-24`) |
| `deleted_at` | `timestamptz` | Set when private R2 object is deleted |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Created |

**Indexes:**
- `UNIQUE (school_id, id)`
- `UNIQUE (school_id, lesson_id, recording_version)`
- `(delete_after) WHERE deleted_at IS NULL AND storage_key IS NOT NULL`

### 5.6 Kavi Account Settings (`12 CFG-K`, `DM-14`)
Either columns on `public.schools` / `public.account_settings`, or a dedicated `public.account_kavi_settings` keyed by `school_id`:
- `kavi_writing_style text NOT NULL DEFAULT 'structured' CHECK (kavi_writing_style IN ('detailed','structured','concise'))`
- `kavi_level_scheme text NOT NULL DEFAULT 'none' CHECK (kavi_level_scheme IN ('none','jss_ss','year_1_13','grade_1_12'))`
- `kavi_draft_lesson_summaries boolean NOT NULL DEFAULT true`
- `kavi_dashboard_suggestions boolean NOT NULL DEFAULT true`
- `kavi_read_handed_in_work boolean NOT NULL DEFAULT true`

*(Language is fixed to `'en-GB'` per `12 CFG-K`; student reading level is read from `account_onboarding_answers.audience` per `12 CFG-T`.)*

### 5.7 Notification Delivery Check Constraint (`18 NTF-305`, `DEV-PSH-001` prevention)
Add `'kavi_draft_ready'` to `public.push_deliveries`'s `push_deliveries_event_type_check` constraint so `NTF-305` (**Kavi's draft is ready** / **Kavi's plan is ready**) records push deliveries cleanly through `deliverNotification`.

### 5.8 Folding `public.live_class_recaps` into Lesson Summaries (`20 DM-29`)
Run in a single migration (after taking a table backup and creating `public.lesson_summaries` from `DM-10`):
1. **Published recaps → verbatim `earlier_summary`:**
   - Add `earlier_summary text` (read-only historical Markdown column) to `public.lesson_summaries`.
   - For every `live_class_recaps` row where `btrim(coalesce(published_body, '')) <> ''`:
     - Insert into `public.lesson_summaries` (`school_id`, `lesson_id`, `course_id`, `earlier_summary = btrim(published_body)`, `status = 'complete'`, `kavi_draft_used = false`, `completed_by = coalesce(approved_by, tutor_id)`, `completed_at = coalesce(published_at, updated_at)`). **Never rewrite text with Kavi.**
     - Update `public.live_classes SET status = 'complete'` for that `(school_id, id)`.
2. **Draft or generating recaps → `expired` `kavi_drafts`:**
   - For every `live_class_recaps` row with `btrim(coalesce(published_body, '')) = ''` and `status IN ('draft', 'generating')`:
     - Insert an audit row in `public.kavi_requests` (`status = 'cancelled'`, `failure_code = 'legacy_recap_expired_dm29'`, `read_lesson_notes = false`, `route_kind = 'job'`) and a row in `public.kavi_drafts` (`feature = 'summary_from_recording'`, `related_type = 'lesson'`, `related_id = live_class_id`, `status = 'expired'`).
     - Update `public.live_classes SET status = 'awaiting_summary'` so the tutor writes the summary normally.
   - Rows in `status IN ('failed', 'pending')` keep only their lesson status.
3. **Transcript consent check & R2 outbox cleanup:**
   - For every `live_class_recaps` row with a non-empty `raw_transcript_key`:
     - If **every** student on the lesson has `consented = true` in `student_recording_consents` and a `live_class_recordings` row exists: insert into `public.lesson_transcripts` (`status = 'ready'`, `storage_key = raw_transcript_key`, `delete_after = recording.delete_after`).
     - Otherwise (missing consent): enqueue `delete_private_object` via `public.enqueue_durable_job('delete_private_object', 'delete_private_object:' || raw_transcript_key, jsonb_build_object('fileKey', raw_transcript_key, 'schoolId', school_id))` so the unconsented R2 transcript object is permanently deleted (`api/src/kavi/jobs/recap-migration.ts` also provides a programmatic reconciliation helper).
4. **Lock `public.live_class_recaps` read-only (`DM-20`):**
   - Revoke `INSERT, UPDATE, DELETE` on `public.live_class_recaps` (or attach a read-only trigger) once folded. API routes `/live-classes/:id/recap*` now answer `410 RECAP_ROUTE_RETIRED`.

---

## 6. FakeProvider Modes (Zero-Cost Frontend & CI Testing)

When `KAVI_PROVIDER_MODE=fake` (default in unit/CI tests and local dev without live API keys), `api/src/kavi/` serves realistic, schema-valid British-English EdTech drafts deterministically with zero external network calls:

- Default: streams valid items with short realistic ticks (`15ms` in tests, `120ms` in local dev) and saves a real `kavi_drafts` record.
- Deterministic fault injection (enabled **only** when `KAVI_PROVIDER_MODE=fake`, via header `X-Kavi-Fake-Scenario`):
  - `happy` (default)
  - `retry_once` (simulates schema failure on attempt 1 → emits `retrying` with `clear_items: true` → succeeds on attempt 2)
  - `couldnt_generate` (simulates upstream failure after retries → emits `error` with `kind: "couldnt_generate"`)
  - `unreadable_work` (for `homework_feedback` → emits `error` with `kind: "not_enough"`, `reason_code: "unreadable_work"`)
  - `slow` (holds stream open so frontend **Stop** / cancellation and 60s timeout states can be tested deterministically)

---

## 7. Selected Provider Stack & Configuration

| Capability | Provider & Default Model ID | Auth Header & Endpoint | Pricing Baseline (29 Nov 2026) | Retention & Spec Note |
|---|---|---|---|---|
| **Writing + Vision** | **Anthropic Claude** (`claude-haiku-5-5`, configurable via `KAVI_WRITING_MODEL`; supports seamless upgrade per feature to `claude-sonnet-5-5` if needed) | `x-api-key: <ANTHROPIC_API_KEY>`, `anthropic-version: 2023-06-01` → `POST https://api.anthropic.com/v1/messages` | `claude-haiku-5-5`: \$0.10 / 1M input, \$0.50 / 1M output (up to 100k prompt tokens; \$0.50 / \$2.50 over 100k) | Commercial API never trains on customer data; 30-day safety retention (ZDR available). **Lead approval & copy note:** `12-settings-and-team.md` (`CFG-K` *Where your data goes*) and `20-data-model.md` (`DM-26`) currently name Google Gemini (55 days); update that read-only disclosure row to **Anthropic Claude** once approved. |
| **Transcription + Diarization** | **Deepgram** (`nova-3`, configurable via `KAVI_TRANSCRIBE_MODEL`) | `Authorization: Token <DEEPGRAM_API_KEY>` → `POST https://api.deepgram.com/v1/listen?model=nova-3&diarize_model=latest&utterances=true&mip_opt_out=true` | ~\$0.0043 / minute (~\$0.26 per 60-min recorded lesson) | `mip_opt_out=true` enforces Zero Data Retention on audio and transcripts. Matches `CFG-K` and `DM-26`. |

Environment variables read exclusively inside `api/src/kavi/`:
- `KAVI_PROVIDER_MODE`: `'fake' | 'live' | 'off'` (defaults to `'fake'` in test/dev when keys are absent, `'off'` in production if unconfigured)
- `ANTHROPIC_API_KEY`: server-only secret (never logged or placed in URLs)
- `KAVI_WRITING_MODEL`: defaults to `'claude-haiku-5-5'`
- `DEEPGRAM_API_KEY`: server-only secret (never logged or placed in URLs)
- `KAVI_TRANSCRIBE_MODEL`: defaults to `'nova-3'`
