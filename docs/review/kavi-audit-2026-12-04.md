# Kavi audit, 4 Dec 2026

Evidence, not authority (see `docs/engineering/DOCUMENT_AUTHORITY.md`). It
records where Kavi can be used today, what each feature reads, when it refuses,
and where it is missing or differs from the specs. Gathered by reading the code
on `ui/auth-split-and-polish`. The main findings (1, 2 and 3 below) were
checked again by hand against the code.

## Why

The owner's view: "the Kavi stuff was not thought through in many places." The
pattern behind that: each Kavi feature was built for one place, a lesson
summary, a quiz builder or a student page, rather than for where tutors
actually work. One-to-one tutors, who are the main audience (00 decision 1),
get the least from Kavi early on.

## What each feature needs, and where it can be used

| Feature | Reads | Refuses when | Where a tutor can use it |
|---|---|---|---|
| `course_plan` | Course, tutor assignment, onboarding answers | Prompt under 20 characters or 3 words | Course › Plan › Draft with Kavi (not on sample courses or when a draft plan exists) |
| `regenerate_untouched_modules` | Plan, topic statuses, lessons | No untouched modules | Plan header › Export ⋯ menu only |
| `starting_check_questions` | Plan topics and objectives | Every topic lacks detail | Course page › Starting check card |
| `suggested_topic_order` | Starting check, one attempt, results | Every topic answered "knew" | Starting check results, per finished attempt |
| `lesson_plan` | Lesson, plan topics, latest summary (never notes) | Topic of 2 words or fewer, no linked topic, no earlier summary | Lesson page › Lesson plan tab |
| `summary_from_recording` | Recording transcript (background job) | No consent, under 5 minutes, Kavi off | Summary editor card, Show it |
| `summary_from_notes` | That lesson's notes, ticks, topics | Notes empty or too short; a usable recording exists | Summary editor › Draft with Kavi |
| `homework_suggestion` | From a lesson: lesson, plan topics, completed summary. **New today:** from a course: latest completed summary, Next and Needs work topics, plan topics, tutor's line | No summary, no topics, and too few words | Set homework, **now wherever it opens** once a course is chosen |
| `homework_feedback` | Homework, the student's typed answer and photos | Nothing handed in; photo unreadable | Marking sheet › Draft feedback with Kavi (needs "Kavi can read handed-in work") |
| `quiz_questions` | Plan topics and objectives | Topics lack detail | New quiz › Generate with Kavi; builder › Add 5 more, regenerate |
| `ask_kavi` | Student's goal, summaries, statuses, homework, quizzes, attendance | Fewer than 2 completed summaries | Student page only |
| `suggestion_cards` | Summaries, statuses, upcoming lessons, starting checks | Fewer than 2 summaries | Dashboard; student page (see gap 1) |

## Gaps, most important first

1. **Student-page "Kavi suggests" is always empty.** The background job only
   makes dashboard cards. Student cards are made only by
   `POST /kavi/suggestions/refresh` with `scope: 'student'`, and the web never
   calls it (`web/src/lib/kavi/api.ts:115` has no callers). *Checked by hand.*
2. **Homework suggestions only from a lesson.**
   - **Fixed today:** Set homework now offers Draft with Kavi from any page
     once a course is chosen (spec 10 HW-01).
   - **Still missing:** the classroom's Lesson tools has no Set homework or
     Kavi.
3. **The summary editor's homework suggestion ignores the summary being
   written.** The dialog never sends `summary_draft_id`, so Kavi sees only a
   *completed* summary. Straight after a lesson that means just the title and
   plan topics. *Checked by hand.*
   - **Fixed today:** the suggestion's linked topics were being dropped; they
     are now kept on the homework.
4. **One-to-one tutors get nothing early on.** Ask Kavi and suggestion cards
   need 2 completed summaries. On a new one-student course that's the first
   two weeks or more with nothing. The Ask Kavi box shows but only refuses
   after the tutor types a question.
5. **Refusal and failure wording doesn't match the specs.**
   - Homework feedback: spec 10.
   - Lesson plan: spec 05, which also has **Link a topic** and **Write my
     own**.
   - Quizzes: spec 11.
   - **Fixed today:** `no_summary_or_topic_context` had no wording at all; it
     now does.
6. **Ask Kavi lives on the student page only.** Not on a one-to-one lesson or
   course page, where it would be natural, and `course_id` is never sent.
7. **Regenerate untouched modules is hidden** in the Export ⋯ menu.
8. **Group-only bugs.**
   - A starting-check order draft is stored per check, not per student
     attempt, so in a group one student's suggested order can show under
     another's.
   - A failed first quiz generation leaves an empty saved draft.

Smaller points:
- The quiz weak-topic card says "Kavi suggests" but is a rule, not Kavi.
- "Kavi suggestions on the dashboard" also switches off student-page cards.
- Ask Kavi reads course summaries without checking the student was in that
  lesson (a group concern).
- Not checked: whether a solo tutor always counts as admin for Kavi settings,
  and always has a `tutor_course_assignments` row for suggestion refreshes.

## Suggested order to fix

1. Make student cards: refresh on opening a student page when stale, and add
   student scope to the background job (gap 1).
2. Send the summary draft from the summary editor (gap 3).
3. Lower the floor for one-to-one: a first card after 1 summary or a starting
   check, and hide Ask Kavi with a one-line reason until it can answer
   (gap 4).
4. Wording pass against specs 05, 10 and 11 (gap 5).
5. Ask Kavi on one-to-one lesson and course pages (gap 6).
6. The group fixes (gap 8).
