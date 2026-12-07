# Brief: Kanvise Help Centre

**Status:** Draft brief for the engineer (not engineering authority)
**From:** Kanvise founder
**Updated:** 2026-12-07
**Support address:** support@kanvise.com

## 1. Why we are doing this

Kanvise is a tool tutors run their income on. When a tutor cannot work out how to schedule a lesson, get paid or fix their camera five minutes before a class, they do not read documentation, they panic, message us, or leave. The help centre is how a small team supports a growing user base without drowning in email, and it is often a new user's first real impression of how much we care.

We have a first-pass help site at `/help` (8 text guides). It is crude. We want something a customer would describe as "these people have their act together".

What the business needs from it:

1. **Faster activation.** A new tutor goes from sign-up to first lesson, and first payment, with less friction and fewer drop-offs.
2. **Fewer support questions as we grow.** We have no support history yet, so the help centre has to answer the questions we can predict, and give us a way to learn the ones we cannot.
3. **Trust.** Clear, honest answers about money, privacy and who can see what make a tutor comfortable putting students and income on the platform.
4. **Confidence for students.** A student joining their first lesson, on whatever device they have, needs to feel it is safe and simple.
5. **A foundation we can grow.** What we build now must carry the next 50 articles without a redesign.

## 2. Direction

**References, not templates.** Study TutorCruncher, Teach 'n Go, TutorBird and LearnCube. Work out what each does well and where each frustrates, then do better for our users. Do not copy layout, wording or visuals. Give us a short written read-out of what you learned.

**Great UI, with intent.** The help centre is part of the product and must look like it. Every design decision needs a reason you can state. Nothing generic or templated: no stock art, no filler illustrations, no decoration that exists only to fill space. AI slop is not accepted, in design or in writing. Build on the Kanvise design language (`docs/design/` and the `/design-system` route).

**Human, explanatory writing.** Write like a knowledgeable colleague beside the reader. Explain what a feature is *for* and when you would use it, not only which buttons to press. Real tutoring examples, plain words, short sentences. A person must have written it and checked it against the real product.

**Show the product.** Words alone are not enough. Use screenshots and short demo clips that make it obvious where to look, including clips that play by themselves and zoom into the relevant part of the screen. **The format is your call, per article.** Choose what teaches best and stays maintainable: annotated screenshots, looping clips, step-by-step visual walkthroughs, interactive demos, or something better. Justify the choices and keep them consistent enough to feel like one system.

**Start small, built to scale.** A focused launch set done to a very high standard beats a large thin one. The structure, templates and asset workflow must make adding articles cheap and keep them consistent.

## 3. Who we are writing for

Design for real situations, not abstract personas. Confirm the details with us, but expect:

- **Independent Tutors:** teaching alone, short on time, not necessarily technical. They need quick answers and reassurance about money.
- **Agency Admins and Tutors:** running a team; they care about who can see and do what, adding people, and keeping students and payments organised.
- **Students:** often young, joining via a link. They need to join a lesson and hand in work without help.

Do not assume a device. People will use laptops, tablets and phones, so it must work well on all of them. We do not yet know the mix, so measure it after launch rather than guess. Keep pages light regardless.

## 4. Where the content comes from

Do not invent topics. Build the content plan from evidence:

1. **Anticipated questions.** We have no support history yet. Work out the likely questions by thinking through each journey step by step, and from what competitors' users ask. Rank them by how badly a person is stuck (for example, cannot join a paid lesson) and how many people it affects.
2. **The product itself.** Walk every screen as each type of user and make a feature inventory.
3. **Our flows and rules.** `docs/design/redesign/` and the standards are the source for intended behaviour and wording. The running app is the final judge. Nothing from `docs/archive/` is authority.
4. **People who have never seen Kanvise.** Watch two or three real tutors or students attempt a task using only your draft help. Where they stumble is your edit list. With no support history, this is our main source of evidence.

## 5. What we want delivered

1. **Research read-out:** the competitor study, the question map and the feature inventory, in a few pages.
2. **Proposal:** content plan (launch set and what follows), information structure, design direction, formats you intend to use, and the technical approach with trade-offs. We approve before you build.
3. **Launch content:** about 10 to 15 articles across Independent Tutor, agency Admin and Student, covering at least setup, adding students, scheduling, the classroom, getting paid, and a student's first lesson and homework. Plus a **getting-started path** for each audience.
4. **Troubleshooting that people actually use.** The classroom (camera, microphone, browser, bad connection, "I can't hear anything") is likely to be a major source of questions. Treat it as its own first-class section, written for someone in a hurry.
5. **Money and trust pages.** Plain explanations of how payment, payouts and fees work, and what students, tutors and admins can each see. Confirm any payments detail with us before publishing it.
6. **The help centre experience:** structure, search that handles how people actually phrase things, and an excellent reading experience on every screen size.
7. **Help inside the product** (see section 6).
8. **A style guide and article template** so another person can add a consistent article in an afternoon.
9. **A maintenance system** (see section 7).
10. **Measurement** (see section 8).
11. **A scale plan:** what the next 20 articles are and in what order (Homework, Quizzes, Mocks, Recordings, Attendance, booking links, Kavi and so on).

