# Kanvise technical briefing (plain English)

**Audience:** non-technical co-founder preparing to pitch
**Status:** Briefing written from the code and current engineering documents on 2026-12-10.
It is a reading aid, not an engineering authority. If it disagrees with
`docs/engineering/`, the engineering documents win.
**Honesty rule used throughout:** every fact below comes from the repository. Anything
the repository cannot show (live user numbers, what is switched on in production, bills)
is marked **[CONFIRM]** so you can check it with engineering before you say it out loud.

---

## 1. The 60-second version

Kanvise is a workspace where tutors run their teaching business: classes, lessons,
homework, quizzes, live video classes, payments and progress tracking.

Inside it sits an AI assistant called **Kavi**. Kavi does the writing and planning that
eats a tutor's evenings: a course plan, a lesson summary, homework feedback, quiz
questions. Kavi only **drafts**. The tutor reads it, edits it, and presses confirm.
Nothing reaches a student, and no record changes, until the tutor does that. Students
never use Kavi.

If Kavi is off or fails, every screen still works by hand. Kavi saves time. It is never
the only way to do a job.

Memorise this sentence: **"Kavi drafts, the tutor decides."**

---

## 2. How the AI (Kavi) works

### 2.1 What Kavi is, technically

Kavi is **not** an AI model we built or trained. It is our own software layer that sends
carefully prepared requests to **third-party AI models** (the same kind of technology
behind ChatGPT or Claude) and checks what comes back before showing it to a tutor.

Think of it like a restaurant kitchen. The AI model is a very capable cook we hire by
the plate. Kavi is the head chef's process around that cook: it hands over only the
ingredients the cook is allowed to see, tells them exactly what dish to make, tastes the
result, and sends it back if it is wrong, before anything reaches the table.

**What is ours:** the prompts (instructions), the rules about what data the AI may see,
the checking of its output, the tutor review screens, the cost tracking and the testing.
**What is rented:** the language model and the speech-to-text engine.

### 2.2 The three vendors involved

| Job | Provider | Notes |
|---|---|---|
| Writing and reasoning | **Anthropic** (the Claude models) by default | Default model is the small, cheap, fast `claude-haiku-5-5`. The code can also use Groq, OpenAI or OpenRouter instead. This is a one-line configuration change, not a rewrite. |
| Turning class recordings into text | **Deepgram** (model `nova-3`) | Speech-to-text, with "who said what" labelling. |
| Where recordings and files live | **Cloudflare R2** | Private storage. Not an AI vendor, but the recording passes through it. |

Why this matters for a pitch: we are not locked into one AI company. If a vendor raises
prices, has an outage, or a better model appears, we switch.

### 2.3 What Kavi can do today (12 features)

| When | What Kavi drafts | What the tutor does |
|---|---|---|
| Starting a course | Course plan: modules, topics, objectives | Reviews, then "Use this plan" |
| Tidying a plan | New wording for modules nobody has used yet | Picks Replace or Keep per module |
| Before a first lesson | Two multiple-choice questions per topic (the "starting check") | Edits, then sends |
| After a check | Suggested order for the next topics | Accepts or ignores |
| Planning a lesson | A lesson plan only the tutor sees | Keeps it or writes their own |
| After a lesson | A summary, from the **recording** or from the tutor's private lesson notes | Edits, then "Complete" |
| Setting homework | A suggested title and instructions | Uses it or ignores it |
| Marking homework | A feedback draft (it can read photos of handwritten work). **The mark is always the tutor's** | Edits, then saves |
| Making a quiz | Multiple-choice questions, labelled "unchecked" until the tutor verifies | Checks each, then sends |
| On a student's page | An answer to a question like "How is Casey doing?", with links to the evidence it used | Reads and decides |
| On the dashboard | Extra suggestion cards ("a topic that keeps coming up") | "Use this" or "Not now" |

### 2.4 What happens when a tutor clicks a Kavi button

In plain steps (technical names in brackets for when someone asks):

