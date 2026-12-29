# Architecture decision records

Architecture decision records (ADRs) capture significant choices, their context and their consequences. They describe decisions already implemented unless their status says otherwise.

## Index

| Record | Status | Decision |
| --- | --- | --- |
| [ADR-0001](0001-deploy-a-static-pwa-through-cpanel.md) | Accepted | Deploy a static PWA through `deploy_dev` and cPanel. |
| [ADR-0002](0002-use-supabase-for-camera-access-and-data.md) | Accepted | Use Supabase for camera authentication, authorization and catalog data. |
| [ADR-0003](0003-use-huna-pt-as-the-canonical-address.md) | Accepted | Use `huna.pt` as the only canonical address. |
| [ADR-0004](0004-use-a-small-custom-supabase-client.md) | Accepted | Use a small custom Supabase client for the legacy bundler. |
| [ADR-0005](0005-send-member-emails-from-a-supabase-function.md) | Accepted | Send member emails from a Supabase function, authorized by the database. |
| [ADR-0006](0006-keep-member-metrics-in-supabase.md) | Accepted | Keep member usage metrics in Supabase, readable only by admins, for 12 months. |

## When to write an ADR

Add a record when changing a cross-cutting runtime, security, data ownership, deployment or public-address decision. Do not add one for routine bug fixes or implementation details that leave an existing decision intact.

Use the next available number, copy [the template](template.md), and link relevant [ASRs](../asr/README.md). Update the affected ASR and operational guide in the same change.

Statuses normally used here:

- **Accepted:** the decision is in effect.
- **Superseded:** another ADR replaces it; link the replacement.
- **Deprecated:** no longer preferred, with migration context where relevant.

Avoid recording secrets, full production data dumps or personal account information in ADRs.
