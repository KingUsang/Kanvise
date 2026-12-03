# Independent re-review — Slice 30 account-scoped Assignment caches

- Candidate: `5c79dd634358fcac7e2287fb99d22f6a4d714e07`
- Underlying candidate: `e1a80fd4f73ae9d3a2cff6152e1ba1f97fbfc67e`
- Queue: `qitem-20261105190026-1974f76a`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS WITH RESIDUE**

## Evidence checked

- Read the exact successor diff, Builder proof, updated capability matrix, and
  frontend audit addenda.
- Exact successor scope is 10 files: the two Tutor Assignment consumers, the
  Learner consumer adjustment, account-preference hook, shared Assignment
  query-key factory/tests, and two evidence documents.
- `git show --check 5c79dd634358fcac7e2287fb99d22f6a4d714e07` passed.
- Independent API exact-SHA focused command passed: 4 files, 15 tests.
- Independent web exact-SHA focused command passed: 4 files, 14 tests.
- `AssignmentsClient` now keys by reactive active account plus course/class
  context; `SubmissionsClient` keys by reactive active account plus assignment;
  invalidations use the same factory. Key-difference and account-switch reload
  coverage passed. Learner Assignment state remains account-scoped and retains
  cached data during background refresh failure.

## Residue

The original Slice 30 lifecycle evidence remains bounded: no runtime DB/provider
replay, full build, browser journey, or broad lint; API ESLint is unavailable,
and documented web/API typecheck baseline diagnostics remain. Unresolved grading
scale, resubmission/recovery, deletion race, pagination, and other policy rows
remain explicitly outside this slice.
