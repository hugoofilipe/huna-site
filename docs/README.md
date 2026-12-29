# Huna documentation

This directory describes the application as it exists today. Start here for the runtime architecture, then use the requirements and decision records when a change crosses an architectural boundary.

## Guide map

- [Architecturally significant requirements (ASRs)](asr/README.md): observable constraints that changes must preserve.
- [Architecture decision records (ADRs)](adr/README.md): why the major technical choices exist and their consequences.
- [Camera sign-in](camera-sign-in.md): Supabase/Google setup, invitations, member administration and camera editing.
- [Camera-list freshness](camera-link-freshness.md): historical API-cache investigation; the current runtime source is Supabase.
- [iPhone issue review](iphone-issue-20-review.md): historical device-specific review notes.
- [Supabase README](../supabase/README.md): local database stack and migration conventions.

## System overview

The production system is a static PWA. There is no application server or SSR process in this repository's production path. The only server-side code is one Supabase function that sends an email ([ADR-0005](adr/0005-send-member-emails-from-a-supabase-function.md)).

```mermaid
flowchart LR
  Browser[Browser / installed PWA] --> CF[Cloudflare]
  CF -->|www: 301 to apex| Apex[huna.pt]
  CF --> Static[cPanel static document root]
  Static --> Browser
  Browser -->|Auth: Google PKCE and email OTP| Auth[Supabase Auth]
  Browser -->|Bearer token: members, invitations, cameras, usage events| REST[Supabase PostgREST]
  REST --> DB[(Postgres + RLS + RPC functions)]
  Cron[pg_cron, nightly] -->|Delete usage events over 12 months old| DB
  Browser -->|Admin asks for details| Fn[Supabase function request-member-info]
  Fn -->|Caller's own token| REST
  Fn -->|SMTP 465| Mail[mail.huna.pt]
  Browser -->|HLS / YouTube / forecast embeds| Media[External camera and forecast providers]
  Browser -->|Contact form| Contact[api.huna.pt/api/text-mail]
  Dev[Developer machine] -->|npm run build| Deploy[GitHub deploy_dev]
  Deploy -->|Manual Git pull| CP[cPanel Git Version Control]
  CP --> Static
```

Cloudflare, the cPanel document root, Supabase hosted configuration, Google OAuth settings, the mail server, the contact API and media providers are external systems. Their live configuration is not fully represented by this repository.

## Frontend organization

### Public pages

`src/router/routes.js` maps `/`, `/portfolio` and the legal pages to public layouts. `UnProtected.vue` supplies the shared menu/footer; `Legal.vue` supplies the legal-page shell. The landing page composes the marketing sections and `ContactForm.vue`.

### Access-gated pages

`/caparica` and `/membros` use `Protected.vue`, which wraps the route in `AccessGate.vue`. The gate resolves one of these states before exposing its slot:

- `signed-out`: Google or email-code sign-in.
- `profile`: authenticated but missing a member profile/name.
- `pending`: waiting for an invitation or admin approval. Also offers `MemberDetailsForm.vue`, the optional questions; it opens by itself when an admin has asked.
- `active`: allowed to render the protected page.
- `revoked`: access removed.
- `loading`, `error` and `unconfigured`: explicit non-content states.

`AccessGate.vue` also coordinates invitation storage, Google return-code exchange and restoration of the camera hash. `auth-client.mjs` creates one auth client per page so concurrent calls share token refresh. `member-details.mjs` holds the questions' options, labels and validation for both the form and `/membros`; the database enforces the same rules. `MemberAnswers.vue` lists the answers on `/membros`.

### Camera page

`Cam4.vue` owns the loaded camera list, selected camera, scroll/deep-link navigation, fullscreen coordination and optional ad dialog.

- `WebcamSidebar.vue` displays camera navigation.
- `WebcamItem.vue` selects the player or forecast embed for each camera type.
- `VideoPlayer.vue` owns Video.js HLS playback, source transitions, fullscreen, capture and sharing.
- `VideoYoutube.vue` provides YouTube playback and text/link sharing; cross-origin iframe frames cannot be captured.
- `SocialSharing.vue` prepares canonical `https://huna.pt` links and WhatsApp/native sharing.
- `member-metrics.mjs` times the section on screen and queues usage events; `Cam4.vue` feeds it and the players only report their failures. `/membros` shows the reports to admins (`MemberStats.vue`).
- `camera-navigation.mjs`, `camera-route.mjs` and `header-clearance.mjs` isolate navigation and layout rules.
- `weather-widget.mjs` loads the external weather integration.

Camera anchors are stable route fragments. Player source changes are serialized and commit identity only after readiness; late errors or obsolete requests must not replace the currently displayed camera.

## Data and access model

The migrations define five protected tables:

- `members`: profile, status (`pending`, `active`, `revoked`), admin flag and approval/invitation metadata.
- `member_invitations`: single-use, email-bound, expiring invitations.
- `member_details`: a pending person's optional answers and when an admin asked for them. Readable by that person and admins.
- `member_events`: active members' visits to `/caparica`, time per section and stream failures, kept for 12 months. Readable only by active admins, through report functions. See [usage metrics](../supabase/README.md#usage-metrics).
- `cameras`: ordered camera/forecast records with unique anchors and an `enabled` flag.

Row-level security limits reads. State changes go through security-definer RPC functions rather than direct table writes: registration, invitation creation/cancellation, member details, approval and revocation. Refusing a pending request deletes its answers. Only active members can read enabled cameras; admins can also read hidden rows. The browser never receives a service-role key.

The camera list is fetched from PostgREST on page mount/reload with `cache: 'no-store'`, auth headers, a 15-second deadline and response validation. A loaded page deliberately keeps its list until reload; there is no polling or stale/offline camera-list fallback.

Stream URLs are authorization-gated by the application but are not made private by this design. A member can copy and share a public provider URL.

## Local and production runtime differences

`npm run dev` starts a local Supabase stack and an SPA dev server. `quasar.conf.js` proxies `/auth/v1`, `/rest/v1` and `/functions/v1` to that stack, and `auth-client.mjs` selects same-origin local endpoints when the injected local key is present.

Production builds use `src/config/auth.mjs` and the hosted Supabase project. The production build is PWA mode, while the standard local sign-in workflow is SPA mode.

## PWA update behavior

`quasar.conf.js` uses Workbox `GenerateSW` with `skipWaiting` and `clientsClaim`. HTML is excluded from the current precache configuration; content-hashed static assets are the primary cached artifacts.

`src-pwa/register-service-worker.js` registers with `updateViaCache: 'none'` and requests one worker update per page load. It never forces a reload, clears storage or interrupts camera playback. An already-open page continues running its loaded JavaScript until a normal reload.

## Change boundaries

When changing the system:

1. Read the relevant [ASRs](asr/README.md) and [ADRs](adr/README.md).
2. Keep public and access-gated route responsibilities separate.
3. Do not move authorization checks only into Vue components; database RLS/RPC enforcement remains required.
4. Preserve camera identity during async loading, source switching, fullscreen and destruction.
5. Use `npm run build:local` for validation; `npm run build` publishes generated files.
6. Add or update an ADR when changing a decision, not merely an implementation detail.
