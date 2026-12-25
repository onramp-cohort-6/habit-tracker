# 3. PostgreSQL 18 & Prisma 7 Data Model

Cadence extends the **`bootcamp-starter`** Prisma 7 schema (`packages/database/prisma/schema.prisma`, exported as `@repo/db`), preserving its dual-schema security separation:

- **`private` schema**: Sensitive authentication artifacts (`Session`, `MagicLink`).
- **`public` schema**: Organizations, users, profiles, invites, life areas, habits, check-ins, sharing consents, and AI coaching records.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS : "contains"
    ORGANIZATIONS ||--o{ ORGANIZATION_INVITES : "issues"
    ORGANIZATIONS ||--o{ LIFE_AREAS : "configures"
    ORGANIZATIONS ||--o{ AI_PROGRAM_INSIGHTS : "receives"
    ORGANIZATIONS ||--o{ AI_JOBS : "queues"
    USERS ||--o{ SESSIONS : "authenticates"
    USERS ||--o{ MAGIC_LINKS : "verifies"
    USERS ||--o| USER_PROFILES : "has"
    USERS ||--o{ HABITS : "owns"
    USERS |o--o{ LIFE_AREAS : "adds_private"
    LIFE_AREAS ||--o{ HABITS : "categorises"
    HABITS ||--o{ HABIT_CHECK_INS : "tracks"
    HABITS ||--o{ HABITS : "parent_habit_lineage"
    USERS ||--o{ AI_RECOMMENDATIONS : "receives"
    LIFE_AREAS ||--o{ AI_RECOMMENDATIONS : "targets"
    HABITS ||--o{ AI_HABIT_ADJUSTMENTS : "suggests_easier"
    USERS ||--o{ AI_WEEKLY_INSIGHTS : "receives"
    USERS ||--o{ SHARING_CONSENTS : "grants"

    ORGANIZATIONS {
        uuid id PK
        text name
        text type "PERSONAL | ORGANIZATION"
        text status "PENDING | ACTIVE | REJECTED | SUSPENDED | INACTIVE"
        text slug UK
        text description
        text website
        jsonb settings
        uuid created_by_id FK UK
        uuid approved_by_id FK
        timestamptz approved_at
        timestamptz created_at
        timestamptz updated_at
    }

    USERS {
        uuid id PK
        uuid organization_id FK "nullable only for SUPER_ADMIN"
        text email UK
        text name
        boolean is_confirmed
        text role "SUPER_ADMIN | ORG_ADMIN | COACH | MEMBER"
        text timezone
        boolean onboarding_completed
        timestamptz created_at
        timestamptz updated_at
    }

    SESSIONS {
        text id PK "private schema"
        uuid user_id FK
        timestamptz expires_at
        timestamptz created_at
    }

    MAGIC_LINKS {
        uuid id PK "private schema"
        uuid user_id FK
        text token UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }

    ORGANIZATION_INVITES {
        uuid id PK
        uuid organization_id FK
        text token_hash UK
        text target_role "MEMBER | COACH"
        text email_optional
        timestamptz expires_at
        timestamptz accepted_at
        timestamptz created_at
    }

    USER_PROFILES {
        uuid id PK
        uuid user_id FK UK
        uuid organization_id FK
        date date_of_birth "starter field; age derived for AI"
        text bio
        text phone_number
        text profile_picture_url
        text job_title
        text[] goals
        int stress_level "1..10"
        numeric sleep_hours "0..24"
        text trigger_hash "SHA256(jobTitle+goals+stressLevel)"
        timestamptz created_at
        timestamptz updated_at
    }

    LIFE_AREAS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK "null = shared by the org; set = private to that member"
        text key "career | health | social | learning; null for member-added"
        text name
        text color_hex
        int sort_order
        boolean is_default
        boolean is_archived
        timestamptz created_at
        timestamptz updated_at
    }

    HABITS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        uuid life_area_id FK
        text title
        text notes
        text frequency_type "DAILY | WEEKDAYS | X_PER_WEEK | CUSTOM_DAYS"
        jsonb frequency_config
        boolean is_archived
        uuid parent_habit_id FK "lineage if adjusted"
        timestamptz created_at
        timestamptz updated_at
    }

    HABIT_CHECK_INS {
        uuid id PK
        uuid organization_id FK
        uuid habit_id FK
        uuid user_id FK
        date check_in_date "user local date"
        text status "COMPLETED | SKIPPED"
        text note
        timestamptz recorded_at
    }

    SHARING_CONSENTS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        text scope "NONE | SUMMARY_ONLY | FULL_HABITS"
        timestamptz granted_at
        timestamptz revoked_at
        timestamptz created_at
        timestamptz updated_at
    }

    AI_RECOMMENDATIONS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        uuid life_area_id FK
        text profile_trigger_hash
        text title
        text rationale
        text suggested_frequency_type
        jsonb suggested_frequency_config
        text status "PENDING | ACCEPTED | DISMISSED | SUPERSEDED"
        uuid accepted_habit_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    AI_HABIT_ADJUSTMENTS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        uuid habit_id FK
        text suggested_title
        text suggested_frequency_type
        jsonb suggested_frequency_config
        text rationale
        int miss_count_window
        text status "PENDING | ACCEPTED | DISMISSED"
        timestamptz cooldown_until
        timestamptz created_at
        timestamptz updated_at
    }

    AI_WEEKLY_INSIGHTS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        date week_start_date
        uuid weakest_life_area_id FK
        text summary_paragraph
        jsonb metrics_snapshot
        timestamptz created_at
    }

    AI_PROGRAM_INSIGHTS {
        uuid id PK
        uuid organization_id FK
        date period_start
        date period_end
        int active_member_count
        text summary_markdown
        jsonb aggregate_snapshot
        timestamptz created_at
    }

    AI_JOBS {
        uuid id PK
        uuid organization_id FK
        uuid user_id
        text job_type "RECOMMENDATIONS | WEEKLY_INSIGHT | HABIT_ADJUSTMENT | PROGRAM_INSIGHT"
        text idempotency_key UK
        text bullmq_job_id
        jsonb payload
        text status "QUEUED | PROCESSING | SUCCEEDED | FAILED"
        int attempts
        text last_error
        timestamptz created_at
        timestamptz processed_at
    }
```

> **Note on `UserProfile` Starter Fields**: `bootcamp-starter` already defines `dateOfBirth`, `bio`, `phoneNumber`, `street1`, `street2`, `city`, `state`, `postalCode`, `country`, and `profilePictureUrl` on `UserProfile`. Those optional starter fields are retained so existing seeders and profile endpoints stay compatible, while Cadence adds `organizationId`, `jobTitle`, `goals`, `stressLevel`, `sleepHours`, and `triggerHash` (and derives `age` from `dateOfBirth` when building AI prompt contexts).

---

## Critical Indexing, Integrity & Prisma 7 Conventions

- **Starter Prisma Rules**:
  - Every model declares `@@schema("public")` or `@@schema("private")`.
  - UUID primary keys (`@id @default(uuid())`) and `createdAt`/`updatedAt` timestamps on every mutable model.
  - Every non-unique foreign key is explicitly indexed with `@@index([fkField])`, and every domain model carries `@@index([organizationId])`.
  - `onDelete: Cascade` only where the parent truly owns the child (a user's sessions, magic links, habits, check-ins, profile and AI records; an organization's invites and data). See **Delete Rules** below for the exceptions.
  - `onDelete: SetNull` for soft references (approver, `parentHabitId`, `acceptedHabitId`, `weakestLifeAreaId`).
  - Never hand-edit generated Prisma migration SQL; edit `packages/database/prisma/schema.prisma` and run `npm run db:migrate -- --name <change>` (with `--create-only` for custom PostgreSQL RLS policy migrations).
- **Tenant-Safe Foreign Keys**: a row that names both an organization and a user, life area or habit references the composite key `(id, organizationId)` instead of `id` alone, so PostgreSQL itself rejects a row that points into another tenant:
  - `Habit (userId, organizationId)` → `User (id, organizationId)` and `Habit (lifeAreaId, organizationId)` → `LifeArea (id, organizationId)`.
  - `HabitCheckIn` and `AiHabitAdjustment` `(habitId, organizationId, userId)` → `Habit (id, organizationId, userId)`: the check-in's organization **and** owner must match the habit's.
  - `UserProfile`, `SharingConsent`, `AiRecommendation`, `AiWeeklyInsight`, `AiJob` and member-added `LifeArea` rows reference `User (id, organizationId)`; `AiRecommendation` also references `LifeArea (id, organizationId)`.
  - The three optional `SetNull` references (`Habit.parentHabitId`, `AiRecommendation.acceptedHabitId`, `AiWeeklyInsight.weakestLifeAreaId`) stay single-column, because `SetNull` on a composite key would also null the required `organizationId`. Their services must check the tenant before writing.
- **Delete Rules**:
  - `Habit → LifeArea` is `Restrict`: deleting a life area never deletes habits. Areas in use are archived (`isArchived`) instead.
  - `User → Organization` is `NoAction`: an organization cannot be deleted while it still has members (use `status` `SUSPENDED` / `INACTIVE` to switch it off).
  - `Organization → createdBy` is `Cascade`: deleting the account that created an organization deletes the organization too, which only succeeds once no other member is left. A personal account therefore takes its personal space with it.
- **Shared and Private Life Areas**: the four defaults have `userId = null` and are shared by the whole organization. A member can add their own areas (`userId` = that member, `key` = null), visible only to them: list queries filter `organizationId = :org AND (userId IS NULL OR userId = :me)`. `@@unique([userId, name])` stops duplicates per member. The habit service must also check that a habit only uses a shared area or one of its own user's areas, which a foreign key cannot express.
- **Idempotent Check-ins**: `@@unique([habitId, checkInDate])` on `HabitCheckIn` supports clean `INSERT ... ON CONFLICT DO UPDATE` / Prisma `upsert` toggles for daily check-ins.
- **Timezone-Safe Local Dates**: `checkInDate` is stored as `@db.Date` resolved in the user's IANA timezone (`users.timezone`, e.g., `Africa/Johannesburg`, `America/New_York`), preventing streaks from breaking around midnight UTC.
- **Deterministic Auto-Refresh Detection**: `triggerHash = SHA256(normalized(jobTitle) + sorted(goals) + stressLevel)` on `UserProfile` detects when `goals`, `stressLevel`, or `jobTitle` change—avoiding unnecessary BullMQ/AI jobs when unrelated fields like `sleepHours` or `bio` are updated.
- **Job Deduplication**: `idempotencyKey` (`@unique`) on `AiJob` (and passed as `jobId` when enqueuing to BullMQ) prevents duplicate queued jobs for the same profile hash, ISO week, or adjustment window.
- **Recommendation Batch Identity**: nullable, indexed `AiRecommendation.aiJobId` links each generated batch to its job. The handler checks this link under the owner's row lock before inserting, so retries do not duplicate a committed batch. Existing rows can keep a null link; accepted and dismissed rows retain their batch identity.
- **Active Query Indexes**:
  - `@@index([organizationId, userId, isArchived])` on `Habit`
  - `@@index([organizationId, userId, checkInDate(sort: Desc)])` on `HabitCheckIn`
  - `@@index([status, createdAt])` on `AiJob`

---

## Seeded Default Life Areas & Starter Data

`packages/database/prisma/seeders/` seeds starter users (`SUPER_ADMIN`, `ORG_ADMIN`, `MEMBER`), sample organizations, and default life areas idempotently (`npm run db:seed`). Every newly created organization (`PERSONAL` or `ORGANIZATION`) is seeded with four colour-coded default life areas, shared by every member of that organization (members can add private ones of their own, see above):

| Key        | Display Name | Default Colour      | Sort Order |
| :--------- | :----------- | :------------------ | :--------: |
| `career`   | Career       | `#3B82F6` (Blue)    |     1      |
| `health`   | Health       | `#10B981` (Emerald) |     2      |
| `social`   | Social       | `#F59E0B` (Amber)   |     3      |
| `learning` | Learning     | `#8B5CF6` (Violet)  |     4      |
