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