1. **The request arrives** at our server and we check who the tutor is and which tutoring
   account they are acting in (login and tenancy checks, see section 3.4).
2. **We gather context**: only the data this specific feature is allowed to see, such as
   the course name, topics, or this lesson's notes.
3. **A privacy guard inspects the package** before it leaves our servers. It blocks
   emails, phone numbers, passwords and tokens, and blocks the tutor's private notes
   about a student from *every* feature. Student first names are only allowed in the
   four features where the output needs them.
4. **We send it to the AI model** with a versioned prompt template and the tutor's
   account settings (writing style, level naming such as "JSS1 to SS3", audience).
5. **The AI replies in a strict format** (a "schema"). If the reply is malformed, we
   automatically ask once more with the error attached. If it is still wrong, the tutor
   sees "Kavi couldn't generate this right now" and the manual route.
6. **The draft streams onto the tutor's screen** piece by piece, like a chat.
7. **The tutor reviews it.** We record whether the draft was used, partly used or
   discarded, plus optional thumbs up or down. That feedback is data we can use to
   improve quality.
8. **We record the cost** of that request to a daily usage ledger per tutoring account
   (tokens, audio seconds, and estimated dollars to six decimal places).

### 2.5 The recording-to-summary flow (the headline feature)

This is the most impressive and the most sensitive feature, so know it well.

1. A live class is held in our video room and recorded by a separate recorder server.
2. The recording is uploaded straight into private storage.
3. A background job checks the gates (all must pass or the audio is never even
   downloaded):
   - **every student in that lesson gave recording consent**
   - the recording is **at least 5 minutes** long
   - the account has the feature switched on
4. Deepgram converts the audio to text (a transcript).
5. Kavi writes a four-part student summary draft: *What we covered, What went well,
   What to work on, Homework*.
6. The tutor edits it and presses **Complete**. Only then can the student see it.
7. Transcripts and unused drafts are purged by a cleanup job on a retention schedule.

**Important status fact:** this pipeline has a kill switch
(`KAVI_RECORDING_SUMMARY_ENABLED`) that ships **off by default**. The code comment says
it stays off in production "until Nigerian-English and young-voices accuracy benchmarks
pass". The recorder docs also say the recording upload to storage and the Kavi summary
"have not yet been seen with a real class" (last verified 5 Dec 2026). So the honest
pitch line is **"built and tested, and being validated before we turn it on for real
classes"**, not "live in production". **[CONFIRM current state before pitching.]**

### 2.6 Safeguards that make the AI trustworthy

These are your strongest answers to "how do you stop the AI doing something bad?":

| Safeguard | In plain English |
|---|---|
| Human in the loop | Kavi never publishes, scores or changes a record by itself. Nothing is pre-ticked. |
| Private notes are off-limits | A tutor's private notes about a student are never sent to the AI, for any feature. This is enforced in code, not just policy. |
| Consent gate | No transcript without every student's recording consent. |
| Tenant isolation | One tutoring account's data is never mixed into another's. |
| Data minimisation | Contact details and secrets are blocked from prompts; names only where needed. |
| Graceful failure | If the AI is down, slow or rate-limited, the product keeps working by hand. |
| Quality test suite | A "golden dataset" of sample cases with scoring rules (rubrics) can be run against the live model to catch regressions before release. |
| Cost accounting | Exact per-request cost is recorded with the price-table date, using whole-number micro-dollars to avoid rounding errors. |
| Vendor flexibility | Four writing providers are supported behind one internal interface. |
| Honest labelling | AI-written quiz questions are marked unchecked until the tutor verifies them. |

### 2.7 What the AI costs (useful for unit economics)

From our own price table (dated 2026-11-29, in `api/src/kavi/pricing.ts`):

- The default model costs about **$0.10 per million input tokens and $0.50 per million
  output tokens**. A typical text draft (a few thousand tokens in, around a thousand
  out) costs a **fraction of a US cent**.
- Transcription is about **$0.0043 per minute** of audio, so a 60-minute class is about
  **$0.26**. For recording summaries, transcription is the main AI cost, not the writing.

