# Y7: AI Suggestions browser checks

Start with `npm run setup` on a fresh checkout, then `npm run dev`. No new
dependency, service, migration, or environment variable is needed for Y7.
For predictable generation, use `AI_PROVIDER=stub` in `apps/api/.env` and restart
the API. With `AI_PROVIDER=ollama`, your configured local model must be running.

## First generation and polling

1. Create a personal account using an unused email. Open its magic link in
   Mailpit at <http://localhost:8025> and complete onboarding.
2. **Save & Generate My Habits** opens `/suggestions`. While the recommendation
   job runs, expect **Refreshing suggestions…** and skeletons. Cards appear
   automatically when generation succeeds: three per area with the stub,
   with 3–5 allowed by the provider contract.
3. In DevTools Network, filter by `jobs/status`. The page requests status every
   three seconds while its RECOMMENDATIONS job is queued or processing. Once
   that job leaves the in-flight list, it reloads `/ai/recommendations` to learn
   whether generation succeeded or failed, then stops polling. Other AI job
   types do not keep recommendation polling running. The stub can finish before
   the page opens, in which case no status polling is needed.
4. Select each area tab and check its cards/count. Use arrow keys to move between
   tabs. Counts represent pending suggestions; optimistic accepts/dismissals
   reduce them immediately.

## Accept, dismiss, and refresh

1. Visit **Today** and **Habits** first, then return through the sidebar so their
   SWR caches are populated. Accept a suggestion scheduled for today.
2. Its button immediately becomes **Accepted** with a checkmark and is disabled.
   After the API succeeds, a toast contains **Go to Today →**. Follow the link:
   the new habit is visible without reloading. Open **Habits**: exactly one habit
   exists with the suggested title and frequency. A habit scheduled for a
   different day appears on its scheduled day in Today.
3. Dismiss a different suggestion. Its card disappears immediately. Click
   **Refresh Now**; after generation completes, that title remains absent.
   Reload to verify the dismissal persists. The backend excludes recently
   dismissed titles for 30 days (up to 100 titles); active habit titles are also
   excluded from new suggestions.
4. After a manual refresh, the button is disabled until the server's next
   ten-minute bucket boundary. The page displays the available time and enables
   the button locally when the cooldown expires, without idle polling.
5. Open **Profile & Privacy**, change a goal or job title, and save. Follow
   **View suggestions**: the cached page detects the new job and refreshes its
   cards automatically. Previously accepted habits remain unchanged.
6. At 390px width, verify a single card column, horizontally scrollable tabs,
   readable actions, and no page overflow. Desktop uses two columns.

## Recovery states

- Block GET `/ai/recommendations` using browser request blocking, then reload.
  Expect **Couldn’t load suggestions** and **Retry**. Unblock and retry.
- To exercise failed generation, select Ollama with the model server stopped,
  then request a fresh generation. After the queue exhausts its three attempts,
  expect a failure banner and **Retry**, rather than an endless spinner.
  Restore the model or switch to the stub and restart the API before retrying.
  Manual retries still respect the ten-minute bucket cooldown.
- Block an accept or dismiss POST. The optimistic change rolls back and an
  error toast appears. A failed action must not undo a different card's
  successful action.
- If another tab already processed a recommendation, the API returns 409. The
  page reports the error and reloads the current suggestions.
- Accept or dismiss all available suggestions, then reload. Expect the empty
  state; an empty area filter also has its own message.

## Verification performed

Headless Chromium checks exercise a fresh registration, local magic-link login,
the onboarding wizard, real PostgreSQL/Redis generation with an isolated stub
worker, polling cadence/termination, tabs and keyboard navigation, mobile layout,
acceptance with warmed Today/Habits caches, persistent dismissal, manual refresh,
and profile-triggered regeneration. Controlled API responses exercise loading,
connection recovery, failed-job Retry, cooldown expiry, concurrent action rollback,
and empty states. No additional browser dependency is added to the project.

Screenshots:

- [Desktop suggestions](screenshots/y7-suggestions-desktop.png)
- [Mobile suggestions](screenshots/y7-suggestions-mobile.png)
- [Accepted habit](screenshots/y7-suggestions-accepted.png)
- [Failed generation](screenshots/y7-suggestions-failed.png)
