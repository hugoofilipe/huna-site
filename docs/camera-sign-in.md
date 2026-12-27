# Camera sign-in

`/caparica` and `/membros` are behind a sign-in. Viewers continue with **Google** or with **email** (a one-time code sent by email). Accounts live in Supabase Auth; who may watch is decided by the `members` table in the same project.

## How access works

1. **First sign-in.** The person signs in, then gives their first and last name. The email comes from Google or from the verified code and cannot be edited.
2. **With an invitation.** An active member creates an invitation for one email address at `/membros` and shares the link (`/caparica?convite=…`) themselves. When the invited person signs in with that same email, they get access at once. **Invited by** and **Approved by** both record the member who invited them.
3. **Without an invitation.** The account waits for approval. An admin approves it at `/membros`. **Invited by** stays empty ("Pedido direto") and **Approved by** records the admin.
4. **Removing access.** An admin uses **Remover acesso**, which takes effect the next time that person opens the page. **Repor acesso** restores it. Invitations from someone whose access was removed stop working.

Invitation rules: one use, only for the email it was created for, valid for 14 days, and cancellable until used. Members (not admins) can create up to 20 a day. Members see only their own invitations. Admins see every member, every invitation, who invited whom, who approved whom, and how many people each member invited.

Nobody can approve themselves: the browser can only read rows, and every change goes through the database functions in [`supabase/migrations/20261221000000_camera_members.sql`](../supabase/migrations/20261221000000_camera_members.sql).

The camera list is protected too: it lives in the `cameras` table and the database returns it only to active members (pending or removed accounts get an empty list). The stream addresses themselves are still public URLs, as agreed, so a member could copy one and share it.

## One-time setup

1. **Create a Supabase project** (the Free plan is enough). Free projects with no activity for 7 days can be paused; restore them from the dashboard.
2. **Create the tables.** In **SQL Editor**, run once, in this order:
   - [`20261221000000_camera_members.sql`](../supabase/migrations/20261221000000_camera_members.sql): members and invitations
   - [`20261221000100_cameras.sql`](../supabase/migrations/20261221000100_cameras.sql): the camera list, already filled with the 26 cameras from `api.huna.pt/urllinks.json` (21 December 2026)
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

## Editing cameras

In Supabase **Table Editor → cameras**:

- **Add:** a new row with `anchor` (letters, digits, `-` or `_`; it is the `#link` of the camera and must be unique), `title`, `type` (`application/x-mpegURL`, `video/youtube` or `previsoes`) and `src` (the stream; may be empty only for `previsoes`).
- **Order:** `position`, lowest first. The seed uses steps of 10 so a camera can go in between.
- **Hide:** set `enabled` to false. Admins can still see the row; nobody else gets it.

Changes show on the next page load. An already open page keeps its list until it is reloaded.

## Local development

`npm run dev` starts a local Supabase in Docker with both migrations, the code-only email template (`supabase/templates/sign-in-code.html`) and the camera list, then the dev server. Nothing in `src/config/auth.mjs` is needed for this. The first account you create locally becomes admin with the same SQL as step 8, run in the local dashboard (http://127.0.0.1:54323). Google sign-in is not set up locally.

## Notes

- Sessions are kept in the browser's local storage and refresh automatically. **Sair** is in the camera menu (right drawer) and at `/membros`.
- Google sign-in uses PKCE. On plain `http://` LAN previews, where the browser has no `crypto.subtle`, it falls back to the `plain` challenge.
- The client is a small fetch-based module (`src/utils/supabase-auth.mjs`), not `@supabase/supabase-js`, because the official SDK targets newer bundlers than this Quasar 1 / webpack 4 build.
- `npm test` covers the auth client, the access states, the gate and the members page. The database functions were checked against a local PostgreSQL 17 with a stub `auth` schema, and the full flow (email code, Google return, invitation, approval, removal, sign-out) was run in Chromium against a local stand-in for Supabase. On 27 December 2026 the site owner also confirmed production Google and email-code sign-in, camera deep links, the `www` redirect and installed-app behavior on the canonical `https://huna.pt` address.
