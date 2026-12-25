# Demo script (5 minutes)

Member journey → coach view → super admin approval → AI on and off. Every step uses data from `npm run setup`; nothing has to be prepared by hand.

## Before you start

```bash
npm run setup
npm run dev
```

- Open <http://localhost:3000/login> and, in a second tab, Mailpit at <http://localhost:8025>.
- Leave `AI_PROVIDER=stub` in `apps/api/.env`. It answers in under a second; Ollama is the last step.
- If you added real SMTP credentials to `apps/api/.env`, sign-in emails go there instead of Mailpit. Start with `SMTP_HOST="" npm run dev` in a POSIX shell to use Mailpit.
- **Quick preview workspaces** at the bottom of the login page signs you in as any seeded account with one click.

| Account                        | Who                       | Used in |
| ------------------------------ | ------------------------- | ------- |
| A new email of your choice     | New personal user         | Step 1  |
| `member@techcorp.example.com`  | Maya, a TechCorp member   | Step 2  |
| `coach@techcorp.example.com`   | Carlos, TechCorp's coach  | Step 3  |
| `admin@bootcamp-starter.local` | Super admin               | Step 4  |
| `personal@example.com`         | Pat, a returning personal | Spare   |

## 1. A new member (1:30)

1. On `/login`, keep **Individual (Personal)**, enter a name and an email such as `demo@example.com`, and click **Create Account**.
2. In Mailpit, open the newest email and follow the sign-in link. _There are no passwords._
3. Complete the three onboarding steps: date of birth and job title, two goals, then stress **8** and sleep hours. Click **Save & Generate My Habits**.
4. On **AI Suggestions**, click **Accept Habit** on a card marked **Daily**, then **Go to Today** in the message that appears.
5. Tick the habit, then open **Dashboard**: Today's Progress reads **1 of 1**.

Say: _"The suggestions came from the profile, and the accepted one is now an ordinary habit."_

## 2. A member with history (1:15)

1. Sign out from the account menu at the bottom left and sign in as **Maya Member**.
2. On **Today**, tick **Lights out by 23:00**. Maya missed it all week, so an **AI Habit Adjustment Suggestion** offers an easier version within a few seconds. Click **Accept Easier Habit**.
3. Open **Dashboard**: score, streak, life-area bars and the 30-day heatmap come from six weeks of check-ins. Click **Refresh insight** for the weekly coaching note.
4. Open **Profile & Privacy** and show **Coach Visibility & Privacy**. Maya chose to share a weekly summary.

Say: _"Sharing is off by default, and the member can stop it at any time."_

## 3. The coach (1:00)

1. Sign in as **Carlos Coach**. **Program Overview** shows participation, averages and charts for the whole program.
2. Point at **Shared With You (Opt-in)**: only the members who opted in are named, and only as weekly percentages.
3. Click **Generate Summary** for the AI program insight. It can run once an hour.

Say: _"Breakdowns appear only with at least five active members, and the AI receives those totals, never names, notes or habit titles."_

## 4. The super admin (0:30)

1. Sign in as **Super Admin**. **Organizations** lists every registration.
2. Open **HealthFirst Medical Group** (Pending), click **Approve** and confirm.

Say: _"Until then, its admin only sees a 'Waiting for approval' page."_

## 5. AI on and off (0:45)

Everything so far used the built-in stub. To use a local model, have Ollama running and the model downloaded **before** the demo:

```bash
npm run ai:setup    # sets AI_PROVIDER=ollama in apps/api/.env
npm run dev         # restart to apply
```

Sign in as **Pat Personal**, open **AI Suggestions** and click **Refresh Now**. The page keeps working while the model writes; on a laptop without a supported GPU this can take a few minutes, so start it early or show it last.

To switch back, set `AI_PROVIDER=stub` in `apps/api/.env` and restart.

Say: _"The model runs on our own machine. No habit data leaves it, and the app works the same without it."_

## Running it again

`npm run db:seed` is safe to repeat. It adds check-ins for the days since the last run and never deletes anything, so an accepted suggestion or approved organization stays that way. For a clean start, `npm run db:reset` **deletes all local data** and seeds again.
