# Independent review: Kiro feature branch

**Reviewer:** `dev-review@workshop`  
**Candidate:** `87612f533e91ba4e09cb2d012d60487612515f28`  
**Base:** `ddc90e174642ed64fd54d7ac7443f693f31d7015`  
**Verdict:** CHANGES REQUIRED

This is a source review of the exact candidate object. The working tree was not
checked out or modified because it contained unrelated user work. No remote
database or deployment was queried or changed.

## Blocking findings

1. **API error responses leak database/provider text.** `api/src/routes/homework.ts:451-454,490-493`
   and `api/src/routes/quizzes.ts:212-216,366-370,388-390,412-415,430-432,483-485,500-502`
   derive a code from `error.message` and return the complete message as the
   public `error`. This directly violates the current API standard's prohibition
   on returning arbitrary database/provider messages, SQL, or `error.message`,
   and can disclose implementation details. Map known function errors to stable
   safe messages/codes and use a safe unknown-failure envelope.

2. **Homework reminder target is not relationship-authorized.**
   `api/src/routes/homework.ts:412-428` checks only staff capability for the
   course, then accepts any UUID in `:studentId` and writes a reminder. It does
   not prove that the person is an active account member, enrolled in the
   homework course, or included by `for_student_ids`. The backing table at
   `supabase/migrations/20261217090000_homework_quizzes.sql:109-117` has only
   independent FKs, so the route can create a cross-account or unrelated
   reminder row. This violates the required resource-relationship check.

3. **New assessment and summary paths can act on inactive Learners.** The
   homework and quiz functions select recipients from `enrolments` without an
   active `account_memberships` join (`...homework_quizzes.sql:238-244` and
   `:491-499`). `send_quiz` can therefore assign a quiz to a revoked/inactive
   member, and `hand_in_homework` can accept work based on a stale enrolment.
   The lesson-summary audience similarly uses `lesson_students` and fallback
   `enrolments` without checking active membership
   (`...lesson_summaries.sql:162-181`), while the read path uses that audience
   (`api/src/lib/lesson-summary.ts:40-56,163-172`). Membership removal must
   take effect on the next request; these are new feature paths that bypass the
   canonical active-membership authority.

4. **New child tables do not enforce same-account relationships at the database
   boundary.** The migration uses separate `school_id` and plain-ID FKs for
   `assignment_files`, `submission_files`, `submission_topic_choices`,
   `homework_reminders`, `quiz_students`, `quiz_questions`, `quiz_attempts`,
   and `quiz_answers` (`...homework_quizzes.sql:75-117,143-197`). For example,
   `quiz_students.quiz_id` and `student_id` are individually valid but there is
   no `(school_id, quiz_id)` or `(school_id, student_id)` composite constraint;
   the same gap exists for assignment/submission files. The current database
   standard explicitly says a plain ID FK plus a separate account column is
   insufficient when mismatched tenants can be stored. Add composite
   uniqueness/FKs or equivalent database-enforced invariants and cross-account
   negative tests.

## Product and authority assessment

- The new Quiz route shape is authenticated workspace-only and objective/MCQ-
  shaped, so it is compatible with DOM-007/DOM-009/DOM-010 at a high level.
  No new public, guest, marketplace, or standalone Quiz mount was found in the
  changed API mounts. Existing retired Quiz surfaces remain separate legacy
  residue and are not treated as introduced by this candidate.
- New routes do use JWT, profile resolution, selected-account context, and
  tutor/course checks. The route inventory records the new mounts.
- The migration enables RLS, revokes public/anon/authenticated table access,
  grants the new tables to `service_role`, and uses `SECURITY DEFINER` with
  `SET search_path = ''`. These are positive controls, but they do not repair
  the missing active-membership and database relationship invariants above.

## Verification record

- `git diff --check ddc90e174642ed64fd54d7ac7443f693f31d7015 87612f533e91ba4e09cb2d012d60487612515f28` — clean.
- Exact candidate files were inspected with `git show <sha>:<path>`; no
  candidate checkout was created.
- No tests or local database runtime gate were run in this dirty worktree.
- No remote Supabase/database query, mutation, deployment, commit, or push was
  performed.

The candidate should not be accepted until the four blocking findings are
corrected and focused negative authorization/database tests demonstrate the
active-membership, relationship, and safe-error contracts.
