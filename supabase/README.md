# Supabase local development — Archery Manager V2

This directory contains versioned PostgreSQL migrations and database contract tests.

## Safety boundary

- Use a local Supabase stack and fictitious data during development.
- Do not connect this repository to a production project.
- Do not commit project URLs, API keys, service-role keys, passwords or personal data.
- The service-role/secret key must never be exposed to browser code.
- Every new exposed table must have explicit grants and row-level security (RLS).
- A table is not considered complete until its positive and negative access cases are tested.

## Local prerequisites

Install Docker Desktop and the Supabase CLI using their official installation instructions. Both can be used without a paid Supabase subscription.

From the repository root:

```bash
supabase start
supabase db reset
supabase test db
```

The local stack is isolated from any hosted Supabase project. Do not run `supabase link` or `supabase db push` for this development setup.

## Migration 0001

The first migration creates only the technical personal-account lifecycle record:

- one row per Supabase Auth user;
- UUID identity tied to `auth.users.id`;
- account status fields;
- automatic creation after Auth user creation;
- RLS enabled and forced;
- authenticated users can read only their own row;
- clients cannot directly insert, update or delete account lifecycle records.

It deliberately does not yet create person/Archer profiles, organizations, federations, memberships, role assignments or governance workflows. Those are separate domain migrations and must preserve the approved model's distinctions and constraints.
