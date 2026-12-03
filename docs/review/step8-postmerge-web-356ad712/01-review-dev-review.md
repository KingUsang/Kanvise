# Independent review — Step 8 post-merge web CI correction

- Candidate: `356ad712eea0a4cdd48cd4f27bb3a9751d14ef80`
- Parent: `99d9cbc9c61ab99228242130ac28aa04590428f6`
- Queue: `qitem-20261130204022-ff033098ddd04fa6`
- Verdict: **PASS WITH RESIDUE**

## Scope and source inspection

The exact commit was inspected with `git show`, `git diff-tree`, and `git show --check`.
It changes exactly these two test files:

- `web/src/components/dashboard/lessons/summary/summary-editor-client.test.tsx`
- `web/src/components/dashboard/settings/settings-sections.test.tsx`

No product code, API route, migration, deployment configuration, or Step 9 file is
changed.

## Findings

1. The summary autosave test now awaits the first textbox, obtains the second textbox
   synchronously, and dispatches both edits without allowing the 20 ms debounce to run
   between asynchronous lookups. The assertion still verifies one save containing both
   edited fields, so this is a bounded scheduling correction rather than a behavior
   relaxation.
2. The settings test now checks the intended five-field matrix for both personas and
   retains the agency Team-link and timezone-copy assertions. It removes the brittle
   full-container text-prefix comparison without weakening the meaningful contract.

## Evidence

The builder proof reports focused web tests passing for 2 files / 40 tests, web
type-check exit 0, web lint with 0 errors / 243 existing warnings, and clean
`git show --check`. Those claims are consistent with the exact two-file diff inspected
above.

## Residue

- The post-merge full web test job's skipped build was not rerun locally.
- Browser, staging-runtime, provider, deployment, publication, and merge gates remain
  unrun and are outside this test-only correction.
- The isolated install reported 40 dependency vulnerabilities; no audit fix was run.

This verdict accepts only the bounded CI-test correction and does not claim full release
or runtime acceptance.
