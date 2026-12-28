# ADR-0005: Send member emails from a Supabase function

- Status: Accepted
- Date: 2026-12-28
- Related ASRs: ASR-01, ASR-02, ASR-08, ASR-10

## Context

Admins need to email a pending person asking for more details. A static site cannot do this: the mailbox password would be visible to everyone, and any limit on who may send, to whom and how often could be bypassed. Until now all server-side behavior lived in Postgres functions, which cannot send email by SMTP.

## Decision

Use one Supabase function, `request-member-info`, to send this email through Huna's own mail server (`mail.huna.pt`, port 465, as `geral@huna.pt`).

The function has no privileges of its own. It calls the database with the caller's token, and Postgres decides whether the caller is an admin, the person is pending and an email may be sent now. It does not use a `service_role` key. `verify_jwt` stays on as a first filter, but it is not the authorization check, because it also accepts the public key.

Sending has three steps:

1. The database blocks other attempts for 2 minutes and returns the address.
2. The function sends the email, giving up after 30 seconds.
3. The database records the request, which starts the 24-hour limit.

The link in the email comes from the `SITE_URL` setting, never from the request.

## Consequences

### Positive

- The mailbox password stays in Supabase's function secrets.
- Authorization remains in the database, as in [ADR-0002](0002-use-supabase-for-camera-access-and-data.md).
- A failed or interrupted send never uses up the 24 hours.
- No new email provider; replies arrive in the existing mailbox.

### Costs and limits

- The project now has code to deploy outside the static site and the migrations.
- If the email is sent but recording it fails, the same email could be sent again.
- After a failed send, the admin waits up to 2 minutes.
- A change of mailbox password must also be made in the function secrets.
- Local Supabase answers CORS checks itself, so a change to the function's list of allowed sites must be checked in production.

## Verification

- `supabase/migrations/20261227000000_member_details.sql` defines the permission checks and limits.
- `tests/request-member-info.test.mjs` covers the email text, escaping, allowed sites and error codes. `tests/members-page.test.mjs` covers the admin's side.
- On 27 December 2026 a temporary function confirmed that Supabase can sign in to the mail server. No email was sent.
- On 28 December 2026 the deployed function allowed only the Huna sites and refused callers who were not signed in.
- [Camera sign-in](../camera-sign-in.md#checking-the-database-rules-by-hand) lists the manual database checks.
