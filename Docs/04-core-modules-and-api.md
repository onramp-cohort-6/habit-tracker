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
- `POST /profile/onboarding` — Saves a complete coaching profile, sets `User.onboardingCompleted = true`, saves the IANA timezone, and requests an initial recommendation refresh
- `PUT /profile/sharing-consent` — Member opt-in/revoke sharing with organization coaches

Y4 implements these profile endpoints for the authenticated caller only. Tenant and user IDs come from the session, never the body. Platform accounts without an organization receive 403. Coaches/admins can edit their own profile; there is no member-profile lookup endpoint. Existing sharing-consent routes remain independent.

`GET /profile` returns the profile fields directly, including `timezone` and `onboardingCompleted`. An account without a `UserProfile` receives nullable fields and `goals: []`; reading does not create a row. Date of birth is a `YYYY-MM-DD` string and sleep hours are a JSON number, not Prisma's decimal serialization. Internal IDs, address fields, and `triggerHash` are not exposed.

`PUT /profile` accepts a non-empty partial update. `POST /profile/onboarding` requires all six coaching/timezone fields below. Both return `{ profile, refreshQueued }` with status 200. Optional `bio` and `phoneNumber` accept `null` to clear them. Unknown fields (including `userId`, `organizationId`, and `onboardingCompleted`) are rejected. Goals contain 1–10 non-empty strings, stress is an integer 1–10, sleep is 0–24 with up to two decimals (matching the database), and timezone must be an IANA identifier, not a fixed numeric offset. Birthdays must be valid dates no later than today (UTC).

```json
{
  "dateOfBirth": "1998-01-10",
  "jobTitle": "Designer",
  "goals": ["Read more", "Stay active"],
  "stressLevel": 4,
  "sleepHours": 7.25,
  "timezone": "Asia/Beirut",
  "bio": "Building a balanced routine"
}
```

The trigger hash normalizes Unicode, case, and whitespace in job title and each goal, sorts the normalized goals, then SHA256-hashes an unambiguous JSON tuple with stress level. Goal order and formatting changes do not enqueue work. Birthday, bio, phone, sleep, and timezone do not participate. Existing profiles without a hash initialize it without refreshing for unrelated edits.

Profile fields, user timezone/onboarding state, and any requested `AiJob` reservation commit in one tenant-context transaction. A user-row lock serializes concurrent saves. Redis publication runs **after** commit using `AiJobsService.enqueue`, with key `${userId}-${triggerHash}` and payload `{ triggerHash }`; no profile text or birthday enters the queue payload. A publication failure returns 503 while leaving a recoverable reserved job. Retrying the same update/onboarding request publishes that job without creating a second one. This is request-driven recovery, not an automatic outbox dispatcher.

`refreshQueued` is true when this request publishes or reuses a `QUEUED`/`PROCESSING` refresh. It is false for unchanged triggers and unrelated edits unless an unpublished refresh is being repaired. The same key never reruns a terminal job: returning to an already processed hash can therefore return false. Completing onboarding explicitly requests a refresh even when the trigger fields are unchanged; the same-key deduplication still applies.

`GET /auth/me` already exposes `onboardingCompleted` and `timezone`; Y4 preserves those fields and verifies they reflect onboarding saves. Web onboarding/profile forms and redirect behavior belong to Y5. Y6 registers the `RECOMMENDATIONS` handler, parses `recommendationJobPayloadSchema`, and compares the requested hash with the current tenant-scoped profile before generation and persistence. It preserves the team's program-insight/habit-adjustment handlers. See the recommendation lifecycle below.

Focused verification: `npm test --workspace=api -- --runInBand profiles ai-jobs.service` and `npm run test:e2e --workspace=api -- --runInBand profiles.e2e-spec`. Integration tests use an isolated, paused AI queue to verify persistence/publication without requiring Y6 or a model.

### Life Areas, Habits & Check-ins

- `GET /life-areas?archived=false` — The organization's shared areas plus the caller's own; `archived=true` lists the caller's archived ones
- `POST /life-areas` (`@Roles('MEMBER')`) — Add a private life area (name and colour) for the caller; 409 if the name matches one they can already see or have archived, ignoring case
- `PATCH /life-areas/:id/archive` (`@Roles('MEMBER')`) — Archive or restore one of the caller's own areas; 403 for a shared area, 404 for someone else's. Its habits stay active and editable, but it takes no new ones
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