Treat these as list prices from our table, not our actual invoices. **[CONFIRM against
real Anthropic and Deepgram bills before quoting margins.]**

---

## 3. Technical infrastructure, broken down

### 3.1 The big picture (one table)

| Layer | What it does | Technology | Where it runs | Analogy |
|---|---|---|---|---|
| **Website and dashboard** | Everything users see and click | Next.js (React) | **Vercel** | The shop front |
| **API (the "brain")** | All business rules, permissions, AI calls | Hono (TypeScript on Node.js) | **Oracle Cloud** VM in Frankfurt, managed by systemd | The back office |
| **Database and logins** | Stores all data; handles sign-in | **Supabase** (PostgreSQL + Auth) | Supabase cloud | The filing cabinet and door lock |
| **File storage** | Recordings, homework files, images | **Cloudflare R2** (private and public buckets) | Cloudflare | The warehouse |
| **Live classes** | Video rooms | **PlugNMeet** (built on LiveKit), self-hosted | Oracle VM | The classroom |
| **Class recorder** | Records live classes | PlugNMeet recorder | **Hetzner** server in Germany | The camera operator |
| **AI** | Drafting and transcription | Anthropic and Deepgram | Their clouds | Hired specialists |
| **Payments** | Taking payment for enrolments | **Paystack** | Paystack | The till |
| **Email and push** | Notifications | Email provider plus web push (PWA) | Various | The messenger |
| **Monitoring** | Spotting errors and usage | **Sentry** (errors), **PostHog** (product analytics) | Their clouds | The alarm system and the footfall counter |

The web app and the API are two separate programs that live in one code repository.
The website never touches the database directly for anything important. It asks the API.

### 3.2 Why it is built this way

- **Separate website and API** means we can change the look without risking business
  rules, and later build a mobile app on the same API.
- **Supabase** gives us mature, battle-tested login and a standard PostgreSQL database
  instead of us inventing security from scratch.
- **Cloudflare R2** is storage with no charge for data leaving it, which keeps video
  and file costs predictable.
- **Self-hosted live classes** (PlugNMeet) mean we are not paying a per-minute video
  vendor fee on every class, and we control the data.
- **Rented AI** means we get top-tier models with no research team, and can switch.

### 3.3 How code gets to users safely

1. Developers work on a branch and open a **pull request**.
2. Automated checks run: tests, type checks, linting, and a database test suite.
3. It merges to **`staging`**, a full copy of the product used for testing. Database
   changes are applied there first.
4. A verified build is deployed to the staging server automatically. If the new version
   fails its health check, the system **automatically rolls back** to the previous one.
5. After testing, the owner promotes the same code to **`main`** (production).
6. Nobody commits directly to production.

The codebase has roughly **470 automated test files** and about **160 versioned database
migrations**. These are good "we are disciplined engineers" proof points.

### 3.4 Security and privacy, in plain terms

- **Sign-in:** handled by Supabase Auth. Kanvise never sees or stores passwords.
- **Tenancy (the most important concept):** each tutoring account is its own sealed
  room. A person can belong to several accounts with a different role in each (tutor in
  one, learner in another). On **every** request the server re-checks, against the
  database, that the person really is an active member of that account. Being logged in
  is not enough.
- **Database locks:** row-level security is enabled on tables, and Kavi's tables are
  reachable only through our server, never directly from a browser.
- **Files:** private files have no public address. Downloads use short-lived links, and
  uploads are checked for size and type.
- **Secrets:** API keys live in server environment files and are never sent to the
  browser or written to logs.
- **Payments:** a payment is only trusted after the server verifies it with Paystack.
  The browser saying "I paid" is never proof.
- **Background work is durable:** long jobs (transcription, cleanup, notifications) are
  stored in the database and retried safely, so a crash does not silently lose work.
- **Privacy policy** is drafted referencing the Nigeria Data Protection Act 2023, GDPR
  and UK GDPR, and is marked **pending legal review**.

