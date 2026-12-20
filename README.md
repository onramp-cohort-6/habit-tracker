# Cadence

Multi-tenant, AI-coached habit tracking platform organised by life areas (**Career**, **Health**, **Social**, **Learning**), built on the **`bootcamp-starter`** Turborepo full-stack skeleton.

Onramp Cohort 6 — Group 7

## Team

- Fadel Hammoud
- Jeffry El khazen
- Yahya Nashar

## Stack Overview (`bootcamp-starter` Skeleton)

| Layer                                   | Technology                                                                                                               |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| Monorepo / Build                        | Turborepo, npm workspaces, Node.js 24 LTS+, TypeScript 5.9                                                               |
| Web Client (`apps/web`)                 | Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui (Radix UI), SWR, React Hook Form                           |
| Backend API (`apps/api`)                | NestJS 11 on Node.js 24 (`@nestjs/platform-express` HTTP adapter), Zod validation (`ZodValidationPipe`), `cookie-parser` |
| Database (`packages/database`)          | PostgreSQL 18 via Prisma 7 (`@prisma/adapter-pg` + `pg`) with dual `public` / `private` schemas & Row-Level Security     |
| Shared Contracts (`packages/contracts`) | Zod v4 schemas & inferred TypeScript types (`@repo/contracts`)                                                           |
| Async Queues & Mail                     | Redis 8 + BullMQ (`mail` & `ai-coaching` queues), Mailpit (dev SMTP & inbox UI)                                          |
| Authentication                          | Passwordless Magic-Link + `HttpOnly` session cookie (`cadence_session`)                                                  |
| AI Gateway                              | Ollama-ready `AiCoachProvider` port (`StubAiCoachProvider` / `OllamaAiCoachProvider` under optional Docker profile)      |

## Quick Start

```bash
npm run setup   # first run: .env files, install, Docker services, migrate, seed
npm run dev     # starts Next.js web (:3000) + NestJS API (:3001) + Mailpit (:8025)
```

- **Web**: <http://localhost:3000>
- **API**: <http://localhost:3001>
- **Mailpit (dev emails & magic links)**: <http://localhost:8025>

AI defaults to a deterministic stub. To use an existing native Ollama installation, run `npm run ai:setup` and restart development. `npm run ai:setup -- --docker` provisions an optional separate runtime on port 11435. See [AI setup and handler integration](./Docs/05-ai-ollama-architecture.md#local-setup) for model, environment, and teammate handoff details.

## Documentation

See [Docs/README.md](./Docs/README.md) for the complete architecture, multi-tenancy & privacy model, Prisma/PostgreSQL data model, REST API surface, AI coaching architecture, repository layout, and UI design prompts.
