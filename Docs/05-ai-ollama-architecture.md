# 5. Ollama-Ready AI Architecture

Because the local LLM runtime (**Ollama**) will be wired in during a later phase, the AI layer uses a strict **Port & Adapter** boundary backed by structured JSON contracts and an asynchronous PostgreSQL job queue.

---

## Auto-Refresh Execution Flow

```mermaid
sequenceDiagram
    participant U as Member UI
    participant API as Profile Endpoint
    participant DB as PostgreSQL
    participant W as AI Job Worker
    participant O as Ollama Adapter

    U->>API: PUT /api/profile (goals, stress, job)
    API->>DB: Save profile + compare trigger_hash
    alt trigger_hash changed
        API->>DB: INSERT ai_jobs (type=recommendations, status=queued)
    end
    API-->>U: 200 OK (profile saved, refreshQueued=true)

    W->>DB: Claim queued ai_jobs (FOR UPDATE SKIP LOCKED)
    W->>DB: Load profile + active habits + dismissed recommendations
    W->>O: POST /api/chat (structured JSON schema, temperature=0.3)
    O-->>W: Validated JSON (3-5 habits per area + 1-line rationale)
    W->>DB: Mark old pending recs 'superseded', insert new recs
    W->>DB: Mark ai_job 'succeeded'

    U->>API: GET /api/ai/recommendations (poll / jobs status)
    API-->>U: Fresh recommendations per life area
```

---

## Provider Abstraction (`IAiCoachProvider`)

```csharp
public interface IAiCoachProvider
{
    Task<RecommendationSetDto> GenerateRecommendationsAsync(RecommendationPromptContext ctx, CancellationToken ct);
    Task<WeeklyInsightDto> GenerateWeeklyInsightAsync(WeeklyInsightPromptContext ctx, CancellationToken ct);
    Task<HabitAdjustmentDto> GenerateHabitAdjustmentAsync(HabitAdjustmentPromptContext ctx, CancellationToken ct);
    Task<ProgramInsightDto> GenerateProgramInsightAsync(ProgramInsightPromptContext ctx, CancellationToken ct);
}
```

### Swappable Implementations
1. **`StubAiCoachProvider` (Phase 1 / Dev / Automated Tests)**:
   - Deterministic, rule-based implementation returning realistic recommendations, insights, and adjustments immediately.
   - Enables full end-to-end UI, API, and TDD test verification without requiring GPU/Ollama running locally.
2. **`OllamaAiCoachProvider` (Phase 2 / Local LLM)**:
   - Calls `POST {OLLAMA__BASE_URL}/api/chat` with:
     - `format`: strict JSON Schema matching each response DTO (supported natively by Ollama structured outputs).
     - `stream: false`, `temperature: 0.3` for deterministic JSON structure and grounded coaching tone.
   - Recommended local models: `qwen2.5:7b` or `llama3.1:8b`.
   - Configured strictly via environment variables:
     - `AI__PROVIDER=Stub|Ollama`
     - `OLLAMA__BASE_URL=http://ollama:11434`
     - `OLLAMA__MODEL=qwen2.5:7b`
     - `OLLAMA__TIMEOUT_SECONDS=60`

---

## Trigger & Lifecycle Rules for All 5 AI Features

| AI Feature | Trigger | Prompt Inputs | User Action & Persistence |
| :--- | :--- | :--- | :--- |
| **1. Habit Recommendations** | Onboarding completion or manual refresh | Profile (`age`, `job_title`, `goals`, `stress_level`, `sleep_hours`), active habit titles, recently dismissed titles | Returns 3–5 suggestions per life area with a one-line rationale. **One-tap Accept** creates a `Habit` transactionally; **Dismiss** hides it and excludes similar suggestions in future prompts. |
| **2. Auto-Refresh** | `trigger_hash` changes (`goals`, `stress_level`, or `job_title` updated) | Same as above; supersedes unaccepted `pending` recs while never altering existing accepted habits | Runs automatically via `ai_jobs`; UI displays a subtle `"Refreshing suggestions..."` banner until the job finishes. |
| **3. Weekly Insight** | Weekly schedule or on-demand request (1 per ISO week) | Last 7 days completion % per life area, weakest area, active streaks (no sensitive notes/PII) | Stored per `(user_id, week_start_date)`. Short paragraph nudging the weakest life area. |
| **4. Habit Adjustment** | Check-in evaluator detects repeated misses (e.g., `>= 3` missed scheduled days in 7d, or `< 40%` over 14d) | Habit title, current frequency, miss rate, user `stress_level` and `sleep_hours` | Suggests an easier version (`title`, `frequency`, `rationale`). **Accept** updates/forks the habit (`parent_habit_id`); **Dismiss** sets a 14-day cooldown. |
| **5. Program Insights** | Weekly tenant schedule or Coach "Generate Summary" (rate-limited) | **Aggregated tenant stats only** (area averages, participation %, 30-day delta, `k >= 5` check) | Stored in `ai_program_insights`; accessible only to `coach` and `admin` users in that tenant. |
