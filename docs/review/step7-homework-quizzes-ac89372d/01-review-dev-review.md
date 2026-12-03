# Independent review — Step 7 account-safe homework and quizzes

Date: 2026-11-30
Reviewer: `dev-review@workshop`
Candidate: `ac89372dd45122bafcf3a9ca24d863648b4d92cd`
Base: `ddb8d9d3bc54d26eac2057ba9b09dae8fbb35743`

## Verdict

**CHANGES REQUIRED**

The candidate has useful account-context and safe-error work, but the exact
candidate still has authorization/privacy and tenant-integrity gaps. Runtime,
database replay, and test gates were also explicitly unrun under the resource
hold, so the candidate cannot be accepted as an account-safe Step 7 vertical.

## Blocking findings

1. **Quiz draft update authorizes the wrong relationship.**
   `api/src/routes/quizzes.ts:199-214` authorizes `canManageQuiz` using the
   caller-supplied `data.course_id`, then passes an independently supplied
   `data.quiz_id` to `save_quiz_draft`. The update branch of
   `supabase/migrations/20261217090000_homework_quizzes.sql:459-464` loads the
   quiz by ID but never verifies `v_quiz.course_id = p_course_id` or the
   actor's capability for that quiz's course. A Tutor who can manage Course A
   can therefore submit Course A as the request context while rewriting an
   editable Quiz belonging to Course B in the same account. Authorization must
   resolve the existing Quiz and its course, then authorize that relationship
   inside the function/API boundary.

2. **Student homework detail can expose unpublished assignments.**
   `api/src/routes/homework.ts:107-110` loads assignments without an
   `is_published` predicate, and the Student branch at `:343-362` checks only
   course access and optional targeting. Unlike the hand-in RPC, it does not
   reject drafts. A Learner on the course can read an unpublished assignment's
   title, description, deadline, and submission state. Student detail must
   enforce publication before returning the resource.

3. **Direct reminder targeting bypasses active course membership.**
   `api/src/routes/homework.ts:427-429` accepts a target when the student ID is
   present in `for_student_ids`, without calling `studentHasCourseAccess`.
   Stale or revoked explicit targets can therefore still receive a reminder
   write. Explicit targeting must be intersected with canonical active
   membership plus current course access; the target list is not authority.

4. **Staff submission detail and marking do not consistently enforce current
   course enrolment.**
   `api/src/routes/homework.ts:520-538` reads any account-matching submission
   after checking only the staff actor's course capability; it does not verify
   that `studentId` is still an active Learner on the homework course.
   Likewise, `mark_homework` checks active account membership but not the
   assignment-course enrolment (`...sql:366-374`). Revoked/removed course
   participants can therefore leave submission data reachable or markable.
   Resolve the canonical active course relationship before both operations and
   keep the non-disclosing failure path.

5. **Migration tenant constraints are incomplete for the claimed account-safe
   schema.**
   The migration adds composite parent FKs for several new tables, but does not
   add a `(school_id, assignment_id) -> assignments(school_id, id)` FK for the
   existing `submissions` table. It also defines `quiz_questions.topic_id` as a
   plain FK to `plan_topics(id)` without a composite `(school_id, topic_id)` FK.
   Under the current database standard, account-scoped relationships must
   prevent cross-account references at the database boundary. Add compatible
   constraints with existing-row validation/replay evidence, or explicitly
   narrow the candidate claim and track the residue.

## Positive bounded observations

- The route inventory includes the new Homework/Quiz mounts and the candidate
  adds bounded safe RPC error mapping rather than returning raw database text.
- The API performs active-membership/course checks in several create/send/read
  paths, and the lesson-summary audience filtering is directionally correct.
- The exact diff is clean under `git diff --check`; no remote mutation was
  performed.

## Verification residue

The proof records focused tests, API/web typecheck, ESLint, migration replay,
pgTAP, generated-type comparison, advisors, build, browser, staging, and
provider gates as **not run** because of the active resource hold. These remain
required after the authorization and schema findings are corrected. No unknown
gate is treated as a pass.

## Handoff

Changes are required before acceptance of exact SHA
`ac89372dd45122bafcf3a9ca24d863648b4d92cd`. No code changes were made by the
reviewer.
