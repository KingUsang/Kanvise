# Review: DEV-ARC-003 integrated candidate `3b0fb861`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `3b0fb861eb414287f845c31bda6908b8ce6354f7`  
**Parent:** `a521ccce6d05e04f1f3f0529d2bf981bdd7c91d8`  
**Verdict:** changes requested

## Finding

### MEDIUM — current audit evidence contradicts the resolved implementation

`docs/engineering/CODE_AUDIT_LEDGER.md:37` still says the submissions page
passes the full server session and Mock Builder passes an access token into
client props. Line 50 still says the Notes page passes the full session. Those
claims no longer match this exact candidate, while `docs/deviations.md` now
marks DEV-ARC-003 Resolved.

This leaves two current engineering records pointing an agent in opposite
directions. The candidate completes the implementation fix but leaves the
audit map stale. Update the affected ledger entries to describe the resolved
credential-prop boundary while preserving the unrelated findings in those
rows. This is a documentation-honesty/maintenance finding, not a product
runtime defect.

**Disposition:** blocking for this documentation-status change because the
candidate itself advances the canonical deviation to Resolved and Kanvise's
engineering rules require implementation/document conflicts to be identified
rather than extended. The fix is bounded to the affected audit-ledger text;
no product code or broader audit rewrite is requested.

## Verified evidence

- The commit has exactly the named 14-file scope; unrelated primary-checkout
  dirt is outside the commit.
- `git diff --check a521ccce6d05e04f1f3f0529d2bf981bdd7c91d8 3b0fb861eb414287f845c31bda6908b8ce6354f7`
  exited 0.
- Source inspection found no dashboard Server Component passing a `session`,
  `token`, `accessToken`, or `access_token` prop in the DEV-ARC-003 paths.
- Mock Builder, Class workspace, Learner Mock preflight, and Learner Mock
  attempt browser requests use `authenticatedApiFetch` without caller-supplied
  Authorization headers.
- No-token `authenticatedFetch` returns a parseable `401` with
  `SESSION_EXPIRED`; the affected callers either defensively parse or catch the
  response path.
- Focused Vitest rerun in a detached worktree at the exact candidate:
  3 files passed, 14 tests passed.
- Architecture-boundary rerun: 1 file passed, 3 tests passed.
- No full build, broad lint, or broad typecheck was rerun under the 4 GB policy;
  builder/QA evidence for clean typecheck and scoped lint was inspected, not
  independently reproduced here.

## Non-blocking residue

- Existing dashboard Server Components still fetch some authenticated
  business data server-side. That is the separately registered DEV-ARC-002
  partial migration, not a DEV-ARC-003 credential-prop regression introduced
  by this candidate.
- The architecture-boundary test intentionally excludes `use client` pages;
  client-owned legacy token paths such as the Payments page therefore remain
  outside this finding.