## 6. Help should meet people where they are

The best help is the help nobody has to go looking for. Please propose and prioritise ideas such as:

- Links from key screens, empty states and error messages straight to the exact article, not to the help home.
- Help results inside the app's existing search, and tie-in with the onboarding tour and the "Getting started" card.
- Short, human wording at the point of confusion (hints and empty states) so the article is the deep dive, not the first stop.
- A pre-lesson "check your setup" path that connects to the existing classroom test page.
- **Shareable student guides:** tutors can send a student a short, friendly "how to join your lesson" page (by WhatsApp or email, for example), so the tutor does not have to explain it each time. This is likely a high-value feature for us.
- A contact path that gets us what we need the first time: when to email us, and what context to include, without making the user type it all out.
- Linking help to "What's new" so a product change and its help update ship together.

You are encouraged to bring your own ideas. Tell us which you recommend and why.

## 7. Keeping it true over time

Out-of-date help is worse than none. Treat accuracy as a product requirement:

- Every article has an owner and a "last verified" date, visible to readers.
- A way to catch drift: when a button, label or flow changes, we find out which articles are affected. Propose the lightest reliable mechanism.
- Visuals can be refreshed cheaply (so far as practical, regenerate rather than re-do by hand). Describe how.
- Help changes are part of "done" for product changes that alter what users see.
- A routine for turning questions we start receiving into articles, with a target time. This starts from day one, since we have no history.
- A review process: who approves new articles and how.

## 8. How we will know it works

Propose measurements that fit a small team, then agree them with us. At minimum:

- Which searches return nothing, and the top things people search for.
- Which articles are read, and whether they helped ("Was this helpful?" or equivalent).
- Which questions reach us after launch, and whether those on documented topics fall over time. Also what devices readers use.
- Whether new tutors reach their first lesson and first payment faster.

Tell us how and where this data is stored and what it does with user privacy. We already use PostHog; confirm with us before wiring anything. We have no baseline yet, so setting one up is part of the job.

## 9. Non-negotiables

- **Accurate.** Every label and step matches the running app exactly. Describe only what works today, never planned features. If the app and our docs disagree, check the app and tell us. Anything on hold or in flux (parts of payments, for instance) needs our confirmation first.
- **Our vocabulary.** Independent Tutor, tutoring agency, Admin, Tutor, Student, Course, Lesson, Homework, Quiz, Lesson summary. Never: learner, live class, class, session, assignment, report (for what a tutor writes after a lesson), observer, parent, guardian, diagnostic, waiting room. The classroom button is **Join classroom**. Sources: `docs/engineering/standards/01-product-domain-and-terminology.md` and `07-ui-design-accessibility.md`.
- **Accessible.** Proper headings, descriptive links, alt text, captions or transcripts for video, keyboard and screen-reader friendly, respects reduced motion. Text carries every instruction even when visuals are present.
- **Fast and light.** Set and meet a performance budget that works on a mid-range phone on a weak connection, as well as on a laptop.
- **Private.** Demo accounts and invented names only in every visual and example.
- **Ready to grow.** Writing and structure should not block translation or a future assistant that answers questions from these articles. We are not building that now; do not make it hard later.

## 10. Way of working

1. Research read-out and proposal, then approval.
2. One finished sample article per audience for tone, look and template sign-off.
3. Full launch set, tested with real first-time users, then our read-through on a phone and a laptop.

Repository rules (see `AGENTS.md`): read the relevant docs under `docs/engineering/` first; branch from `staging` and open pull requests into `staging` (never straight to `main`); no database, API, auth or deployment changes for this work. If you think you need one, stop and raise it. Do not run seed or fixture scripts against production. Keep content and component changes in separate pull requests where practical.

## 11. How we will judge it

- A first-time tutor completes setup and runs a first lesson from the help centre alone.
- Someone finds the right answer in about 30 seconds, on any device.
- It looks and feels deliberately designed, and nobody calls it generic.
- The writing sounds like a person who knows the product, and is right against today's app.
- A second person can add a consistent article using only your template and style guide.
- Once support questions start arriving, those on documented topics drop over time.

## 12. Out of scope

Marketing site copy, legal pages, email templates, engineering docs, new core product features. (Small in-app changes that link to help are in scope.)
