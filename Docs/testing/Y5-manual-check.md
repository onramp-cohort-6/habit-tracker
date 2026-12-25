# Y5: onboarding and profile browser checks

Start the app with `npm run dev` and open <http://localhost:3000>. For a fresh
checkout, run `npm run setup` first. Ollama is optional for these forms; use
`AI_PROVIDER=stub` for deterministic development without a model.

## First-time onboarding

1. Sign out and create a personal account with an unused email. Open its magic
   link in Mailpit at <http://localhost:8025>.
2. Opening `/today`, `/habits`, or `/profile` must redirect to `/onboarding`.
   Existing accounts with `onboardingCompleted: false` also enter the wizard.
3. On **Step 1 of 3**, press Continue without entering anything. Errors appear
   below the date of birth and job title. A future birthday is invalid.
4. Enter a valid birthday and job title. On step 2, continuing without a goal
   shows an inline error. Select suggested goals and add a custom goal using
   Add or Enter. Select a chip again to remove it. At ten selections, adding
   another goal is disabled; removing one enables it again.
5. Use Back and Continue: entered values and selected goals remain.
6. On step 3, the timezone initially matches the browser's detected IANA zone.
   Change it to another valid zone, such as `Europe/Paris`. Try `Mars/Nowhere`
   and sleep hours of `25`: saving shows inline errors and does not submit.
7. Move the stress slider using the mouse and arrow keys. Its thumb changes
   from green (1–4) to amber (5–7) to coral (8–10). Sleep accepts fractions,
   including `6.5`.
8. Submit **Save & Generate My Habits** with valid values. Members land at
   `/suggestions`; coaches and organization admins land at `/coach`, preserving
   the existing member-only restriction on suggestions.
9. Open `/today`, reload, then revisit `/onboarding`. A completed member stays
   out of the wizard and revisiting onboarding redirects to suggestions.
   Completion is persisted by the API, rather than a browser-only flag.

## Profile and privacy

1. Open **Profile & Privacy**. The editor contains the saved onboarding values,
   plus optional bio and phone number fields. Invalid fields show inline errors.
2. Change only bio, phone, sleep, or timezone and save. Expect **Profile saved.**
   and `refreshQueued: false` in the PUT `/profile` response. A timezone change
   also updates the sidebar and header's date formatting.
3. Change a goal, job title, or stress level and save. Expect **Refreshing your
   suggestions…** when the API returns `refreshQueued: true`.
4. Open **View suggestions**. While a RECOMMENDATIONS job is queued or running,
   the page displays **Refreshing suggestions…** and polls GET `/ai/jobs/status`
   every two seconds. Other AI job types do not show this banner.
5. Sign in as an organization MEMBER. The profile mounts Fadel's **Coach
   Visibility & Privacy** card, with its existing consent behavior. Personal
   members, coaches, and admins do not mount that card.
6. Sign in as SUPER_ADMIN. The app opens Organizations without requiring a
   profile; visiting `/onboarding` returns to Organizations.
7. Check at a 390px mobile viewport: the wizard and editor fit without horizontal
   scrolling; fields, chips, slider, and actions remain usable.

## Recommendation dependency

Y5 submits the Y4 endpoints and shows real in-flight queue status. The
RECOMMENDATIONS handler, persisted-results endpoint, and suggestion cards belong
to Y6 and are not present yet. Until Y6 is implemented, jobs can exhaust retries
because there is no handler, and the suggestions page remains a placeholder.
Leaving the in-flight list does **not** prove successful generation. The
acceptance check for new suggestions appearing after a profile edit must be
completed with Y6.

## Verification performed

Headless Chromium checks cover a real fresh registration and magic-link login,
the three-step wizard, validation, keyboard stress control, saving through the
API, persisted completion across reloads, profile edits, and mobile overflow.
Additional browser checks use controlled API responses for queue polling,
profile-load recovery, completed organization-member profiles, and admin
onboarding completion, without changing seeded profiles or consent settings.

Screenshots:

- [Onboarding: goals](screenshots/y5-onboarding-desktop.png)
- [Onboarding: mobile wellbeing](screenshots/y5-onboarding-mobile.png)
- [Profile: organization privacy](screenshots/y5-profile-desktop.png)
- [Profile: mobile](screenshots/y5-profile-mobile.png)
