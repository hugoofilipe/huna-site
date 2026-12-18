# Site Huna
This is the source code of HUNA website using docker, vuejs, quasar, yarn, node, PWA, workblox, sitemap
**We still serve this version with pwa mode using service worker, but we are working on a new version using only SPA mode, and another with SSR mode**
ping 2 

## From idea to release

![HUNA development and release journey: idea, development, validation, merge, version and tag, build and publish, and release](public/images/huna-development-to-release.svg)

The diagram shows an illustrative path for taking a change from an idea to the live site. The animation is not a live deployment-status display.

1. **Idea:** Define the change and the result you expect.
2. **Develop:** Work locally with Vue and Quasar, using SPA or PWA mode. Preserve the project's existing integrations.
3. **Validate:** Run `npm test` for component regressions. Browser checks are optional and cover the camera UI.
4. **Merged:** Integrate the validated source change. A merge by itself does not make the change live.
5. **Version & tag:** Update the footer version, then commit and push the release tag.
6. **Build & publish:** Run `npm run build` to build the PWA and publish its files to `deploy_dev`.
7. **Released:** Pull `deploy_dev` in cPanel to make the release live at [2021.huna.pt](https://2021.huna.pt).

This is a guide to the documented workflow, not a mandatory review or merge gate. See [Generate the animated development / release journey](#generate-the-animated-development--release-journey) for how to regenerate the image.

# repo github
- https://github.com/hugoofilipe/huna-site

# App Run:
- Locally -> http://localhost:8000/
- In prod -> 2021.huna.pt

# Run Developing mode
- yarn 
- PWA mode: `yarn quasar dev -m pwa`
- SPA mode: `yarn quasar dev -m spa`
- With newer Node.js versions, webpack may fail with `ERR_OSSL_EVP_UNSUPPORTED`. Use the OpenSSL legacy provider for the dev server:
  - PWA mode: `NODE_OPTIONS=--openssl-legacy-provider yarn quasar dev -m pwa`
  - SPA mode: `NODE_OPTIONS=--openssl-legacy-provider yarn quasar dev -m spa`

## Caparica camera interface
- The newer camera UI comes from `release1`; the weather widget was originally added on the older `master` UI. Keep both integrations when merging or deploying.
- `Cam4.vue` combines `WebcamItem.vue`, `WebcamSidebar.vue`, and the BestWeather widget. Fullscreen navigation, capture, and compact playback controls live in `VideoPlayer.vue`.
- Only `/caparica` wrapper fullscreen hides the stream toolbar after inactivity and supports tap-to-toggle/mouse/keyboard recovery. `FULLSCREEN_CONTROLS_HIDE_DELAY_MS` near the imports in `src/components/VideoPlayer.vue` sets the 2000 ms delay; focused controls, held interactions, and copy/share dialogs suspend hiding. Inline, `/cam`, and YouTube controls are unchanged. iPhone native-video fullscreen keeps OS-managed controls and timing (no custom timeout); physical-device verification is still required.
- Run regression tests with Node.js 18+: `npm test`. They execute the actual Vue component scripts with a controlled player/DOM, covering explicit camera selection, fullscreen playback/identity, cancellation, errors/timeouts, shared capture capability, clipboard, widget loading, and dynamic header clearance.
- This remains a selective camera-UI port, not a full `release1` merge/rebase. Unrelated release1 features and deployment changes are not included.
- The one extra `release1` feature ported is the real-estate ad popup: `AdDialog.vue` shows the "Vendo a tua CASA" poster (`public/images/poster_bg.png`, `poster_bg_mobile.png`) 10 seconds after `Cam4.vue` opens (`/caparica` and `/cam`), or right after fullscreen ends if a camera is fullscreen then. **To turn it on or off, set `realEstateAdPopup` to `true` or `false` in `src/config/features.mjs`**, then release as usual (`npm run build`). It ships as `false`.
- To preview from another device: `NODE_OPTIONS=--openssl-legacy-provider yarn quasar dev -m spa --hostname 0.0.0.0 --port 8093`.
- Optional browser regression checks: start that preview, then run `npm run test:browser` with Playwright available and `ffmpeg` on PATH. Alternatively set `PLAYWRIGHT_MODULE` to an existing Playwright installation. `BASE_URL` defaults to `http://localhost:8093`; `CAMERA_FIXTURE_DIR` can point to existing generated HLS fixtures. The checks use local test streams, not production camera data, and exercise the real weather-script integration. They require network access to the widget provider. Native fullscreen-exit events are covered; headless OS/browser Escape shortcuts and physical-device access require manual verification.
- For isolated fullscreen toolbar checks without the external weather widget, use `CAMERA_REVIEW_ONLY=toolbar npm run test:browser`. This covers desktop and touch emulation with a deterministic widget stub, not physical iPhone/Android behavior.

## Generate the animated development / release journey

Requires **Python 3.6+**, available as `python3` (Linux/macOS). No extra Python
packages, browser, or running dev server are needed to generate the SVG.

From the repository root, run:

```sh
npm run generate:journey
# Or, without npm:
python3 scripts/generate_journey.py
```

This creates or regenerates `public/images/huna-development-to-release.svg`.
The output location is relative to the script, not your current directory.
Open that file in a browser to see its 21-second looping animation. It supports
light/dark themes and shows a static final state when reduced motion is enabled.
It is an illustrative workflow, not a live deployment-status display.

The content is maintained in `scripts/generate_journey.py`; edit the `stages`
list to update stage labels, captions, and status messages, then rerun the command.
The generator does not automatically extract workflow changes from the README.
Keep the seven-stage layout in mind when editing the text.

Quasar serves the generated asset at `/images/huna-development-to-release.svg`
and includes it in the next normal build. To embed it in a Vue template:

```html
<img
  src="/images/huna-development-to-release.svg"
  alt="HUNA journey from idea through development, validation, merge, and release"
  style="display: block; width: 100%; height: auto;"
/>
```

Generation is local only: it does not build, merge, tag, push, or deploy anything.
**Do not use `npm run build` just to generate the image**: that command also
publishes the PWA build to `deploy_dev`.

## Build without deploying

Run `npm run build:local` to build the PWA into `dist/pwa` without committing,
pushing, or deploying. This also works in a Git worktree with dependencies installed.
`npm run build` still builds and publishes to `deploy_dev`.

# Versions
- yarn: 1.22.19
- node: v12.22.9
- quasar: 2.4.3
- npm: 8.5.11
- huna-site: 1.3.6

# Deploy in prod
- versionar (alterar em footer.vue)
- save in github with tag (ex: - git add * && git commit -m "v0.0.1" && git tag v0.0.1 && git push origin v0.0.1)
- npm run build)
- Fazer pull da branch em CPANEL (using deploy-dev)
- Não esqueçer que vai para ao 2021.huna.pt

# Update url webcam links list
- The runtime source for `/cam` and `/caparica` is **https://api.huna.pt/urllinks.json**, loaded by `src/pages/Cam4.vue`. `links3.json` is not this page's source.
- The root `urllinks.json` in this repository is a **backup only**. Editing it or deploying frontend assets does not publish API-data updates. The API operator must update the file actually served by the API host and verify a known changed field there.
- A camera-page mount/reload requests the current list with `fetch(..., { cache: 'no-store' })`, with a 15-second deadline and structure validation. A failed request shows an error and **Tentar novamente**; no offline/stale-list fallback is supplied.
- An already-open camera page retains its loaded list until remount/reload. There is deliberately no polling, tab-resume refresh, or automatic replacement during playback/fullscreen. Hash navigation does not reload the list.
- Frontend fixes still need an approved PWA release through the workflow above. Do not clear users' storage as the update procedure. See [camera-list freshness operations and validation](docs/camera-link-freshness.md) for external HTTP policies, safe local tests, and the release checklist.

# Task's to do..
- Create docker contanier with node, vue and quasar
- Start a simple first page node aplication with vue/quasar
- Build dockerfile
- Build docker compose
- Build page for prodution enviroment
- Create different stages
- Starting development landing page

# Other resources:
- https://medium.com/@jwdobken/develop-quasar-applications-with-docker-a19c38d4a6ac
- https://quasar.dev/quasar-cli/developing-spa/deploying
- https://github.com/quasarframework/quasar-awesome#official-community
- https://dev.to/mayank091193/personal-website-made-using-vue-js-and-quasar-framework-40bf
- https://github.com/smolinari/quasar-docker#initializing-a-new-project
- https://www.linkedin.com/pulse/site-da-comunidade-vuejs-de-bh-quasar-docker-figueiredo-gon%C3%A7alves/

# The main goal of this application is to:
- [done] Share landing page of Huna;
- [done] Share Caparica page to show webcams;
- [not done yet] Consume API HUna backend to get links;

# components (incomplete list)
- favicon generated by https://realfavicongenerator.net/
- Node -> stable version 14

# Install (por fazer)
1ºpasso criar uma aplicação (quando não se tem uma) ->levantar um docker com o que é necessário, iniciar a criação (o quasar questiona que tipo de aplicação queremos criar) e voltar a apagar o docker, ficando apenas com a aplicação. - $ mkdir app && cd "$\_" - $ docker run --rm -v ${PWD}:/app -it node:13.14-alpine sh -c "yarn global add @vue/cli-init && vue init 'quasarframework/quasar-starter-kit' app"
2ºpasso criar uma dockerfile: - (ver o dockerfile)
3ºpasso Fazer build do container - $ docker build -t dockerize-quasar .
4ºpasso executar o container via docker run - $ docker run -it -p 8000:80 --rm dockerize-quasar
5ºpasso executar o container via docker compose - $ docker-compose up --build
