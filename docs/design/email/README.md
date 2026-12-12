# Kanvise product email design

A design reference. The live templates in `api/src/emails/templates` use this
design through the shared frame in `branded-layout.tsx`. The PNGs are served from
`web/public/email/`.

You do not need a design per email. There is one frame and four layouts. A new
email picks a layout and changes the colour, words and data.

| Layout | Use it for |
|---|---|
| [`a-big-number`](layouts/a-big-number.html) | Scores, codes, payments, reminders |
| [`b-one-thing`](layouts/b-one-thing.html) | Assignments, submissions, invitations, a student joining |
| [`c-something-changed`](layouts/c-something-changed.html) | Moved or cancelled classes, a tutor change |
| [`d-letter`](layouts/d-letter.html) | Welcome, founder letter, onboarding |

The structure and voice come from the
[Product Email Library](../../archive/KANVISE%20-Product%20Email%20Library%20%26%20Design%20Specification.md)
(archived, version 1.0). The events, recipients and sending rules come from
[18 · Notifications](../redesign/18-notifications.md), which wins where the two
disagree about behaviour.

## The frame

1. **Top:** one colour, logo, large headline, Kavi with the hook in a bubble.
2. **Middle:** the layout's block, a short message, one button.
3. **Bottom:** Kavi's sign-off, `hello@kanvise.com`, then the reason the email
   was sent (essential emails) or Unsubscribe (the rest).

## Colour and Kavi

| Mood | Top colour | Kavi (`assets/`) |
|---|---|---|
| Results, codes | `#2E2877` | `kavi-light` |
| Something new | `#FFC567` | `kavi` |
| Something moved | `#FFAD85` | `kavi` |
| Hello, letters | `#CFC8FF` | `kavi` |
| Cancelled, failed payment | `#E4E2EA` | `kavi` |

Headings `#180D62`, body text `#27242D`, button `#2E2877`.

There is one Kavi: the arch from the logo with one eye and one hand. No mouth,
cheeks or other poses. `kavi-light` is the same drawing for the indigo top.

## Voice

- Subjects are human, specific and truthful: "The results are in 👀", not
  "Mock Results Available".
- Cancellations, failed payments and security emails stay plain: no jokes.
- Never claim more than the data shows.

## Gmail

The layouts use what Gmail supports: tables, inline styles and PNG images. Do
not add SVG, flexbox or CSS grid.

- Poppins is not loaded by Gmail, so text shows in Arial.
- Image paths are relative so the files open locally. To send, host the PNGs at
  public `https` addresses (for example under `web/public/email/`).
- Some Outlook desktop versions square off rounded corners.
- Not yet tested by sending to a real inbox, including Gmail dark mode.

## Before building these into the live templates

- **Words:** the layouts use the library's "class" and "assignment".
  [00 · Decisions §13a](../redesign/00-decisions.md) says "lesson" and
  "homework". This is not decided for emails.
- **Sample data:** names, dates and scores are made up.

[`examples/`](examples/) holds 12 earlier drafts, kept for their copy. Their
look is superseded by the layouts, and they are not Gmail-safe.
