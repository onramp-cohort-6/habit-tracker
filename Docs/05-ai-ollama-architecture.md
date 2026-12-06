# 5. Ollama-Ready AI Architecture

Because the local LLM runtime (**Ollama**) will be wired in during a later phase, the AI layer in `apps/api/src/ai-coaching/` uses a strict **Port & Adapter** boundary backed by Zod v4 structured JSON contracts (`@repo/contracts`), Redis + BullMQ (`ai-coaching` queue), and PostgreSQL `AiJob` tracking.

---

## Auto-Refresh Execution Flow

```mermaid
sequenceDiagram
    participant U as Next.js Web UI
    participant API as NestJS Profile Service
    participant DB as PostgreSQL (Prisma)
    participant Q as Redis (BullMQ ai-coaching)
    participant W as AiCoachingProcessor
    participant O as OllamaAiCoachProvider

    U->>API: PUT /profile (goals, stressLevel, jobTitle)
    API->>DB: Save UserProfile + compare triggerHash
    alt triggerHash changed
        API->>DB: INSERT AiJob (type=RECOMMENDATIONS, status=QUEUED, idempotencyKey)
        API->>Q: Add BullMQ job (jobId = idempotencyKey)
    end
    API-->>U: 200 OK (profile, refreshQueued=true)

    Q->>W: Deliver job to WorkerHost.process(job)
    W->>DB: Mark AiJob PROCESSING
    W->>DB: Load UserProfile + active habits + dismissed recommendations
    W->>O: generateRecommendations(ctx)
    O->>O: POST /api/chat (format=z.toJSONSchema, temperature=0.3)
    O-->>W: Validated RecommendationSet (3-5 habits per area + 1-line rationale)
    W->>DB: Mark old PENDING recs SUPERSEDED, insert new recs
    W->>DB: Mark AiJob SUCCEEDED

    U->>API: GET /ai/jobs/status & GET /ai/recommendations (SWR polling)
    API-->>U: Fresh recommendations per life area
```

---

## Provider Abstraction (`AiCoachProvider`)

Defined in `apps/api/src/ai-coaching/ai-coach.provider.ts` with a NestJS DI token (`AI_COACH_PROVIDER`), importing all prompt contexts and output types from `@repo/contracts`:

```ts
import type {
  HabitAdjustmentOutput,
  HabitAdjustmentPromptContext,
  ProgramInsightOutput,
  ProgramInsightPromptContext,
  RecommendationPromptContext,
  RecommendationSet,
  WeeklyInsightOutput,
  WeeklyInsightPromptContext,
} from '@repo/contracts';

export const AI_COACH_PROVIDER = Symbol('AI_COACH_PROVIDER');

export interface AiCoachProvider {
  generateRecommendations(
    ctx: RecommendationPromptContext,
  ): Promise<RecommendationSet>;
  generateWeeklyInsight(
    ctx: WeeklyInsightPromptContext,
  ): Promise<WeeklyInsightOutput>;
  generateHabitAdjustment(
    ctx: HabitAdjustmentPromptContext,
  ): Promise<HabitAdjustmentOutput>;
  generateProgramInsight(
    ctx: ProgramInsightPromptContext,
  ): Promise<ProgramInsightOutput>;
}
```

### Swappable Implementations

1. **`StubAiCoachProvider` (Phase 1 / Dev / Automated Tests)**:
   - Deterministic, rule-based implementation returning realistic recommendations, insights, and adjustments immediately.
   - Enables full end-to-end UI, Supertest API, and Playwright verification without requiring GPU/Ollama running locally.
2. **`OllamaAiCoachProvider` (Phase 2 / Local LLM)**:
   - Calls `POST ${OLLAMA_BASE_URL}/api/chat` via Node 24's built-in `fetch` with `AbortSignal.timeout(OLLAMA_TIMEOUT_MS)`:
     - `format`: `z.toJSONSchema(schema)` generated directly from the `@repo/contracts` Zod v4 output schemas (enforced natively by Ollama structured outputs).
     - `stream: false`, `options: { temperature: 0.3 }` for deterministic JSON structure and grounded coaching tone.
   - Validates the parsed JSON payload with `schema.parse(...)` before returning to `AiCoachingProcessor`.
   - Recommended local models: `qwen2.5:7b` or `llama3.1:8b`.
   - Configured strictly via Zod-validated environment variables (`apps/api/src/config/env.ts`, `apps/api/env.d.ts`, `.env.example`, and `turbo.json`):
     - `AI_PROVIDER=stub|ollama`
     - `OLLAMA_BASE_URL=http://localhost:11434` (or `http://ollama:11434` inside Docker)
     - `OLLAMA_MODEL=qwen2.5:7b`
     - `OLLAMA_TIMEOUT_MS=60000`

---

## Trigger & Lifecycle Rules for All 5 AI Features

| AI Feature                   | Trigger                                                                                                    | Prompt Inputs                                                                                                                                | User Action & Persistence                                                                                                                                                                       |
| :--------------------------- | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Habit Recommendations** | Onboarding completion or manual refresh                                                                    | Profile (`age` derived from `dateOfBirth`, `jobTitle`, `goals`, `stressLevel`, `sleepHours`), active habit titles, recently dismissed titles | Returns 3–5 suggestions per life area with a one-line rationale. **One-tap Accept** creates a `Habit` transactionally; **Dismiss** hides it and excludes similar suggestions in future prompts. |
| **2. Auto-Refresh**          | `triggerHash` changes (`goals`, `stressLevel`, or `jobTitle` updated)                                      | Same as above; supersedes unaccepted `PENDING` recs while never altering existing accepted habits                                            | Runs asynchronously via BullMQ `ai-coaching` + `AiJob`; Next.js UI displays a subtle `"Refreshing suggestions..."` banner until the job finishes.                                               |
| **3. Weekly Insight**        | Weekly schedule or on-demand request (1 per ISO week)                                                      | Last 7 days completion % per life area, weakest area, active streaks (no sensitive notes/PII)                                                | Stored per `(organizationId, userId, weekStartDate)`. Short paragraph nudging the weakest life area.                                                                                            |
| **4. Habit Adjustment**      | Check-in evaluator detects repeated misses (e.g., `>= 3` missed scheduled days in 7d, or `< 40%` over 14d) | Habit title, current frequency, miss rate, user `stressLevel` and `sleepHours`                                                               | Suggests an easier version (`title`, `frequency`, `rationale`). **Accept** updates/forks the habit (`parentHabitId`); **Dismiss** sets a 14-day cooldown.                                       |
| **5. Program Insights**      | Weekly org schedule or Coach "Generate Summary" (rate-limited)                                             | **Aggregated organization stats only** (area averages, participation %, 30-day delta, `k >= 5` check)                                        | Stored in `AiProgramInsight`; accessible only to `COACH` and `ORG_ADMIN` users in that `organizationId`.                                                                                        |
