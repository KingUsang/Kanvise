# Brief: Kanvise Help Centre

**Status:** Draft brief for the content developer (not engineering authority)
**Owner:** Kanvise product owner
**Updated:** 2026-12-07
**Support address:** support@kanvise.com

## 1. The goal

Kanvise has a first-pass help site at `/help`: 8 short text guides. It works, but it is crude. We want a help centre that feels like it belongs to a mature, trusted product, and that a tutor, an agency admin or a student can use to get unstuck on their own.

A new tutor should be able to go from sign-up to their first paid lesson using only the help centre.

## 2. Direction

**References, not templates.** Study the help centres of TutorCruncher, Teach 'n Go, TutorBird and LearnCube. Work out what each does well (structure, tone, how they show the product, how quickly you find an answer) and what we should do better. Do not copy their layout, wording or visuals. Include a short write-up of what you took from them and why.

**Great UI, with intent.** The help centre is part of the product and must look like it. Every layout, colour, icon and illustration choice should have a reason you can explain. We do not accept anything that reads as generic, templated or AI-generated: no stock illustrations, no filler hero art, no decorative gradients and icon grids that exist only to fill space. Build on the Kanvise design language (see `docs/design/` and the `/design-system` route).

**Human, explanatory writing.** Write like a knowledgeable colleague sitting beside the reader. Explain what a feature is *for* and why you would use it, not only which buttons to press. Plain words, short sentences, real examples from tutoring ("you teach Maths to Ada on Tuesdays"). No corporate filler, no padding, no robotic "In this article we will...". Do not use AI to generate the copy or visuals and ship them unedited; everything must be checked against the real product and read by a person.

**Show the product.** Text alone is not enough. Use relevant screenshots and short demo clips. The clips we have in mind play on their own, silently and on a loop, and zoom into the part of the screen that matters so the reader sees exactly where to look. You choose the formats (annotated screenshots, zooming clips, GIF alternatives, anything else) based on what teaches best and stays maintainable. Whatever you choose must:
- work on phones and slow connections, and respect "reduce motion"
- not be the only way to understand a step (text and alt text carry the same information)
- be quick to re-record when the product changes (see section 4)

**Start small, built to scale.** Launch with a focused set that covers the first week of each audience's journey and does it very well, rather than a large, thin set. The structure, templates, asset workflow and design must make adding the next 50 articles easy and keep them consistent.

## 3. What we want delivered

1. **A launch set of articles** (suggested 10 to 15, you propose the final list) for the three audiences: Independent Tutor, agency Admin, Student. It must cover at least: getting set up, adding students, scheduling a lesson, running the classroom, getting paid, and the student's first lesson and first homework. Existing guides are a starting point and may be rewritten or replaced.
2. **A getting-started path** for each audience: a short, ordered route, not a pile of articles.
3. **A help centre experience** that makes answers easy to find: clear structure, good search, and a layout that is a pleasure to read on a phone and a desktop.
4. **Visuals for every launch article:** screenshots and/or short demo clips, taken from demo data only (never real people's information).
5. **A reusable article template and style guide** (voice, structure, how to capture visuals, naming, review process), so someone else can add an article in an afternoon and have it match.
6. **A scale plan:** a short note on how the structure grows to cover the rest of the product (Homework, Quizzes, Mocks, Recordings, Attendance, booking links, Kavi, settings and so on), and which articles come next.
7. **Links from the app** into the relevant article on the key screens and in the onboarding tour.
8. **Update the support contact** on the help site to support@kanvise.com (it currently shows a different address).

Implementation choices (content format, search approach, hosting inside `/help`, how videos are produced and served) are yours to propose. Explain your choices and their trade-offs before building.

## 4. Non-negotiables

- **Accurate.** Every button name and step matches the running app exactly. Describe only what works today, never planned features. If the app and our docs disagree, check the app and tell the owner. Anything on hold (parts of payments, for instance) needs owner confirmation before it is written up.
- **Our vocabulary.** Use Independent Tutor, tutoring agency, Admin, Tutor, Student, Course, Lesson, Homework, Quiz, Lesson summary. Never use learner, live class, class, session, assignment, report (for what a tutor writes after a lesson), observer, parent, guardian, diagnostic or waiting room. The live room button is **Join classroom**. Source: `docs/engineering/standards/01-product-domain-and-terminology.md` and `07-ui-design-accessibility.md`. Do not use `docs/archive/` as a source.
- **Accessible.** Proper headings, descriptive links, alt text, captions or transcripts for clips, keyboard and screen-reader friendly, readable for a general audience.
- **Private.** Demo accounts and invented names only. No real emails, phone numbers, payment or student details in any visual.
- **Maintainable.** Visuals can be refreshed cheaply when the UI changes. Record how.

## 5. Way of working

1. **Proposal first:** your read of the references, the proposed article list and structure, the format choices (including how the demo clips work) and a design direction. The owner approves before you build.
2. **One finished sample** article per audience for tone, look and template sign-off.
3. **Full launch set,** then a final read-through by the owner on a phone.

Repository rules (see `AGENTS.md`): read the relevant docs under `docs/engineering/` before changing behaviour or UI; branch from `staging` and open pull requests into `staging` (never straight to `main`); do not change the database, API, auth or deployment for this work. If you think something requires it, stop and raise it. Keep content changes and component changes in separate pull requests where practical. Do not run seed or fixture scripts against production.

## 6. How we will judge it

- A first-time tutor completes setup and runs a first lesson from the help centre alone, with nobody guiding them.
- A reader finds the right article within about 30 seconds.
- It looks like a deliberate, designed part of Kanvise and nobody can say it looks generic.
- The writing sounds like a person who knows the product, and is correct against today's app.
- A second person can add a new, consistent article using only your template and style guide.

## 7. Out of scope

Marketing site copy, legal pages, email templates, engineering docs, new product features.
