# 6. Repository Structure, Testing & Risk Mitigation

## Turborepo Monorepo Layout (`bootcamp-starter` Skeleton)

```text
cadence/
├── Docs/                                   # Architecture & design docs
├── AGENTS.md                               # AI assistant & contributor rules (adapted from bootcamp-starter)
├── docker-compose.yml                      # postgres:18, redis:8, mailpit:v1, optional ollama (profile: ai)
├── package.json                            # Root npm workspaces & turbo scripts (setup, dev, lint, test, db:*)
├── turbo.json                              # Turborepo task pipeline & env vars
├── scripts/setup.mjs                       # Idempotent first-run setup (.env, install, docker, migrate, seed)
├── .github/workflows/ci.yml                # CI quality gates
├── apps/
│   ├── api/                                # NestJS 11 on Node.js 24 (@nestjs/platform-express, port 3001)
│   │   ├── .env.example
│   │   ├── env.d.ts
│   │   ├── src/
│   │   │   ├── main.ts                     # Nest bootstrap (:3001)
│   │   │   ├── app.setup.ts                # cookie-parser, CORS (credentials: true), shutdown hooks
│   │   │   ├── app.module.ts               # ConfigModule, BullModule, DatabaseModule, feature modules
│   │   │   ├── config/env.ts               # Zod fail-fast env validation
│   │   │   ├── common/pipes/               # ZodValidationPipe
│   │   │   ├── database/                   # PrismaService (+ withTenantContext RLS helper)
│   │   │   ├── auth/                       # Magic-link, SessionService, AuthGuard, RolesGuard, decorators
│   │   │   ├── mail/                       # BullMQ mail queue (constants, module, service, processor)
│   │   │   ├── organizations/              # Pre-built SUPER_ADMIN org approval + Cadence org invites
│   │   │   ├── profiles/                   # Onboarding, UserProfile, TriggerHashCalculator, SharingConsent
│   │   │   ├── habits/                     # LifeAreas, Habit CRUD, Check-ins, History
│   │   │   ├── dashboard/                  # StreakCalculator, ScoreCalculator, OrganizationAggregator (k>=5)
│   │   │   └── ai-coaching/                # AiCoachProvider, Stub/Ollama providers, BullMQ processor, prompts
│   │   └── test/                           # Jest + Supertest API e2e tests (*.e2e-spec.ts)
│   └── web/                                # Next.js 16 (App Router) + React 19 + Tailwind v4 + shadcn/ui (port 3000)
│       ├── proxy.ts                        # Cookie-based route protection middleware
│       ├── app/
│       │   ├── login/                      # Passwordless Magic-Link sign-in & Personal/Org signup
│       │   ├── auth/verify/                # Magic-link token verification page
│       │   └── (authenticated)/            # Protected AppShell (AppSidebar + TopNavbar)
│       │       ├── onboarding/             # Multi-step profile capture wizard
│       │       ├── today/                  # Area-grouped daily check-in, history picker, adjustment banner
│       │       ├── dashboard/              # Member streaks, weekly area bars, 30-day heatmap, weekly insight
│       │       ├── habits/                 # Habit CRUD modal, archive view
│       │       ├── suggestions/            # AI habit recommendations (area tabs, 1-tap accept/dismiss)
│       │       ├── profile/                # Profile editor + Coach Visibility & Privacy sharing consent
│       │       ├── coach/                  # Anonymised Coach/Admin Console + AI Program Insights + Invites
│       │       ├── organizations/          # Pre-built SUPER_ADMIN org approval console
│       │       └── settings/               # Workspace & account settings
│       ├── components/                     # AppSidebar, TopNavbar, feature components, ui/ (shadcn)
│       ├── hooks/                          # SWR hooks typed with @repo/contracts
│       ├── lib/                            # api.ts (ApiError + credentials: 'include'), swr-provider.tsx, utils.ts
│       └── e2e/                            # Playwright E2E specs
└── packages/
    ├── contracts/                          # @repo/contracts — Zod v4 wire schemas & inferred types
    ├── database/                           # @repo/db — Prisma 7 schema, migrations, seeders
    ├── eslint-config/                      # Shared ESLint configs (base, nest, next)
    └── typescript-config/                  # Shared tsconfig presets
```

---

## Starter Conventions & Quality Gates

Inherited from `bootcamp-starter/AGENTS.md`:

