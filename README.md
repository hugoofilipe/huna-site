# Huna site

Source for [huna.pt](https://huna.pt): Huna's public website and the members-only Costa da Caparica camera page. The production app is a Vue 2 / Quasar 1 progressive web app (PWA), built as static files and published through cPanel.

`https://huna.pt` is the canonical address. `www.huna.pt` redirects to it with HTTP 301, preserving the path and query string. `2021.huna.pt` is used for release preview/verification, not as the canonical public address.

## Documentation

- [Documentation index and architecture overview](docs/README.md)
- [Architecturally significant requirements](docs/asr/README.md)
- [Architecture decision records](docs/adr/README.md)
- [Camera sign-in, invitations and operations](docs/camera-sign-in.md)
- [Supabase local setup and database conventions](supabase/README.md)
- [Historical camera-list freshness notes](docs/camera-link-freshness.md)

## Stack

- Vue 2, Quasar 1 and Vue Router in history mode
- Static PWA using Workbox `GenerateSW`
- Video.js for HLS cameras and `vue-lazytube` for YouTube cameras
- Supabase Auth, PostgREST, Postgres row-level security and one server function for email
- Node.js test runner for component and utility regression tests
- GitHub `deploy_dev` branch plus a manual cPanel pull for publication

The toolchain is intentionally legacy (Quasar 1 / webpack 4). The build scripts add `--openssl-legacy-provider` when needed on newer Node.js versions.

## Local development

Prerequisites:

- Node.js 18+ is recommended for the current test suite.
- Docker is required for the local Supabase stack.
- Yarn 1. Install from `yarn.lock`; `npm ci` fails because `package-lock.json` is out of sync.

Start the app with local sign-in:

```sh
yarn --frozen-lockfile
npm run dev
```

This starts local Supabase with the migrations and code-only email template, then starts the Quasar SPA dev server on port 8080. Auth, REST and server-function requests are proxied through that same origin. All local emails arrive in Mailpit at `http://127.0.0.1:54324`; the local dashboard is at `http://127.0.0.1:54323`.

Use `PORT=8090 npm run dev` for another port. If the script started Supabase, stopping the dev server stops Supabase while retaining its data. `npx supabase stop` also stops it manually.

The first local account can be made admin using the SQL in [camera sign-in](docs/camera-sign-in.md#local-development). Google sign-in is not configured locally; use email codes.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start local Supabase and the SPA development server. |
| `npm test` | Run all Node-based component and utility tests. |
| `npm run lint` | Run ESLint over JavaScript and Vue files. |
| `npm run build:local` | Build the PWA into `dist/pwa` without publishing. |
| `npm run build` | Build the PWA **and push it to `deploy_dev`**. |
| `npm run test:browser` | Run optional desktop/mobile camera browser checks. |
| `npm run test:browser:iphone` | Run optional iPhone-layout browser checks. |
| `npm run test:browser:cache` | Run optional camera-cache/update browser checks. |
| `npm run generate:journey` | Regenerate the development/release SVG locally. |

**Do not use `npm run build` for local validation.** Use `npm run build:local`; the deployment command has an external side effect even though cPanel still requires a separate pull.

## Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Huna landing page and contact form. |
| `/portfolio` | Public | Portfolio. |
| `/politica-de-privacidade` | Public | Privacy policy. |
| `/termos-de-utilizacao` | Public | Terms of use. |
| `/caparica` | Active members | Camera playback, forecasts, capture and sharing. Visits, section time and stream failures are [recorded](supabase/README.md#usage-metrics). |
| `/membros` | Active members | Invitations; member administration and usage statistics for admins. |
| `/cam`, `/login` | Public redirect | Legacy links redirect to `/caparica`. |

The camera page accepts `#camera-anchor` deep links and invitation links such as `/caparica?convite=…`. The access gate preserves the intended camera across sign-in and removes auth/invitation parameters from the visible URL after processing them.

## Source map

```text
src/
  components/       Camera players, access gate, sharing and public-site sections
  config/           Public Supabase configuration and feature switches
  layouts/          Public, legal and access-gated page shells
  pages/            Route-level pages
  router/           Routes and scroll/deep-link behavior
  utils/            Auth, camera loading/navigation, clipboard and layout helpers
src-pwa/            Service-worker registration behavior
public/             Static images, icons and other public assets
scripts/            Local development, build/deploy and asset-generation scripts
supabase/           Local config, email template, database migrations and server functions
tests/              Node regression tests and optional browser checks
docs/               Architecture, decisions and operational guides
```

See the [architecture overview](docs/README.md) for runtime data flow and component responsibilities.

## Configuration and security

`src/config/auth.mjs` contains the Supabase project URL and publishable key. These values are public by design. **Never place a `service_role` key, access token, password or other secret in this file or elsewhere in the repository.** Database row-level security and RPC functions enforce access.

`src/config/features.mjs` holds explicit boolean feature switches. The real-estate popup is `realEstateAdPopup` and ships as `false`; changing a switch requires a normal PWA release.

Camera rows are edited in Supabase, not in `urllinks.json`. The camera page loads enabled rows on mount/reload with a 15-second deadline and structure validation. It does not poll or silently use stale camera data. See [camera sign-in](docs/camera-sign-in.md#editing-cameras).

The public contact form posts to `https://api.huna.pt/api/text-mail`; that API is outside this repository.

## Testing

Run the standard suite before releasing:

```sh
npm test
npm run lint
npm run build:local
```

The Node tests execute actual Vue component scripts with controlled browser/player doubles. They cover auth, invitations, member details, camera loading and deep links, playback/fullscreen identity, capture, sharing, PWA registration, feature switches and layout behavior.

Optional browser tests require Playwright/Chromium and a running preview. `PLAYWRIGHT_MODULE` can point to an existing Playwright installation. `BASE_URL` defaults to `http://localhost:8093`; some camera checks also require `ffmpeg` and network access to the weather provider. Physical-device behavior still needs a real-device check.

## Build and publish

1. Run the tests and a local build.
2. Update `package.json` `version` for a release. The footer reads this value directly.
3. Commit the source changes and tag the release when using the project's tagged-release workflow.
4. If the release adds a file to `supabase/migrations/`, apply it to the hosted project first: see [deploying](docs/camera-sign-in.md#deploying).
5. Run `npm run build`. This builds `dist/pwa`, replaces the generated files on a clone of `deploy_dev`, commits them as `Deploy PWA build`, and pushes the branch.
6. In cPanel **Git Version Control**, pull `deploy_dev` into the repository serving the desired document root. Verify `2021.huna.pt` first when using the preview workflow, then publish/pull the root path.
7. Verify the live HTML references the new hashed assets. Fetch them from the public hostname without a cache-busting query and check their content types and contents, then test the affected routes in a fresh browser. See [the release cache checks](docs/adr/0001-deploy-a-static-pwa-through-cpanel.md#release-cache-checks) if the main site and preview behave differently.

A merge or a push to `deploy_dev` alone does not update the live document root. Do not clear users' storage as an update procedure.

## Development/release journey asset

`public/images/huna-development-to-release.svg` is an illustrative, animated development/release diagram—not a live deployment-status display. Regenerate it with:

```sh
npm run generate:journey
```

The generator is `scripts/generate_journey.py` and requires Python 3.6+. Generation is local only: it does not build, commit, push or deploy the site.