### 3.5 Reliability targets

The engineering standard sets goals of **99.9% monthly availability**, normal pages
answering in under half a second at the 95th percentile, and explicit attention to
**Nigerian mobile performance**. These are *targets we have committed to measure*, not
proven results. Do not present them as achieved uptime. **[CONFIRM real uptime numbers
from monitoring if you want to quote any.]**

---

## 4. What we need to add before the pitch

These are gaps between what investors will ask and what this repository can currently
prove. Items 1 to 4 are the ones most likely to hurt if left unanswered.

### Must fix or decide first

1. **Reconcile what the landing page claims with what is built.** The engineering
   register (`docs/deviations.md`, DEV-LND-002 and DEV-DEMO-005) flags that the landing
   page and some demo screens present "AI detects struggling learners across
   assessments" as a live capability. The real learner-intelligence model is described
   there as interim heuristics and still to be defined. Investors may click through
   the product. **Pitch only what Section 2.3 says, and ask engineering which demo
   screens are mocked.**
2. **Decide the recording-summary status line** (see 2.5). Know exactly whether it is
   on in production, on staging only, or off, and who tested it with a real class.
3. **Get real numbers** that no document can give you: active tutors and learners,
   lessons held, recordings processed, monthly infrastructure bill, monthly AI bill.
   **[CONFIRM]** These turn this document from a description into evidence.
4. **Get the Nigerian-English and young-voices accuracy results.** The benchmark is
   explicitly the gate for turning on recording summaries. A single slide showing
   transcription accuracy on local accents is a differentiator against generic tools
   and the likely first hard question.

### Strongly recommended

5. **Legal sign-off on privacy and terms.** Both are marked "pending legal review".
   Children's data and recordings will draw questions.
6. **A simple architecture diagram.** Section 3.1 is the content. A designer or the
   engineer can turn it into one slide. A class-model diagram already exists in the
   repo root (`kanvise_class_model.svg`).
7. **A cost-per-tutor-per-month model** built from section 2.7 plus real usage, so you
   can state AI gross margin.
8. **A backup and disaster-recovery statement.** The standards describe tested recovery
   (ADR 0010). Ask engineering for the date of the last restore test and the recovery
   time and data-loss targets, and add them here.
9. **A vendor-dependency table with fallbacks.** Section 2.2 already covers the AI side.
   Add what happens if Oracle, Supabase or Cloudflare has an outage.
10. **Payments status.** The README says payment behaviour is "on hold pending an
    owner-led revamp". Agree a one-line answer on what is and is not live.

### Housekeeping the engineers should know about

- `README.md` still says the recorder uses AWS, but the current operations doc says it
  runs on Hetzner and the AWS recorder was removed. The README is out of date. This
  briefing follows the operations doc.
- Several provider calls still lack request deadlines (DEV-INT-005). This is a known
  hardening item, not a pitch topic, but be aware it is on the register.

---

## 5. Likely investor questions and straight answers

**Did you build your own AI?**
No, and that is deliberate. We use best-in-class models from Anthropic, and Deepgram
for speech. Our value is the education-specific layer: the prompts, the privacy rules,
the tutor review flow, the data we feed in, and the feedback loop. We can switch model
vendors through configuration.

**What stops the AI making mistakes that hurt a student?**
It never acts on its own. Every output is a draft a tutor must read and confirm. Marks
are always the tutor's. AI-written quiz questions are labelled unchecked until verified.
Output is format-checked, retried once, then falls back to the manual route.

**Is student data safe? Do you train AI on it?**
We send only the minimum a feature needs. Contact details and secrets are blocked by a
guard in code, and tutors' private notes about a student are never sent. We are not
training models on student data. We send requests to the vendor to get a draft back.
**[CONFIRM the vendors' data-retention and no-training terms for the plans we are on
before saying this on stage.]**

**What about children's voices and recordings?**
Transcription runs only when every student in the lesson has consented and the
recording is at least five minutes. Transcripts are purged on a schedule. The feature
is held back until accuracy for Nigerian English and young voices passes our benchmark.