- **Shared Wire Contracts**: Every request/response shape lives in `packages/contracts/src/<resource>/` as a Zod schema + inferred type. Never define inline DTOs in `apps/api` or request/response interfaces in `apps/web`. After updating contracts, run `npx tsc -p packages/contracts`.
- **Database & Migrations**: Access PostgreSQL only via `PrismaService` (`apps/api/src/database/`). Every organization-scoped Prisma query must filter by `organizationId` from `@CurrentUser()`. Never hand-edit generated Prisma migration SQL; use `npm run db:migrate -- --name <change>`.
- **UI Components & Logging**: Never hand-edit `apps/web/components/ui/` (use `npx shadcn@latest add` or shadcn MCP). Use NestJS `Logger` in `apps/api/src/` (no `console.log`), and surface UI errors via `sonner` toasts in `apps/web`.
- **CI Quality Gates** (`.github/workflows/ci.yml`, no local git hooks):
  ```bash
  npm run lint
  npm run check-types
  npm test
  npm run format:check
  npm run build
  npm run test:e2e    # requires npm run services:init
  ```

---

## Testing Strategy (TDD / 80%+ Coverage Target)

- **Unit Tests (`apps/api/src/**/*.spec.ts`, Jest)**:
  - Streak calculations across `DAILY`, `WEEKDAYS`, `CUSTOM_DAYS`, and `X_PER_WEEK` schedules (including rest days, timezone boundaries, and archived habits).
  - Overall score, weekly area %, and 30-day heatmap bucketing.
  - `triggerHash` stability and change detection.
  - Habit adjustment miss-threshold evaluator and 14-day cooldown logic.
  - k-anonymity suppression (`k < 5` vs. `k >= 5`).
  - Service unit tests mocking `PrismaService` and `AiCoachProvider`.
- **API Integration & E2E Tests (`apps/api/test/*.e2e-spec.ts`, Jest + Supertest against Docker Compose services)**:
  - Passwordless Magic-Link request & verification via `mailpit-api` + `cadence_session` cookie lifecycle.
  - Cross-organization isolation under PostgreSQL RLS (Organization A cannot read/update Organization B rows).
  - Role isolation (`COACH`, `ORG_ADMIN`, `SUPER_ADMIN` cannot query member raw habits/check-ins without active `SharingConsent`).
  - Idempotent check-in toggles and transactional 1-tap recommendation acceptance.
  - BullMQ `ai-coaching` job execution, `idempotencyKey` deduplication, and `AiJob` status transitions.
- **Web E2E Tests (`apps/web/e2e/`, Playwright)**:
  - Personal signup → Mailpit magic-link verification → onboarding → recommendations accept → daily check-in → dashboard reflection.
  - Profile change (`stressLevel` / `goals` / `jobTitle`) triggering recommendation auto-refresh.
  - Organization coach login → verifying anonymised aggregate view with zero private member leakage.

---

## Key Risks & Mitigations

| Risk                                                           | Mitigation                                                                                                                                                                                                                                        |
| :------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Cross-organization leakage or coach seeing private entries** | Mandatory `organizationId` filtering in every Prisma query + PostgreSQL RLS via `withTenantContext` + dedicated aggregation queries + `k >= 5` suppression + Supertest integration tests asserting cross-org and coach-to-member raw access fail. |
| **API / Web contract drift**                                   | `@repo/contracts` Zod v4 schemas as single source of truth shared between NestJS `ZodValidationPipe` and Next.js `react-hook-form` / SWR hooks, enforced by CI `check-types`.                                                                     |
| **Ollama latency or malformed JSON responses**                 | Redis + BullMQ `ai-coaching` queue + `AiJob` tracking, `z.toJSONSchema()` structured output format, strict Zod `.parse()` validation + exponential backoff retries (max 3 attempts), and deterministic `StubAiCoachProvider` fallback.            |
| **Timezone & midnight streak edge cases**                      | Store each user's IANA timezone; resolve and persist `checkInDate` as a local `@db.Date`; treat unscheduled days neutrally in streak calculations.                                                                                                |
| **Prompt injection via `jobTitle` or habit notes**             | Wrap user-supplied fields in delimited data blocks in prompts, exclude raw member notes from coach prompts, and validate/sanitize all LLM output lengths and enum values via Zod before persistence.                                              |
