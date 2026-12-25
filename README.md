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

## Run the demo

`npm run setup` also seeds the demo: the **TechCorp Wellbeing Program** (8 members with six weeks of check-ins, a coach and an org admin), a personal user, a super admin, and two organizations waiting for approval. After `npm run dev`, open <http://localhost:3000/login> and pick an account under **Quick preview workspaces**:

| Account                        | Role        | What to look at                                               |
| :----------------------------- | :---------- | :------------------------------------------------------------ |
| `member@techcorp.example.com`  | Member      | Today, dashboard, AI suggestions, sharing with the coach      |
| `coach@techcorp.example.com`   | Coach       | Anonymised program charts, opt-in summaries, program insights |
| `admin@techcorp.example.com`   | Org admin   | The coach console, plus inviting coaches and members          |
| `personal@example.com`         | Personal    | A private one-person workspace                                |
| `admin@bootcamp-starter.local` | Super admin | Approving **HealthFirst Medical Group**                       |

Follow the [5-minute demo script](./Docs/demo-script.md) for the full walkthrough. `npm run db:seed` can be re-run at any time: it tops the check-ins up to today and deletes nothing.

### Browser tests

With `npm run dev` running and `AI_PROVIDER=stub`, one Playwright test covers signup, magic link, onboarding, accepting a suggestion, checking in and the dashboard:

```bash
npx playwright install chromium     # once
npm run test:browser                # add -- --headed to watch
```

Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome instead of the download, and `SLOW_MO=600` to slow it down. The test reads the sign-in email from Mailpit, so start the API with `SMTP_HOST=""` if `apps/api/.env` has real SMTP credentials.

## Local AI (Optional)

`npm run setup` starts only the core services; it does not start Ollama or download models. Development and CI use `AI_PROVIDER=stub` by default.

For native Ollama, start the Ollama application, then run:

```bash
npm run ai:setup -- --check  # optional: verify without changing configuration
npm run ai:setup            # reuse/pull the configured model and enable AI_PROVIDER=ollama
npm run dev
```

The default model is `qwen3.5:4b`; existing installations reuse it. For Docker instead, `npm run ai:setup -- --docker` starts the optional `ai` profile, prepares the model, and configures the API.

The equivalent manual Docker workflow, using the ticket's `qwen2.5:7b` example, is:

```bash
docker compose --profile ai up -d
docker compose exec ollama ollama pull qwen2.5:7b
```

For native Ollama, the model download command is `ollama pull qwen2.5:7b`. Select that model in `apps/api/.env` if using it:

```dotenv
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b
OLLAMA_TIMEOUT_MS=60000
```

Restart development after changing settings. Docker binds to **127.0.0.1:11434** by default. If native Ollama already occupies that port, reuse native Ollama or set `OLLAMA_PORT=11435` before Docker setup; the setup command then sets the matching API URL. Docker has its own persistent model volume and may download several GB. Generation uses the configured local runtime; no paid API or embedding model is required.

See [AI setup, prompt builder, and handler integration](./Docs/05-ai-ollama-architecture.md#local-setup) for details, including the PowerShell port override.

## Documentation

See [Docs/README.md](./Docs/README.md) for the complete architecture, multi-tenancy & privacy model, Prisma/PostgreSQL data model, REST API surface, AI coaching architecture, repository layout, and UI design prompts.
