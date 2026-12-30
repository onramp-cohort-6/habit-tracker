# Backend plan / خطة الخلفية

**2026-12-30. How we build each BE task in [tasks.md](tasks.md): tables, API and rules. Nothing here is built yet.**
كيف نبني كل مهمة خلفية: الجداول والمسارات والقواعد. لم يُبنَ شيء بعد.

Names are proposals. The owner of a task can change them in the contracts pull request.

## Rules for every task

- **Contracts first.** Shapes go to `packages/contracts` and are merged before the rest.
- **Tenant safety.** New member tables have `organizationId`, `userId`, an index, and RLS policies. Queries run in `withTenantContext`, and also filter by `organizationId`.
- **Slow work goes to a queue** (BullMQ), like `src/mail/`. Repeating jobs use a scheduler, like `habit-adjustment-sweep.scheduler.ts`.
- **Tests:** unit tests for the rules, and one e2e test that proves another member and another company are refused.
- **Error answers** are NestJS exceptions, never custom envelopes.

## What we already have

| Ready today                                        | Used by    |
| :------------------------------------------------- | :--------- |
| `nodemailer`, the mail queue, Mailpit as fallback  | BE-1, BE-2 |
| Registration, invites, sessions in a cookie        | BE-1       |
| `PATCH /auth/me` for account settings              | BE-1       |
| `check-in-changed.hook.ts`, runs after a check-in  | BE-4       |
| `dashboard/schedule.ts` and `streak-calculator.ts` | BE-6       |
| `AiJob` table and the AI providers (stub, Ollama)  | BE-7, BE-8 |

---

## BE-1 · Register and sign in with a password (Fadel)

**Today:** people register on our site, then sign in with an email link. There is no password.
**After:** register with a password, confirm the email once, then sign in with email and password. **The magic link stays for now**, as a second way in.

**Tables, in the `private` schema**

| Table                | Fields                                                                                               |
| :------------------- | :--------------------------------------------------------------------------------------------------- |
| `PasswordCredential` | `userId` (unique), `hash`, `changedAt`                                                               |
| `AuthToken`          | `userId`, `purpose` (`CONFIRM_EMAIL`, `RESET_PASSWORD`), `tokenHash` (unique), `expiresAt`, `usedAt` |

`User` gets `sidebarColor` (`blue`, `green`, `amber`, `purple`).

**API**

| Route                              | What it does                                              |
| :--------------------------------- | :-------------------------------------------------------- |
| `POST /auth/register`              | Exists. Add `password`. Sends the confirm email           |
| `POST /auth/register-organization` | Exists. Add `password`                                    |
| `POST /auth/email/confirm`         | Uses the link once, then signs the person in              |
| `POST /auth/email/resend`          | Sends a new confirm link                                  |
| `POST /auth/login`                 | Email and password. Sets the session cookie               |
| `POST /auth/password/forgot`       | Always the same answer, whether the account exists or not |
| `POST /auth/password/reset`        | New password from the link                                |
| `POST /auth/password/change`       | Needs the current password                                |
| `PATCH /auth/me`                   | Exists. Add `sidebarColor`                                |

**Rules**

- Hash with Argon2id. Never log a password, a link or a token.
- 15 to 128 characters. Refuse common passwords from a list we keep in the repo.
- Links: 32 random bytes, and we store only their hash. Confirm lasts 24 hours, reset lasts 30 minutes. A new link cancels the old one.
- Wrong email and wrong password give the same message and take the same time.
- Limits are counted in Redis: 5 wrong tries in 15 minutes for one email, 20 for one network, 3 emails an hour for one address.
- After a reset or a change, delete all other sessions.

**Moving over**

1. Add the new tables and routes. The email link keeps working.
2. FE-6 changes the pages.
3. Existing members keep using the magic link. To get a password, they use "Forgot password" once.
4. The magic-link routes and the `MagicLink` table stay for now, so today's browser tests keep working. Removing them is a separate decision for later.

- Using a magic link also confirms the email, as today.
- The new limits on tries and emails also cover `POST /auth/magic-link`.

### Email with nodemailer

`nodemailer` is already installed and used in `mail.service.ts`. We add two messages, confirm and reset, to the mail queue.

- [ ] One rule to add: an address that ends in `example.com` always goes to Mailpit, even when real email is on. So demo accounts never send real mail.
- [ ] On the live site, a missing email setting stops the start with a clear message.

**What we need from Fadel**

| Needed            | Setting in `apps/api/.env`                         | Note                                                                   |
| :---------------- | :------------------------------------------------- | :--------------------------------------------------------------------- |
| A sender account  | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | With Gmail: turn on 2-step verification, then make an **app password** |
| The sender's name | `SMTP_FROM`                                        | For example: Cadence, then the address                                 |
| The live address  | `APP_URL`                                          | The links in emails use it                                             |

