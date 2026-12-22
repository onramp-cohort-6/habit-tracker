# @repo/db

Prisma schema, generated client, migrations, and seeders. Backed by PostgreSQL 18.

## Usage

```typescript
import { prisma } from '@repo/db';
import type { User, Organization } from '@repo/db';
```

## Commands

Run these from the repo root:

```bash
npm run db:migrate -- --name <change>  # Create + apply a new migration, regenerate the client
npm run db:deploy                      # Apply pending migrations only
npm run db:seed                        # Run seeders (safe to re-run)
npm run db:seed:demo                   # Faker demo org for local testing (safe to re-run)
npm run db:seed:demo -- --clean        # Remove the demo org
npm run db:reset                       # Drop, recreate, re-migrate, re-seed (destructive)
npm run db:generate                    # Regenerate Prisma client
```

### Demo data

`db:seed:demo` uses [Faker](https://fakerjs.dev/) to create a realistic, deterministic
organization for local testing: an org admin (`admin@demo.example.com`), a coach
(`coach@demo.example.com`) and 12 members, each with a profile, habits across the four
life areas and ~6 weeks of check-ins. Two members are inactive this week and three share
their weekly summary, so the coach console shows full (k ≥ 5) breakdowns. Every account is
on `demo.example.com`, so the dev login on `/login` lists it. Local use only: never run it
against production.

## Schema

[`prisma/schema.prisma`](./prisma/schema.prisma) defines two Postgres schemas:

- **`public`** — user-facing models (`User`, `UserProfile`, `Organization`)
- **`private`** — sensitive models (`Session`, `MagicLink`)

## Conventions

See [`../../AGENTS.md`](../../AGENTS.md) for the full set. Highlights:

- UUID primary keys, `createdAt`/`updatedAt` on every mutable model.
- `@@index` on every foreign key that isn't already `@unique`.
- Sensitive tables live in the `private` schema.
- Never hand-edit migration SQL.
