# Architecturally significant requirements

Architecturally significant requirements (ASRs) are constraints whose violation would change the system's behavior, security or operational model. They describe the current implementation and its observable acceptance checks; they are not a wish list.

ADRs link to these identifiers. Update an ASR when the observable requirement changes, and record the reason in an ADR when the underlying decision changes.

## ASR-01 — One canonical public origin

**Requirement.** `https://huna.pt` is the canonical site origin. Generated sharing links and the sitemap use it. `https://www.huna.pt` redirects to the apex with HTTP 301 while preserving path and query string.

**Why.** Browser local storage and installed-app state are origin-scoped; serving the app unchanged on two origins splits sign-in sessions.

**Acceptance.** `/caparica?convite=test` on `www` reaches the same path/query on the apex. Camera fragments survive browser redirect/navigation. New code does not generate `www` URLs.

**Related.** [ADR-0003](../adr/0003-use-huna-pt-as-the-canonical-address.md), [ADR-0005](../adr/0005-send-member-emails-from-a-supabase-function.md)

## ASR-02 — Camera access is enforced by the database

**Requirement.** `/caparica` and `/membros` render member content only for an active member. Postgres RLS restricts reads, and security-definer RPC functions control registration, invitations, member details, approval and revocation. Users cannot approve themselves.

**Why.** Hiding UI is not an authorization boundary. The publishable Supabase key is visible to every browser.

**Acceptance.** Signed-out, pending and revoked users receive no enabled-camera rows. Non-admin members see only their own invitations and details. Details can be changed only by the person, while pending, and are deleted when the request is refused. Admin-only member lists and actions are rejected by the database for non-admins, including when they arrive through a server function.