Write the password only in `apps/api/.env`. Never in chat, Jira or a commit.
Not needed to start: we can build and test everything with Mailpit first.

---

## BE-2 · Notifications (Fadel)

**Tables:** `Notification` (`kind`, `title`, `body`, `link`, `readAt`, `dedupeKey` unique, `createdAt`) and `NotificationPreference` (one row for each member and company: channels for each kind, `soundOn`, `tone`, `bellStyle`, `quietFrom`, `quietUntil`, `reminderAt`).

**Kinds:** `COACH_UPDATE`, `IDEAS_READY`, `WEEKLY_INSIGHT`, `EASIER_VERSION`, `VOUCHER`, `DAILY_REMINDER`, `APPROVAL_WAITING`, `MEMBER_JOINED`.

| Route                                   | What it does                             |
| :-------------------------------------- | :--------------------------------------- |
| `GET /notifications`                    | By page, with filter `kind` and `unread` |
| `GET /notifications/unread-count`       | Number for the bell                      |
| `PATCH /notifications/:id/read`         | Mark one                                 |
| `POST /notifications/read-all`          | Mark all                                 |
| `GET /notifications/stream`             | Live news (server-sent events)           |
| `GET`, `PUT /notifications/preferences` | Settings                                 |

**How it works**

1. A feature calls `NotificationsService.notify(...)`.
2. A queue job saves the row. `dedupeKey` stops doubles after a retry.
3. Redis tells every API process, and the open browser gets it live. After a lost connection, the browser sends its last id and receives the rest.
4. Email and phone follow the member's settings. In quiet hours, only the row is saved.

**Jobs:** the daily reminder checks every 15 minutes whose time has come. A nightly job deletes rows older than 30 days.

## BE-3 · Notifications on the phone (Fadel)

**Table:** `PushDevice` (`userId`, `endpoint` unique, `keys`, `lastUsedAt`), in the `private` schema.
**API:** `POST /push/devices`, `DELETE /push/devices/:id`, `GET /push/public-key`.

- Library: `web-push`, with one key pair in the environment. No keys: the feature is hidden.
- The service answers 404 or 410: delete the device.
- The text says only the kind of news, never the habit's name.

## BE-4 · Points and vouchers (Fadel)

**Tables**

| Table             | Fields                                                                                                         |
| :---------------- | :------------------------------------------------------------------------------------------------------------- |
| `VoucherSettings` | One for each company: `isOn`                                                                                   |
| `Voucher`         | One reward: `title`, `description`, `icon`, `points`, `stock`, `opensOn`, `closesOn`, `validDays`, `isOffered` |
| `VoucherCode`     | `voucherId`, `code`, `requestId`. Codes the company entered                                                    |
| `VoucherRequest`  | `userId`, `voucherId`, `title` and `points` at that time, `status`, `code`, `expiresOn`                        |
| `PointEntry`      | `userId`, `amount`, `reason`, `habitId`, `date`, `requestId`                                                   |

**How points are calculated**, only for habits given by the company's coach:

| What the member did          | Points                                              |
| :--------------------------- | :-------------------------------------------------- |
| Full size                    | 5                                                   |
| Small size                   | 3                                                   |
| Tiny size                    | 1                                                   |
| Partly done                  | Its percent of 5, rounded, from 1 to 4. So 30% is 2 |
| All company habits in a week | +25. Any finished size counts, a part does not      |
| Back after a break           | +15, at most once in 14 days                        |

- One habit gives points once a day. After every check-in we calculate the right number again, and save only the **difference** as a new line. From tiny to full adds 4. Unticking takes all of it back.
- Only today and yesterday can earn.
- The balance is the sum of the lines. If points were spent and a tick is removed, the balance can go below zero, and the member cannot trade until it is above.
- Each reward has its own dates. The API checks `opensOn` and `closesOn` with the member's local day, and `closesOn` must not be before `opensOn`. An empty `closesOn` means no last day.
- A request made in time stays valid, even if the company approves it after the last day.
- Trading runs in one transaction that locks the member's balance and the voucher's stock.

| Route                                                         | Who           |
| :------------------------------------------------------------ | :------------ |
| `GET /rewards`: balance, vouchers, my requests                | Member        |
| `POST /rewards/vouchers/:id/request`                          | Member        |
| `GET`, `POST /organization/vouchers`, `PATCH .../:id`         | Company admin |
| `PUT /organization/voucher-settings`                          | Company admin |
| `GET /organization/voucher-requests`                          | Company admin |
| `POST /organization/voucher-requests/:id/approve`, `/decline` | Company admin |

`PointEntry` has a stricter RLS policy: only the member reads it, not the company admin or the coach.

