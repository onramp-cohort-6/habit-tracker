# 1. System Architecture & Infrastructure

## High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client["Web Client (Angular Standalone + Signals)"]
        UI_Member["Member Workspace (Check-in, History, Dashboard, AI Cards)"]
        UI_Coach["Coach/Admin Console (Anonymised Aggregates and Program Insights)"]
        UI_Auth["Auth and Onboarding Flow"]
    end

    subgraph API["Backend API (.NET Minimal APIs - Modular Monolith)"]
        GW["Auth and Tenant Context Middleware (JWT + TenantId + Role)"]
        Mod_Auth["Auth and Tenant Module"]
        Mod_Habit["Life Areas, Habits and Check-ins Module"]
        Mod_Analytics["Analytics and Privacy Aggregation Module"]
        Mod_AI["AI Coaching Orchestrator"]
        Outbox["Background Job Worker (Outbox / Channel Queue)"]
        Provider["IAiCoachProvider (Ollama HTTP Adapter + JSON Schema Validator)"]
    end

    subgraph Infra["Docker Compose Infrastructure"]
        PG[("PostgreSQL 16 (Row-Level Security + JSONB)")]
        Ollama["Ollama Runtime (Local LLM - e.g. qwen2.5:7b / llama3.1:8b)"]
    end

    UI_Member --> GW
    UI_Coach --> GW
    UI_Auth --> GW

    GW --> Mod_Auth
    GW --> Mod_Habit
    GW --> Mod_Analytics
    GW --> Mod_AI

    Mod_Auth --> PG
    Mod_Habit --> PG
    Mod_Analytics --> PG
    Mod_AI --> Outbox
    Mod_Auth -. "UserProfileUpdated Event" .-> Outbox
    Mod_Habit -. "HabitMissedThreshold Event" .-> Outbox

    Outbox --> Provider
    Provider --> Ollama
    Outbox --> PG
```

---

## Key Architectural Decisions

- **Modular Monolith over Microservices**: Clean vertical slices (`Auth`, `Tenants`, `Profiles`, `Habits`, `Dashboard`, `AiCoaching`) inside a single deployable API. Avoids distributed-transaction complexity while preserving clear module boundaries if any slice needs extraction later.
- **Uniform Multi-Tenancy (Personal = 1-Member Tenant)**: Individual users who sign up independently are placed into an automatically created `personal` tenant (`type = 'personal'`). Every query, index, and Row-Level Security policy follows the exact same `tenant_id` model—eliminating special-case null-tenant code paths.
- **Async-First AI via PostgreSQL Outbox**: Local Ollama inference can take 3–15 seconds depending on hardware and model size. Triggers (profile updates, missed-habit thresholds, weekly summaries) enqueue jobs into a PostgreSQL `ai_jobs` outbox table. A background worker processes jobs, validates structured JSON responses, and persists outcomes so user-facing requests remain fast and non-blocking.

---

## Docker Compose Infrastructure

- **Primary Database**: `postgres:16` with persistent named volume, healthchecks, and initialisation scripts/migrations supporting Row-Level Security (RLS) and `JSONB`.
- **Optional Local LLM Profile (`ai`)**: `ollama/ollama` service defined under a Compose profile (`profiles: ["ai"]`) with a model volume mount.
  - Core development runs PostgreSQL alone (`docker compose up -d`).
  - AI inference can be turned on later via `docker compose --profile ai up -d` (or pointed at a host-installed Ollama instance via `OLLAMA__BASE_URL`).
