# Independent review — Step 8 Tutor Starting Check surfaces

- Candidate: `2af09fc9cb37b027c82804cd3ad0cd9a25268db6`
- Queue: `qitem-20261130212742-ae0b6802f44bbbd0`
- Verdict: **CHANGES REQUIRED**

## Scope inspected

The exact commit was inspected with `git show`, `git diff-tree`, and source-level
review. It adds the bounded Tutor Starting Check surface across five product files:

- `web/src/components/dashboard/courses/starting-check-tutor.tsx`
- `web/src/components/dashboard/courses/starting-check-tutor.test.tsx`
- `web/src/lib/starting-checks-api.ts`
- `web/src/components/dashboard/courses/course-page-client.tsx`
- `web/src/components/dashboard/courses/course-page-view.tsx`

The candidate also carries the previously accepted test-only correction. No API,
migration, Step 9, remote, or deployment change is in this candidate commit.

## Blocking finding

### 1. Send failure can create duplicate drafts on retry

In `StartingCheckFlow.saveAndSend`, the new draft is created before the send call,
but `setCheckId(saved.id)` is executed only after `sendStartingCheck` succeeds.
If create succeeds and send fails, the error says the questions are saved and invites
retry, but `checkId` remains `null`; the next click calls `createStartingCheck` again
instead of `saveStartingCheck` for the existing draft. This can leave duplicate draft
checks and repeated child data. Preserve the created ID before attempting delivery,
or provide an explicit retry path that targets the saved draft and does not create a
second one. Add a focused test for create-success/send-failure/retry.

## Evidence blocker

### 2. Rendered responsive/accessibility proof remains a separate pending gate

The Bobbin corpus is present at `scratch/bobbin-appatlas`, correcting the builder
proof's stale-path claim. However, the candidate proof still contains no actual
360/768/1280 captures or keyboard/focus comparison against the named references.
Source-level classes and tests do not establish visual acceptance. Keep this as a
separate QA gate: inspect the real renders and named Bobbin side-by-sides before
accepting the visual requirement; do not infer it from this source review.

## Recorded residue

The proof reports focused Tutor flow 2 tests, course integration 32 tests, and API
5 tests passing; `git diff --check` passed. Web type-check stopped without diagnostics
or completion, targeted lint was unavailable, and production build, browser, staging
runtime, provider, deployment, and Step 9 gates were not run. These remain residue,
but finding 1 is a product-flow correctness blocker independent of those gates.