---

## BE-5 · Goals: several per habit, and their look (Jeffry)

**Tables:** `HabitGoal` (`habitId`, `goalId`, `organizationId`, `userId`, unique on habit + goal). `Goal` gets `icon` and `color`.

**API changes:** habits send and receive `goalIds: string[]` in place of `goalId`. Goals send and receive `icon` and `color`.

1. Migration one: add the table, and copy every `Habit.goalId` into it.
2. Move the code to `goalIds`. About 31 files use the single goal today.
3. Migration two, later: remove `Habit.goalId`.

- A habit, its goal and its member must be in the same company. The composite foreign keys check this.
- For a coach, the API returns only the goals that this coach gave. It does not say that others exist.
- The icon and color lists live in `@repo/contracts`, so the web app and the API always agree.

## BE-6 · Sizes, partly done and comeback score (Jeffry)

**Table changes**

| Table          | New fields                                                                           |
| :------------- | :----------------------------------------------------------------------------------- |
| `Habit`        | `smallVersion`, `tinyVersion` (text, can be empty). The title is the full size       |
| `HabitCheckIn` | `size` (`FULL`, `SMALL`, `TINY`), `percent` (0 to 100), and the new status `PARTIAL` |

Old check-ins become `FULL` and 100. The streak code counts only `COMPLETED`, so the new status cannot add a day by mistake.

**API:** `PUT /habits/:id/check-ins/:date` also accepts `size` and `percent`. `GET /dashboard/member` adds `areaTotals`, `areaWeeks`, `bestStreaks` and `comeback`.

| Case                  | Streak                    | Goal progress |
| :-------------------- | :------------------------ | :------------ |
| Full, small or tiny   | Adds a day                | 100%          |
| Partly done, 1 to 99% | Stays, does not add a day | Its percent   |
| Skipped or nothing    | Ends, as today            | 0%            |

**Comeback score**, in a new file next to `streak-calculator.ts`:

1. Take the last 60 days and the days when each habit was planned.
2. Find each break: planned days in a row with no finished or partly done check-in.
3. Each break gives `100 - 20 x (missed days - 1)`, never below 0.
4. The score is the average. No break: `null`.
5. A break that is still open counts only when it lowers the score.
6. For "3 times a week" habits, a missed week is one miss.

**Changing sizes later** never changes old check-ins.

## BE-7 · Ideas every 12 hours (Jeffry)

**Table changes:** `AiRecommendation` gets `expiresAt`, `goalId`, `smallVersion`, `tinyVersion`. `AiJob` gets `trigger` (`DAILY`, `GOAL_CHANGE`, `REQUEST`, `FIRST_HABITS`).

- **Daily:** a job every 15 minutes finds members whose local time just passed 08:00 or 20:00 and who had a session or a check-in in the last 7 days. The key is member + date + slot, so a run never happens twice.
- **Goal change:** a delayed job, two minutes. Another change starts the wait again.
- **Limit:** count this member's `REQUEST` and `GOAL_CHANGE` jobs in the last 60 minutes that did not fail. This replaces the 10-minute blocks in `recommendation-context.ts`.
- **Lists** return only ideas with `expiresAt` in the future. Accepting an old one answers 410.
- Remove the step in `recommendations.handler.ts` that replaces waiting ideas.
- A person who is waiting comes first: `REQUEST` and `FIRST_HABITS` have a higher queue priority than `DAILY`.

**API:** the list also returns `remainingThisHour` and `nextSetAt`. New: `GET /ai/recommendations/first-habits`.

## BE-8 · AI assistant (Jeffry)

**Table:** `AssistantMessage` (`role`, `text`, `proposedAction`, `createdAt`). RLS: only the member. Deleted after 30 days.

| Route                           | What it does                                      |
| :------------------------------ | :------------------------------------------------ |
| `GET /ai/assistant/messages`    | Earlier messages                                  |
| `POST /ai/assistant/messages`   | Sends a question. The answer comes back in pieces |
| `DELETE /ai/assistant/messages` | Clears the chat                                   |

- Add `chat()` to `AiCoachProvider`, for both the stub and Ollama.
- The prompt gets: this member's goals, habits, the last 14 days, and the last 10 messages. It is built with `withTenantContext`, so other people's data cannot get in.
- Actions come from a short fixed list: `SHRINK_DAY`, `OPEN_IDEAS`, `ADD_HABIT`. The API checks them, and the page runs them only after a click, through the normal routes.
- At most 20 messages an hour, 300 characters each, and one answer at a time for each member.

---

## Later, not in this round

- **Google sign-in (OAuth).** One table for linked accounts and two routes. Nothing in BE-1 blocks it.
- **Mystery vouchers.**
