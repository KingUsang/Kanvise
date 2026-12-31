# Kanvise

**An AI teaching platform that shows a tutor which student is falling behind, on which topic, and what to teach next.**

[Live site](https://kanvise.com) · [Architecture](#how-it-fits-together) · [Run it locally](#prerequisites-and-setup)

![Recordings page showing who joined each lesson, who was late and who missed it](docs/design/screenshots/05-classroom/admin-rec-open-1280.png)

## Why it exists

We spoke to more than 50 tutors before building. Tutors needed to know which
student was falling behind and what to teach next. Kanvise keeps teaching, exams,
homework and records in one place, then uses those records to point the tutor to
the student who needs help.

It started as a hackathon project and had 35 sign-ups in its first three weeks.

## What it does

- **Kavi, the AI assistant.** Reads a student's lesson summaries, quizzes and
  homework, finds the topic they keep getting stuck on, and shows the records
  behind it. It also turns a lesson recording into a summary and drafts course
  plans, quizzes and homework feedback. The tutor approves before a student sees
  anything.
- **Live classes on our own servers.** Video, chat, screen sharing, whiteboard and
  recording through PlugNMeet, for under €10 a month.
- **Timed mock exams.** JAMB-style papers with a question bank and automatic
  marking. The exam submits itself if a student leaves the window for two minutes.
- **Many schools, one system.** Tutors, students and schools have separate accounts,
  and access checks stop one school from seeing another's data.
- **Everything around the lesson.** Booking links, attendance, homework, reminders by
  email and push, and Paystack payments for supported enrolments.

![Student home page with the next lesson, upcoming lessons and work to do](docs/design/screenshots/04b-fixes/student-sa-03-home-lessons-1280.png)

## How it fits together

```mermaid
flowchart LR
  U[Tutor or student] --> W[Next.js web app<br/>Vercel]
  W --> A[Hono API<br/>Oracle Cloud]
  A --> D[(Supabase<br/>Auth + PostgreSQL)]
  A --> R[(Cloudflare R2<br/>files)]
  A --> P[PlugNMeet<br/>live classes]
  A --> K[Kavi<br/>AI jobs]
  A --> Y[Paystack]
```

**Stack:** TypeScript, Next.js, React, Tailwind CSS, Hono, Node.js, PostgreSQL,
Supabase, PlugNMeet, Paystack, PostHog and Sentry.

Good places to start reading:

| Area | Where |
| --- | --- |
| What Kavi is allowed to send to an AI model | [api/src/kavi/privacy-guard.ts](api/src/kavi/privacy-guard.ts) |
| How Kavi's answers are tested | [api/src/kavi/eval](api/src/kavi/eval) |
| Exam rules when a student leaves the page | [anti-cheat-wrapper.tsx](web/src/components/student/anti-cheat-wrapper.tsx) |
| Tests that keep schools apart | [api/src/routes/account-tenancy.test.ts](api/src/routes/account-tenancy.test.ts) |
| Database changes and access rules | [supabase/migrations](supabase/migrations) |

## Who built it

[Emmanuel Usang](https://github.com/KingUsang), co-founder and technical lead, led the
build from the first commit, including the live classes, exams, bookings and
multi-school setup. Kavi was built with another engineer.

---

# For developers

## Repository layout

```text
Kanvise
├── web/                    # Next.js 16 + React 19 frontend
│   ├── src/app/            # App Router pages and route handlers
│   └── src/components/     # Public, dashboard, and classroom UI
└── api/                    # Hono + TypeScript API on Node.js 22
    ├── src/routes/         # Domain API routes
    ├── src/middleware/     # Auth, profile, role, and account middleware
    └── src/lib/            # Supabase and shared backend utilities
```

The repository is an npm workspace. The root `package-lock.json` is the single
lockfile and root commands own installation and orchestration. The web app and
API run as separate workspaces.

## Current topology

- Next.js runs the web application and dashboard on Vercel.
- Hono runs the API on an Oracle Cloud ARM64 VM as a systemd service
  (`kanvise-api-staging`, `kanvise-api-production`). GitHub Actions deploys a
  verified build artifact through a self-hosted runner; see
  [Oracle API deployment](docs/operations/oracle-api-deployment.md).
- Supabase owns Auth and PostgreSQL; Cloudflare R2 owns application objects.
- PlugNMeet owns live-room media. Its recorder capacity uses AWS infrastructure.
- Paystack provides payment-provider integration for supported enrolment flows.
  Payment behaviour is on hold pending an owner-led revamp.

## Branch flow

Work lands on `staging` through a pull request, is checked on the staging
deployment, then `staging` is promoted to `main` (production) by the owner.
Never commit directly to `main`.

See the [engineering index](docs/engineering/README.md) for current standards,
accepted decisions, runbooks, and the document authority map. Historical
topology documents are evidence, not instructions for new work.

## Prerequisites and setup

Use Node.js `22.23.1` and npm `10.9.8` (the supported Node 22/npm 10 toolchain).
The repository declares the same policy in `package.json` and `.nvmrc`.

```bash
git clone https://github.com/KingUsang/Kanvise.git
cd Kanvise
npm install
cp web/.env.example web/.env.local
cp api/.env.example api/.env
```

Fill the local placeholders with disposable development credentials. The API
example is the configuration inventory for the typed runtime contract; never
commit real secrets. Browser-visible web configuration belongs in
`web/.env.local`, while API secrets stay server-side in `api/.env`.

## Root commands

```bash
npm run dev                         # run web and API together
npm run build                       # build both workspaces
npm test --workspace=api            # API tests
npm run lint --workspace=web        # web lint
npm run type-check --workspace=web  # web TypeScript check
npm test --workspace=web            # web tests
```

Local database work uses the Supabase CLI (`supabase start`, `supabase db reset`,
`supabase test db`). The CI workflow [verify.yml](.github/workflows/verify.yml)
runs the same database gate on pull requests. Utilities that use a service-role
key (`seed.js`, `unseed.js`, `test-db.js`, `list_emails.js`) refuse to run unless
`SUPABASE_URL` points at a local host.

The web app defaults to [http://localhost:3000](http://localhost:3000) and the
API to [http://localhost:3001](http://localhost:3001). Workspace environment
templates are [web/.env.example](web/.env.example) and
[api/.env.example](api/.env.example).

## Engineering entrypoints

- [Engineering standards and authority](docs/engineering/README.md)
- [Current document authority map](docs/engineering/DOCUMENT_AUTHORITY.md)
- [Operations guides](docs/operations/) (email, R2, PWA push, PlugNMeet, Oracle API deployment) and [runbooks](docs/runbooks/README.md)
- [Implementation deviations](docs/deviations.md), the single bug and conflict register
- [Archived documents](docs/archive/) (superseded or historical; never authority)
- [API runtime environment contract](api/src/config/runtime-env.ts)
- [Web workspace instructions](web/README.md)

Keep changes focused, preserve unrelated worktree changes, and report the
exact commit and commands used for verification.