**What happens if the AI provider goes down or raises prices?**
The product keeps working manually, because every screen has a non-AI route. We support
four writing vendors behind one interface, so switching is a configuration change.

**How much does the AI cost per tutor?**
Text drafts cost a fraction of a cent each. A recorded one-hour class costs about 26
cents to transcribe. Exact figures are in our dated price table and every request's
cost is logged per account. **[Use real invoices before quoting a margin.]**

**Can it scale?**
The website runs on Vercel, which scales automatically. The API is currently a single
server (Oracle, with staging and production sharing one VM) with a single background
worker by design. The design supports more workers once load testing justifies them.
That is a fair, honest answer for our stage: right-sized now, with a documented path.

**What is your moat?**
Be careful here and say what is true: depth of integration (live class, recording,
homework, planning and progress in one place), education-specific AI workflows with
privacy built in, the Nigerian-English focus, and the feedback data from tutors using
the drafts. It is not "we have a secret model".

**Who can see a tutor's data?**
Only active members of that tutoring account, with role-based permissions. This is
re-checked on every request, and tenant boundaries are tested.

**How do you ship without breaking things?**
Every change is tested automatically, goes through a staging copy first, and is
deployed with an automatic rollback if the health check fails.

**What is not built yet?** *(Say this proactively. It builds trust.)*
Automatic detection of struggling learners beyond simple rules, any AI that students
use directly, and automatic safeguarding flags. These are explicitly out of scope for
Kavi today.

---

## 6. Words to avoid and words to use

| Avoid | Say instead |
|---|---|
| "Our AI model" | "Our AI assistant, built on leading models" |
| "The AI grades homework" | "Kavi drafts feedback; the tutor sets the mark" |
| "Fully automated" | "Tutor-approved" or "draft-first" |
| "AI detects struggling students" (unless engineering confirms it is live) | "Suggestions based on clear rules, with AI-written drafts for the tutor to review" |
| "99.9% uptime" | "We are building to a 99.9% target" |
| "Recording summaries are live" (unless confirmed) | "Built, in validation with local-accent accuracy testing" |

---

## 7. Glossary

- **API:** the server program the website and apps talk to. It enforces all rules.
- **LLM (large language model):** the type of AI that writes text, like Claude or GPT.
- **Token:** a chunk of text (roughly three-quarters of a word). AI is priced per token.
- **Prompt:** the written instructions we send the AI.
- **Transcription:** converting speech to text.
- **Diarization:** labelling which speaker said what.
- **Tenant / tenancy:** one customer's sealed space. Here, one tutoring account.
- **RLS (row-level security):** database rules limiting which rows a person may touch.
- **Staging:** a full copy of the product for testing before real users see changes.
- **Pull request:** a proposed code change that gets reviewed and tested before merging.
- **Durable job:** background work saved in the database so it survives a crash.
- **Webhook:** one system automatically notifying another (for example Paystack telling
  us a payment succeeded).
- **PWA:** a website that installs and behaves like a phone app, including push alerts.

---

## 8. Where the facts came from (so engineering can check you)

| Topic | Source in the repository |
|---|---|
| What Kavi does and never does | `docs/design/kavi/README.md` |
| Providers, models, kill switches | `api/src/kavi/config.ts`, `api/.env.example` |
| Privacy guard | `api/src/kavi/privacy-guard.ts` |
| Features and limits | `api/src/kavi/contracts.ts` |
| Consent and recording pipeline | `api/src/kavi/jobs/recording-summary.ts` |
| Prices | `api/src/kavi/pricing.ts` (dated 2026-11-29) |
| Usage ledger | `supabase/migrations/20261219090000_kavi_tables_and_recap_fold.sql` |
| Architecture and tenancy | `docs/engineering/standards/02` and `03`, ADR 0001 |
| Deployment | `docs/operations/oracle-api-deployment.md` |
| Recorder | `docs/operations/plugnmeet-recorder.md` |
| Known gaps | `docs/deviations.md` |
