# 23 · Onboarding tour

Status: first build done (7 December 2026), awaiting owner review before it
merges. It amends 01 SH-02 and SH-04, 02 ONB-08 and SET-01 to SET-03, 03 DB-02
and 21 AU-03 (see "What changes elsewhere").

| Built | Not built yet |
|---|---|
| Welcome card for all four roles (TOUR-01) | First-visit tips (TOUR-07) |
| Getting started card, sidebar pill, finish card (TOUR-04 to TOUR-06) | After and before the first lesson (TOUR-09, TOUR-10) |
| Walk-through and **Show getting started** (TOUR-02, TOUR-08) | Student touches (TOUR-11) |
| Lines inside the New lesson wizard (TOUR-03) | |
| Help guides at `/help` (TOUR-13) | The one-minute video (the link shows once `NEXT_PUBLIC_INTRO_VIDEO_URL` is set) |
| Tour state on the server, sign-in redirects, analytics events | Funnel dashboard in PostHog (TOUR-14) |
| Early-access nudge emails (TOUR-12), off until switched on | |

**Who:** independent tutors first; then agency owners, admins invited to an
agency, and tutors invited to an agency. Students get a light touch only
(TOUR-11).
**Goal:** an independent tutor has a first lesson on the calendar, or a payment
link sent, within five minutes of finishing Kavi's questions, and completes the
first lesson's summary after teaching it. Everyone else knows where their work
lives after one short tour.

## The whole journey

Onboarding is more than the tour. It runs from sign-up to the second lesson, in
and out of the app:

| Stage | When | What guides them | Where |
|---|---|---|---|
| 1. Get in | Sign-up | Kavi's five questions (02), then straight to the tour. Sign-in brings back anyone who left halfway (21 AU-03) | Built |
| 2. First lesson on the calendar | Minutes 1 to 5 | The core tour: lesson, classroom, get paid | Built |
| 3. Before the lesson | Day before, and when the classroom opens | One reminder to test the classroom, one coach mark on **Join** | TOUR-10 |
| 4. After the lesson | First lesson ends | The second moment: the first summary, with Kavi | TOUR-09 |
| 5. Habits | Week one and two | "When you're ready" ideas, first-visit tips, emails that follow progress | TOUR-06, TOUR-07, TOUR-12 |
| Throughout | Any time | Help guides, a short video, support chat | TOUR-08, TOUR-13 |

Empty pages already explain themselves and offer their next action (04, 06,
05). The tour relies on them for anyone who skips it.

## Why a tour, and not only the checklist

- The checklist lives on its own page (`/setup`). Once you leave it to do a step,
  nothing guides you, and many people never go back.
- Its order (students → course → course plan → lesson) predates one-off lessons
  (PAY-101). A first lesson now needs one wizard: it can add the student on the
  way, or be paid with the payer becoming the student.
- Invited tutors and admins get no guidance beyond one banner.
- A tour of empty screens ("this is the Courses page") does not fix it either.
  People skip it and end with nothing set up.

So the tour takes the person through the real flows, and a step ticks only when
the real thing exists, from the same server facts the checklist uses today.

## Design rules

1. **Do, don't show.** Every core step ends with something real: a lesson, a
   working classroom, a bank account.
2. **Three core steps at most per role.** Everything else is offered as "when
   you're ready", never as a chore.
3. **One guide at a time.** One tour, one coach mark on screen, never stacked on a
   dialog that isn't part of it.
4. **Leave any time, pick up anywhere.** Progress comes from the server, so it
   follows the person across devices. A pill in the sidebar always shows where
   they are.
5. **Never in the way of teaching.** Nothing shows in the classroom, on payment or
   booking pages, or while the person is in a live lesson.
6. **Kavi's voice, scripted.** Fixed lines, no AI call, as in 02.
7. **Accessible and phone-ready** from the first build (see Accessibility, Phones).

## Building blocks

The main surface is a card on the dashboard, not a chain of popovers. Short tours
finish far more often than long ones, progress that ticks from real actions
works, and spotlight popovers are the hardest pattern to make accessible, so they
are kept for a short "where things are" walk-through.

