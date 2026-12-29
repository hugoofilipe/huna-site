# ADR-0006: Keep member metrics in Supabase

- Status: Accepted
- Date: 2026-12-29
- Related ASRs: ASR-02, ASR-08, ASR-11

## Context

Admins want to know how active members use `/caparica`: who visits, which camera and forecast sections they watch and for how long, and which streams fail. These figures are linked to a member, so they need the same access control as the rest of the member data, a limited retention period and deletion with the account. The site is static and has no application server.

## Decision

Record the events in the existing Supabase project, not in a third-party analytics tool. The camera page sends small batches to the security-definer function `record_member_event`, which takes the member from the signed-in session, validates the batch and limits each member's rate. The `member_events` table has no browser privileges or policies; only active admins read it, as reports from `member_activity_summary` and `member_stats`.

Reports ignore events older than 12 months, and a nightly `pg_cron` job deletes them. Only `/caparica` is measured. Google Analytics stays separate and is not given these events.

## Consequences

### Positive

- Member-linked data stays behind the existing authorization boundary and is deleted with the account.
- No new service, SDK or secret.
- Retention does not depend on anyone visiting the site.

### Costs and limits

- Hosted Supabase must offer `pg_cron`; a paused project runs no jobs until it is restored.
- Recording is best effort: events still queued when a connection drops or a tab is killed can be lost, and a retried batch can be counted twice.
- Figures come from the member's browser, so a member could send false ones about their own use.
- Only failures the players expose are recorded; errors inside the YouTube iframe are not.
- Reports are fixed summaries. A new question needs a migration.

## Verification

- `supabase/migrations/20261228000000_member_events.sql` defines the table, the functions, their grants and the cleanup job.
- `tests/member-metrics.test.mjs`, `tests/camera-page.test.mjs` and `tests/members-page.test.mjs` cover the client.
- The database rules are [checked by hand](../camera-sign-in.md#checking-the-database-rules-by-hand). See [usage metrics](../../supabase/README.md#usage-metrics) for operations.
