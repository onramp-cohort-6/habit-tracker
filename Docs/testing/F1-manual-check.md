# F1 (OHT-8) · Manual check: database schema foundation

How to check by hand everything F1 delivered: the Cadence schema, its migrations, seed data, default life areas, the ERD-review rules (delete behaviour, tenant-safe keys, private life areas) and the `cadence_session` cookie.

Run every command from the repo root unless a step says otherwise. Commands work in PowerShell and Git Bash, except where both versions are shown.

---

## 0. Start everything

Docker Desktop must be running.

```bash
npm run setup      # safe to re-run: .env files, install, Docker services, migrations, seed
npm run dev        # web http://localhost:3000, API http://localhost:3001
```

If setup already ran before, this is enough:

```bash
npm run services:init                    # Postgres :5433, Redis :6380, Mailpit :8025
npm run db:migrate -- --name check       # applies any new migrations (creates none if the schema is unchanged)
```

- [ ] `docker compose ps` lists `postgres`, `redis` and `mailpit` as running (healthy).

---

## 1. Migrations are applied and match the schema

```bash
cd packages/database
npx prisma migrate status
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
cd ../..
```

- [ ] `migrate status` says **5 migrations found** and **Database schema is up to date!**
- [ ] `migrate diff` prints **No difference detected** (exit code 0). Any SQL printed means the database and `schema.prisma` disagree.

The 5 migrations, oldest first:

| Migration                                | What it does                                                       |
| ---------------------------------------- | ------------------------------------------------------------------ |
| `20260607033912_init`                    | Starter tables (users, organizations, sessions, magic links)       |
| `20261202100624_tidy_indexes_and_dob`    | Starter index and date-of-birth tidy-up                            |
| `20261210144440_cadence_domain`          | **F1**: every Cadence enum and model                               |
| `20261210162608_sharing_consent_history` | One consent row per grant (history kept)                           |
| `20261211132052_tenant_safe_relations`   | **ERD review**: delete rules, tenant-safe keys, private life areas |

---

## 2. Look at the data

### Option A: Prisma Studio (a browser UI, easiest)

```bash
cd packages/database
npx prisma studio
```

It opens http://localhost:5555. Every table is listed on the left, `public` and `private` ones alike. You can browse, filter and edit rows there. **Edits are saved immediately**, so look but don't change anything unless you mean to. Stop it with `Ctrl+C`.

### Option B: psql (SQL in the terminal)

```bash
docker compose exec postgres psql -U postgres -d bootcamp_starter
```

Useful psql commands once inside:

| Command                            | Shows                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------- |
| `\dn`                              | Schemas (`public`, `private`)                                               |
| `\dt public.*` / `\dt private.*`   | Tables in each schema                                                       |
| `\d "Habit"`                       | One table: columns, indexes, foreign keys and delete rules                  |
| `\dT+`                             | Enums and their values                                                      |
| `SELECT * FROM "User";`            | Rows. Table and column names are **case-sensitive**: keep the double quotes |
| `SELECT * FROM private."Session";` | Tables in `private` need the schema prefix                                  |
| `\x`                               | Toggle vertical output (good for wide rows)                                 |
| `\q`                               | Quit                                                                        |

### Option C: any database GUI (DBeaver, TablePlus, pgAdmin, VS Code)

| Setting         | Value                         |
| --------------- | ----------------------------- |
| Host            | `localhost`                   |
| Port            | `5433` (not the default 5432) |
| Database        | `bootcamp_starter`            |
| User / password | `postgres` / `postgres`       |

---

## 3. Run all database checks at once

`Docs/testing/f1-checks.sql` runs every check in steps 4 and 5. It is safe to run any number of times: each test that writes runs inside `BEGIN … ROLLBACK`, so nothing is saved.

```powershell
# PowerShell
Get-Content Docs/testing/f1-checks.sql | docker compose exec -T postgres psql -U postgres -d bootcamp_starter
```

```bash
# Git Bash
docker compose exec -T postgres psql -U postgres -d bootcamp_starter < Docs/testing/f1-checks.sql
```