| ID | Piece | What it is |
|---|---|---|
| TOUR-01 | Welcome card | Dialog on the first dashboard visit: a small drawn picture (lesson, joined, paid; no payment for invited tutors), Kavi, two lines, the steps with their times, a primary and a quiet button |
| TOUR-02 | Walk-through | Up to four stops. On wide screens a spotlight on the real control with a card beside it; on phones a card at the bottom that names it. **n of N**, **Skip tour**, **Esc** |
| TOUR-03 | In-flow hint | A Kavi line inside the New lesson wizard, only while the first lesson is not done |
| TOUR-04 | Progress pill | Replaces the sidebar Setup card: **Getting started**, **1 of 3 done**, with a ring. Goes to the dashboard. Also in the phone More sheet |
| TOUR-05 | Getting started card | Above Today: the steps side by side (stacked on phones), the next one open with its button, done ones ticked. **Hide** (with Undo) and a link to the help guides |
| TOUR-06 | Finish card | A short celebration and up to three "when you're ready" ideas |
| TOUR-07 | First-visit tip | After the tour: one small tip the first time a person opens certain pages (not built) |
| TOUR-08 | Bring it back | **Show getting started** in the Help menu (01 SH-04), only while the card is hidden. There is no replay of the walk-through: pointing at menu items taught nothing |

## Independent tutor

**Entry:** Kavi's questions save (ONB-08) and open `/dashboard` with TOUR-01.

### TOUR-01 · Welcome

> Let's get your first lesson on the calendar, Casey.
> Three short steps, about four minutes.

Buttons **Show me how** and **I'll look around first**. Either way the Getting
started card stays on the dashboard.

**Show me how** blurs the page except the one button step 1 needs and asks them
to press it (**Click Schedule lesson**, with **Not now**). Pressing it opens the
form on the same page.

Starting a lesson, course, student or tutor never moves the person to another
page first, from anywhere in the dashboard. Choosing several students or tutors
is a drop-down list, not a long set of checkboxes.

An agency owner is not counted as a tutor until they choose **Add me as a
tutor**, so their first step is **Add a tutor**.

**Check your classroom** also ticks once the person has been in a real lesson's
classroom, not only the test room.

### The three steps

| # | Step | Button | Ticks when | Skippable |
|---|---|---|---|---|
| 1 | Schedule your first lesson | **Schedule a lesson**, or **Or let them pick a time** (a booking link) | The account has a lesson, a payment link that is not revoked, or an active booking link | No |
| 2 | Check your classroom | **Test classroom** | This person has opened the test classroom (07 CR-10) | No |
| 3 | Get paid | **Add bank account** | The account has a payout bank account | Yes, **Not now** |

**Schedule a lesson** opens the New lesson wizard (05 LW) over the dashboard.
After a lesson is made, one walk-through stop shows where it went (**Your
lessons**).

### Lines in the wizard (TOUR-03)

| Place | Kavi line |
|---|---|
| Who is it for | **Start with one lesson. Add your student here, with their email so the join link reaches them.** |
| Who is it for (answered "Yes, I have students") | **Add one student for now. You can import the rest from Students later.** |
| Who is it for (agency) | **Pick the student and who teaches it. The lesson appears on that tutor's dashboard.** |
| Payment | **Teaching for free? Carry on. Charging? Choose Paid, and you get a payment link to send.** |
| Payment link made | **Send this link so they can pay for the lesson.** When they pick the time: **Send this link. When they pay and pick a time, the lesson lands on your calendar.** |

### TOUR-06 · Finished

Confetti (off with reduced motion), then **You're ready, Casey.** with **Your next
lesson is {day, time}.** or, with a link and no lesson yet, **Your link is ready to
share. The lesson lands on your calendar when they pick a time.** Ideas, at most
three: **Create a course**, **Import your students** (answered yes), **Set your
weekly hours**, **Open the sample course**.

Someone who had already done every step before the tour existed gets neither the
welcome nor the finish card.

## Agency owner

The person who created the agency, in the admin view.

> Let's get your agency teaching, Casey.
> Add a tutor, put a lesson on the calendar and set up payments.

| # | Step | Ticks when |
|---|---|---|
| 1 | Add a tutor | The agency has a tutor |
| 2 | Schedule the first lesson | A lesson or payment link exists |
| 3 | Get paid (skippable) | Payout bank account |

**Finish ideas:** **Create a course**, **Invite an admin**, **Watch lessons
live**.

## Admin invited to an agency

No steps: the agency is already set up. The welcome card replaces the admin
Welcome banner (03 DB-02), and **Show me around** runs the walk-through over
Tutors, Lessons and Live now. The tour is finished as soon as they answer.

