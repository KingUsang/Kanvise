# Independent review — Slice 27 bounded API input contracts

## Verdict

**PASS WITH RESIDUE** for exact commit `9bea42e3d00a69f89e747b697184a7153de07257`.

The candidate safely bounds the specified pagination arithmetic, applies strict
Programme/Course boolean filters, validates subject-combination UUIDs before
queries, and preserves valid-call behavior in the bounded route scope.

## Evidence

- `npm exec -- vitest run src/lib/api-contract.test.ts src/routes/assignment-ledger.test.ts src/routes/question-banks.test.ts src/routes/programmes.test.ts src/routes/courses.test.ts src/routes/student-settings.test.ts` from `api`: **6 files / 37 tests passed**.
- `git show --check 9bea42e3d00a69f89e747b697184a7153de07257`: passed.
- `git diff 9bea42e^ 9bea42e --name-only`: exactly 12 files, all within the shared contract, targeted routes, and their tests.
- Builder evidence reports touched-file TypeScript exit 0 and the exact staged diff check passing.
- API ESLint is unavailable because this checkout has no ESLint v9 flat config.

## Review points

- `parseOffsetPagination` rejects unsafe/non-positive page values, caps page size at 100, and rejects unsafe offset/range-end arithmetic before `.range()`.
- Assignment and Question Bank list paths use the shared pagination helper.
- Programme/Course supplied boolean filters accept only `true` or `false`; omitted filters remain omitted, and valid values preserve their existing query semantics.
- Subject-combination GET validates `programme_id`; PUT validates `programme_id` and every selected course UUID before Supabase queries.
- Focused tests cover malformed and valid paths, including validation-before-query behavior and compatibility responses.

## Residue

The candidate does not migrate all legacy routes to shared schemas or the
central error mapper. Full API lint/typecheck/build, database/runtime proof,
and broader route migration remain outside this bounded slice and are not
claimed as passed.
