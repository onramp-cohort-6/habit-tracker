# 6. Repository Structure, Testing & Risk Mitigation

## Feature-First Repository Layout

```text
habit-tracker/
├── Docs/                           # Architecture & design docs
├── docker-compose.yml              # postgres:16 + optional ollama profile
├── .env.example                    # DB credentials, JWT secrets, AI__PROVIDER, OLLAMA__*
├── backend/
│   └── src/
│       ├── HabitTracker.Api/
│       │   ├── Program.cs
│       │   ├── Common/             # TenantContext, RlsInterceptor, Result/Error handling
│       │   ├── Features/
│       │   │   ├── Auth/           # Endpoints, JwtService, PasswordHasher, Validators
│       │   │   ├── Tenants/        # Org creation, invites, sharing consent
│       │   │   ├── Profiles/       # Onboarding, TriggerHashCalculator
│       │   │   ├── Habits/         # LifeAreas, Habit CRUD, Check-ins, History
│       │   │   ├── Dashboard/      # StreakCalculator, ScoreCalculator, TenantAggregator
│       │   │   └── AiCoaching/     # IAiCoachProvider, StubProvider, OllamaProvider, JobWorker, PromptTemplates
│       │   └── Persistence/        # AppDbContext, EF Configurations, Migrations, RLS SQL
│       └── HabitTracker.Tests/
│           ├── Unit/               # Streaks, scoring, trigger hash, k-anonymity, adjustment rules
│           └── Integration/        # Testcontainers PostgreSQL + RLS isolation + API contract tests
└── frontend/
    ├── src/app/
    │   ├── core/                   # AuthStore (signals), TenantGuard, RoleGuard, HttpInterceptor
    │   └── features/
    │       ├── auth/               # Login, Register, Org Invite
    │       ├── onboarding/         # Multi-step profile capture
    │       ├── today/              # Area-grouped daily check-in + date picker history
    │       ├── habits/             # Habit CRUD modal, archive view, adjustment banners
    │       ├── dashboard/          # Member streaks, weekly rings, 30-day heatmap, weekly insight card
    │       ├── recommendations/    # Area tabs, 1-tap accept / dismiss, refresh indicator
    │       └── coach-console/      # Anonymised org dashboard + AI Program Insights
    └── e2e/                        # Playwright E2E (onboarding, check-in, coach isolation)
```

---

## Testing Strategy (TDD / 80%+ Coverage Target)

- **Unit Tests**:
  - Streak calculations across `daily`, `weekdays`, `custom_days`, and `x_per_week` schedules (including rest days, timezone boundaries, and archived habits).
  - Overall score, weekly area %, and 30-day heatmap bucketing.
  - `trigger_hash` stability and change detection.
  - Habit adjustment miss-threshold evaluator and cooldown logic.
  - k-anonymity suppression (`k < 5` vs. `k >= 5`).
- **Integration Tests (PostgreSQL via Testcontainers)**:
  - Cross-tenant isolation under PostgreSQL RLS (Tenant A cannot read/update Tenant B rows).
  - Coach/admin privacy isolation (cannot query member raw habits/check-ins without active `sharing_consents`).
  - Idempotent check-in toggles and transactional 1-tap recommendation acceptance.
  - `ai_jobs` outbox claiming with `SKIP LOCKED` and retry handling.
- **E2E Tests (Playwright)**:
  - Personal signup -> onboarding -> recommendations accept -> daily check-in -> dashboard reflection.
  - Profile change (`stress_level` / `goals` / `job_title`) triggering recommendation auto-refresh.
  - Organisation coach login -> verifying anonymised aggregate view with zero private member leakage.

---

## Key Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Tenant data leakage or coach seeing private entries** | PostgreSQL RLS + dedicated aggregation queries + `k >= 5` suppression + automated integration tests asserting cross-tenant and coach-to-member raw access fail. |
| **Ollama latency or malformed JSON responses** | Async `ai_jobs` outbox worker, Ollama JSON schema `format` enforcement, strict DTO deserialization + retry with backoff (max 3 attempts), and graceful UI status indicators. |
| **Timezone & midnight streak edge cases** | Store each user's IANA timezone; resolve and persist `check_in_date` as a local `DATE`; treat unscheduled days neutrally in streak calculations. |
| **Prompt injection via user job title or notes** | Wrap user-supplied fields in delimited data blocks in prompts, exclude raw member notes from coach prompts, and validate/sanitize all LLM output lengths and enum values before persistence. |
