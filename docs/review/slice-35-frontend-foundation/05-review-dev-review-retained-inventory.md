---
slice: OPR.99.0.2.35
candidate_sha: none
artifact_type: review
verdict: PASS WITH RESIDUE
money_evidence: Read-only source audit; no product code, route, dependency,
  database, remote service, or Stitch state changed.
self_check: Compared the Wave 2 inventory against every current web/src/app
  page/route file, dashboard navigation and shell gates, account switching,
  and auth/join source. Confirmed retirement and planning-only boundaries.
---

# Slice 35 Wave 2 — retained-screen and capability inventory review

**Reviewer:** `dev-review@workshop`  
**Date:** 2026-11-11  
**Evidence reviewed:**
`/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/35-frontend-foundation/proof/stitch-retained-screen-capability-inventory-20261111.md`

## Verdict

**PASS WITH RESIDUE.** The inventory is source-aligned as a planning map. Every
current page route is represented as a retained route, compatibility alias,
explicit retiring exclusion, or the excluded student section catch-all. The
inventory does not turn planning intent into an approved route, API, schema, or
product decision.

## Verified boundaries

- Public landing, storefront/programme, payment-return, live-share, direct
  assignment, auth, invitation, recovery, join, account setup, legal,
  dashboard, and Learner route families match the current `web/src/app` page
  files and named source owners in the inventory.
- `/dashboard/programmes`, `/dashboard/programmes/new`, and
  `/dashboard/programmes/[id]` are correctly treated as compatibility aliases
  for the Class list, builder, and workspace rather than independent screens.
- Mock/guest/marketplace paths are correctly listed as retirement residue and
  excluded from Stitch targets. `/dashboard/student/[section]` is correctly
  treated as a not-found catch-all rather than a retained screen.
- Current `/join` is a Tutor invitation-token flow backed by
  `auth/tutor-invite/preview` and invitation acceptance. It does not implement
  the owner’s planning-only Learner email-link/manual-code Class join flow;
  the inventory records that distinction accurately.
- `web/src/config/dashboard-navigation.ts` and
  `web/src/components/dashboard/shell.tsx` confirm that current route
  visibility is based on server-provided active-session capabilities and
  account setup state. `web/src/components/account/account-switcher.tsx`
  confirms active tutoring-account selection and membership loading/switch
  behavior.

## Residue and follow-up boundaries

1. **Retiring Mock navigation is still live residue.**
   `dashboardWorkspaces` and `dashboardNavItems` still expose
   `/dashboard/mocks` as a shared workspace/navigation item, while the
   inventory explicitly excludes the Mock subsystem from Stitch targets. This
   is not a blocker for the planning inventory, but the future retirement slice
   must remove or quarantine the live navigation exposure; this review does not
   authorize that change.

2. **Frontend capability gates are intentionally coarse.**
   `DashboardCapabilities` contains `isAdmin` and `isTutor`, and
   `canAccessDashboardPath` performs persona/access checks. The inventory’s
   stronger matrix (active account, resource relationship, result scope, and
   non-disclosing failure) is therefore a required product/API contract, not a
   claim that the navigation layer alone proves authorization. Resource and
   cross-account enforcement must remain API-owned and be verified per feature
   owner before implementation.

3. **Settings/public discovery remain decision-pending.**
   The inventory correctly leaves Settings audience/public-page meaning and
   public storefront/programme/legacy course semantics unresolved. No Stitch
   screen should treat those rows as approved product commitments.

## Exact source references

- Route inventory: `web/src/app/**/page.tsx` and `web/src/app/**/route.ts`.
- Persona/navigation gates: `web/src/config/dashboard-navigation.ts` and
  `web/src/components/dashboard/shell.tsx`.
- Active-account selection: `web/src/components/account/account-switcher.tsx`
  and `web/src/lib/account-preference.ts`.
- Learner join planning boundary versus current implementation:
  `web/src/app/join/page.tsx`, `web/src/app/auth/login/page.tsx`, and
  `web/src/app/auth/register/page.tsx`.

No code, route, dependency, database, remote service, or Stitch mutation was
performed. The verdict is bounded to inventory accuracy and does not approve
the unresolved product decisions or future retirement work.
