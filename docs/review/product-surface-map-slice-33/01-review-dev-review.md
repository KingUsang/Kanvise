# Independent review — Slice 33 product surface map

## Verdict

**PASS WITH RESIDUE** for source snapshot
`3f8edc987c6f6e2554eb992c214849dd974ab472`.

The map is a read-only, bounded inventory rather than a product or
architecture approval. Its authority ordering, persona/resource boundaries,
legacy-surface treatment, and dependency sequence are supported by the current
repository and the cited Slice 33 evidence. No product, schema, authority,
deployment, database, provider, or runtime state was changed.

## Independent checks

Run from `/home/kingusang/Kanvise` on 2026-11-05:

| Check | Result |
| --- | --- |
| `git rev-parse HEAD` | `3f8edc987c6f6e2554eb992c214849dd974ab472`, exact map snapshot |
| `find api/src/routes -maxdepth 1 -type f -name '*.ts' ! -name '*.test.ts' \| wc -l` | `41` implementation files |
| Same path with `*.test.ts` | `42` route test files |
| `find web/src/app -type f -name 'page.tsx' \| wc -l` | `71` App Router pages |
| Same under `web/src/app/dashboard` | `40` dashboard pages |
| `rg -n 'app\\.route\\(' api/src/index.ts` | `44` total registrations; `42` unconditional plus 2 Telegram registrations inside the feature flag, consistent with the map’s `42` mounted routers and separate `3` inline route groups |
| `find supabase/migrations -maxdepth 1 -type f -name '*.sql' \| wc -l` | `79` migration files |
| Non-test API files containing `jwtVerificationMiddleware` / `accountContextMiddleware` | `33 / 7`, matching the map’s bounded file-presence counts |
| Non-test web files containing `authenticatedApiFetch` / `getSession` / `useEffect` | `32 / 30 / 64`, matching the map’s stated definitions |
| `web/src/lib/account-preference.ts` and `authenticated-fetch.ts` | UUID-validated per-tab active-account selection and request-time account header/token behavior are present |
| `web/src/config/dashboard-navigation.ts` | Navigation visibility/access metadata exists; it is not presented as authorization, consistent with the map |

The map’s separate frontend inventory explicitly warns that its CSS, overlay,
table, and accessibility counts use their own search definitions and are not
release metrics. This is appropriate: a broad independent scan produces
different populations (for example, raw color matches and overlay-like files),
but does not disprove the inventory counts.

## Authority and product-surface review

- The authority list correctly places standards, accepted ADRs, the authority
  map, adoption plan, migrations, current source, and focused tests above
  deviations, audit ledgers, generated backlog material, and old numbered
  documents.
- The Admin, Tutor, and Learner matrices name active-account membership and
  resource relationships, rather than treating a role string or dashboard
  visibility as sufficient authorization. This matches ADR 0001 and the
  authentication/tenancy standard.
- The public matrix keeps signed/public operations bounded and states that a
  slug or share token does not grant membership.
- The map correctly records Mock/Quiz public, guest, marketplace, payment, and
  entitlement surfaces as live compatibility/legacy seams that conflict with
  the current product standard. It does not silently remove them or invent a
  retirement decision; owner disposition and data preservation remain open.
- The eight-slice order is dependency-safe as research sequencing: account and
  database authority precede broad API/UI convergence, durable effects precede
  effect-heavy release proof, and assessment retirement waits for an explicit
  owner decision.

## Residue and limits

1. Counts are search-based and are not backed by a pinned measurement script;
   the map and frontend inventory say this explicitly. They must not be used as
   release completion metrics without regenerating them from fixed commands.
2. The route, account, UI, database, provider, durable-work, browser,
   staging, backup/restore, and release claims remain source or evidence
   observations. No clean Supabase replay, RLS/grant/function check, full
   protected-route negative matrix, browser/accessibility journey, provider
   call, staging certification, or deployment was run in this review.
3. Existing dirty worktree changes were present before this review and were
   preserved. The map’s no-change claim applies to the Slice 33 authoring pass;
   this review likewise changed only this review artifact.

These are explicit proof gaps, not blockers to accepting the map as a bounded
source review. They remain release gates for the later slices named in the
roadmap.

## Evidence references

- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/33-convergence-map/product-surface-map.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/33-convergence-map/frontend-ui-inventory.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/33-convergence-map/product-surface-audit-brief.md`
- `docs/engineering/README.md`
- `docs/engineering/DOCUMENT_AUTHORITY.md`
- `docs/engineering/standards/01-product-domain-and-terminology.md`
- `docs/engineering/standards/03-auth-authorization-tenancy.md`
- `docs/engineering/decisions/0001-membership-scoped-tenancy.md`
- `web/src/lib/account-preference.ts`
- `web/src/lib/authenticated-fetch.ts`
- `web/src/config/dashboard-navigation.ts`
- `api/src/index.ts`

