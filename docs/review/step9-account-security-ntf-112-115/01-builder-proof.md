# Step 9 NTF-112–115 builder proof

Candidate SHA: recorded in the durable queue handoff after the final commit; this proof is committed with the candidate.

## Scope

This candidate continues from accepted `87d6fd23f561340b801e34ac0420ce9a2c9b15b5` and is limited to the account-security family:

| Requirement | Current boundary / result |
|---|---|
| NTF-112 email change | Existing app-owned old-address notice retained; existing Supabase email-change hook sends the new-address confirmation. The old-address copy and idempotency helper remain unchanged. |
| NTF-113 password changed | Not fabricated. The current password mutation is performed directly by Supabase Auth from Settings and the reset page. Supabase Send Email Hook exposes recovery/email-change actions, not a trusted post-password-change action. A browser self-report would not prove the mutation and was deliberately excluded. |
| NTF-114 password reset asked | Existing Supabase Send Email Hook path retained and corrected to the exact subject `Reset your Kanvise password`, action `Choose a new password`, and recovery verification continuation. The neutral forgot-password response remains unchanged. |
| NTF-115 data export ready | Added an account/requester-bound durable export request, `prepare_data_export` worker, private R2 artifact, seven-day expiry, authenticated requester-only download, exact ready-email copy, and provider idempotency. The Settings surface now requests an export and tells the requester that the link will be emailed. The durable job carries only the export UUID and account UUID; the link contains no bearer token and the download is authorized against the signed-in requester. Students without email are still exportable because delivery targets the requester. |

## Changed surfaces

- `api/src/emails/supabase-auth.tsx` and its focused test
- `api/src/emails/send-data-export-ready-notice.tsx` and its focused test
- `api/src/notifications/data-export.ts`
- `api/src/jobs/runners.ts`
- `api/src/routes/settings.ts`
- `api/src/storage/r2.ts` and upload-type coverage
- `supabase/migrations/20261227090000_step9_account_security_notifications.sql`
- Settings data-export client and focused UI assertions

## Safety boundaries

- No provider send, remote database mutation, deployment, push, PR, or merge was performed.
- NTF-115 request creation and durable-job insertion are one database function call.
- Export rows are account-scoped and the download query binds `school_id`, `requester_id`, and the export UUID. A different signed-in person receives the same expired/not-found response.
- The request function is `SECURITY DEFINER` only for the atomic request/job insert, uses `SET search_path = ''` with qualified objects, and revokes execution from browser roles. Its durable job payload contains no plaintext token or secret.
- Export files are private R2 objects; the signed download is created only after requester and expiry checks.
- The existing synchronous GET export remains as compatibility behavior; the Settings UI now uses the durable POST request path.

## Checks

- `git diff --check`: passed.
- Static source read/assertion over the Auth hook, export worker, Settings route, job registration, migration, and corrected NTF-115 boundary: passed (`7/7`).
- `npm --prefix api test -- --run src/emails/send-data-export-ready-notice.test.ts src/notifications/data-export.test.ts`: blocked before collection: `sh: 1: vitest: not found`.
- `npm --prefix web test -- --run src/components/dashboard/settings/settings-client.test.tsx`: blocked before collection: `sh: 1: vitest: not found`.
- `npm --prefix web run type-check`: blocked at compiler launch: `sh: 1: tsc: not found`.
- `npm --prefix api run build`: blocked at compiler launch: `sh: 1: tsc: Permission denied`.
- Supabase/psql migration replay, generated-type refresh, provider delivery, browser, and deployment gates were not run; no local Supabase CLI/psql gate was available in this worktree.
