# 4. Core Modules & REST API Surface

## Core Module Design

### A. Passwordless Auth, Organizations & Onboarding

- **Magic-Link + Cookie Sessions (`bootcamp-starter` baseline)**:
  1. User enters email on `/login` (`POST /auth/magic-link`).
  2. `AuthService` creates a `private.MagicLink` token and enqueues `send-magic-link` onto the BullMQ `mail` queue; `MailProcessor` sends the email (captured by Mailpit at `:8025` in development).
  3. Clicking `/auth/verify?token=...` invokes `POST /auth/magic-link/verify`, which creates a `private.Session` row and sets the `HttpOnly`, `SameSite=Lax`, 7-day `cadence_session` cookie.
- **Personal Signup**: Creates `Organization(type = PERSONAL, status = ACTIVE)`, seeds 4 default `LifeArea`s, creates `User(role = MEMBER)`, and dispatches the initial magic-link email inside one transactional flow.
- **Organisation Setup, Approval & Invites**: Creates `Organization(type = ORGANIZATION, status = PENDING)` + `User(role = ORG_ADMIN)` + default `LifeArea`s, reusing `bootcamp-starter`'s `SUPER_ADMIN` approval endpoints (`PATCH /organizations/:id/approve` / `reject`). Once `ACTIVE`, `ORG_ADMIN` and `COACH` users generate signed invite tokens (`OrganizationInvite`) emailed via the BullMQ `mail` queue for `MEMBER` or `COACH` onboarding.
- **Onboarding Wizard**: Captures `dateOfBirth` (used to derive age), `jobTitle`, `goals[]`, `stressLevel (1–10)`, `sleepHours`, and `timezone`. On completion:
  1. Computes `triggerHash`.
  2. Sets `onboardingCompleted = true`.
  3. Inserts a `RECOMMENDATIONS` `AiJob` and enqueues it onto the BullMQ `ai-coaching` queue.

### B. Life Areas, Habits & Check-ins

- **Shared and Private Life Areas**: every organization starts with the four default areas, shared by all its members. A member can also add their own areas, which only they see; archiving an area hides it without touching its habits (areas are never deleted while habits use them). A habit may only use a shared area or one of its own user's areas.
- **Frequency Semantics**:
  - `DAILY`: scheduled every day.
  - `WEEKDAYS`: scheduled Monday–Friday.
  - `CUSTOM_DAYS`: `{"days": [1, 3, 5]}` (ISO weekdays `1..7`).
  - `X_PER_WEEK`: `{"target": 3}` (flexible weekly target).
