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
- `withTenantContext` also switches the transaction to the `cadence_app` database role. The API's own connection is a superuser, which skips RLS, so **a query outside `withTenantContext` is not protected by Layer 2**.
- **Life areas**: shared areas (no `userId`) are readable by the whole organization, and nobody can change them through the tenant role. A private area can be read and written only by its member.
- **Organization invites**: only the organization's own `COACH` and `ORG_ADMIN` can read or write them.
- **Background jobs** have no signed-in user. They use `jobTenantContext(organizationId, userId?)`, which carries no role, so a job never gains coach or admin access. There is one exception: the weekly program insight schedule reads an organization's dashboard through `aggregateTenantContext(organizationId)`, which has the `ORG_ADMIN` role and no user, because the dashboard functions return org-wide anonymous aggregates only to an `ORG_ADMIN` (coaches are restricted to their assigned roster). It is used for that read alone, and the `k >= 5` rule still applies.
- **Coach rosters & goals**: `CoachMemberAssignment` and `Goal` are protected by RLS under `cadence_app`. A coach can read and manage only goals and habits they assigned to actively assigned members (plus personal goals/habits/check-ins only when that specific member granted `FULL_HABITS` consent to that coach). `ORG_ADMIN` cannot read individual member goals, habits, or check-ins. `AiProgramInsight` isolates each coach's summaries (`coachId = caller.id`) from org-wide summaries (`coachId IS NULL`).
- **Unified member cross-org self-reads (OHT-51)**: `PrismaService.withMemberCrossOrgContext` sets `app.member_cross_org_read = 'true'` for `MEMBER` callers only. The `RESTRICTIVE` `tenant_isolation_select` policies on `Habit`, `HabitCheckIn`, `Goal`, and `LifeArea` call the `SECURITY DEFINER` function `public.member_has_active_membership(target_org_id)` so members can read their own rows (and shared life areas) across active `OrganizationMembership` rows in active organizations for unified `/today` and `/goals`. All `INSERT`/`UPDATE`/`DELETE` policies remain strictly single-`organizationId`, so check-ins always execute inside the target habit's verified `organizationId` tenant context.
- **Goal templates & coach-approved adjustments (OHT-51)**: `GoalTemplate` and `GoalTemplateHabit` have `RESTRICTIVE` `tenant_isolation` plus `coach_access` scoped to the owning coach (`coachId = current_user_id`). `AiHabitAdjustment` enforces `RESTRICTIVE` `tenant_isolation` with `owner_access`, `coach_assigned_access` (active assignment + matching `coachId`), and `job_access` (background workers).

#### What runs outside the tenant role, and why

Every other tenant query runs inside `withTenantContext`. Add to this list only with a reason.

| Code                                                    | Why it is outside                                                                                                                                                                                                                                      |
| :------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth/*` (sign-in, sessions, signup, invite acceptance) | Runs before there is a tenant. An invite is found by the unique hash of its token and claimed once. Signup also creates the organization's shared life areas.                                                                                          |
| `HabitAdjustmentsService.runDailySweep`                 | One read across all active organizations to find struggling habits. Each job it creates is saved within its own organization.                                                                                                                          |
| `WeeklyInsightsScheduler`                               | Lists active organizations and their members (`Organization` and `User` only). Each job is saved within its own organization.                                                                                                                          |
| `ProgramInsightsScheduler`                              | Lists active organizations (`Organization` only). Each one is read and saved within its own organization.                                                                                                                                              |
| Owner lookups in the AI job handlers                    | Read the job's `User` row, filtered by `organizationId`, to build the tenant context.                                                                                                                                                                  |
| `organizations.service.ts`                              | `SUPER_ADMIN` approves organizations across the platform.                                                                                                                                                                                              |
| `memberships/*` & `POST /organizations/invites/accept`  | Cross-organization operations for the signed-in caller (`list`, `switch`, `leave`, and accepting an invite by unique token hash), scoped strictly to `caller.id` before/while switching the session tenant context.                                    |
| `CoachAssignmentsService.unassign`                      | Revokes the assignment, archives the coach's assigned goals/habits, and revokes that coach's active `SharingConsent` atomically in one transaction (since `ORG_ADMIN` cannot write directly to member `Goal`/`Habit`/`SharingConsent` rows under RLS). |
| `User` and `Organization` tables                        | No RLS policy. Sign-in needs `User` before a tenant is known, and `Organization` has no `organizationId`. Services filter them by `organizationId` and never return the name or email of a member who has not shared.                                  |

### Layer 3: Aggregation & k-Anonymity Guardrails (`k >= 5`)

- Coach/admin dashboard queries execute through dedicated aggregation queries or `SECURITY DEFINER` SQL views/functions that return only counts, averages, and bucketed distributions.
- RLS hides members' habits from coaches, so the organization dashboard reads through three `SECURITY DEFINER` functions: `organization_dashboard_members()`, `organization_dashboard_habits()` and `organization_dashboard_check_ins(from, to)`. They take the organization from the transaction's tenant settings, return nothing unless the caller is a `COACH` or `ORG_ADMIN`, and never return a habit title, note, email, or the name of a member who has not shared a summary.
- They return one row per habit and check-in, not finished averages. The API computes the averages with the same scoring code as the member dashboard, so the two always agree, and applies the `k >= 5` rule before anything reaches the coach.
- **k-Anonymity Threshold (`k >= 5`)**: If an organization has fewer than 5 active participants in a reporting window, granular score distributions and area breakdowns are suppressed with an `"Insufficient participants for anonymised breakdown"` response so coaches cannot infer an individual member's behaviour.
- **Zero-PII Coach AI Prompts**: Program Insights sends _only_ aggregate percentages, participation rates, and period-over-period deltas to `AiCoachProvider`—never member names, emails, job titles, notes, or individual habit rows.

---

## Member Sharing Consent

- Managed via the `sharing_consents` (`SharingConsent`) table (`coachId`, `scope`: `NONE | SUMMARY_ONLY | FULL_HABITS`, plus `grantedAt` and `revokedAt`).
- Consent is granted **per assigned coach** (never org-wide). Goals and habits assigned by a coach are always visible to that coach; `SharingConsent` governs personal goals, habits, and check-ins only.
- Default state for all members is `NONE` (private). Legacy pre-J10 rows without a `coachId` remain scoped to `coachId = NULL` so migration never widens visibility.
- Revoking consent sets `revokedAt` immediately, and subsequent coach requests/RLS checks stop surfacing shared details at once. Unassigning a coach or leaving an organization also archives assigned goals/habits and revokes active consent immediately.