Compare the output with the expected results below. The `ERROR:` lines in tests T1, T3, T4 and T6 are **the expected outcome**: they prove the database refuses bad data.

---

## 4. Structure and seed data

### 4.1 Tables and enums

- [ ] **Sections 1–2 of the output:** 2 tables in `private` (`Session`, `MagicLink`) and 14 in `public`.
- [ ] 11 enums, including:
  - `UserRole`: SUPER_ADMIN, ORG_ADMIN, MEMBER, **COACH**
  - `OrganizationType`: PERSONAL, ORGANIZATION
  - `OrganizationStatus`: PENDING, ACTIVE, REJECTED, SUSPENDED, INACTIVE
  - `FrequencyType`, `CheckInStatus`, `SharingScope`, `InviteTargetRole`, `RecommendationStatus`, `AdjustmentStatus`, `AiJobType`, `AiJobStatus`

The 14 public tables are `User`, `UserProfile`, `Organization`, `OrganizationInvite`, `LifeArea`, `Habit`, `HabitCheckIn`, `SharingConsent`, `AiRecommendation`, `AiHabitAdjustment`, `AiWeeklyInsight`, `AiProgramInsight`, `AiJob`, and Prisma's own `_prisma_migrations`.

### 4.2 Seed data (sections 3–4)

After a fresh `npm run db:seed`, you should see the following. Accounts you signed up yourself add to these counts.

- [ ] **Users:** 1 SUPER_ADMIN, 6 ORG_ADMIN, 9 MEMBER (`member@techcorp.example.com`, `member2@` to `member8@techcorp.example.com`, `personal@example.com`), 1 COACH (`coach@techcorp.example.com`).
- [ ] **Organizations (7):**

  | Name                       | Type         | Status    |
  | -------------------------- | ------------ | --------- |
  | Pat Personal's space       | PERSONAL     | ACTIVE    |
  | TechCorp Wellbeing Program | ORGANIZATION | ACTIVE    |
  | Green Energy Partners      | ORGANIZATION | ACTIVE    |
  | HealthFirst Medical Group  | ORGANIZATION | PENDING   |
  | Urban Construction Ltd     | ORGANIZATION | PENDING   |
  | Fraudulent Enterprises Inc | ORGANIZATION | REJECTED  |
  | DataSync Analytics         | ORGANIZATION | SUSPENDED |

- [ ] Every organization has a readable unique `slug` and exactly **4 life areas**.

### 4.3 Default life areas (section 5)

- [ ] TechCorp has these four, all with `isDefault = true` and an empty `userId` (shared by the whole organization):

  | key      | name     | colorHex | sortOrder |
  | -------- | -------- | -------- | --------- |
  | career   | Career   | #3B82F6  | 1         |
  | health   | Health   | #10B981  | 2         |
  | social   | Social   | #F59E0B  | 3         |
  | learning | Learning | #8B5CF6  | 4         |

### 4.4 Delete rules (section 6)

- [ ] These rows show the ERD-review rules:

  | Foreign key                                                                                                                                     | Expected `on_delete` | Meaning                                                         |
  | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------- |
  | `Habit_lifeAreaId_organizationId_fkey`                                                                                                          | RESTRICT             | Deleting a life area never deletes habits                       |
  | `User_organizationId_fkey`                                                                                                                      | NO ACTION            | An organization with members can't be deleted                   |
  | `Organization_createdById_fkey`                                                                                                                 | CASCADE              | Deleting the creator deletes the org, once no one else is in it |
  | `Habit_parentHabitId_fkey`, `AiRecommendation_acceptedHabitId_fkey`, `AiWeeklyInsight_weakestLifeAreaId_fkey`, `Organization_approvedById_fkey` | SET NULL             | Soft references                                                 |
  | Everything else                                                                                                                                 | CASCADE              | A user's or organization's own data goes with it                |

