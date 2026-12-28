# 1. System Architecture & Infrastructure

## High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client["Web Client (Next.js 16 App Router + React 19 + Tailwind v4 + shadcn/ui)"]
        UI_Member["Member Workspace (Today Check-in, History, Dashboard, AI Cards)"]
        UI_Coach["Coach / Admin Console (Anonymised Aggregates and Program Insights)"]
        UI_Auth["Passwordless Magic-Link Auth and Onboarding Flow"]
    end

    Contracts["Shared Wire Contracts (@repo/contracts - Zod v4 Schemas and Types)"]

    subgraph API["Backend API (NestJS 11 on Node.js 24 + Express Adapter)"]
        GW["AuthGuard + RolesGuard + ZodValidationPipe (cadence_session Cookie + organizationId + role)"]
        Mod_Auth["Auth and Mail Module (Magic-Link + BullMQ mail Producer)"]
        Mod_Org["Organizations and Profiles Module (Org Approval, Invites, Onboarding)"]
        Mod_Habit["Life Areas, Habits and Check-ins Module"]
        Mod_Analytics["Analytics and Privacy Aggregation Module"]
        Mod_AI["AI Coaching Module (AiCoachingService + AiCoachProvider)"]
        MailWorker["MailProcessor (BullMQ WorkerHost - mail Queue)"]
        AiWorker["AiCoachingProcessor (BullMQ WorkerHost - ai-coaching Queue)"]
        Provider["AiCoachProvider (StubAiCoachProvider / OllamaAiCoachProvider + Zod Schema Validator)"]
        PrismaSvc["PrismaService (@repo/db)"]
    end

    subgraph Infra["Docker Compose Infrastructure"]
        PG[("PostgreSQL 18 (Prisma 7 + RLS + public/private Schemas + JSONB)")]
        Redis[("Redis 8 (BullMQ Queues: mail and ai-coaching)")]
        Mailpit["Mailpit (Dev SMTP :1025 and Web Inbox :8025)"]
        Ollama["Ollama Runtime (Optional Profile ai - qwen2.5:7b / llama3.1:8b)"]
    end

    UI_Member --> GW
    UI_Coach --> GW
    UI_Auth --> GW

    Client -. "Typed via" .-> Contracts
    API -. "Validated via" .-> Contracts

    GW --> Mod_Auth
    GW --> Mod_Org
    GW --> Mod_Habit
    GW --> Mod_Analytics
    GW --> Mod_AI

    Mod_Auth --> PrismaSvc
    Mod_Org --> PrismaSvc
    Mod_Habit --> PrismaSvc
    Mod_Analytics --> PrismaSvc
    Mod_AI --> PrismaSvc
    PrismaSvc --> PG

    Mod_Auth -. "enqueue send-magic-link / invite" .-> Redis
    Mod_Org -. "UserProfileUpdated (triggerHash changed)" .-> Redis
    Mod_Habit -. "HabitMissedThreshold" .-> Redis
    Mod_AI -. "enqueue AI job + insert AiJob" .-> Redis

    Redis --> MailWorker
    MailWorker --> Mailpit

    Redis --> AiWorker
    AiWorker --> PrismaSvc
    AiWorker --> Provider
    Provider --> Ollama
```

---

## Key Architectural Decisions

- **Turborepo Monorepo on `bootcamp-starter` Skeleton**: Cadence builds directly on `bootcamp-starter`'s npm workspaces (`apps/api`, `apps/web`, `packages/database`, `packages/contracts`, `packages/eslint-config`, `packages/typescript-config`). Every wire request/response shape is authored once as a Zod v4 schema in `@repo/contracts` and imported by both `apps/api` (`ZodValidationPipe`) and `apps/web` (`react-hook-form` + `zodResolver` + SWR hooks), eliminating DTO drift.
- **Modular Monolith in NestJS (`apps/api`)**: Clean NestJS feature modules (`auth`, `mail`, `organizations`, `profiles`, `habits`, `dashboard`, `ai-coaching`) running on Node.js 24 with the `@nestjs/platform-express` HTTP adapter, `cookie-parser`, CORS (`credentials: true`), fail-fast Zod startup config validation (`src/config/env.ts`), and NestJS `Logger`. Avoids microservice distributed-transaction complexity while preserving clear module boundaries.
- **Uniform Multi-Tenancy via `Organization` (Personal = 1-Member `PERSONAL` Organization)**: Extends `bootcamp-starter`'s `Organization` model with `type = PERSONAL | ORGANIZATION`. Individual users who sign up independently receive an automatically created `ACTIVE` `PERSONAL` organization (`organizationId`). Every domain query, index, and Row-Level Security policy follows the exact same `organizationId` model—eliminating special-case null-tenant code paths for domain data while preserving `SUPER_ADMIN` (`organizationId = null`) solely for platform-level organization approval.
- **Async-First AI & Email via Redis + BullMQ + PostgreSQL `AiJob` Tracking**: Follows `bootcamp-starter`'s `src/mail/` BullMQ pattern (`constants` → `module` → `service` → `processor` extending `WorkerHost`). Local Ollama inference can take 3–15 seconds depending on hardware and model size, so triggers (profile `triggerHash` updates, missed-habit thresholds, weekly summaries) insert a deduplicated `AiJob` record in PostgreSQL and enqueue a job onto the BullMQ `ai-coaching` queue (using `idempotencyKey` as the BullMQ `jobId`). `AiCoachingProcessor` invokes `AiCoachProvider`, validates structured JSON output with Zod v4, and persists outcomes so user-facing requests remain fast and non-blocking.

---

## Docker Compose Infrastructure

Mirrors `bootcamp-starter/docker-compose.yml` adapted for Cadence (all host ports bound to `127.0.0.1` for safe local development):

- **Primary Database (`postgres`)**: `postgres:18` (`POSTGRES_DB: bootcamp_starter`) on `127.0.0.1:5433` with named volume mounted at `/var/lib/postgresql` (Postgres 18+ layout) and `pg_isready` healthchecks. Managed via Prisma 7 migrations supporting dual schemas (`public`, `private`), Row-Level Security (RLS), and `JSONB`.
- **Queue Backend (`redis`)**: `redis:8` on `127.0.0.1:6380` with named volume `redis_data` and `redis-cli ping` healthcheck backing BullMQ's `mail` and `ai-coaching` queues.
- **Dev Email Catcher (`mailpit`)**: `axllent/mailpit:v1` on `127.0.0.1:8025` (Web Inbox UI) and `127.0.0.1:1025` (SMTP) capturing all passwordless Magic-Link and organization invite emails locally.
- **Optional Local LLM Profile (`ollama`)**: `ollama/ollama` service defined under a Compose profile (`profiles: ["ai"]`) with a model volume mount.
  - Core development runs PostgreSQL, Redis, and Mailpit (`npm run setup` / `npm run services:init`).
  - AI inference can be turned on later via `docker compose --profile ai up -d` (or pointed at a host-installed Ollama instance via `OLLAMA_BASE_URL`).
