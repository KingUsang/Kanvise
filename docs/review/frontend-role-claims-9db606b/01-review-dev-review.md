# Independent review — frontend role-claim fallback removal

- Slice: OPR.99.0.2.16 / DEV-SEC-007
- Candidate: `9db606bc7b4d97ab8eabf9b79cdce3839eb75fe7`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate commit contains exactly the three requested production sites and
the focused regression test. In `middleware.ts`, `dashboard/layout.tsx`, and
`dashboard/question-banks/page.tsx`, editable `user_metadata.kanvise_role` is
no longer read for role selection. The `app_metadata.kanvise_role` and
`app_metadata.role` compatibility hints remain. Dashboard presentation still
reads only `user_metadata.first_name` and `user_metadata.last_name`; those are
not authorization inputs. Existing redirect destinations and the admin setup,
student, tutor, and question-bank route branches are unchanged.

## Verification

1. `npx vitest run src/lib/frontend-role-claims.test.ts --reporter=dot`
   from `web/`: **1 file and 2 tests passed**.
2. `npx eslint` on the exact four changed files: **exit 0, 0 errors, 4
   warnings**. The warnings are the pre-existing unused `options`/`isJoinRoute`
   and explicit-`any` warnings in `middleware.ts`.
3. `git diff --name-status` for the candidate against its parent: exactly the
   four requested files; `git diff --check <parent> <candidate> --`: **pass**.
4. `npm run type-check` from `web/`: **fails on the known baseline** — stale
   generated `.next` route references, staging spec typings, and unrelated
   `classes-workspace.tsx` implicit-`any` errors. No changed file is reported.

The focused source regression covers all three live role sites and explicitly
rejects editable role metadata while preserving app metadata and presentation
name paths. No unrelated production, API, membership, or account-switching
change is present in the candidate diff.

## Residue

The repository-wide web type-check baseline remains red for the unrelated
errors listed above. This is recorded as residue, not a blocker for this
four-file, behavior-focused change.
