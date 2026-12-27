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

## Migration 0001 — personal account lifecycle

The first migration creates only the technical personal-account lifecycle record:

- one row per Supabase Auth user;
- UUID identity tied to `auth.users.id`;
- account status fields;
- automatic creation after Auth user creation;
- RLS enabled and forced;
- authenticated users can read only their own row;
- clients cannot directly insert, update or delete account lifecycle records.

It deliberately does not yet create person/Archer profiles, organizations, federations, memberships, role assignments or governance workflows.

## Migration 0002 — audit event store

The second migration creates a private append-only audit event store:

- no direct table access for ordinary application roles;
- no client-facing RLS policies;
- row update/delete and table truncate are rejected by triggers;
- a narrowly scoped writer function is executable only by the trusted server role;
- metadata is constrained to a small JSON object and documented to exclude secrets and sensitive records.

The audit trail is not a substitute for backups or tamper-resistant external log retention. Database superusers and infrastructure administrators remain within the technical trust boundary.

## Migration 0003 — organization and federation registries

The third migration creates the initial private registries for organizations and federations:

- UUID primary keys and separate display/legal names;
- originating personal account recorded at creation;
- direct table privileges withheld from browser roles;
- creation exposed through authenticated, security-definer RPC functions;
- only active personal accounts may create an entity;
- successful creation is written to the audit event store.

The originating account field is provenance only; it does not itself confer a President or other governance role. Memberships, role assignments, initial governance activation, federation affiliations and public visibility are deliberately not implemented by this migration. Those require their own domain model and RLS contract before being exposed in the application.

## Migrations 0004–0005 — secure RPC boundary

The entity-creation implementation remains in the non-exposed `app_private` schema. Two narrow wrappers, `public.create_organization` and `public.create_federation`, are the PostgREST entry points for authenticated users. They derive identity from the authenticated session; callers cannot supply an actor ID.

The private implementation functions are not executable by API roles, and the private schema is not granted to browser roles. The wrappers alone are granted to `authenticated`; anonymous and service roles cannot invoke these end-user operations.
