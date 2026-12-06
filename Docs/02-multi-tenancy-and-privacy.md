# 2. Multi-Tenancy & Privacy Architecture

Multi-organization isolation and member privacy form the primary security boundary of **Cadence**. Coaches and organization admins must see anonymised, aggregated organization trends—never individual habit entries or notes unless a member explicitly opts in. `SUPER_ADMIN` accounts manage platform-level organization approvals (`bootcamp-starter` baseline) and never inspect member habit data.

---

## Organization & Role Model

| Scope / `Organization.type`          | Allowed Roles (`UserRole`) | Visibility Rules                                                                                                                                                                                                                                                   |
| :----------------------------------- | :------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform` (`organizationId = null`) | `SUPER_ADMIN`              | Pre-built `bootcamp-starter` role: approves or rejects `PENDING` `ORGANIZATION` registrations via `/organizations`. Blocked from all member habits, check-ins, and personal coaching data.                                                                         |
| `PERSONAL` (`status = ACTIVE`)       | `MEMBER` (self-owner)      | Full access to own profile, habits, check-ins, dashboard, and AI insights inside their 1-member personal organization.                                                                                                                                             |
| `ORGANIZATION` (`status = ACTIVE`)   | `MEMBER`                   | Full access to own data only. Can optionally toggle sharing consent with their organization's coaches/admins.                                                                                                                                                      |
| `ORGANIZATION` (`status = ACTIVE`)   | `COACH`, `ORG_ADMIN`       | Access **only** to anonymised, organization-wide aggregated metrics and AI Program Insights (plus invite/org management for `ORG_ADMIN` and member invites for `COACH`). Never sees individual check-ins or notes unless an active `SharingConsent` opt-in exists. |

---

## Defense-in-Depth Enforcement (3 Layers)

### Layer 1: HttpOnly Session Cookies, Global Guards & Mandatory `organizationId` Scoping

- Passwordless Magic-Link authentication creates a `private.Session` record and sets a `cadence_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production, 7-day TTL).
- Global NestJS `AuthGuard` validates the `cadence_session` cookie on every endpoint not decorated with `@Public()`, attaches the authenticated `User` (`id`, `organizationId`, `role`) and `sessionId` to the request, and clears stale cookies to prevent browser redirect loops with Next.js `proxy.ts`.
- Global/endpoint `RolesGuard` enforces `@Roles(...)` metadata (`SUPER_ADMIN`, `ORG_ADMIN`, `COACH`, `MEMBER`).
- **Application-Layer Scoping Rule (from `bootcamp-starter`)**: Every Prisma query on an organization-scoped model **must** filter by `organizationId` resolved from `@CurrentUser()`. Even primary-key lookups must use `findFirst({ where: { id, organizationId } })`. `organizationId` is **never** accepted from request bodies, route parameters, or query strings for scoping data access.

### Layer 2: PostgreSQL Row-Level Security (RLS) via Prisma Transactions

- Every organization-scoped domain table contains `organization_id UUID NOT NULL` (mapped to `organizationId` in Prisma and indexed with `@@index([organizationId])`).
- A helper on `PrismaService` (`withTenantContext(user, fn)`) wraps tenant-scoped operations in a Prisma interactive transaction and sets transaction-local session configuration:
  - `SELECT set_config('app.current_organization_id', $1, true);`
  - `SELECT set_config('app.current_user_id', $2, true);`
  - `SELECT set_config('app.current_role', $3, true);`
- PostgreSQL RLS policies enforce two guarantees at the database level:
  1. **Organization Isolation**: Cross-organization reads and writes are impossible even if an application query omits an `organizationId` filter.
  2. **Role Isolation**: `ORG_ADMIN`, `COACH`, and `SUPER_ADMIN` roles are blocked by RLS from `SELECT`ing raw rows in `habits` or `habit_check_ins` unless a matching active `sharing_consents` record permits it.

### Layer 3: Aggregation & k-Anonymity Guardrails (`k >= 5`)

- Coach/admin dashboard queries execute through dedicated aggregation queries or `SECURITY DEFINER` SQL views/functions that return only counts, averages, and bucketed distributions.
- **k-Anonymity Threshold (`k >= 5`)**: If an organization has fewer than 5 active participants in a reporting window, granular score distributions and area breakdowns are suppressed with an `"Insufficient participants for anonymised breakdown"` response so coaches cannot infer an individual member's behaviour.
- **Zero-PII Coach AI Prompts**: Program Insights sends _only_ aggregate percentages, participation rates, and period-over-period deltas to `AiCoachProvider`—never member names, emails, job titles, notes, or individual habit rows.

---

## Member Sharing Consent

- Managed via the `sharing_consents` (`SharingConsent`) table (`scope`: `NONE | SUMMARY_ONLY | FULL_HABITS`, plus `grantedAt` and `revokedAt`).
- Default state for all members is `NONE` (private).
- Revoking consent sets `revokedAt` immediately, and subsequent coach requests/RLS checks stop surfacing shared details at once.
