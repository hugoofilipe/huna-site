# ADR-0001: Deploy a static PWA through cPanel

- Status: Accepted
- Date: 2026-12-27
- Related ASRs: ASR-05, ASR-06, ASR-09

## Context

The site combines public marketing pages with an installable camera application. The existing hosting workflow serves files from cPanel, and the Vue 2 / Quasar 1 application does not require a production Node.js process. A deployment needs to preserve generated asset hashing and PWA behavior while keeping publication explicit.

## Decision

Build the production application as a static Quasar PWA using Workbox `GenerateSW` and Vue Router history mode. `scripts/build_pwa.sh` performs the build. `scripts/build_deploy.sh` clones `deploy_dev`, replaces its generated files with `dist/pwa`, commits and pushes that branch. An operator then pulls `deploy_dev` in cPanel for the preview or production document root.

`npm run build:local` is the side-effect-free validation build. `npm run build` is the publishing build. No SSR server is part of this deployment decision.

## Consequences

### Positive

- Static hosting matches the existing infrastructure and keeps runtime operations small.
- Content-hashed assets make release verification straightforward.
- The cPanel pull is an explicit boundary between building and serving a release.
- Workbox and registration behavior support an installable app without forcing reloads during playback.

### Costs and limits

- The hosting document root must provide the required history-route fallback behavior.
- Pushing `deploy_dev` does not itself publish to the live document root.
- `npm run build` has an external side effect and is unsuitable for local validation.
- Service-worker/HTML caching requires care; historical cache notes remain relevant.
- Cloudflare, cPanel and preview/production root configuration are external to the repository.

## Verification

- `tests/build-local.test.mjs` distinguishes local and deployment builds.
- `tests/pwa-registration.test.mjs` protects update behavior.
- `quasar.conf.js`, `scripts/build_pwa.sh`, `scripts/build_deploy.sh` and `src-pwa/register-service-worker.js` define the implementation.
- Release checks compare the live HTML's hashed assets with the generated build and exercise affected routes after the cPanel pull.

## Release cache checks

During the v1.5.0 release, `huna.pt` returned the home page with HTTP 200 for some newly named JS and CSS files. Cloudflare kept serving those responses and the old `service-worker.js` after cPanel had the correct files. Purging the `huna.pt` zone restored the correct responses in fresh browsers. The preview host has its own cache and can work while the main site fails. A browser that already cached a bad response may still need a hard reload.

- Use GET on the affected hostname, with the exact asset URLs from the live HTML and no cache-busting query. A 200 alone is insufficient: check that JS and CSS have the right content types and match the build, and that `service-worker.js` matches the deployed revision. Exercise a direct navigation to `/caparica` and `/membros`.
- If an asset is wrong, compare its response with a cache-busting query or with the hosting origin. If the origin is correct, purge the affected URLs on the correct Cloudflare zone and recheck the original URLs. If a fresh browser works but an existing one fails, try a hard reload in the affected browser.
- Hosting follow-up: return 404 for missing static files, while preserving the HTML fallback for Vue routes; revalidate the stable `service-worker.js` URL and bypass Cloudflare caching for it. Keep long-lived caching for successful content-hashed assets. These hosting changes were not part of v1.5.0.

At the v1.6.0 release (29 December 2026) it happened again with one file: `2021.huna.pt/service-worker.js` still served the previous version from Cloudflare (`cf-cache-status: HIT`), while the same URL with a cache-busting query matched `deploy_dev`. `huna.pt` was correct. Purging that URL is the fix.