- `GET /ai/recommendations?lifeAreaId=<uuid>` — Pending suggestions grouped by visible life area, plus latest job status and manual-refresh cooldown
- `POST /ai/recommendations/refresh` — 202; one generation per user per fixed ten-minute bucket, 429 after publication
- `POST /ai/recommendations/:id/accept` — One-tap accept (creates `Habit` transactionally)
- `POST /ai/recommendations/:id/dismiss`
- `GET /ai/weekly-insight` — MEMBER only; current UTC ISO week's insight, otherwise latest earlier insight, plus this week's job
- `POST /ai/weekly-insight/refresh` — MEMBER only; 202 `{ job }`, deduplicated by organization, user, and UTC ISO week
- `GET /ai/adjustments`
- `POST /ai/adjustments/:id/accept` — Forks/updates habit with `parentHabitId` lineage
- `POST /ai/adjustments/:id/dismiss` — Dismisses and sets 14-day cooldown
- `GET /ai/program-insights` (`@Roles('ORG_ADMIN', 'COACH')`)
- `POST /ai/program-insights/generate` (`@Roles('ORG_ADMIN', 'COACH')`) — Rate-limited on-demand organization summary. A schedule also queues one per week, see [below](#weekly-program-insight-schedule-f12)
- `GET /ai/jobs/status` — Lightweight status polling for in-flight AI background jobs

### Recommendation lifecycle (Y6)

`RecommendationsModule` registers its handler through `AiHandlerRegistry` and reuses
`AiCoachProvider` and `HabitsService.createHabit`. All recommendation reads and writes
filter both organization and owner. Endpoints are restricted to MEMBER; coaches and
admins do not own habits.

The handler derives age in UTC from the birth date and sends only the coaching
fields, up to 100 active habit titles, and up to 100 titles dismissed in the last
30 days. It validates 3–5 suggestions for each default area using the shared Zod
output and J1 frequency schemas. Contact details, notes, and raw birth dates never
enter the prompt. Exact normalized duplicates, active titles, and recently
dismissed titles are rejected and retried.

The provider runs outside a database transaction. Before replacing pending rows,
the handler locks the same user row as profile saves, rechecks the profile hash
and exclusions, and checks for an already committed job batch or a newer batch.
Superseding PENDING rows and inserting the new batch commit together. The nullable,
indexed `AiRecommendation.aiJobId` link preserves batch identity across retries,
including after every suggestion has been accepted or dismissed. Legacy rows
remain valid. ACCEPTED/DISMISSED rows and existing habits remain untouched.

Accept claims PENDING status, calls `HabitsService.createHabit` with that transaction,
and saves `acceptedHabitId`. A creation failure rolls back the claim. Repeated or
concurrent acceptance produces one habit; subsequent acceptance returns 409.
Dismiss changes only PENDING status and its timestamp. Both actions return 404
for another user's IDs and 409 for a processed suggestion.

Manual refresh reserves a job inside a user-scoped transaction and publishes after
commit. The idempotency key contains organization, user, and the ten-minute clock
bucket. A concurrent caller may return 202 for the same unpublished reservation;
it never creates a second job. Later requests in that bucket return 429. This is a
fixed-window limit, not a rolling ten-minute interval. Publication failures return
503; retrying repairs the existing reservation. List responses expose `latestJob`
(including SUCCEEDED/FAILED) and `nextRefreshAt`, so clients do not infer success
from a job merely disappearing from `/ai/jobs/status`.

See [Y6 QA and frontend handoff](testing/Y6-manual-check.md) for response examples,
migration instructions, and browser-console checks. The [Y7 browser guide](testing/Y7-manual-check.md) covers the suggestion cards.

### Weekly coaching insight (Y8)

`WeeklyInsightsModule` registers `WEEKLY_INSIGHT` through the existing handler
registry. The handler reuses `DashboardService.getMemberAnalytics`,
`weeklyAreaCompletion`, and `calculateStreak` from J2. The metrics window is the
seven local calendar days ending on the job's creation date in the member's
timezone. Only completion percentages, the computed weakest default area, and
the longest current streak per area/unit reach the provider. Titles, notes,
names, emails, profile fields, and identifiers are excluded.

The logical key includes organization, user, and the UTC ISO Monday date, which
also handles weeks spanning a calendar-year boundary. The existing database
unique constraint `(userId, weekStartDate)` protects one persisted snapshot per
week; every read/write additionally filters by organization and owner. The model
runs outside the transaction, and a repeated delivery skips an already stored
week. Validated output must contain 2–4 sentences and retain the computed weakest
area. `metricsSnapshot` preserves the exact aggregate context used for generation.

GET returns `{ weekStartDate, insight, latestJob }`. `insight` is the current
week if available, otherwise the latest earlier week, otherwise null. `latestJob`
belongs only to the current week's key and includes terminal status. POST returns
202 `{ job }`; refreshing a completed week returns the same job and snapshot.
Incomplete onboarding returns 422. A failed job may be explicitly reset and
republished under a user-row lock, retaining its ID and weekly key; an actively
finishing worker returns 409, and publication failure returns 503. Retries keep
one result row. Other AI features retain their existing terminal-job policy.

The `weekly-insight-schedule` queue upserts one BullMQ scheduler for Monday
06:00 UTC. A sweep pages through active organizations and their onboarded MEMBERs,
including personal workspaces. It uses the same per-week keys as manual requests,
continues after individual publication failures, then throws to retry the sweep
when necessary. The API/Redis must be running; delayed execution serves the current
week without historical backfill. Production sweep registration/execution is
suppressed during tests; scheduler tests use isolated Redis prefixes.

The dashboard's shared `AiCard` shows the snapshot's weakest-area pill, paragraph,
metrics dates, and Refresh insight action. SWR polls only its in-flight job,
revalidates on completion, and handles failure/connection recovery. Later check-ins
may change the live dashboard bars while this week's snapshot stays unchanged.
See the [Y8 browser and API checks](testing/Y8-manual-check.md).

### Weekly program insight schedule (F12)

The `program-insight-schedule` queue upserts one BullMQ scheduler for Monday
06:00 UTC. The sweep pages through active organizations of type `ORGANIZATION`
and queues one `PROGRAM_INSIGHT` job each, keyed by organization and UTC ISO week,
so running it twice adds nothing. Organizations with fewer than 5 active members
are skipped. If one organization fails, the rest continue and the sweep is then
retried. The weekly key is separate from the button's hourly key, so a scheduled
insight never uses up a coach's manual request.
