# 4. Core Modules & REST API Surface

## Core Module Design

### A. Auth & Onboarding
- **Personal Signup**: Creates `Tenant(type='personal')`, seeds default `life_areas`, and creates `User(role='member')` inside one database transaction.
- **Organisation Setup & Invites**: Creates `Tenant(type='organisation')` + `User(role='admin')`. Admins/coaches generate signed invite tokens (`tenant_invites`) scoped to `member` or `coach` roles.
- **Onboarding Wizard**: Captures `age`, `job_title`, `goals[]`, `stress_level (1–10)`, and `sleep_hours`. On completion:
  1. Computes `trigger_hash`.
  2. Sets `onboarding_completed = true`.
  3. Enqueues an initial `recommendations` AI job.

### B. Life Areas, Habits & Check-ins
- **Frequency Semantics**:
  - `daily`: scheduled every day.
  - `weekdays`: scheduled Monday–Friday.
  - `custom_days`: `{"days": [1, 3, 5]}` (ISO weekdays `1..7`).
  - `x_per_week`: `{"target": 3}` (flexible weekly target).
- **Daily Check-in & Per-Day History**: Loads active (`is_archived = false`) habits grouped by `life_area` for a target `date` (defaults to the user's current local date; navigable to past dates for per-day history).
- **Archive vs. Delete**: Archiving (`is_archived = true`) preserves historical check-ins and past streaks while removing the habit from active daily check-ins and future streak expectations.

### C. Dashboard & Analytics Formulas
All analytics calculations are pure, deterministic functions suitable for strict unit testing:
- **Streak Calculation**:
  - Day-scheduled habits (`daily`, `weekdays`, `custom_days`): count consecutive **scheduled** days completed walking backward from today (or yesterday if today is not yet completed). Unscheduled rest days neither increment nor break the streak.
  - Weekly-target habits (`x_per_week`): count consecutive ISO weeks where `completed_count >= target`.
- **Weekly Completion per Life Area**:
  - `completed_scheduled_occurrences / total_scheduled_occurrences` over the trailing 7 days (clamped `0–100%`).
- **Overall Score (`0–100`)**:
  - Equal-weighted mean across active life areas (areas with >= 1 active habit) combined with a consistency factor (e.g., `85%` weekly area balance + `15%` active streak consistency) so one heavily populated area does not mask neglected areas.
- **30-Day Heatmap**:
  - Array of 30 daily cells: `{ date, completedCount, scheduledCount, intensityLevel (0..4) }`.
- **Coach/Admin Aggregate View**:
  - Active participation rate (members with >= 1 check-in in last 7 days / total members).
  - Tenant-wide average weekly completion % per life area.
  - 30-day tenant completion trendline.
  - Score distribution buckets (`0–25%`, `26–50%`, `51–75%`, `76–100%`) gated by the `k >= 5` anonymity threshold.

---

## REST API Surface

All endpoints except `/api/auth/*` require `Authorization: Bearer <jwt>`.

### Auth & Tenants
- `POST /api/auth/register` — Personal signup or invite-based org signup
- `POST /api/auth/register-organisation` — Creates organisation tenant + initial admin
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/tenants/invites` — Create invite link (`admin` / `coach`)
- `GET /api/tenants/invites` — List tenant invites (`admin` / `coach`)

### Profile & Onboarding
- `GET /api/profile`
- `PUT /api/profile` — Saves profile; enqueues AI recommendation refresh if `trigger_hash` changed
- `PUT /api/profile/sharing-consent` — Member opt-in/revoke sharing with tenant coaches

### Life Areas, Habits & Check-ins
- `GET /api/life-areas`
- `GET /api/habits?archived=false`
- `POST /api/habits`
- `PUT /api/habits/{id}`
- `PATCH /api/habits/{id}/archive`
- `GET /api/check-ins?date=YYYY-MM-DD` — Habits grouped by life area with check-in state
- `PUT /api/habits/{id}/check-ins/{date}` — Idempotent toggle + optional check-in note
- `GET /api/history?from=YYYY-MM-DD&to=YYYY-MM-DD`

### Dashboards
- `GET /api/dashboard/member` — Streaks, weekly completion per area, overall score, 30-day heatmap
- `GET /api/dashboard/tenant` — Coach/admin only; anonymised tenant aggregates + `k >= 5` guard

### AI Coaching Features
- `GET /api/ai/recommendations`
- `POST /api/ai/recommendations/{id}/accept` — One-tap accept (creates habit transactionally)
- `POST /api/ai/recommendations/{id}/dismiss`
- `GET /api/ai/weekly-insight`
- `POST /api/ai/weekly-insight/refresh`
- `GET /api/ai/adjustments`
- `POST /api/ai/adjustments/{id}/accept` — Forks/updates habit with `parent_habit_id` lineage
- `POST /api/ai/adjustments/{id}/dismiss` — Dismisses and sets 14-day cooldown
- `GET /api/ai/program-insights` — Coach/admin only
- `POST /api/ai/program-insights/generate` — Rate-limited on-demand tenant summary
- `GET /api/ai/jobs/status` — Lightweight status polling for in-flight AI background jobs
