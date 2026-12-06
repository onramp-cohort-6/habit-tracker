# 3. PostgreSQL Data Model

## Entity-Relationship Diagram

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "contains"
    TENANTS ||--o{ TENANT_INVITES : "issues"
    TENANTS ||--o{ LIFE_AREAS : "configures"
    USERS ||--|| USER_PROFILES : "has"
    USERS ||--o{ HABITS : "owns"
    LIFE_AREAS ||--o{ HABITS : "categorises"
    HABITS ||--o{ HABIT_CHECK_INS : "tracks"
    USERS ||--o{ AI_RECOMMENDATIONS : "receives"
    LIFE_AREAS ||--o{ AI_RECOMMENDATIONS : "targets"
    HABITS ||--o{ AI_HABIT_ADJUSTMENTS : "suggests_easier"
    USERS ||--o{ AI_WEEKLY_INSIGHTS : "receives"
    TENANTS ||--o{ AI_PROGRAM_INSIGHTS : "receives"
    USERS ||--o{ SHARING_CONSENTS : "grants"
    TENANTS ||--o{ AI_JOBS : "queues"

    TENANTS {
        uuid id PK
        text name
        text type "personal | organisation"
        text slug UK
        jsonb settings
        timestamptz created_at
    }

    USERS {
        uuid id PK
        uuid tenant_id FK
        text email UK
        text password_hash
        text role "member | coach | admin"
        text timezone
        boolean onboarding_completed
        timestamptz created_at
    }

    TENANT_INVITES {
        uuid id PK
        uuid tenant_id FK
        text token_hash UK
        text target_role "member | coach"
        text email_optional
        timestamptz expires_at
        timestamptz accepted_at
    }

    USER_PROFILES {
        uuid user_id PK_FK
        uuid tenant_id FK
        int age
        text job_title
        text[] goals
        int stress_level "1..10"
        numeric sleep_hours "0..24"
        text trigger_hash "SHA256(goals+stress+job)"
        timestamptz updated_at
    }

    LIFE_AREAS {
        uuid id PK
        uuid tenant_id FK
        text key "career | health | social | learning"
        text name
        text color_hex
        int sort_order
        boolean is_default
    }

    HABITS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        uuid life_area_id FK
        text title
        text notes
        text frequency_type "daily | weekdays | x_per_week | custom_days"
        jsonb frequency_config
        boolean is_archived
        uuid parent_habit_id FK "lineage if adjusted"
        timestamptz created_at
        timestamptz updated_at
    }

    HABIT_CHECK_INS {
        uuid id PK
        uuid tenant_id FK
        uuid habit_id FK
        uuid user_id FK
        date check_in_date "user local date"
        text status "completed | skipped"
        text note
        timestamptz recorded_at
    }

    SHARING_CONSENTS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        text scope "none | summary_only | full_habits"
        timestamptz granted_at
        timestamptz revoked_at
    }

    AI_RECOMMENDATIONS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        uuid life_area_id FK
        text profile_trigger_hash
        text title
        text rationale
        text suggested_frequency_type
        jsonb suggested_frequency_config
        text status "pending | accepted | dismissed | superseded"
        uuid accepted_habit_id FK
        timestamptz created_at
    }

    AI_HABIT_ADJUSTMENTS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        uuid habit_id FK
        text suggested_title
        text suggested_frequency_type
        jsonb suggested_frequency_config
        text rationale
        int miss_count_window
        text status "pending | accepted | dismissed"
        timestamptz cooldown_until
        timestamptz created_at
    }

    AI_WEEKLY_INSIGHTS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        date week_start_date
        uuid weakest_life_area_id FK
        text summary_paragraph
        jsonb metrics_snapshot
        timestamptz created_at
    }

    AI_PROGRAM_INSIGHTS {
        uuid id PK
        uuid tenant_id FK
        date period_start
        date period_end
        int active_member_count
        text summary_markdown
        jsonb aggregate_snapshot
        timestamptz created_at
    }

    AI_JOBS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id
        text job_type "recommendations | weekly_insight | habit_adjustment | program_insight"
        text idempotency_key UK
        jsonb payload
        text status "queued | processing | succeeded | failed"
        int attempts
        text last_error
        timestamptz created_at
        timestamptz processed_at
    }
```

---

## Critical Indexing & Integrity Rules

- **Idempotent Check-ins**: `UNIQUE (habit_id, check_in_date)` on `habit_check_ins` supports clean `INSERT ... ON CONFLICT DO UPDATE` toggles for daily check-ins.
- **Timezone-Safe Local Dates**: `check_in_date` is stored as a `DATE` resolved in the user's IANA timezone (stored in `users.timezone`, e.g., `Africa/Johannesburg`, `America/New_York`), preventing streaks from breaking around midnight UTC.
- **Deterministic Auto-Refresh Detection**: `trigger_hash = SHA256(normalized(job_title) + sorted(goals) + stress_level)` on `user_profiles` detects when `goals`, `stress_level`, or `job_title` change—avoiding unnecessary AI calls when unrelated fields like `sleep_hours` are updated.
- **Job Deduplication**: `idempotency_key` (`UNIQUE`) on `ai_jobs` prevents duplicate queued jobs for the same profile hash, ISO week, or adjustment window.
- **Active Query Indexes**:
  - `(tenant_id, user_id, is_archived)` on `habits`
  - `(tenant_id, user_id, check_in_date DESC)` on `habit_check_ins`
  - `(status, created_at)` partial index on `ai_jobs` (`WHERE status = 'queued'`) for `FOR UPDATE SKIP LOCKED` polling.

---

## Seeded Default Life Areas

Every newly created tenant (personal or organisation) is seeded with four colour-coded default life areas:

| Key | Display Name | Default Colour | Sort Order |
| :--- | :--- | :--- | :---: |
| `career` | Career | `#3B82F6` (Blue) | 1 |
| `health` | Health | `#10B981` (Emerald) | 2 |
| `social` | Social | `#F59E0B` (Amber) | 3 |
| `learning` | Learning | `#8B5CF6` (Violet) | 4 |