## Tutor invited to an agency

> Welcome to Science Students Academy, Casey.
> Your admin adds your courses and lessons. Here's where they'll be.

**Show me around** walks over Today, Courses and Lessons. Then one step, **Check
your classroom**, on the card and pill. When it ticks, a toast says **Your
classroom works. You're ready to teach.**; there is no finish card.

## Before the first lesson (TOUR-10)

- **Day before the first lesson** (or two hours before, if it was booked the same
  day), and only if **Check your classroom** is not done: an email, **Test your
  classroom before {student} joins**, linking to the test classroom (TOUR-12).
- **When the classroom opens** for the first lesson: one coach mark on its row in
  Today: **Join opens your classroom. {Student} can come in from {time}.** Once
  only, per person.

## After the first lesson (TOUR-09)

Scheduling is half of first value. The other half is the loop Kanvise is built
for: teach, then send the student a summary. This happens once, for the person's
first lesson that reaches **Awaiting summary** (08).

1. **Dashboard card**, at the top of the banner area (03 DB-02 priority 1), with
   Kavi: **Your first lesson is done. Write its summary and {student} gets it in
   their app. Kavi can draft it for you.** Button **Write summary**, and ✕.
2. **In the summary editor** (08 SM-01), in-flow hints (TOUR-03):

| Place | Kavi line |
|---|---|
| Draft buttons, with a recording | **I'm drafting this from the recording. Press Show it when it's ready, then check every line.** |
| Draft buttons, no recording | **Write a few notes, then Draft with Kavi turns them into a summary.** |
| Covered topics (lesson on a course) | **Tick what you covered. The course plan keeps count.** |
| Complete | **Complete sends it to {student}. You can still edit it afterwards.** |

3. **After Complete:** Kavi: **That's the whole loop: schedule, teach, summarise.**
   For a one-off lesson it adds the natural next step: **Seeing {student} again?
   Make a course so lessons, homework and progress stay together.** with
   **Create course**.
4. **If the first lesson was Not held** (05): the card reads **Your first lesson
   didn't happen. Reschedule it?** with **Reschedule**.

Agency owners who don't teach skip this; their tutors see it for their own first
lesson. An invited tutor sees it for their first lesson in that agency.

## Students (TOUR-11)

A student's onboarding is their first join, so there is no tour. Spec 09 already
covers the first day (SA-01, SA-02, Empty first day). The tour adds two things:

- **First summary:** when their first summary arrives, Home shows once: **{Tutor}
  wrote up your lesson. See what you covered and what's next.** with **Read it**.
- **First homework:** a one-line tip on the homework page: **Hand it in here.
  {Tutor} marks it and you'll see the feedback.**

## First-visit tips (TOUR-07)

After the core steps are done or the tour is hidden, a single small tip appears
the first time a person opens these pages. One tip on screen at a time, at most
one per visit, never during the tour.

| Page | Tip |
|---|---|
| A course page | **The course plan is the list of topics. Lessons and summaries tick them off.** |
| A lesson summary | **Kavi can draft this from the recording or your notes. You check it before it's sent.** |
| Students | **Import a list from a spreadsheet with Add students → Import a list.** |
| Payments | **Payment links work for one lesson or a whole course.** |

Each tip has **Got it** and a **Learn more** link to the matching help guide page,
once the help site exists (01 SH-04).

## Emails that follow progress (TOUR-12)

Built 9 December 2026 as **early-access nudges**, replacing the five emails that
were sent by account age. Rules in `api/src/jobs/nudge-rules.ts`, wording in
`api/src/emails/templates/nudge.tsx`. Off until `EARLY_ACCESS_NUDGES=on`.

**Who:** account owners and tutors. Other admins get none. An invited tutor is
never asked to set the account up or to schedule a first lesson.

Each person gets at most one, for the first thing still missing:

| Step | When | Link |
|---|---|---|
| Setup questions | Owner hasn't answered them | `/onboarding` |
| First lesson | None held and none coming | New lesson wizard |
| Classroom check | First lesson coming, classroom never opened | `/class/test` |
| Next lesson | Has held one, nothing in the next 7 days | New lesson wizard |
| Your week | Mondays, when none of the above applies and lessons are coming | Lessons |

- One a day for the first 7 days after a person's first nudge, then at most
  three a week.
- 9 am to 5 pm in the person's timezone; none on a day they already got a
  Kanvise email, or within 20 hours of signing up.
