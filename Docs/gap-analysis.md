# Cadence — Documentation vs. Implementation Gap Analysis

Most of what is documented in `Docs/` is implemented: passwordless Magic-Link auth, organization approval and invites, onboarding and profiles, habits and check-ins, member and coach dashboards with k-anonymity, all five AI coaching features, PostgreSQL RLS migration, API e2e test suites, and CI quality gates.

This document tracks the remaining gaps and docs-vs-code discrepancies as of commit `3069d45` (`jeffry` / `main`).

---

## 1. Missing Features, Endpoints & UI

- **Private Life Areas (`POST /life-areas` & `PATCH /life-areas/:id/archive`)**
  - Documented in [04-core-modules-and-api.md](./04-core-modules-and-api.md#life-areas-habits--check-ins) and [03-data-model.md](./03-data-model.md#critical-indexing-integrity--prisma-7-conventions). The Prisma schema already supports `LifeArea.userId` and `isArchived`.
  - [life-areas.controller.ts](../apps/api/src/habits/life-areas.controller.ts) currently exposes only `GET /life-areas`.
  - `packages/contracts/src/life-areas/` has no create or archive schemas.
  - There is no web UI to add or archive private life areas.
- **Settings Page (`/settings`) — Closed (`OHT-39`)**
  - Implemented in [settings/page.tsx](<../apps/web/app/(authenticated)/settings/page.tsx>) with read-only account details (name, email, role, organization), IANA timezone editor (`PATCH /auth/me`), Today page timezone sync, and sign out, covered by [settings.spec.ts](../apps/web/e2e/settings.spec.ts).
- **Weekly Scheduled AI Program Insights**
  - [05-ai-ollama-architecture.md](./05-ai-ollama-architecture.md#trigger--lifecycle-rules-for-all-5-ai-features) specifies _"Weekly org schedule or Coach 'Generate Summary' (rate-limited)"_.
  - [program-insights.service.ts](../apps/api/src/program-insights/program-insights.service.ts) implements the rate-limited on-demand `POST /ai/program-insights/generate` endpoint, but unlike `weekly-insights` and `habit-adjustments`, there is no BullMQ weekly scheduler for organization program insights.
- **`FULL_HABITS` Sharing Scope**
  - Documented in [02-multi-tenancy-and-privacy.md](./02-multi-tenancy-and-privacy.md#member-sharing-consent) and defined in [schema.prisma](../packages/database/prisma/schema.prisma) plus RLS policies.
  - Explicitly not offered yet in [sharing-scope.schema.ts](../packages/contracts/src/sharing-consent/sharing-scope.schema.ts). Only `NONE` and `SUMMARY_ONLY` are surfaced in the UI and [organization-dashboard.service.ts](../apps/api/src/dashboard/organization-dashboard.service.ts).
- **Split Habits & Goals from Profile Tabs — Closed (`OHT-40`)**
  - `/profile` ([profile-editor.tsx](../apps/web/components/profile/profile-editor.tsx)) now edits personal details, wellbeing context, and coach visibility only (never sending `goals` on `PUT /profile`), while `/goals` manages goals and `/habits` stays dedicated to habits. The 3-step onboarding flow keeps goal selection.

---

## 2. Multi-Tenancy, Multi-Coach & Cross-Org Member Architecture

The current implementation supports single-organization tenancy per user and org-wide coach visibility, but does not yet support multi-organization members, per-coach member rosters, or habits and goals attributed across multiple coaches:

- **Members Belonging to Multiple Organizations (True Multi-Tenant Membership)**
  - In [schema.prisma](../packages/database/prisma/schema.prisma), `User` has a single scalar `organizationId` and `role`, `UserProfile` enforces a single 1-to-1 row per user (`userId @unique`), and `Session` does not track an active organization context.
  - [organization-invites.service.ts](../apps/api/src/organizations/organization-invites.service.ts) rejects inviting an email that already has an account (`ConflictException`), blocking existing users from joining additional organizations.
  - **Needed**: Introduce an `OrganizationMembership` join table (`userId`, `organizationId`, `role`, status) so one user can belong to multiple organizations (plus their `PERSONAL` workspace) with org-specific roles, allow existing users to accept new organization invites, add active-tenant context to sessions/guards, and add an organization/workspace switcher to [app-sidebar.tsx](../apps/web/components/app-sidebar.tsx).
- **Multiple Coaches per Organization with Dedicated Member Rosters**
  - Organizations can already invite multiple `COACH` users (`InviteTargetRole.COACH`), but there is no coach–member assignment model (`CoachMemberAssignment` / `coachId`) in [schema.prisma](../packages/database/prisma/schema.prisma).
  - [organization-dashboard.service.ts](../apps/api/src/dashboard/organization-dashboard.service.ts) aggregates across all `MEMBER` users in the organization (`where: { organizationId, role: 'MEMBER' }`), so every coach sees the same org-wide metrics instead of their own assigned members; `OrganizationInvite` also does not record the inviting/assigned coach.
  - **Needed**: Add a many-to-many `CoachMemberAssignment` table (`organizationId`, `coachId`, `memberId`) so each organization can have multiple coaches, each coach manages their own roster of members, and a member can be linked to multiple coaches; attribute invites to coaches; scope coach dashboards, `SharingConsent` (per org/coach), AI Program Insights, and Layer 2 RLS policies in [20261220125512_rls_policies/migration.sql](../packages/database/prisma/migrations/20261220125512_rls_policies/migration.sql) so a `COACH` only accesses their assigned members while `ORG_ADMIN` retains org-wide aggregate visibility.
- **Habits & Goals from Multiple Coaches (Across One or More Organizations)**
  - Goals are currently stored as a flat `String[]` on a single org-bound `UserProfile`, and `Habit` has no `coachId` / `assignedByCoachId` / `goalId` attribution. `AiWeeklyInsight` (`@@unique([userId, weekStartDate])`) and tenant composite FKs (`@@unique([id, organizationId])` on `User`) also assume a single organization per user.
  - **Needed**: Promote goals to a first-class `Goal` model with `userId`, optional `organizationId`, and optional `coachId`, and link habits to goals (`Habit.goalId`, plus `coachId` and `organizationId`) so a coach not only defines goals for a member but also defines the specific habits required to achieve each goal. Update composite FKs and unique constraints (e.g., `AiWeeklyInsight` scoped per `(userId, organizationId, weekStartDate)`) to support multi-org users, and let members view, filter, and track personal plus multi-coach goals and their linked habits across organizations while keeping each coach's visibility isolated to their own organization and roster.
- **Coach Goal/Habit Authoring & Tracking for Assigned Members**
  - Currently, the Coach Console (`apps/web/app/(authenticated)/coach/`) and [organization-dashboard.service.ts](../apps/api/src/dashboard/organization-dashboard.service.ts) only surface anonymised org-wide aggregates and invite links; there are no coach endpoints or UI views to create goals, attach required habits to a goal, or track individual assigned members' progress.
  - **Needed**: Add coach-scoped API endpoints and Coach Console views (member roster and per-member detail) so each coach can define goals for their assigned members, add the specific habits needed to achieve each goal, and track member check-in and goal progress—respecting per-coach `SharingConsent` for personal habits while keeping other coaches' and organizations' data strictly isolated via Layer 1 + Layer 2 RLS.

---

## 3. Incomplete Layer 2 RLS Coverage

Application-layer `organizationId` filtering (Layer 1) is in place, but PostgreSQL Row-Level Security (Layer 2) described in [02-multi-tenancy-and-privacy.md](./02-multi-tenancy-and-privacy.md#layer-2-postgresql-row-level-security-rls-via-prisma-transactions) is not applied everywhere:

- **Org-scoped tables missing RLS policies** in [20261220125512_rls_policies/migration.sql](../packages/database/prisma/migrations/20261220125512_rls_policies/migration.sql):
  - `LifeArea`
  - `OrganizationInvite`
- **Services querying `this.prisma` directly instead of `withTenantContext`** (which switches to the `cadence_app` RLS role):
  - [dashboard.service.ts](../apps/api/src/dashboard/dashboard.service.ts) (`getMemberAnalytics`)
  - [sharing-consent.service.ts](../apps/api/src/sharing-consent/sharing-consent.service.ts)
  - [organization-invites.service.ts](../apps/api/src/organizations/organization-invites.service.ts)
  - [ai-jobs.service.ts](../apps/api/src/ai-coaching/ai-jobs.service.ts) (`reserve`, `enqueue`, `inFlight`)

---

## 4. Missing Browser E2E Tests

[member-journey.spec.ts](../apps/web/e2e/member-journey.spec.ts) covers the new-member journey (personal signup → Mailpit magic link → onboarding → accept suggestion → check-in → dashboard). Two Playwright E2E specs listed in [06-repo-structure-and-risks.md](./06-repo-structure-and-risks.md#testing-strategy-tdd--80-coverage-target) are not yet present in `apps/web/e2e/`:

- [x] Profile change (`stressLevel` / `goals` / `jobTitle`) triggering recommendation auto-refresh in the UI ([suggestions-refresh.spec.ts](../apps/web/e2e/suggestions-refresh.spec.ts)).
- [x] Organization coach login verifying the anonymised aggregate view with zero private member leakage ([coach-privacy.spec.ts](../apps/web/e2e/coach-privacy.spec.ts)).

---

## 5. Minor Cleanup & Docs-vs-Code Drift (Closed — `OHT-38`)

- [x] **Duplicate frequency schemas**: Consolidated into a single [frequency.schema.ts](../packages/contracts/src/habits/frequency.schema.ts) (`frequencySchema` / `Frequency`) and removed `habit-frequency.schema.ts`. `DAILY`/`WEEKDAYS` accept `null`, omitted, or `{}`, and `habit-mapper.ts` parses legacy stored shapes (including `{ timesPerWeek }` and duplicate/unsorted `days`).
- [x] **Unchecked open items in [Docs/README.md](./README.md#design-decisions--open-items)**: Ticked both _Habit Adjustment Rule_ and _Sharing with Coach_ and recorded the implemented rules from [adjustment-evaluator.ts](../apps/api/src/habit-adjustments/adjustment-evaluator.ts) and [sharing-scope.schema.ts](../packages/contracts/src/sharing-consent/sharing-scope.schema.ts).
- [x] **Stale database name**: Updated [01-system-architecture.md](./01-system-architecture.md#docker-compose-infrastructure) from `POSTGRES_DB: cadence` to `POSTGRES_DB: bootcamp_starter` to match [docker-compose.yml](../docker-compose.yml).
- [x] **Stale provisional labels**: Removed provisional/placeholder labels for `HabitAdjustment` and `ProgramInsight` in [05-ai-ollama-architecture.md](./05-ai-ollama-architecture.md#shared-contracts-and-handoffs) and updated it to reference `frequencySchema`.

---

## 6. Product, UX & Architecture Decisions

> **Status (2026-12-27)**: The decisions below have been confirmed for Epic `OHT-33` (`J9 / OHT-44`, `J10 / OHT-48`, `J11 / OHT-51`). See [08-multi-org-decisions.md](./08-multi-org-decisions.md) for the locked answers and rollout order.

### Business Flow & Product

- [x] **Two-tier privacy model (Assigned vs. Personal)**: Treat coach-assigned goals and their required habits (`organizationId` + `coachId`) as inherently visible to the assigning coach upon enrollment, while keeping personal goals/habits private by default unless the member grants per-coach `SharingConsent` (`NONE`, `SUMMARY_ONLY`, `FULL_HABITS`). Keep `ORG_ADMIN` limited to org operations and `k >= 5` anonymised org aggregates.
- [x] **Reusable Goal Templates / Coaching Plans**: Approved for J11 (`OHT-51`) — allow coaches to author reusable goal + habit templates once and assign/clone them to individual members or cohorts, then customize per member.
- [x] **Membership & offboarding lifecycle rules**: When a member leaves an organization or changes coaches, archive coach-assigned habits immediately (with an option for the member to keep a personal copy), revoke live coach access immediately, and let the coach keep read-only historical metrics up to the departure/unassignment date.
- [x] **AI as a Coach Co-Pilot**: Approved for J11 (`OHT-51`) — allow coaches to generate draft habits for a goal via the existing BullMQ + Ollama pipeline and edit before assigning; when [adjustment-evaluator.ts](../apps/api/src/habit-adjustments/adjustment-evaluator.ts) flags a struggling coach-assigned habit, route the adjustment to the coach for approval rather than altering the coach's prescribed plan directly.

### Design & UX

- [x] **Unified cross-org `/today` checklist**: Show all of a member's daily habits across personal and multiple organizations in one `/today` view with source badges and filter pills (`All`, `Personal`, `Org · Coach`), rather than forcing workspace switching to complete morning check-ins; reserve the workspace switcher for org-scoped pages (Coach Console, Org Admin, per-org Privacy).
- [x] **3-way split for Profile, Goals, and Habits**: Separate `/profile` (identity, wellbeing context, connected orgs, and per-coach privacy controls), `/goals` (goal cards with progress rolled up from linked habits, grouped by Personal vs. Coach-Assigned), and `/habits` (active/archived habits showing Life Area, Goal, and Coach/source badges).
- [x] **Triage-first Coach Console**: Approved for J11 (`OHT-51`) — add a "Needs Attention" queue on `/coach` highlighting roster members with missed streaks or `< 40%` adherence on coach-assigned goals, linking into a Member Detail view for goal/habit authoring and tracking.

### Architecture & Delivery Workflow

- [x] **Rollout order**: Confirmed as J9 (`OHT-44`: decisions + memberships) → J10 (`OHT-48`: coach rosters, goals, per-coach sharing) → J11 (`OHT-51`: coach tools + unified `/today`), alongside Fadel's (`OHT-34`/`35`/`37`) and Yahya's (`OHT-38`/`39`/`40`) independent tracks.
- [x] **Cross-org member self-read RLS strategy**: Extend the `RESTRICTIVE` single-`organizationId` RLS policy to support verified member self-reads across their active `OrganizationMembership` rows for unified `/today`, while keeping strict single-`organizationId` + `CoachMemberAssignment` isolation on all coach/org queries.
- [x] **Contracts-first + cross-coach/cross-org RLS TDD**: Define new `@repo/contracts` schemas and write cross-coach and cross-org RLS leakage integration tests before wiring UI or services.
