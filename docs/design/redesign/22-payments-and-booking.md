# 22 · Payments and booking

Status: **built on branch `feat/paid-lessons`, unapplied migrations, awaiting owner review.**
Decisions: PAY-101 to PAY-108 in `docs/engineering/DECISION_LEDGER.md`.
Supersedes the invoice model in `13-billing.md` for lessons and courses.

## Who can do what

| | Independent tutor | Agency owner / admin | Agency tutor |
|---|---|---|---|
| Add or change the payout bank account | yes | yes (the agency's account) | never sees bank details |
| Create a paid one-off lesson or paid course, set prices | yes | yes (may choose any agency tutor to teach) | no |
| Payments page | yes | yes | no (not in the sidebar) |
| See that a lesson they teach is paid | yes | yes | read-only "Paid" chip, no amounts |
| Weekly hours | their own | their own and any agency tutor's | their own |
| Connect Calendly | their own | their own | their own |

Enforced in Hono (`requireMembershipRole`), every query scoped to the active account.

## Money

- Price is set in NGN, USD, GBP, EUR or CAD. Paystack charges NGN only, so the order stores the price, the rate and the NGN amount (`amount_kobo`). The rate is locked for 30 minutes.
- No Kanvise fee. The tutor pays Paystack's charge (`bearer: subaccount` on every checkout), so they receive the price less that charge and the payer pays the listed price. The Paystack dashboard setting "Pass fees to customers" must stay off, or the payer is charged it instead.
- Confirmation is one idempotent path (`confirm_payment_order`) shared by the webhook, the return page and reconciliation. Amount and currency are checked against Paystack before anything is granted.

## Screens

| ID | Screen | Notes |
|---|---|---|
| PAY-01 | Payments page, no bank account | "Get paid through Kanvise" with three steps and a fees note |
| PAY-02 | Payments page, bank added | payout strip, four tiles, tabs Payments / Payment links, row sheet |
| PAY-03 | Payout dialog | bank, 10-digit account, automatic name check, change variant; opens in place from wizards, Payments, Setup |
| PAY-04 | Setup step 6 "Get paid" | opens the payout dialog; skippable |
| PAY-10 | New lesson: **Who picks the time?** then One lesson or Part of a course | "I do" is preselected. "The student" is one screen (name, length, Free or Paid) that makes a booking link; for people who teach, and agency admins who also choose **Who teaches?**; not from a course, a duplicate or a calendar slot |
| PAY-11 | Lesson wizard: Payment step | Free/Paid, price, currency |
| PAY-12 | Course wizard: Price and seats | seats default from onboarding `class_format` |
| PAY-13 | Payment link card on lesson and course pages | copy, email, WhatsApp, close |
| PAY-14 | Public checkout `/pay/[token]` | mobile first; closed, full, ended, paused, no-rate states |
| PAY-15 | Return `/pay/return` | bounded polling, then paid / failed / slow |
| PAY-20 | Settings, Availability | a switch per day with time ranges; time zone and notice; rarer rules under "More options"; Calendly card |
| PAY-21 | Public booking `/book/[token]` | month calendar and times, confirm; booked view with cancel until the notice window; Calendly embed variant |
| PAY-22 | Lessons, **Booking links** view; one slim line on Home | cards with copy, WhatsApp, preview, turn off and which hours apply; Home shows the main link and Copy |
| PAY-23 | Public booking link `/b/[slug]` | pick a time, name and email, done; no account |

## Booking

- Slots are the tutor's weekly hours minus their lessons, in 30-minute steps, honouring notice, buffer and horizon. Computed in the tutor's time zone, shown in the payer's.
- `book_paid_lesson` takes an advisory lock per tutor and relies on the overlap exclusion constraint, so two payers cannot take the same time.
- A payer can cancel until `cancel_notice_hours` before the lesson; the order returns to `awaiting`, no automatic refund.
- Emails carry an `.ics` (UID = lesson id; `METHOD:CANCEL` on cancel). An hourly job sends one reminder if the payer has not picked a time after 24 hours.

## A free lesson with nobody on it

- A one-off lesson does not need a student. It starts **Now** or at a set time.
- If it is free and empty, it gets one shared link (`lesson_open_links`; only the hash is stored). A person opens it, types a name and becomes a name-only student of that lesson with their own personal link. No account and no email.
- Anyone holding the link can join once the lesson starts. There is no waiting room yet. **Get a new link** stops the old one. At most 50 people.
- A paid lesson never has a shared link.
- A lesson with a shared link is recorded only if the tutor switched **Record this lesson** on (off by default) when making it, and the account records lessons. Then the name screen asks "I agree to being recorded, or my parent does", nobody joins without ticking it, and the tick is saved as that student's recording consent. A replacement link keeps the choice. Students the tutor adds by hand still need consent on their page.
- An admin can add or remove any student on a one-off lesson afterwards.
- Adding a student while making a lesson sends no account invitation. The "Lesson booked", moved and added emails carry the student's personal join link.

## Booking links

- Anyone who teaches can make links for themselves, and an admin can make one for any tutor in the account, each with a lesson name and a length of 15 minutes to 4 hours. Only owners and admins can price one, and only with a payout bank account.
- A priced link owns one "they pick after paying" payment offer. On `/b/[slug]` the visitor sees the free times, picks one, gives name and email and pays. The time is held for 20 minutes (`hold_booking_time`) and booked when the payment is confirmed. If it has gone by then the payment stands and they pick another, from the return page or the email. It is bought again for each lesson; only a second payment while the last one still has no time is refused or flagged. Turning the link off also closes its offer.
- The link is never blocked by setup. A tutor with no weekly hours gets Monday to Saturday, 9am to 6pm in their time zone, marked as defaults until they save their own. A payment link where the payer picks the time does the same.
- The booker gives a name and an email and becomes a student of the account. Teaching-team emails are refused. At most two upcoming bookings per email per link, plus an IP rate limit. The email is not verified first.
- `book_free_lesson` and `book_paid_lesson` share `create_booked_lesson`, so both obey the same notice, hours, overlap and horizon rules.
- The booker gets one email: the booking with join link, `.ics`, change-or-cancel link and, when paid, the amount and reference (no separate receipt, "Lesson booked" or account invitation). Booker and tutor get emails with an `.ics`. The booker's email holds the change-or-cancel link (`/book/[token]`). Turning a link off stops new bookings only.
- Booking a free link sends no account invitation; the join link in the email needs no account.
- A student booked this way has given no recording consent, so recording follows the usual consent rules.
- A connected Calendly applies to booking links (see Calendly below). Google Calendar busy times do not yet.

## Calendly (optional, per tutor)

Two-way sync. Connecting is the only step; there is no event type to choose. Students never see a Calendly page.

- **Free times.** The tutor's default Calendly schedule is copied into their Kanvise hours (refreshed at most every five minutes, and whenever the hours screen is opened) and their Calendly busy times are removed. A date changed by hand in Calendly can only narrow that day. Visitors arriving together share one request to Calendly (the free plan allows 50 a minute per tutor). If Calendly says to slow down or cannot be reached, an answer up to 15 minutes old is used; after that no times are offered.
- **Hours, both ways.** Saving days, times or time zone in Kanvise writes them to the default Calendly schedule (which also changes the tutor's calendly.com page); dates changed by hand in Calendly are kept. If Calendly refuses, nothing is saved. Booking rules are Kanvise's only and are never sent.
- **Kanvise to Calendly.** Every minute, upcoming lessons (60 days) without a Calendly booking get one (a one-time event type, then an invitee) and cancelled or moved lessons have theirs cancelled (`calendly_blocks`). The invitee is always `CALENDLY_BOOKINGS_EMAIL`, so Calendly never emails the student. Calendly's free plan allows 5 such bookings a day; the rest wait. A run tries at most 10 lessons per tutor. Nothing is sent while the variable is unset.
- **Calendly to Kanvise.** A booking on the tutor's own Calendly becomes a lesson with that student (`book_calendly_lesson`). Cancelling any synced booking in Calendly cancels the lesson and tells the students. Rescheduling a Kanvise lesson inside Calendly moves the lesson.
- Setup: `CALENDLY_CLIENT_ID`, `CALENDLY_CLIENT_SECRET`, `CALENDLY_TOKEN_KEY`, `API_PUBLIC_URL`, `CALENDLY_BOOKINGS_EMAIL`. App scopes: users:read, event_types:read, event_types:write, availability:read, availability:write, scheduled_events:read, scheduled_events:write, webhooks:write.
- Older payment links that stored `booking_source: calendly` keep their previous flow.

## Student account invitation

After a paid order is confirmed, the receipt job queues a separate `payment_student_invitation` job (dedupe key `payment_student_invitation:<order id>`), so a failure there never affects the payment or the receipt. The job sends the existing student invitation email (a single-use account invitation; only the token hash is stored) to the student's email, which is the payer's email when they pay for themselves. It is skipped when the student already has a sign-in or an active membership in the school, or has no email. The invitation record carries `payment_order_id` and `email_sent_at` in its metadata, so a retry never issues a second link and the email idempotency key is the order id.

## Not built yet

Google Calendar sync, monthly course payments (the data model leaves room), refunds and disputes, "turn a one-off lesson into a course", a Kanvise fee.

## Wording and preview

- No "paid in naira" or conversion lines for payers or tutors: the checkout, return page and receipt show the price only. The Payments page still shows the naira amount a tutor received.
- Every payment link (success screen, lesson and course card, Payment links tab) has **Preview**, which opens `/pay/[token]` as the payer sees it.
