# Independent review — Step 7 homework and quizzes successor

Recorded: 2026-11-30

## Verdict

**PASS WITH RESIDUE** for exact candidate `85a1dc2fb4401ce1e54ff9d6373e8bc6ca92a8a1`.

The successor corrects the five blockers recorded for `ac89372dd45122bafcf3a9ca24d863648b4d92cd`:

- Existing quiz edits derive the course from the locked quiz row before topic validation and route authorization; caller `course_id` is no longer trusted for an existing quiz.
- Unpublished student homework details return a non-disclosing 404.
- Explicit reminder targets require current active course access before target filtering.
- Staff submission read and mark paths require current active course access.
- The migration adds tenant composite foreign keys for submissions-to-assignments and quiz-questions-to-plan-topics.

The referenced `plan_topics (school_id, id)` key exists as `plan_topics_school_id_id_key` in `20261207090000_course_plans.sql`, so the new quiz-question composite FK has a valid referenced key. The candidate scope is four files and `git diff --check` passes.

## Evidence inspected

- Builder proof: `/home/kingusang/.openrig/workspace/missions/kiro-branch-integration/proof/2026-11-30-step7-85a1dc2f-builder.md`.
- API focused suite: 5 files, 67 tests passed.
- API TypeScript: passed with no diagnostics.
- Scoped ESLint: 0 errors; existing warnings only.
- Static migration/function assertions and whitespace checks: passed.
- Exact successor diff: four files, 27 insertions and 9 deletions.

## Residue and limits

- Supabase CLI is unavailable in the review environment. Migration replay, pgTAP, generated-type comparison, advisors, and runtime database validation were not run; existing-row compatibility of the new constraints is therefore not independently proven.
- Web typecheck remains incomplete because the isolated worktree lacks packages/declarations and has unrelated baseline errors. Web focused tests fail before collection because `jsdom` is unavailable; no web files changed in this successor.
- Full API/web suites, build, browser, staging, provider, and deployment gates remain unrun.

This is not a claim of database or deployment acceptance. No remote database, provider, staging, or deployment was touched.
