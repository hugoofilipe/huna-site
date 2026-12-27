# ADR-0003: Use huna.pt as the canonical address

- Status: Accepted
- Date: 2026-12-27
- Related ASRs: ASR-01

## Context

The application previously loaded on both `huna.pt` and `www.huna.pt` without a redirect. Browser local storage is partitioned by origin, so users could be asked to sign in separately on each address. The sitemap and home-page metadata already preferred the shorter apex address.

## Decision

Use `https://huna.pt` as the canonical origin everywhere the application generates public links. Redirect `www.huna.pt` to the apex with HTTP 301, preserving the request path and query string. Set Supabase's Site URL to the apex and retain both apex and `www` redirect URLs during compatibility/rollback.

The Cloudflare implementation uses the **Redirect from WWW to root** template (`https://www.*` to `https://${1}`) with query preservation. Source changes updated `SocialSharing.vue`, `VideoYoutube.vue`, their expectations and the sign-in guide.

## Consequences

### Positive

- New visitors converge on one origin and one browser-storage partition.
- Shared camera and invitation links retain their path, camera fragment behavior and `convite` query.
- Canonical metadata, generated links and auth configuration agree.
- The shorter apex remains consistent with existing sitemap/metadata choices.

### Costs and limits

- Users whose session existed only on `www` must sign in once more on the apex.
- Browsers can cache a 301; rollback begins by disabling the Cloudflare rule, but cached redirects may persist.
- Installed apps are origin-scoped and may need reinstallation from the apex.
- The `www` Supabase redirect URL remains as a compatibility/rollback allowance, not as a second canonical address.

## Verification

- Source commit `6724e481` contains the code, test and guide changes; all 143 Node tests passed.
- Deployment commit `e7b2dae0` published the generated PWA files.
- Live checks confirmed `www.huna.pt/caparica` returns 301 to `huna.pt/caparica`, `?convite=test` is preserved, and the apex camera route returns 200.
- Manual Google/email sign-in, camera-fragment and installed-app checks were accepted by the site owner on 2026-12-27.