- A repeated step changes its wording.
- Setup, first lesson and classroom nudges stop six weeks after the first
  nudge; Next lesson stops six weeks after the last held lesson.
- The unsubscribe switch (`kanvise_tips`, 18 NTF-04) covers them. No database
  change: each send is a row in `email_deliveries`.

## Help (TOUR-13)

Guides are public pages in the app at `/help`, with search, one page each
(`web/src/content/help.ts`). The Help menu's **Help guides** opens them unless
`NEXT_PUBLIC_HELP_URL` points elsewhere. When a button label changes, change the
guide too.

Schedule a lesson; test your camera and microphone; get paid; write a lesson
summary; courses and course plans; add or import students; add tutors and admins;
for students, join a lesson and hand in homework.

- **Video:** **Watch a one-minute intro** on the welcome card, hidden until it
  exists.
- **Contact:** each help page ends with the support email. The Help menu keeps
  **Chat with support**.

## Rules

- **Starts once** automatically, per person per account (02 ONB-12 accounts get
  their own).
- Opens only on `/dashboard`. An agency owner or admin working as a tutor sees no
  admin tour, and the other way round.
- **Hide getting started** removes the card and pill, with an **Undo** toast.
  **Show getting started** brings them back.
- **Any order.** Doing a step elsewhere ticks it the same way.
- **The sample course never ticks a step.**
- If tour state cannot be read, nothing shows and the dashboard works as normal.
- A walk-through stop whose control is not on this person's screen is left out.

## Accessibility

- A coach mark is a non-modal dialog labelled by its title. Focus moves to it when
  it opens and returns to the highlighted control when it closes. **Esc** closes
  the coach mark (the tour pauses).
- The spotlight is never the only cue: the text names the control (**New lesson
  at the top**).
- Each Kavi line is announced once, when shown (01 SH-12).
- Reduced motion: no spotlight animation, no burst, lines appear at once.
- Targets at least 44px (16).

## Phones

No spotlight: walk-through stops are a card at the bottom that names the place.
The Getting started card stacks its steps. The pill is in the More sheet. On
short screens the welcome picture is left out so the buttons stay in reach.

## Data

- **Facts:** `GET /onboarding/tour` returns the role's tour, state and facts
  (lessons, payment links, booking links, tutors, payout account, classroom
  checked).
- **State, per person per account:** table `onboarding_tour_state`
  (welcome seen, hidden, finished, classroom checked), written by the API only.
  `POST /onboarding/tour` records `welcome_seen`, `hidden`, `shown_again` and
  `finished`; opening the test classroom records the check for any staff member.
- **Events:** `tour_shown`, `tour_step_started`, `tour_step_completed`,
  `tour_step_skipped`, `tour_hidden`, `tour_finished`, `tour_replayed`.

## Measuring and testing (TOUR-14)

**The funnel**, per new account owner, in PostHog:

1. Signed up
2. Answered Kavi's questions
3. First lesson or payment link
4. Classroom checked
5. First lesson held
6. First summary completed
7. A second lesson within 14 days

Step 3 within 24 hours is the activation number. Step 7 is the one that says
onboarding worked. Record today's numbers before the tour ships, so there is
something to compare.

**Testing:**
- Before building: walk three to five real tutors through the design preview
  (`/design-preview`) and watch where they hesitate.
- After shipping: watch the drop-off between funnel steps weekly for the first
  month, and change the step people leave at.

## What changes elsewhere

| Spec | Before | With the tour |
|---|---|---|
| 01 SH-02 item 3 and Setup row | Setup card and Setup item | Progress pill (TOUR-04); no Setup item |
| 01 SH-04 | Help guide to an external site | **Show getting started** (while the card is hidden) and **Help guides** (`/help`) |
| 02 ONB-08 | Answers save and open `/setup` | Answers save and open `/dashboard` with TOUR-01 |
| 02 SET-01 to SET-03 | `/setup` page is the guide | Replaced; `/setup` redirects to `/dashboard` |
| 03 DB-02 | Welcome banner for invited tutors and admins | The tour's welcome card |
| 21 AU-03 | Sign-in lands on `/setup` until done | Sign-in lands on `/dashboard`; an owner with unanswered questions goes to them first |

## Decisions the owner can still change

1. `/setup` is gone rather than kept beside the tour.
2. A payment link or booking link counts as the first step done.
3. The course plan is no longer a setup step.
