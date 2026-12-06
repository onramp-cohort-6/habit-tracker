# Habit Tracker — Architecture & Design Documentation

System architecture and technical design for the multi-tenant, AI-coached Habit Tracker organised by life areas (**Career**, **Health**, **Social**, **Learning**), built around **PostgreSQL (Docker Compose)**, an **Ollama-ready AI gateway**, and a modular **Angular (Signals, Standalone) + .NET Minimal APIs** stack.

## Architecture Documents

| # | Document | Scope |
| :--- | :--- | :--- |
| 1 | [01-system-architecture.md](./01-system-architecture.md) | High-level system architecture, key architectural decisions, and Docker Compose infrastructure |
| 2 | [02-multi-tenancy-and-privacy.md](./02-multi-tenancy-and-privacy.md) | Tenant & role model, 3-layer defense-in-depth enforcement (JWT, PostgreSQL RLS, k-anonymity), and sharing consents |
| 3 | [03-data-model.md](./03-data-model.md) | PostgreSQL ER diagram, tables, indexing, timezone-safe check-in dates, `trigger_hash`, and default life areas |
| 4 | [04-core-modules-and-api.md](./04-core-modules-and-api.md) | Auth & onboarding, habit frequency semantics, dashboard analytics formulas, and REST API surface |
| 5 | [05-ai-ollama-architecture.md](./05-ai-ollama-architecture.md) | Ollama-ready `IAiCoachProvider` abstraction, async outbox flow, and trigger/lifecycle rules for all 5 AI features |
| 6 | [06-repo-structure-and-risks.md](./06-repo-structure-and-risks.md) | Feature-first repository layout, testing strategy, and key risks & mitigations |
| 7 | [07-ui-stitch-prompts.md](./07-ui-stitch-prompts.md) | Google Stitch UI design prompts (Master Prompt + 6 follow-up screens) |

---

## Open Design Decisions to Finalize Before Implementation

- [ ] **Tech Stack Confirmation**: Confirm **Angular (Signals, Standalone) + .NET 9 Minimal APIs + PostgreSQL** (or choose an alternative stack).
- [ ] **Habit Adjustment Rule**: Confirm whether the "repeatedly missed" trigger should be **3 missed scheduled check-ins in 7 days**, **< 40% completion over 14 days**, or configurable per tenant.
- [ ] **Sharing with Coach**: Decide whether member sharing is **all-or-nothing (opt-in summary vs. private)** or **per-habit sharing**.
- [ ] **Docker Compose Ollama Profile**: Confirm including Ollama under an optional Docker profile (`docker compose --profile ai up`) so PostgreSQL can run standalone now and Ollama can be enabled later with a single flag.
