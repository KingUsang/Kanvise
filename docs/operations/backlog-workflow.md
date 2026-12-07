# Kanvise Backlog & Triage Workflow

**Status:** Current  
**Owner:** Kanvise product & engineering  
**Last verified:** 2026-12-07

We manage features, bugs, UX improvements, and Help Centre requests directly in **GitHub Issues + GitHub Projects** so every task stays linked to pull requests into `staging`.

## 1. Board Columns

Set up one GitHub Project board for `KingUsang/Kanvise` with six columns:

1. **Inbox / Triage** — newly created bugs, feature ideas, Sentry issues, and `[Help]` requests (`triage` label).
2. **Backlog** — accepted items prioritised (`P0-urgent` to `P3-low`), not started yet.
3. **Ready** — scoped and ready to pick up in the current week.
4. **In Progress** — active branch/PR being worked on.
5. **In Staging** — merged into `staging`, awaiting check on phone + laptop before `main`.
6. **Done** — shipped to `main` (auto-moved when a PR with `Fixes #<number>` merges).

## 2. Labels

| Group | Labels |
|---|---|
| **Type** | `bug`, `feature`, `ux`, `help-content`, `triage` |
| **Priority** | `P0-urgent`, `P1-high`, `P2-medium`, `P3-low` |
| **Area** | `classroom`, `payments`, `scheduling`, `courses-and-plans`, `homework-and-quizzes`, `student-portal`, `agency-and-team`, `kavi`, `auth-and-onboarding`, `help-centre`, `shell-and-navigation` |

## 3. Weekly Routine (15 Minutes)

1. Clear **Inbox / Triage**: confirm priority, add an area label, remove `triage`, or close duplicates.
2. Check PostHog Help zero-result searches and low-helpfulness articles; open a `[Help]` issue for any gap.
3. Apply the **Support-to-Article rule**: any undocumented support question asked twice (or once if `P0-urgent`) gets a `[Help]` issue targeted within **48 hours**.
4. Keep **Ready** small (5–8 items max) so priorities stay obvious.
