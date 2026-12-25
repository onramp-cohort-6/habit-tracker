# Y8: weekly coaching insight checks

Run `npm run setup` on a fresh checkout, then `npm run dev`. Existing checkouts
need no new migration, dependency, service, or environment variable for Y8.
Use `AI_PROVIDER=stub` in `apps/api/.env` for deterministic generation and restart
the API. For Ollama, start the configured model server before generating.

## Test in the website

1. Sign in as an onboarded MEMBER and open **Dashboard**. The reserved slot now
   shows **AI Weekly Coaching Insight · Past 7 Days**. Without a stored insight,
   it offers a short explanation and **Refresh insight**.
2. For a useful example, create habits in the four default areas and complete
   different numbers of their scheduled occurrences over the past seven days.
   Check the dashboard's **Weekly Completion by Life Area** bars.
3. Click **Refresh insight**. While queued/running, the button spins and is
   disabled. The card displays skeletons on its first generation. The stub can
   finish before a loading state is visible.
4. Once complete, expect a 2–4 sentence paragraph and a coloured pill such as
   **Focus nudge: Social · 43%**. That percentage uses the same J2 calculations
   and timezone as the dashboard bars at generation time. When areas tie, the
   default order Career, Health, Social, Learning breaks the tie.
5. Refresh again in the same UTC ISO week. The card reports that this week's
   insight is already available; its ID and paragraph remain unchanged. Reload
   and verify it persists. A weekly snapshot does not change after subsequent
   check-ins; its footer shows the original metrics window.
6. In DevTools Network, filter by `jobs/status`. Requests run every three seconds
   only while this WEEKLY_INSIGHT job is in flight. Completion revalidates
   `/ai/weekly-insight` and stops polling. Other job types do not keep it running.
7. At 390px width, check that the card, paragraph, pill, and button fit. On desktop,
   the card fills the existing dashboard slot above the weekly bars and heatmap.

## Inspect deduplication and privacy

GET <http://localhost:3001/ai/weekly-insight> with the signed-in browser's cookie
returns `{ weekStartDate, insight, latestJob }`. `insight` is the current UTC
week's snapshot, otherwise the latest earlier snapshot, otherwise `null`.
`latestJob` refers only to this week's request. Both routes are MEMBER-only.
POST `/ai/weekly-insight/refresh` returns 202 with `{ job }`.

The prompt and stored `metricsSnapshot` contain only:

- UTC ISO Monday `weekStartDate` and the local trailing-seven-day date window.
- Four default-area completion percentages and the calculated weakest area key.
- The longest active streak for each default area and unit (`days` or `weeks`),
  with at most eight aggregate entries.

No habit titles, notes, user identifiers, names, email addresses, or profile
fields reach the provider. Custom life areas remain in the dashboard but are
outside the four-area AI output contract. Archived/unavailable areas are excluded
when choosing the nudge; missing area rates are zero. A member with no habits
receives a zero-progress nudge, rather than invented progress.

For a database check, use Prisma Studio and filter `AiWeeklyInsight` by your
`organizationId`, `userId`, and Monday `weekStartDate`. Repeated or concurrent
refreshes must leave one row and one logical AiJob for that week. A retry after
delivery/persistence also leaves the committed snapshot unchanged.

## Schedule and recovery

- The API registers one BullMQ scheduler in `weekly-insight-schedule`, using
  `0 0 6 * * 1` with `tz: UTC`: Monday 06:00 UTC. It pages through active
  organizations, then their onboarded MEMBERs, and queues their ordinary
  `WEEKLY_INSIGHT` jobs. Personal workspaces are included. Weekly keys deduplicate
  scheduled and manual requests.
- Keep the API and Redis running for scheduled execution. After downtime, a
  delayed sweep serves the current week; it does not backfill missed weeks.
  Test startup suppresses production scheduler registration and automatic
  sweep execution. The integration test explicitly registers an isolated
  scheduler and checks the next Monday time.
- A partial enqueue failure does not block other members. The sweep throws
  afterward so BullMQ can retry it; members already queued deduplicate.
- To test a failed generation, use Ollama with its server stopped and request an
  insight. After three attempts, the card shows a failure message and stops
  polling. Restore Ollama or switch to the stub and restart the API, then click
  **Refresh insight** again. This explicitly resets the same failed job under
  the owner's lock; it does not add another weekly row or logical job. Other
  AI features keep their existing terminal-job behavior.
- If the previous worker is still finishing, retry returns 409 and asks you to
  wait briefly. A failed Redis publication leaves an unpublished reservation
  that the next request repairs through the existing enqueue flow.
- Block GET `/ai/weekly-insight` to check **Retry connection**; block its refresh
  POST to check the error toast. Existing insight text remains visible when a
  connection check fails.

## Automated checks

```bash
npm test --workspace=api -- --runInBand weekly-insight ai-jobs dashboard.service
npm test --workspace=@repo/contracts
npm run test:e2e --workspace=api -- --runInBand weekly-insights.e2e-spec
```

Unit checks cover the PII allowlist, J2 metrics/streaks, ties and empty data,
ISO-week/year boundaries, wrong-area model output, handler redelivery, scoped
queries, explicit retries, scheduler registration/pagination, and partial sweep
failure. Integration checks use PostgreSQL/Redis and the stub for concurrent
deduplication, dashboard parity, fallback history, three-attempt failure/recovery,
tenant/user/role isolation, and the real repeatable schedule metadata.

Headless Chromium checks exercise real habit/check-in data, the dashboard card,
loading, polling termination, repeated refresh/reload, and the mobile layout.

- [Desktop dashboard](screenshots/y8-weekly-insight-desktop.png)
- [Mobile dashboard](screenshots/y8-weekly-insight-mobile.png)

Implementation reference: [BullMQ Job Schedulers](https://docs.bullmq.io/guide/job-schedulers/).
