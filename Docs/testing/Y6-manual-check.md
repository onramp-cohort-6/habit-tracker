# Y6: recommendations QA and frontend handoff

## Start locally

Fresh checkout: `npm run setup` includes the new migration. For an existing
checkout, start the usual Docker services, then run:

```bash
npm run db:deploy
npm run db:generate
npm run dev
```

For deterministic QA, set `AI_PROVIDER=stub` in `apps/api/.env` before starting.
Ollama is optional and setup does not start it. To use your local model, start
Ollama, run `npm run ai:setup -- --check`, select `AI_PROVIDER=ollama`, and restart
the API. No new service, dependency, or environment variable is required by Y6.

The migration adds an optional indexed `aiJobId` foreign key to recommendations.
It does not reset data or alter accepted habits.

## Test through your running website

1. Sign in as a MEMBER. For the full first-run flow, register with an unused
   email, open the magic link in Mailpit at <http://localhost:8025>, and complete
   the onboarding wizard.
2. The API queues recommendations immediately. The stub normally finishes too
   quickly to observe the refresh banner. The Y7 page displays the resulting
   cards automatically; see [browser checks](Y7-manual-check.md). To inspect the
   API responses directly, use the browser console on localhost:3000.
3. Define this local helper in DevTools:

   ```js
   async function recommendationApi(path = '', method = 'GET') {
     const response = await fetch(
       `http://localhost:3001/ai/recommendations${path}`,
       { method, credentials: 'include' },
     );
     const body = await response.json();
     console.log(response.status, body);
     return body;
   }
   let result = await recommendationApi();
   console.table(
     result.groups.flatMap((group) =>
       group.recommendations.map((item) => ({
         area: group.lifeArea.name,
         id: item.id,
         title: item.title,
       })),
     ),
   );
   ```

4. Repeat `result = await recommendationApi()` until `latestJob.status` is
   `SUCCEEDED`. Expect four default-area groups and three suggestions per group
   with the stub (the contract permits 3–5). Each suggestion includes rationale
   and `suggestedFrequency` using the existing habit frequency union.
5. Accept a suggestion:

   ```js
   const first = result.groups[0].recommendations[0];
   await recommendationApi(`/${first.id}/accept`, 'POST');
   await recommendationApi(`/${first.id}/accept`, 'POST');
   ```

   The first response is 200 with `{ recommendation, habit }`; the second is 409.
   Open **Habits** normally: exactly one new habit appears with that title and
   frequency. The suggestion disappears from subsequent list responses.

6. Dismiss a different suggestion using
   `await recommendationApi('/<id>/dismiss', 'POST')`. It disappears from the list
   and its title is excluded from the next generation. Dismissed history is kept
   for prompt exclusion over the most recent 30 days, capped at 100 titles.
7. Open **Profile & Privacy**, change a goal, and save. After the new job succeeds,
   list again: there is a fresh pending set. Accepted habits remain unchanged;
   accepted/dismissed recommendation rows retain their state, while the previous
   pending rows become SUPERSEDED in the database.
8. Request a manual refresh:

   ```js
   await recommendationApi('/refresh', 'POST');
   await recommendationApi('/refresh', 'POST');
   ```

   Expect 202, then 429 in the same clock bucket. Fixed buckets are 00–09, 10–19,
   etc. minutes; they are not rolling intervals. `nextRefreshAt` gives the next
   boundary. Concurrent calls may both get 202 for the same job during publication.

9. Filtering uses `await recommendationApi('?lifeAreaId=<uuid>')`. Foreign or
   inaccessible area IDs return no groups. Other users cannot list, accept, or
   dismiss your suggestions; coaches/admins receive 403 on these endpoints.

Existing accounts can use manual refresh after deployment if their old onboarding
job already failed before Y6 existed. The queue does not replay terminal jobs.

## Frontend contract

- GET `/ai/recommendations?lifeAreaId=<uuid>` → `{ groups, latestJob, nextRefreshAt }`.
  Each group is `{ lifeArea, recommendations }`; only PENDING rows in active,
  accessible areas are returned. Custom areas can have an empty list; generation
  currently targets the four default area keys from `RecommendationSet`.
- POST `/ai/recommendations/refresh` → 202 `{ job, nextRefreshAt }`;
  422 before onboarding, 429 after this bucket's job is published, or retryable
  503 if Redis publication fails.
- POST `/ai/recommendations/:id/accept` → 200 `{ recommendation, habit }`.
- POST `/ai/recommendations/:id/dismiss` → 200 recommendation with DISMISSED status.
- Processed recommendations return 409; another owner's ID returns 404.

Import all request/response types and schemas from `@repo/contracts`. Poll while
`latestJob.status` is QUEUED/PROCESSING, reload results on completion, and show an
error for FAILED. `/ai/jobs/status` alone cannot distinguish failure from success.
After acceptance, revalidate both recommendations and the existing habit caches.

## Automated checks

```bash
npm test --workspace=api -- --runInBand recommendations recommendation-context
npm test --workspace=@repo/contracts
npm run test:e2e --workspace=api -- --runInBand recommendations.e2e-spec
```

The integration suite uses real PostgreSQL/Redis and an isolated queue prefix with
the stub provider. It covers onboarding → successful generation, concurrent
acceptance, retry idempotency, profile supersession, accepted-habit preservation,
dismissal exclusion, tenant/user/role isolation, cooldown deduplication, and
acceptance rollback when a life area is archived. It never requires Ollama.