- **Daily Check-in & Per-Day History**: Loads active (`isArchived = false`) habits grouped by `LifeArea` for a target `date` (defaults to the user's current local date; navigable to past dates for per-day history).
- **Archive vs. Delete**: Archiving (`isArchived = true`) preserves historical check-ins and past streaks while removing the habit from active daily check-ins and future streak expectations.

### C. Dashboard & Analytics Formulas

All analytics calculations live in pure, deterministic TypeScript helper functions in `apps/api/src/dashboard/` suitable for strict Jest unit testing:

- **Streak Calculation**:
  - Day-scheduled habits (`DAILY`, `WEEKDAYS`, `CUSTOM_DAYS`): count consecutive **scheduled** days completed walking backward from today (or yesterday if today is not yet completed). Unscheduled rest days neither increment nor break the streak.
  - Weekly-target habits (`X_PER_WEEK`): count consecutive ISO weeks where `completedCount >= target`.
- **Weekly Completion per Life Area**:
  - `completedScheduledOccurrences / totalScheduledOccurrences` over the trailing 7 days (clamped `0–100%`).
- **Overall Score (`0–100`)**:
  - Equal-weighted mean across active life areas (areas with >= 1 active habit) combined with a consistency factor (e.g., `85%` weekly area balance + `15%` active streak consistency) so one heavily populated area does not mask neglected areas.
- **30-Day Heatmap**:
  - Array of 30 daily cells: `{ date, completedCount, scheduledCount, intensityLevel (0..4) }`.
- **Coach/Admin Aggregate View**:
  - Active participation rate (members with >= 1 check-in in last 7 days / total members).
  - Organization-wide average weekly completion % per life area.
  - 30-day organization completion trendline.
  - Score distribution buckets (`0–25%`, `26–50%`, `51–75%`, `76–100%`) gated by the `k >= 5` anonymity threshold.

---

## REST API Surface

Served by NestJS (`apps/api`, default port `3001`). Every endpoint is protected by default via global `AuthGuard` using the `HttpOnly` `cadence_session` cookie (`credentials: 'include'` from `apps/web`), unless marked `@Public()`. All request bodies, query params, and responses are defined as Zod v4 schemas in `@repo/contracts` and validated with `ZodValidationPipe`.

### Auth (`/auth`)

- `POST /auth/magic-link` (`@Public()`) — Request a passwordless sign-in magic link
- `POST /auth/magic-link/verify` (`@Public()`) — Verify magic-link token and set `cadence_session` cookie
- `POST /auth/register` (`@Public()`) — Personal signup (auto-creates `PERSONAL` org) or invite-based org signup (`inviteToken`); dispatches magic link
- `POST /auth/register-organization` (`@Public()`) — Creates `PENDING` organisation + `ORG_ADMIN` + default life areas; dispatches magic link
- `POST /auth/logout` — Revokes `private.Session` and clears `cadence_session` cookie
- `GET /auth/me` — Returns authenticated `UserResponse`

### Organizations & Invites (`/organizations`)

- `GET /organizations` (`@Roles('SUPER_ADMIN')`, pre-built) — List organizations with status filters
- `GET /organizations/:id` (`@Roles('SUPER_ADMIN')`, pre-built) — Inspect organization details
- `PATCH /organizations/:id/approve` (`@Roles('SUPER_ADMIN')`, pre-built) — Approve `PENDING` organization
- `PATCH /organizations/:id/reject` (`@Roles('SUPER_ADMIN')`, pre-built) — Reject `PENDING` organization
- `POST /organizations/invites` (`@Roles('ORG_ADMIN', 'COACH')`) — Create signed invite link and email via BullMQ `mail` queue
- `GET /organizations/invites` (`@Roles('ORG_ADMIN', 'COACH')`) — List invites for caller's `organizationId`

### Profile & Onboarding (`/profile`)

- `GET /profile`
- `PUT /profile` — Saves profile; enqueues BullMQ `ai-coaching` recommendation refresh if `triggerHash` changed
- `PUT /profile/sharing-consent` — Member opt-in/revoke sharing with organization coaches

### Life Areas, Habits & Check-ins

- `GET /life-areas` — The organization's shared areas plus the caller's own
- `POST /life-areas` — Add a private life area for the caller
- `PATCH /life-areas/:id/archive` — Archive one of the caller's own areas
- `GET /habits?archived=false`
- `POST /habits`
- `PUT /habits/:id`
- `PATCH /habits/:id/archive`
- `GET /check-ins?date=YYYY-MM-DD` — Habits grouped by life area with check-in state
- `PUT /habits/:id/check-ins/:date` — Idempotent toggle + optional check-in note
- `GET /history?from=YYYY-MM-DD&to=YYYY-MM-DD`

### Dashboards (`/dashboard`)

- `GET /dashboard/member` — Streaks, weekly completion per area, overall score, 30-day heatmap
- `GET /dashboard/organization` (`@Roles('ORG_ADMIN', 'COACH')`) — Anonymised organization aggregates + `k >= 5` guard

### AI Coaching (`/ai`)

- `GET /ai/recommendations`
- `POST /ai/recommendations/:id/accept` — One-tap accept (creates `Habit` transactionally)
- `POST /ai/recommendations/:id/dismiss`
- `GET /ai/weekly-insight`
- `POST /ai/weekly-insight/refresh`
- `GET /ai/adjustments`
- `POST /ai/adjustments/:id/accept` — Forks/updates habit with `parentHabitId` lineage
- `POST /ai/adjustments/:id/dismiss` — Dismisses and sets 14-day cooldown
- `GET /ai/program-insights` (`@Roles('ORG_ADMIN', 'COACH')`)
- `POST /ai/program-insights/generate` (`@Roles('ORG_ADMIN', 'COACH')`) — Rate-limited on-demand organization summary
- `GET /ai/jobs/status` — Lightweight status polling for in-flight AI background jobs
