# ADR-0002: Use Supabase for camera access and data

- Status: Accepted
- Date: 2026-12-27
- Related ASRs: ASR-02, ASR-04, ASR-08

## Context

The camera page needs Google and email-code sign-in, persistent sessions, invitations, admin approval and an editable camera catalog. The former static JSON camera list could not enforce member-only reads or represent membership workflows. Authorization must remain effective even though frontend configuration is public.

## Decision

Use Supabase Auth for Google PKCE and email OTP, and Postgres/PostgREST for `members`, `member_invitations` and `cameras`. Enable row-level security and route all membership mutations through security-definer RPC functions. Only active members read enabled cameras; admins receive additional read/action capabilities.

`AccessGate.vue` coordinates sign-in and access states. `Cam4.vue` loads the camera table on mount/reload. Local development runs the same migrations in a Docker-based Supabase stack with Mailpit for email codes.

The frontend stores only the project URL and publishable key. Service-role credentials are prohibited.

Later addition (28 December 2026): `supabase/migrations/20261227000000_member_details.sql` adds the `member_details` table for pending people's answers, under the same rules. [ADR-0005](0005-send-member-emails-from-a-supabase-function.md) adds the one server function, for email.

## Consequences

### Positive

- Authentication, membership and camera data share one consistent backend.
- RLS and RPC functions provide a server-side authorization boundary.
- Camera edits no longer require a frontend release.
- Invitations and approvals have explicit, auditable database state.
- Local migrations make the database setup reproducible.

### Costs and limits

- Hosted Supabase, Google OAuth, SMTP and URL configuration require external operational setup.
- The custom frontend access gate must handle profile, pending and revoked states correctly.
- Public provider stream URLs are not made confidential by gating the catalog.
- Camera changes appear on reload, not through live polling.
- Schema changes require ordered migrations and corresponding auth/access tests.

## Verification

- `supabase/migrations/20261221000000_camera_members.sql` defines membership, invitations, RLS and RPC functions.
- `supabase/migrations/20261221000100_cameras.sql` defines the protected camera catalog.
- `tests/camera-access.test.mjs`, `tests/members-page.test.mjs`, `tests/supabase-auth.test.mjs` and `tests/camera-links.test.mjs` cover the client behavior.
- [Camera sign-in](../camera-sign-in.md) documents hosted setup and operations.
