# Cadence — Architecture & Design Documentation

System architecture and technical design for **Cadence**, a multi-tenant, AI-coached habit tracking platform organised by life areas (**Career**, **Health**, **Social**, **Learning**), built on the **`bootcamp-starter`** Turborepo skeleton: **Next.js 16 (App Router) + React 19 + Tailwind CSS v4 + shadcn/ui**, **NestJS 11 (Node.js 24, `@nestjs/platform-express` adapter)**, **PostgreSQL 18 via Prisma 7**, **Redis 8 + BullMQ**, **Mailpit**, **Zod shared contracts (`@repo/contracts`)**, and an **Ollama-ready AI gateway**.

## Architecture Documents

| #   | Document                                                             | Scope                                                                                                                                                                                            |
| :-- | :------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | [01-system-architecture.md](./01-system-architecture.md)             | High-level system architecture, key architectural decisions on `bootcamp-starter`, and Docker Compose infrastructure                                                                             |
| 2   | [02-multi-tenancy-and-privacy.md](./02-multi-tenancy-and-privacy.md) | `Organization` & role model, 3-layer defense-in-depth enforcement (`AuthGuard`/`RolesGuard` + `organizationId` scoping, PostgreSQL RLS, k-anonymity), and sharing consents                       |
| 3   | [03-data-model.md](./03-data-model.md)                               | Dual-schema (`public` & `private`) Prisma 7 / PostgreSQL 18 ER diagram, `Organization`-based multi-tenancy, `UserProfile`, `triggerHash`, and default life areas                                 |
| 4   | [04-core-modules-and-api.md](./04-core-modules-and-api.md)           | Passwordless Magic-Link auth & onboarding, `Organization` approval & invites, habit frequency semantics, dashboard formulas, and NestJS REST API surface + `@repo/contracts`                     |
| 5   | [05-ai-ollama-architecture.md](./05-ai-ollama-architecture.md)       | Ollama-ready TypeScript `AiCoachProvider` abstraction, BullMQ (`ai-coaching` queue) + `AiJob` tracking, Zod v4 JSON Schema structured outputs, and trigger/lifecycle rules for all 5 AI features |
| 6   | [06-repo-structure-and-risks.md](./06-repo-structure-and-risks.md)   | `bootcamp-starter` Turborepo monorepo layout, conventions, CI quality gates, Jest + Supertest + Playwright testing strategy, and key risks & mitigations                                         |
| 7   | [07-ui-stitch-prompts.md](./07-ui-stitch-prompts.md)                 | Google Stitch UI design prompts branded for **Cadence** with passwordless Magic-Link auth                                                                                                        |
| 8   | [08-multi-org-decisions.md](./08-multi-org-decisions.md)             | Confirmed OHT-44 (J9) product, privacy, offboarding, RLS, and rollout decisions for multi-org membership, coach rosters, goals, and J11 Coach Co-Pilot features                                  |

To present the app, follow the [5-minute demo script](./demo-script.md).

---

## Design Decisions & Open Items

- [x] **Tech Stack Confirmation**: Finalized on the **`bootcamp-starter`** skeleton — Turborepo monorepo, **Next.js 16 (App Router) + React 19 + Tailwind CSS v4 + shadcn/ui** (`apps/web`), **NestJS 11 on Node.js 24 with `@nestjs/platform-express`** (`apps/api`), **Prisma 7 + PostgreSQL 18** (`@repo/db`), **Redis 8 + BullMQ**, **Mailpit**, **Zod v4 shared contracts** (`@repo/contracts`), and passwordless **Magic-Link + `HttpOnly` session cookie** authentication.
- [x] **Habit Adjustment Rule**: Implemented in `apps/api/src/habit-adjustments/adjustment-evaluator.ts` — triggers on **3+ missed scheduled check-ins in the trailing 7 days** OR **< 40% completion over the trailing 14 days**, with a 14-day dismissal cooldown. Adjustments for coach-assigned habits are routed to the assigning coach for approval rather than altering the prescribed habit directly (see [08-multi-org-decisions.md](./08-multi-org-decisions.md)).
- [x] **Sharing with Coach**: Implemented per-coach `SharingConsent` (`NONE`, `SUMMARY_ONLY`, `FULL_HABITS` in `packages/contracts/src/sharing-consent/sharing-scope.schema.ts`) governing visibility of personal goals and habits per assigned coach, while coach-assigned goals and their required habits are inherently visible to the assigning coach (see [08-multi-org-decisions.md](./08-multi-org-decisions.md)).
- [x] **Docker Compose Ollama Profile**: The optional `ai` profile defaults to localhost port 11434, with an `OLLAMA_PORT=11435` override for coexistence with native Ollama. `npm run ai:setup -- --docker` starts Ollama, checks/pulls the configured model, and updates only AI environment settings. Default setup and CI use the stub.
