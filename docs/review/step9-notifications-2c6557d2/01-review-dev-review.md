# Independent review — Step 9 notification preferences

Date: 2026-12-01
Candidate: `2c6557d2edf040b964350550d3b7ea73593c6222`
Base: `3e4c327ede47c80d98babdaf24635d4497326395`
Worktree inspected: `/tmp/kanvise-step9-notifications`

## Verdict

**CHANGES REQUIRED**

The account-scoping and route/UI save shape are bounded and use the verified
active-account context, but the candidate's canonical notification catalogue is
incomplete. It exposes 11 CFG-N rows while the current settings contract lists
13. The missing rows are:

- **My lesson didn't take place** — Push on, Email off (NTF-214)
- **A recording didn't save** — Push on, Email off (NTF-308)

This is a product-contract omission, not merely unrun runtime or visual proof.

## Requirement matrix

| Requirement | Status | Evidence | Finding / residue |
|---|---|---|---|
| Active-account row visibility | Present | `api/src/routes/settings.ts:87-117`; route middleware at `:33`; tests in `api/src/routes/settings.test.ts:119-140` | GET/PATCH derive rows from `c.get('account')`, role, and `canTeach`; writes key on `(person_id, school_id, row_key)`. |
| Complete CFG-N catalogue and defaults | **Missing** | Candidate `api/src/notifications/rows.ts:35-81` and `api/src/notifications/rows.test.ts:7-21`; contract `docs/design/redesign/12-settings-and-team.md:115-129` | Candidate test explicitly expects 11 rows. Contract enumerates 13; the two NTF-214/NTF-308 rows are absent from source, UI, and test expectations. |
| CFG-N GET/PATCH validation and safe failures | Present, bounded | `api/src/routes/settings.ts:53-117`; builder reports API focused tests 51/51 | Strict body schema, visible-row/channel authorization, safe validation/unavailable/save errors, account-scoped upsert. |
| UI loading/error/save/revert behavior | Present in source | `web/src/components/dashboard/settings/settings-client.tsx`; `notifications-section.tsx`; shared `setting-controls.tsx` | Reuses existing query, `ErrorState`, `AutoToggleRow`, 44px switch primitive, and safe save copy. Browser/manual responsive proof remains unrun. |
| Browser push integration | Partial | `notifications-section.tsx` renders existing `BrowserPushSettings`; builder evidence | Existing device permission/subscription control is reused. Real-device permission/provider/deployment proof is unrun. |
| Student SA-10 and delivery/provider behavior unchanged | Present by scope | Candidate diff contains no student-settings, service, provider, scheduler, or migration changes | Runtime/provider behavior was not certified; no expansion was observed in the exact diff. |
| Exact scope and hygiene | Present | Exact candidate diff is 12 intended files; `git diff --check` and `git show --check` pass | Candidate worktree is clean and one commit ahead of the stated base. |
| Focused tests and types | Present as recorded evidence | Builder proof: API 51/51, web 54/54, API/web `tsc` exit 0, web scoped ESLint exit 0 | Independently not rerun here because the isolated worktree has no `node_modules`; API ESLint unavailable per proof. |
| Full release/runtime/visual gates | Residue | Builder proof | Browser/manual responsive, real-device push, provider, scheduler, staging, deployment, migration replay, generated types, advisors, and publication gates remain unrun. |

## Required correction order

1. Add the two missing CFG-N catalogue entries with the stated defaults and
   event/row keys consistent with the existing notification service contract.
2. Extend the catalogue, route visibility, UI rendering, and focused tests so
   tutor/admin-teaching views include the complete canonical set.
3. Re-run the bounded API/web tests, TypeScript, lint where available, and
   exact diff checks; retain the existing runtime/provider/visual residue.

The design documents are classified as product reference/draft by the authority
map, so this review does not approve new behavior. Here they are aligned with
the owner-designated Step 9 contract and the candidate's own stated catalogue
purpose; no separate current-authority conflict was found.

Screenshot/manual evidence is explicitly separate from source conformance. Its
absence prevents visual/runtime acceptance, but the missing two rows already
block this candidate on source-level contract coverage.
