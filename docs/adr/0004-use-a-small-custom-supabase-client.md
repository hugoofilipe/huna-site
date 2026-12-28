# ADR-0004: Use a small custom Supabase client

- Status: Accepted
- Date: 2026-12-27
- Related ASRs: ASR-02, ASR-06, ASR-08

## Context

The application uses Quasar 1 and webpack 4. The official Supabase JavaScript SDK targets newer bundlers than this legacy toolchain supports. The camera application needs only a bounded set of auth and PostgREST operations, but those operations include security-sensitive session refresh and Google PKCE behavior.

## Decision

Implement `src/utils/supabase-auth.mjs` as a small fetch-based client covering email OTP, Google PKCE, code exchange, session persistence/refresh, sign-out, table selects, RPC calls and calls to the project's own server functions. `auth-client.mjs` creates one client per page so concurrent requests share a refresh.

Use S256 PKCE where `crypto.subtle` is available and the plain challenge only as the compatibility fallback for plain-HTTP LAN previews. Store the session in local storage and the PKCE verifier for the return exchange. Reject unconfigured or unauthenticated protected calls locally.

## Consequences

### Positive

- The existing application keeps working without an unplanned framework/bundler migration.
- The client exposes only operations used by the app.
- Shared refresh avoids duplicate token refreshes within a page.
- Local and hosted Supabase use the same interface.

### Costs and limits

- The project owns auth-client correctness and its regression tests.
- This is not a general Supabase SDK; adding features requires deliberate implementation and tests.
- Session storage remains origin-scoped, reinforcing the canonical-address requirement.
- A future toolchain upgrade can reconsider this decision rather than assuming the custom client is permanent.

## Verification

- `tests/supabase-auth.test.mjs` covers OTP, PKCE, refresh, sign-out, RPC and error behavior.
- `tests/camera-access.test.mjs` covers sign-in return and access-state integration.
- `src/utils/auth-client.mjs` selects local versus hosted configuration and owns the singleton.
