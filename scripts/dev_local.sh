#!/usr/bin/env bash
# Local development with sign-in: starts the local Supabase (Docker) if needed,
# then the Quasar dev server. The dev server forwards /auth/v1, /rest/v1 and
# /functions/v1 to Supabase, so a single port is enough (tunnels, OpenChamber
# preview, phones).
# When the dev server stops (Ctrl+C, OpenChamber's stop button, closed
# terminal), Supabase is stopped too if this script started it. Data is kept.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop and run this again." >&2
  exit 1
fi

# Supabase reads this when it starts: function emails then go to Mailpit.
if [[ ! -f supabase/functions/.env ]]; then
  cp supabase/functions/.env.example supabase/functions/.env
fi

STARTED_SUPABASE=0
if ! npx --yes supabase status >/dev/null 2>&1; then
  npx --yes supabase start
  STARTED_SUPABASE=1
fi

DEV_PID=""
cleanup () {
  # npm and terminals often send the stop signal more than once: ignore the
  # repeats (stop inherits this) so they cannot cut the cleanup short.
  trap - EXIT
  trap '' INT TERM HUP
  set +e
  if [[ -n "$DEV_PID" ]] && kill -0 "$DEV_PID" 2>/dev/null; then
    kill "$DEV_PID" 2>/dev/null || true
    wait "$DEV_PID" 2>/dev/null || true
  fi
  if [[ "$STARTED_SUPABASE" == 1 ]]; then
    echo "Stopping local Supabase (data is kept)..."
    npx --yes supabase stop >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

eval "$(npx --yes supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|MAILPIT_URL)=')"
export HUNA_LOCAL_SUPABASE_URL="$API_URL"
export HUNA_LOCAL_SUPABASE_KEY="$PUBLISHABLE_KEY"

if [[ "${NODE_OPTIONS:-}" != *"--openssl-legacy-provider"* ]]; then
  export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--openssl-legacy-provider"
fi

echo "Local Supabase: $API_URL (emails arrive in Mailpit: $MAILPIT_URL)"
# Run in the background and wait, so a stop signal reaches the cleanup above.
"$ROOT_DIR/node_modules/.bin/quasar" dev -m spa --port "${PORT:-8080}" &
DEV_PID=$!
wait "$DEV_PID"
