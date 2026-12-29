# Camera sign-in

`/caparica` and `/membros` are behind a sign-in. Viewers continue with **Google** or with **email** (a one-time code sent by email). Accounts live in Supabase Auth; who may watch is decided by the `members` table in the same project.

## How access works

1. **First sign-in.** The person signs in, then gives their first and last name. The email comes from Google or from the verified code and cannot be edited.
2. **With an invitation.** An active member creates an invitation for one email address at `/membros` and shares the link (`/caparica?convite=…`) themselves. When the invited person signs in with that same email, they get access at once. **Invited by** and **Approved by** both record the member who invited them.
3. **Without an invitation.** The account waits for approval. An admin approves it at `/membros`. **Invited by** stays empty ("Pedido direto") and **Approved by** records the admin. The person can answer a few optional questions while waiting, and the admin can ask for them by email: see [Asking for more details](#asking-for-more-details).
4. **Removing access.** An admin uses **Remover acesso**, which takes effect the next time that person opens the page. **Repor acesso** restores it. Invitations from someone whose access was removed stop working.

Invitation rules: one use, only for the email it was created for, valid for 14 days, and cancellable until used. Members (not admins) can create up to 20 a day. Members see only their own invitations. Admins see every member, every invitation, who invited whom, who approved whom, and how many people each member invited.

Nobody can approve themselves: the browser can only read rows, and every change goes through the database functions in [`supabase/migrations/`](../supabase/migrations/).

The camera list is protected too: it lives in the `cameras` table and the database returns it only to active members (pending or removed accounts get an empty list). The stream addresses themselves are still public URLs, as agreed, so a member could copy one and share it.

## One-time setup

1. **Create a Supabase project** (the Free plan is enough). Free projects with no activity for 7 days can be paused; restore them from the dashboard.
2. **Create the tables.** In **SQL Editor**, run once, in this order:
   - [`20261221000000_camera_members.sql`](../supabase/migrations/20261221000000_camera_members.sql): members and invitations
   - [`20261221000100_cameras.sql`](../supabase/migrations/20261221000100_cameras.sql): the camera list, already filled with the 26 cameras from `api.huna.pt/urllinks.json` (21 December 2026)
   - [`20261227000000_member_details.sql`](../supabase/migrations/20261227000000_member_details.sql): answers from pending people. On the existing project, apply this one with the CLI instead: see [Deploying](#deploying)
   - [`20261228000000_member_events.sql`](../supabase/migrations/20261228000000_member_events.sql): camera-page usage metrics. Check [`pg_cron`](../supabase/README.md#usage-metrics) first
3. **Email codes.** In **Authentication → Emails → Templates**, edit both **Magic link** and **Confirm signup** so they send the code instead of a link, for example:

   ```html
   <h2>O teu código Huna</h2>
   <p>Usa este código para entrar nas câmaras: <strong>{{ .Token }}</strong></p>
   <p>Se não foste tu, ignora este email.</p>
   ```

   Keep only `{{ .Token }}`; do not include `{{ .ConfirmationURL }}`.

   Keep **Email OTP Expiration** at its default, 3600 seconds (1 hour). The sign-in screen tells people the code lasts 1 hour; if you change it, change that text in `src/components/AccessGate.vue` too.
4. **Email delivery.** Supabase's built-in sender only reaches members of the Supabase team (2 emails an hour). For real users set **Authentication → Emails → SMTP Settings** with an email provider. This works on the Free plan; the provider may charge.
5. **Google.** In Google Cloud Console → **APIs & Services → Credentials**, create an **OAuth client ID** of type *Web application*:
   - Authorized JavaScript origins: `https://www.huna.pt`, `https://huna.pt`, `https://2021.huna.pt`
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`

   Then in Supabase **Authentication → Sign In / Providers → Google**, enable it and paste the client ID and secret.
6. **Allowed return addresses.** In **Authentication → URL Configuration**, set **Site URL** to `https://huna.pt` and add these **Redirect URLs**: `https://www.huna.pt/**`, `https://huna.pt/**`, `https://2021.huna.pt/**`, plus `http://localhost:8080/**` for local development.
7. **Connect the site.** Copy **Project URL** and the **publishable** key (or legacy `anon` key) from **Project Settings → API** into [`src/config/auth.mjs`](../src/config/auth.mjs). Both values are public by design. **Never** put the secret or `service_role` key there.
8. **Make yourself admin.** Open `/caparica`, sign in, and enter your name. Then run this in the SQL Editor with your email:

   ```sql
   update public.members
   set is_admin = true, status = 'active', approved_at = now()
   where email = 'you@example.com';
   ```

   Press **Verificar novamente**. From now on, use `/membros` to approve people and invite them. To add another admin, run the same statement with their email.

Until step 7 is done, the camera page shows "O acesso às câmaras ainda não está configurado."

## Asking for more details

When a name and email are not enough to decide:

1. At `/membros`, press **Pedir informações** on the pending request. The person gets an email from `geral@huna.pt`, which also receives a copy (Bcc).
2. They sign in at `/caparica` with the same email. The questions open by themselves on the "Pedido enviado" screen.
3. The answers appear on the pending request at `/membros`. No email is sent when they answer.

Anyone waiting can also answer without being asked, and can change the answers until the request is decided. A request can be repeated after 24 hours. If sending fails, wait 2 minutes before trying again. "O email foi enviado, mas não ficou registado" means the email did go out.

**Recusar** deletes the answers, after asking for confirmation when there are any. This cannot be undone, even with **Repor acesso**. After approval the answers stay in the **Membros** table until the account is deleted.

### Correcting or deleting an approved member's answers

Approved members cannot see their answers on the site; the privacy policy tells them to write to `geral@huna.pt`. First confirm that the request comes from the account's own email. Then, in Supabase **Table Editor → member_details**, find the row by `member_id` (the `id` in `members`):

- **Correct:** edit the field. The database refuses values that break the form's rules.
- **Delete:** delete the row. The account and its access stay as they are.

### Function setup

The email is sent by [`supabase/functions/request-member-info`](../supabase/functions/request-member-info/index.ts), with these function secrets:

| Secret | Production value |
| --- | --- |
| `SMTP_HOST` | `mail.huna.pt` |
| `SMTP_PORT` | `465` (Supabase functions cannot use 25 or 587) |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | `geral@huna.pt`; also the sender and the Bcc address |
| `SMTP_PASSWORD` | the mailbox password; never in the repository |
| `SITE_URL` | `https://huna.pt` |

If the mailbox password changes, update `SMTP_PASSWORD` too. These are separate from the SMTP settings for sign-in codes under **Authentication → Emails**.

### Deploying

Deploy the database and function before the site; the older site keeps working with them. Before pushing the usage-metrics migration, check [`pg_cron`](../supabase/README.md#usage-metrics).

The migration commands act on the **local** database unless you add `--remote` (checked with CLI 3.8.0).

1. `npx supabase link --project-ref <project-ref>`.
2. `npx supabase migration list --remote` must show every older migration as applied. The first two were run in the SQL Editor and added to this history on 28 December 2026. For another project set up by hand, confirm that its database matches the files, then mark them with `npx supabase migration repair <version> --status applied --remote`.
3. `npx supabase db push --dry-run --remote` must list only new migrations. Then run `npx supabase db push --remote`.

   `supabase login` and `link` need an interactive terminal. Without one, a migration can be run once in the SQL Editor and then recorded in the history, as `20261228000000_member_events.sql` was on 29 December 2026:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261228000000', 'member_events');
   ```
4. Set any missing function secret with `npx supabase secrets set`. Avoid typing the password into the command line, where it stays in the shell history.
5. `npx supabase functions deploy request-member-info`. Keep `verify_jwt` on (the default).
6. Publish the site as described in the [README](../README.md#build-and-publish), then send a test request to a pending test account.

`2021.huna.pt` uses the same hosted database, and its emails link to `huna.pt`.

## Editing cameras

In Supabase **Table Editor → cameras**:

- **Add:** a new row with `anchor` (letters, digits, `-` or `_`; it is the `#link` of the camera and must be unique), `title`, `type` (`application/x-mpegURL`, `video/youtube` or `previsoes`) and `src` (the stream; may be empty only for `previsoes`).
- **Order:** `position`, lowest first. The seed uses steps of 10 so a camera can go in between.
- **Hide:** set `enabled` to false. Admins can still see the row; nobody else gets it.

Changes show on the next page load. An already open page keeps its list until it is reloaded.

## Local development

`npm run dev` starts a local Supabase in Docker with all migrations, the email function, the code-only email template (`supabase/templates/sign-in-code.html`) and the camera list, then the dev server. Nothing in `src/config/auth.mjs` is needed for this. The first account you create locally becomes admin with the same SQL as step 8, run in the local dashboard (http://127.0.0.1:54323). Google sign-in is not set up locally.

- Emails from the function arrive in Mailpit (http://127.0.0.1:54324), like the sign-in codes. Nothing real is sent.
- The link in that email is always `http://localhost:8080`. With another `PORT`, a tunnel or a phone, change `SITE_URL` in `supabase/functions/.env` and restart Supabase.
- An existing local database needs `npx supabase migration up` once after a new migration.

### Checking the database rules by hand

`npm test` does not run the database. After changing a member function, check these locally with an admin and two pending accounts:

1. A pending person sees only their own `member_details` row; an admin sees all; nobody can write to the table directly.
2. Only an admin can ask for details, and only from a pending person.
3. Clicking **Pedir informações** twice sends one email. A second request within 24 hours is refused.
4. With Mailpit stopped (`docker stop supabase_inbucket_huna-site`), the send fails, no request date appears, and it can be tried again after 2 minutes. Start it again with `docker start`.
5. Answers can be saved only while pending. A missing required answer, an unknown option, "Outro" without text, or text over the limit is refused.
6. **Recusar** on a pending request deletes the answers. **Remover acesso** on an active member keeps them.

After changing the usage metrics, also check these with anonymous, pending, revoked, active and admin callers:

1. Only active members and admins can record. Nobody, admins included, can select, insert, update or delete `member_events` directly.
2. Only an active admin gets figures from `member_activity_summary` and `member_stats`; a member gets none, not even their own.
3. A batch with one invalid event stores nothing. Over 300 events a minute for one member are refused, also when sent at once.
4. Events older than 12 months are in no report, and `purge_member_events` deletes them. The `purge-member-events` job is active.
5. Days and hours follow Lisbon time, and deleting an account deletes its events.

## Notes

- Sessions are kept in the browser's local storage and refresh automatically. **Sair** is in the camera menu (right drawer) and at `/membros`.
- Google sign-in uses PKCE. On plain `http://` LAN previews, where the browser has no `crypto.subtle`, it falls back to the `plain` challenge.
- The client is a small fetch-based module (`src/utils/supabase-auth.mjs`), not `@supabase/supabase-js`, because the official SDK targets newer bundlers than this Quasar 1 / webpack 4 build.
- `npm test` covers the auth client, the access states, the gate, the questions form, the members page and the email text. The database functions were checked against a local PostgreSQL 17 with a stub `auth` schema, and the full flow (email code, Google return, invitation, approval, removal, sign-out) was run in Chromium against a local stand-in for Supabase. On 27 December 2026 the site owner also confirmed production Google and email-code sign-in, camera deep links, the `www` redirect and installed-app behavior on the canonical `https://huna.pt` address.
