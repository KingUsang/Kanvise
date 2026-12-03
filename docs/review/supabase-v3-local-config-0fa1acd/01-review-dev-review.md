# Independent review — Supabase v3 local SMTP config

- Slice: OPR.99.0.2.25 / Wave 1 runtime correction
- Candidate: `0fa1acd66ebb45a4fb2c3e96e08c686bdb56f9e5`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS WITH RESIDUE**

The candidate changes exactly one line in `supabase/config.toml`, renaming the
obsolete `[inbucket]` section to `[local_smtp]`. `enabled = true` and
`port = 54324` are unchanged; no migration, application behavior, or remote
database is modified.

Verification:

- Candidate-parent `git diff --check`: **pass**.
- Python `tomllib` parsing: **pass**; `local_smtp` is present with the
  expected values and `inbucket` is absent.
- Supabase CLI runtime startup could not be rerun here because `supabase` is
  not installed. Builder evidence reports CLI v3 reached Docker without a
  config parse error before being blocked by Docker socket permission.

Full local-stack startup, migration replay, pgTAP, and advisor checks remain
orchestrator/CI residue.