**Verification.** `tests/camera-access.test.mjs`, `tests/members-page.test.mjs` and `tests/supabase-auth.test.mjs` cover the client. The database rules are [checked by hand](../camera-sign-in.md#checking-the-database-rules-by-hand).

**Related.** [ADR-0002](../adr/0002-use-supabase-for-camera-access-and-data.md), [ADR-0005](../adr/0005-send-member-emails-from-a-supabase-function.md), [camera sign-in](../camera-sign-in.md)

## ASR-03 — Camera identity survives asynchronous playback changes

**Requirement.** The displayed title, anchor, copied/shared link, capture and source must identify the same camera during navigation, fullscreen transitions, failures and component destruction.

**Why.** Camera loads and fullscreen operations complete asynchronously and can finish out of order.

**Acceptance.** Newer navigation supersedes older requests. Failed source changes roll back without corrupting committed identity. Late completion after destruction is inert. Fullscreen source switches preserve playback intent and restore identity on exit.

**Verification.** `tests/video-player.test.mjs`, `tests/camera-page.test.mjs` and `tests/shared-player-consumers.test.mjs`.

## ASR-04 — Camera data is fresh on mount and honest on failure

**Requirement.** Enabled cameras come from the Supabase `cameras` table on page mount/reload. The request uses `cache: 'no-store'`, authenticated headers, a 15-second deadline and structural validation, including unique anchors and supported types.

**Why.** Camera administration is data-driven, and silently presenting stale data as current is misleading.

**Acceptance.** A failed/invalid request does not replace a valid loaded list and initial failure offers retry. An open page does not poll; hash navigation and fullscreen do not reload the list. There is no hidden stale/offline camera-list fallback.

**Verification.** `tests/camera-links.test.mjs` and `tests/camera-page.test.mjs`; historical context is in [camera-list freshness](../camera-link-freshness.md).

## ASR-05 — PWA updates must not interrupt viewing

**Requirement.** Service-worker registration checks for updates without forcing a page reload, deleting user storage or interrupting playback.

**Why.** The site is installable and camera sessions can be long-lived.

**Acceptance.** Registration uses `updateViaCache: 'none'` and one update check per page load. Offline update-check failure is harmless. Already-open pages keep their loaded code until normal reload.

**Verification.** `tests/pwa-registration.test.mjs` and `quasar.conf.js` PWA settings.

## ASR-06 — The legacy Vue/Quasar toolchain remains supported

**Requirement.** Changes must compile with Vue 2, Quasar 1 and webpack 4. Dependencies and browser APIs that require a newer toolchain need an adapter, a small local implementation or an explicitly approved migration.

**Why.** The application has substantial camera behavior built on this stack; an unplanned framework upgrade is high risk.

**Acceptance.** `npm test` and `npm run build:local` pass. Build scripts supply the OpenSSL legacy provider on newer Node.js versions. The custom Supabase client remains limited to the operations the app uses.

**Related.** [ADR-0004](../adr/0004-use-a-small-custom-supabase-client.md)

## ASR-07 — Mobile playback and sharing degrade honestly

**Requirement.** Camera controls work on desktop and touch layouts. iPhone native video fullscreen retains OS-managed controls. Capture/share limitations produce an explicit text/link fallback rather than a blank image or false success.

**Why.** Wrapper fullscreen, native iPhone fullscreen, canvas capture and native file sharing have different capabilities.

**Acceptance.** YouTube capture explains the cross-origin limitation. HLS capture requires a decoded frame and handles tainted canvases. Cancelled native sharing does not trigger an unwanted fallback. Fullscreen dialogs remain inside the active fullscreen element.

**Verification.** `tests/camera-capture-controls.test.mjs`, `tests/social-sharing.test.mjs`, `tests/video-player.test.mjs`; physical-device checks remain necessary.

## ASR-08 — Public configuration contains no privileged secrets

**Requirement.** Only the Supabase project URL and publishable/anon key belong in frontend configuration. Service-role keys, personal access tokens, provider secrets, mailbox passwords and cPanel/Cloudflare credentials must never be committed. Server functions read their secrets from Supabase.

**Why.** All frontend configuration is downloadable by users.

**Acceptance.** RLS/RPC remains effective with a public key. Local `.env` files are ignored. Documentation and logs do not disclose tokens or member/session data.

**Related.** [ADR-0002](../adr/0002-use-supabase-for-camera-access-and-data.md), [ADR-0005](../adr/0005-send-member-emails-from-a-supabase-function.md), [Supabase README](../../supabase/README.md)

## ASR-09 — Local builds and publication are distinguishable

**Requirement.** A local validation build must not mutate production or deployment branches. Publication uses the generated PWA files on `deploy_dev`, followed by an explicit cPanel pull into the intended document root.

**Why.** The legacy `npm run build` command publishes, and a Git push alone does not update the live site.

**Acceptance.** `npm run build:local` writes only `dist/pwa`. `npm run build` pushes `deploy_dev`. After the cPanel pull, release verification checks that the public hostname serves the deployed hashed assets and service worker at their normal URLs, and that affected routes load in a fresh browser.

**Related.** [ADR-0001](../adr/0001-deploy-a-static-pwa-through-cpanel.md), [root README](../../README.md#build-and-publish)

## ASR-10 — Applicants' personal data is limited and removable

**Requirement.** The details a pending person gives are optional as a whole, used only to decide on the request, and readable only by that person and admins. Refusing the request deletes them. Otherwise they are kept while the account exists, and can be corrected or deleted on request. The privacy policy describes what is collected.

**Why.** The answers include personal data, such as a phone number, an Instagram account and possibly another person's name.

**Acceptance.** A person can change their answers only while pending. Refusal removes the row; removing access from an active member does not. A new question or a new use of the answers updates the privacy policy in the same change. The email copy kept in `geral@huna.pt` is named in that policy.

**Verification.** `tests/member-details.test.mjs` and `tests/members-page.test.mjs` cover the client. Access and deletion are [checked by hand](../camera-sign-in.md#checking-the-database-rules-by-hand). See [correcting or deleting answers](../camera-sign-in.md#correcting-or-deleting-an-approved-members-answers).

**Related.** [ADR-0005](../adr/0005-send-member-emails-from-a-supabase-function.md)

## ASR-11 — Member usage data is limited and admin-only

**Requirement.** Only active members' use of `/caparica` is recorded: page views, time per camera or forecast section, stream failures and a coarse device category. No stream addresses or raw user agents are stored. Only active admins read the figures, members cannot read even their own, and events are kept for a rolling 12 months. The privacy policy describes what is collected. Recording never blocks navigation or playback.

**Why.** The events are linked to a person and show their habits.

**Acceptance.** Browsers cannot read or write `member_events` directly. Signed-out, pending and revoked users cannot record; they and non-admin members get no figures from the report functions. Reports exclude events older than 12 months even before the cleanup job deletes them. Deleting an account deletes its events. A new kind of data or a new use of it updates the privacy policy in the same change.

**Verification.** `tests/member-metrics.test.mjs`, `tests/camera-page.test.mjs` and `tests/members-page.test.mjs` cover the client. The database rules are [checked by hand](../camera-sign-in.md#checking-the-database-rules-by-hand).

**Related.** [ADR-0006](../adr/0006-keep-member-metrics-in-supabase.md), [usage metrics](../../supabase/README.md#usage-metrics)