- [ ] Foreign keys whose name ends in `_organizationId_fkey` and lists two or three columns (for example `Habit_userId_organizationId_fkey`) are the **tenant-safe** keys.

---

## 5. Integrity tests (sections T1–T6)

Each test tries something against the real database and rolls it back.

| Test   | What it tries                                                  | Expected result                                                                                             |
| ------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **T1** | Habit for a TechCorp member using a **Green Energy** life area | `ERROR: … violates foreign key constraint "Habit_lifeAreaId_organizationId_fkey"`                           |
| **T2** | The same habit with TechCorp's own life area                   | `INSERT 0 1` (allowed)                                                                                      |
| **T3** | Delete that life area while the habit from T2 exists           | `ERROR: … violates RESTRICT setting of foreign key constraint "Habit_lifeAreaId_organizationId_fkey"`       |
| **T4** | Delete TechCorp, which has members                             | `ERROR: … violates foreign key constraint "User_organizationId_fkey"`                                       |
| **T5** | Delete `personal@example.com`                                  | `personal_orgs_before` is one higher than `personal_orgs_after`: their personal space was deleted with them |
| **T6** | A private life area in Green Energy for a TechCorp user        | `ERROR: … violates foreign key constraint "LifeArea_userId_organizationId_fkey"`                            |

- [ ] All six behave as in the table.
- [ ] After the script, nothing changed: re-run section 3 or 4 of the output and the counts are the same as before.

---

## 6. Session cookie name (browser)

1. Open http://localhost:3000/login.
2. Sign in as `member@techcorp.example.com`: click it in the **Demo accounts** box (needs `DEV_LOGIN_ENABLED="true"` in `apps/api/.env`), or use **Send Magic Link** and open the email at http://localhost:8025.
3. Open DevTools → **Application** → **Cookies** → `http://localhost:3000`.

- [ ] The session cookie is called **`cadence_session`**, with **HttpOnly** ticked.
- [ ] **Log out** removes it, and opening http://localhost:3000/dashboard then redirects to `/login`.

---

## 7. Automated checks (same as CI)

```bash
npm run check-types
npm run lint
npm test               # API unit tests
npm run test:e2e       # API e2e tests; needs Docker services running
npm run format:check
npm run build
```

- [ ] All pass.
- [ ] The e2e run includes **Tenant integrity (e2e)** with 7 passing tests: the automated version of step 5.

---

## 8. Optional: check from an empty database

This proves the migrations build the whole schema from nothing and the seed runs, **without touching your dev data**. It uses a throwaway database.

```bash
docker compose exec postgres psql -U postgres -c "CREATE DATABASE f1_fresh_check;"
```

```powershell
# PowerShell
cd packages/database
$env:DATABASE_URL = "postgresql://postgres:postgres@localhost:5433/f1_fresh_check"
npx prisma migrate deploy
npx prisma db seed
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
Remove-Item Env:DATABASE_URL
cd ../..
```

```bash
# Git Bash
cd packages/database
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/f1_fresh_check"
npx prisma migrate deploy && npx prisma db seed
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
unset DATABASE_URL
cd ../..
```

```bash
docker compose exec postgres psql -U postgres -c "DROP DATABASE f1_fresh_check;"
```

- [ ] **All migrations have been successfully applied**, the seed finishes, and the diff reports no difference.

> **Don't skip the `Remove-Item` / `unset` line.** Otherwise later commands in that terminal keep using the throwaway database.

---

## If something is off

| Symptom                                           | Fix                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `migrate status` lists a migration as not applied | `npm run db:migrate -- --name check`                                                 |
| Seed data missing or changed                      | `npm run db:seed` (safe to re-run; it only adds what's missing)                      |
| You want the dev database exactly as seeded again | `npm run db:reset` (**deletes all data**, including accounts you signed up yourself) |
| `psql` says the connection is refused             | `npm run services:init`, then check `docker compose ps`                              |
| The Demo accounts box doesn't show on `/login`    | Add `DEV_LOGIN_ENABLED="true"` to `apps/api/.env` and restart `npm run dev`          |
