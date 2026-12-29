# Supabase

This directory contains the reproducible local Supabase setup and the database migrations used by the camera application. Hosted project settings and secrets are not stored here.

## Files

- `config.jsonc`: local Supabase services and auth configuration.
- `templates/sign-in-code.html`: code-only local email template.
- `migrations/20261221000000_camera_members.sql`: members, invitations, RLS policies and membership RPC functions.
- `migrations/20261221000100_cameras.sql`: protected, ordered camera catalog and its initial seed data.
- `migrations/20261227000000_member_details.sql`: a pending person's optional answers, information requests, and deletion of the answers on refusal.
- `migrations/20261228000000_member_events.sql`: active members' use of `/caparica`, the admin report functions and the nightly cleanup. Needs `pg_cron`: see [Usage metrics](#usage-metrics).
- `functions/request-member-info/`: emails a pending person asking for more details. `helpers.mjs` is plain JavaScript, covered by `npm test`.
- `functions/.env.example`: local function settings, pointing to Mailpit.

Run migrations in filename order. The later migrations depend on the tables and helpers created by the first one.

## Local development

From the repository root, use:

```sh
npm run dev
```

The script requires Docker, starts Supabase if necessary, reads the local API URL/publishable key from `supabase status`, and starts Quasar with same-origin `/auth/v1`, `/rest/v1` and `/functions/v1` proxies. It also copies `functions/.env.example` to `functions/.env` when that file is missing. Only the dev-server port needs to be reachable by a browser or phone.

Useful local addresses:

- App: `http://localhost:8080` (or `PORT=<port> npm run dev`)
- Supabase Studio: `http://127.0.0.1:54323`
- Mailpit: `http://127.0.0.1:54324`

An existing local database keeps its data but does not get new migrations by itself. After pulling one, run `npx supabase migration up` while Supabase is running.

Restart local Supabase after changing a function or `functions/.env`; edits are not picked up reliably while it runs.

Email codes are the supported local sign-in method; Google is not configured locally. Make the first account admin using the SQL in [camera sign-in](../docs/camera-sign-in.md#local-development).

If the development script started Supabase, stopping the script stops Supabase while retaining data. `npx supabase stop` stops it manually. Do not commit `.temp/`, local CLI state or secret-bearing files.

## Security model

- `members`, `member_invitations` and `member_details` use RLS; users read only the rows allowed by their member/admin role.
- `member_events` has RLS with no policies and no table privileges: browsers cannot read or write it. Active members add their own events with `record_member_event`; only active admins read, through `member_activity_summary` and `member_stats`.
- Registration, invitation creation/cancellation, member details, approval and revocation use security-definer RPC functions. Clients do not receive general table-write privileges.
- `cameras` is readable only by active members. The app queries enabled rows; admins can also read hidden rows.
- `request-member-info` has no privileges of its own: it calls the database with the caller's token, and the database decides. It does not use a `service_role` key. Keep `verify_jwt` on for it.
- The frontend publishable/anon key is public by design. Never put a `service_role` key or personal access token in `src/config/auth.mjs`, this directory, documentation or logs.
- Public camera-provider URLs are not secrets created by this backend. Catalog authorization does not make a copied provider URL private.

## Usage metrics

The camera page records page views, time on each camera or forecast section (from 10 continuous visible seconds) and stream failures. `src/utils/member-metrics.mjs` holds the counting rules; `record_member_event` validates each batch and accepts at most 300 events a minute per member. No stream addresses or user agents are stored, only a coarse device category.

Every report ignores events older than 12 months. The `pg_cron` job `purge-member-events` also deletes them every night at 03:17 UTC, with or without visitors.

**Before applying the migration to a hosted project**, check in the SQL Editor that the extension is offered:

```sql
select name from pg_available_extensions where name = 'pg_cron';
```

The migration enables it and creates the job. If the query returns nothing, do not apply the migration as it is: remove its last two statements and run `select public.purge_member_events();` daily from another scheduler with database access, then describe that scheduler here.

After applying it, and now and then, check the job:

```sql
select jobname, schedule, active from cron.job where jobname = 'purge-member-events';
select status, start_time from cron.job_run_details order by start_time desc limit 5;
```

A paused Free project runs no jobs; the reports still apply the 12-month limit, and the next run after restoring it deletes the backlog.

### A member's request for their data

The privacy policy lets members ask for a copy of their data or for its deletion, and they cannot see usage data on the site. First confirm that the request comes from the account's own email. Then, in the SQL Editor, put that email in the query.

Copy (use **Export** on the result):

```sql
select e.created_at, e.kind, e.section_key, e.duration_ms, e.device
from public.member_events e
join public.members m on m.id = e.member_id
where m.email = lower('member@example.com')
order by e.created_at;
```

Delete, which cannot be undone:

```sql
delete from public.member_events
where member_id = (select id from public.members where email = lower('member@example.com'));
```

Deleting does not stop recording: new events appear if the member keeps using the camera page. Deleting the account also deletes its events.

## Hosted operations

The hosted project URL and publishable key used by production are in `src/config/auth.mjs`. Authentication URL configuration, Google OAuth, SMTP and email templates require dashboard setup described in [camera sign-in](../docs/camera-sign-in.md).

The canonical Supabase Site URL is `https://huna.pt`. Keep the documented apex, `www`, preview and local redirect allowances when they are needed for compatibility or development.

Function secrets are `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `SITE_URL`. See [asking for more details](../docs/camera-sign-in.md#asking-for-more-details) for setup and deployment.

Edit camera rows through Supabase Table Editor rather than editing the historical root `urllinks.json`. Changes appear on the next camera-page mount/reload; there is no polling. Schema or access-rule changes require a migration and regression coverage, not only a dashboard edit.
