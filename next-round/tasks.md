# Next round: tasks / مهام الجولة القادمة

**2026-12-31. All questions are answered. The tasks are in Jira under epic OHT-57: BE-1 to BE-8 are OHT-58 to OHT-65, and FE-1 to FE-8 are OHT-66 to OHT-73. BE-1 to BE-4 are built and in Testing. The other tasks have not started in this branch.**
كل الأسئلة لها إجابة، والمهام موجودة في Jira تحت OHT-57. لم يتغير أي كود.

- **Try the design:** download this folder and open [preview.html](preview.html) in a browser. Click the company name at the top left to switch to the company's view.
- Tables, API and rules for each backend task: [backend-plan.md](backend-plan.md)
- Reasons and sources: [research.md](research.md)
- **BE** = backend: database, API, jobs and API tests. **FE** = frontend: design, pages, motion and browser tests.

## Who does what

| Person     | Area                                       | Tasks                                          |
| :--------- | :----------------------------------------- | :--------------------------------------------- |
| **Fadel**  | Backend: accounts, notifications, vouchers | BE-1, BE-2, BE-3, BE-4                         |
| **Jeffry** | Backend: goals, habits, AI                 | BE-5, BE-6, BE-7, BE-8                         |
| **Yahya**  | Frontend and UI/UX design                  | FE-1, FE-2, FE-3, FE-4, FE-5, FE-6, FE-7, FE-8 |

| Backend                                     | Owner  | Size   | Its page   |
| :------------------------------------------ | :----- | :----- | :--------- |
| BE-1 · Register and sign in with a password | Fadel  | Large  | FE-6       |
| BE-2 · Notifications                        | Fadel  | Large  | FE-7       |
| BE-3 · Notifications on the phone           | Fadel  | Medium | FE-7       |
| BE-4 · Points and vouchers                  | Fadel  | Large  | FE-8       |
| BE-5 · Goals: several per habit, and look   | Jeffry | Large  | FE-3       |
| BE-6 · Sizes, partly done, comeback score   | Jeffry | Large  | FE-2, FE-4 |
| BE-7 · Ideas every 12 hours                 | Jeffry | Large  | FE-5       |
| BE-8 · AI assistant                         | Jeffry | Medium | FE-5       |

| Frontend                                        | Owner | Size   | Needs      |
| :---------------------------------------------- | :---- | :----- | :--------- |
| FE-1 · Shared look, motion and menu             | Yahya | Large  | Nothing    |
| FE-2 · Today page                               | Yahya | Large  | BE-6       |
| FE-3 · Plan page, goal and habit forms          | Yahya | Large  | BE-5, BE-6 |
| FE-4 · Progress page: charts, streaks, comeback | Yahya | Large  | BE-6       |
| FE-5 · Ideas, first habits and assistant        | Yahya | Large  | BE-7, BE-8 |
| FE-6 · Register, sign-in and profile            | Yahya | Medium | BE-1       |
| FE-7 · Notification center and settings         | Yahya | Medium | BE-2, BE-3 |
| FE-8 · Vouchers, for member and company         | Yahya | Medium | BE-4       |

**The risk:** the whole frontend is on one person, with eight tasks. If time gets short, FE-6 and FE-8 are the easiest to give away, because no other page depends on them.

## Where each new note went

| Note                                            | Task             |
| :---------------------------------------------- | :--------------- |
| Small animations, burning flame, animated icons | FE-1             |
| Icon and color in the goal form                 | BE-5, FE-3       |
| Password for all members, forgot, change        | BE-1, FE-6       |
| Habits partly done, for example 30%             | BE-6, FE-2       |
| Floating AI assistant                           | BE-8, FE-5       |
| Gradients on heat map and progress bars         | FE-1, FE-4       |
| Switch between charts, pie first                | BE-6, FE-4       |
| New design for streaks                          | FE-4             |
| Notification center, sound and icon settings    | BE-2, FE-7       |
| Vouchers from the admin, traded for points      | BE-4, FE-8       |
| Shrink mode: full, small, tiny                  | BE-6, FE-2, FE-3 |
| Comeback score                                  | BE-6, FE-4       |

## Decided

| Topic                    | Decision                                                                                                                     |
| :----------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                  | Register on our site with an email and a password. The magic link also stays for now. No Google in this round                |
| Emails                   | Sent with nodemailer. Demo emails always go to Mailpit                                                                       |
| When ideas come          | 08:00 and 20:00 in the member's own time, when a goal changes, and when the member asks                                      |
| Limit on ideas           | At most 3 times per hour. Goal changes count too                                                                             |
| Who gets automatic ideas | Members active in the last 7 days                                                                                            |
| How long ideas stay      | 12 hours, or until dismissed                                                                                                 |
| Habits and goals         | A habit can belong to several goals, one, or none                                                                            |
| Habit sizes              | Full, small and tiny. Any finished size counts for the streak                                                                |
| Partly done              | 30% keeps the streak, but does not add a day                                                                                 |
| Menu                     | Today, Plan, Ideas, Progress. Goals and Habits are joined into Plan                                                          |
| Account menu             | Picture in the top bar: Profile, Settings, Log out                                                                           |
| Notifications            | With sound. In the open browser first, then on the phone                                                                     |
| Design                   | Full width, gradients, and a little motion on every page. The sidebar takes one of 4 logo colors                             |
| Rewards (vouchers)       | Each company creates its own. Every reward has its own points, number and dates. Members choose. Mystery vouchers come later |
| What earns points        | Only habits given by the company's coaches. Personal habits stay private and earn nothing                                    |
| How many points          | Full 5, small 3, tiny 1. Partly done earns its percent of 5, from 1 to 4                                                     |
| Notification icons       | Each kind of news has its own icon. The bell shows a number, a dot, or nothing                                               |

## Please check when you review

Smaller sizes must earn less, and the points must be calculated. That is decided. The exact numbers are a suggestion: **5, 3 and 1**, and a percent of 5 for partly done (30% earns 2).

---

# Backend

**First step for every BE task:** merge its shapes in `@repo/contracts` before the rest. Then Yahya can build the page with sample data and wait for nobody.
**In every BE task:** new tables have `organizationId` and database rules (RLS), and a test proves nobody can read another person's data.

## Fadel

### BE-1 · Register and sign in with a password / التسجيل والدخول بكلمة مرور

Members register on our site, confirm their email once, then use a password.
يسجل العضو في موقعنا، ويؤكد بريده مرة واحدة، ثم يدخل بكلمة مرور.

- [ ] Registration asks for a password. It also works for invites and for a new organization.
- [ ] Confirm email: a link that works once, for 24 hours. No sign-in before that. The link can be sent again.
- [ ] Sign in with email and password, or with the magic link.
- [ ] Forgot password: a link that works once, for 30 minutes. The answer is the same whether the account exists or not.
- [ ] Change password: asks for the current one. All other devices are signed out.
- [ ] At least 15 characters, and common passwords are refused. We save only a strong hash (Argon2id).
- [ ] Limit how often one address or one network can try.
- [ ] Emails with nodemailer, which is already in the project. Addresses at `example.com` always go to Mailpit.
- [ ] **Keep the magic link for now.** Both ways work side by side, and existing members lose nothing. They can make a password with "Forgot password".
- [ ] Save the member's sidebar color on the account, for FE-1.

**Done when:** a new member registers, confirms and signs in, an invited member lands in the right company, a used or old link is refused, the magic link still works, and an existing member can make a password.
**Needs from Fadel, only for real emails:** a sender account and the live address, kept in `apps/api/.env`. The list is in [backend-plan.md](backend-plan.md#email-with-nodemailer). Mailpit is enough to start.

### BE-2 · Notifications / الإشعارات

News is saved, then arrives live.
تُحفظ الأخبار ثم تصل مباشرة.

- [ ] Tables `Notification` and `NotificationPreference`. People read only their own.
- [ ] API: list by page and by kind, unread count, mark one read, mark all read, preferences. Kept for 30 days.
- [ ] Live delivery to the open browser. After a lost connection, it sends what was missed.
- [ ] A queue sends them, like `src/mail/`. A unique key means a retry never sends twice.
- [ ] Member: coach gave a goal or habit, new ideas, weekly insight, easier version offered, voucher approved.
- [ ] Coach: a change is waiting for approval, a member joined. Never a member's private habit.
- [ ] Preferences: each kind for browser, email and phone, sound and its tone, bell icon, quiet hours.
- [ ] One daily reminder in the member's time zone, only when habits are open. The member turns it on.

**Done when:** a coach's new goal reaches the open browser within seconds, and a reminder is sent once at the right local time.

### BE-3 · Notifications on the phone / إشعارات الهاتف

The same news when Cadence is closed.
نفس الأخبار عندما يكون التطبيق مغلقاً.

- [ ] Save each device. Forget it on sign-out, or when the phone refuses it.
- [ ] Short text with no private details, because it can show on a locked screen.
- [ ] No double alert when Cadence is already open in front of the member.

**Done when:** a closed browser on Android and on a computer receives a notification.
**Needs:** BE-2, and a site with HTTPS to test on a real phone.

### BE-4 · Points and vouchers / النقاط والقسائم

The company offers vouchers. Members trade points for them.
الشركة تقدم القسائم، والعضو يبادل نقاطه بها.

- [ ] A company admin creates the company's own rewards. A reward is given as a voucher. For **each reward** the admin sets:
  - name, icon and a short description
  - how many points it costs
  - how many there are
  - **from which day and until which day** members can ask for it
  - how many days the voucher can be used after approval
- [ ] Change a reward at any time, or stop offering it. One switch turns all rewards on or off for the company.
- [ ] Outside its dates, a reward cannot be asked for. The day ends at midnight in the member's time zone.
- [ ] See requests, then approve or decline. Declining gives the points back.
- [ ] After approval the member gets a voucher with its own code. The company can enter its codes, or we make them.
- [ ] Points by size, for company habits only: full +5, small +3, tiny +1. Partly done earns its percent of 5, from 1 to 4.
- [ ] All company habits finished for a week: +25. Back after a break: +15, at most once in 14 days.
- [ ] Every change of points is its own line. One habit earns once a day. Going from tiny to full adds only the difference, and unticking takes all of it back.
- [ ] Only today and yesterday can earn.
- [ ] Two people cannot take the last voucher, and nobody can spend the same points twice.
- [ ] A price change never affects a request that was already made.
- [ ] The company sees names and vouchers on requests. It never sees points or habits here.

**Done when:** two companies cannot see each other's lists, each reward follows its own points and dates, a member asks and receives a code after approval, and a test proves an admin cannot read a member's points.

## Jeffry

### BE-5 · Goals: several per habit, and their look / عدة أهداف للعادة، وشكل الهدف

A habit can have several goals, one, or none. A goal has an icon and a color.
يمكن أن تنتمي العادة إلى عدة أهداف أو لا شيء. ولكل هدف أيقونة ولون.

- [ ] New link table between habits and goals. Move today's links into it, so nobody loses one. The old column goes in a later migration.
- [ ] Shared shapes change from one goal to a list. About 31 files use the single goal today.
- [ ] One check-in counts in every linked goal.
- [ ] Goal gets `icon` and `color`, from a fixed list in `@repo/contracts`. Old goals get a default.
- [ ] Easier versions, coach templates and AI drafts keep all links, the icon and the color.
- [ ] A coach never sees that a habit is also linked to a member's personal goal.

**Done when:** one check-in moves two goals, removing one goal leaves the habit and its other link, and a test proves the coach cannot see the personal goal.
**Order:** first. BE-6 and BE-7 build on it.

### BE-6 · Sizes, partly done and comeback score / أحجام العادة والإنجاز الجزئي ونتيجة العودة

A bad day can still count, and coming back matters.
اليوم الصعب يُحتسب أيضاً، والعودة مهمة.

- [ ] Every habit has a full, small and tiny version. Old habits keep their text as full, and the others can be added later.
- [ ] A check-in saves the size and a percent from 0 to 100. Old check-ins become full and 100%.
- [ ] Any finished size counts as done, for the streak and for the goal.
- [ ] Partly done: the percent counts in goal progress. The streak stays, but does not grow.
- [ ] Comeback score for the last 60 days, from 0 to 100. For each break: back at the next planned time gives 100, then 20 less for each extra miss. The score is the average.
- [ ] Use the habit's plan: a habit for weekdays is not missed on Sunday. A skipped day counts as a miss, as it does for streaks today.
- [ ] No break yet: send no score, not 0.
- [ ] Data for Progress: check-ins by life area for 7 days, the week before and 6 weeks, 12 weeks for the heat map, best streaks.

**Done when:** tests cover the streak and the score for daily, weekday and "3 times a week" habits, and the numbers match on Today, Plan and Progress.

### BE-7 · Ideas every 12 hours / أفكار كل 12 ساعة

A new set twice a day, when a goal changes, or when the member asks.
مجموعة جديدة مرتين في اليوم، أو عند تغيير هدف، أو عند الطلب.

- [ ] Automatic run at 08:00 and 20:00 in the member's time zone, only for members active in the last 7 days. One after the other, so the local AI is not overloaded.
- [ ] Run when a goal is added, changed or removed. Wait two minutes first, so several changes make one run.
- [ ] Every idea ends after 12 hours. The API hides it and refuses to accept it after that.
- [ ] A new set no longer replaces ideas that still have time (`recommendations.handler.ts`).
- [ ] At most 3 runs in any 60 minutes, goal changes included. Daily runs and failed runs do not count.
- [ ] If a goal changes after the third run, its ideas come as soon as the limit allows.
- [ ] The AI knows open and dismissed ideas, so it does not repeat them. It suggests one goal or none, and all three sizes.
- [ ] First habits: up to three choices for each new goal. If the AI is slow or off, send ready-made ones.

**Done when:** a set from 08:00 is gone at 20:00, a dismissed idea does not return, a fourth request within 60 minutes is refused, and an accepted idea moves its goals.

### BE-8 · AI assistant / المساعد الذكي

Answers questions about the member's own habits.
يجيب عن أسئلة العضو حول عاداته.

- [ ] Send a message and receive the answer as it is written, using the AI provider we already have. A stub answers in CI.
- [ ] The AI receives only this member's goals, habits and check-ins. Coaches and companies never see the chat.
- [ ] It can propose an action, such as "shrink my day". Nothing changes until the member presses the button.
- [ ] Text inside a habit name or a message is never treated as an instruction to the system.
- [ ] Health worries: it does not diagnose, and it points to a professional or emergency help.
- [ ] A limit on messages, and a clear answer when the AI is slow or off.
- [ ] The member can delete the chat.

**Done when:** a member gets an answer based on their real data, a test proves another member's data never reaches the AI, and the page still works with the AI off.

---

# Frontend and design (Yahya)

**In every FE task:** it works at 360 px wide and at 1920 px, with the keyboard only, and it stays still for people who ask their device for less motion.

### FE-1 · Shared look, motion and menu / الشكل الموحد والحركة والقائمة

![Account menu](images/13-account-menu.png)

- [ ] Full page width on every page. Darker green for buttons, so white text is easy to read. Touch targets of at least 44 px.
- [ ] One shared set of small motions: cards rise in, bars and rings fill, numbers count up, buttons press. Under one second.
- [ ] Burning flame for streaks, and icons that move a little when used.
- [ ] Gradients for bars, rings, goal headers and the heat map. One color from light to dark, so they stay easy to read.
- [ ] Menu: Today, Plan, Ideas, Progress. Same on phone. Rewards shows only when the company offers vouchers.
- [ ] Account menu: Profile, Settings, sidebar color, Log out. Four sidebar colors.

**Done when:** every page uses the shared parts, and text passes the contrast standard in all four colors.
**Order:** first. The other pages use it.

### FE-2 · Today page / صفحة اليوم

![Today](images/4-today.png)
![Shrink mode](images/15-shrink-mode.png)
![Partly done](images/16-partly-done.png)
![Phone](images/9-phone.png)

- [ ] Fix the phone bug: habit names must show at 360 px wide. **Can ship alone, first.**
- [ ] One list: left to do, then done. One click finishes a habit.
- [ ] "Hard day? Shrink it" shows full, small and tiny for every open habit.
- [ ] Partly done: a slider from 0 to 100%, and a ring that shows it.
- [ ] For company habits, each size shows its points.
- [ ] Four moving lines, one for each life area, and a small burst for a finished habit.
- [ ] Keep: notes, past days, and filters by source.

**Done when:** a phone-size browser test reads every habit name, saves 30%, and finishes a tiny size.

### FE-3 · Plan page, goal and habit forms / صفحة الخطة والنماذج

![Plan](images/5-plan.png)
![New goal](images/17-new-goal.png)
![New habit](images/18-new-habit.png)

- [ ] `/plan` replaces `/goals` and `/habits`. The old addresses redirect to it.
- [ ] Each goal shows its habits, the last 7 days and its progress. A shared habit says "Also in …". A "No goal" group holds the rest.
- [ ] Goal form: name, 12 icons and 8 colors, with a live preview at the top.
- [ ] Habit form: full, small and tiny. "Fill in for me" asks the AI.
- [ ] Goal picker with checkboxes. No choice is also fine.
- [ ] Keep: archive, restore, life areas, and filters by workspace and coach. Coach goals stay read-only.

**Done when:** everything possible on the two old pages still works, and linking a habit updates its goals at once.

### FE-4 · Progress page / صفحة التقدم

![Pie chart](images/11-progress.png)
![Bars](images/23-chart-bars.png)
![Lines](images/24-chart-lines.png)

- [ ] The weekly insight comes first, with one button to act on it.
- [ ] Check-ins by life area, with a switch: **pie (first)**, bars, lines. Remember the member's choice.
- [ ] Heat map of 12 weeks, with a gradient from light to dark.
- [ ] New streaks design: one big burning flame for the longest streak, the way to the next step (7, 14, 30 days), and the others below.
- [ ] Comeback score: a ring, one friendly sentence, and how often the member came back at once. Kind words for a low score.
- [ ] Every chart also has its numbers in text.
- [ ] A new member sees a friendly start, not empty charts.

**Done when:** all three charts show the same numbers, and `/dashboard` redirects to `/progress`.

### FE-5 · Ideas, first habits and assistant / الأفكار والعادات الأولى والمساعد

![Ideas](images/6-ideas.png)
![First habits](images/3-first-habits.png)
![Assistant](images/19-assistant.png)

- [ ] Ideas: sets with the time left, filter by goal, tabs To review and Added. Older sets are folded. Show how many requests are left.
- [ ] First habits: the last step after signing up. "Skip for now" also works.
- [ ] Assistant: a round button on every member page. On a phone it hides while scrolling down, so it covers nothing.
- [ ] Chat window with ready questions, a "writing" sign, and buttons for actions.

**Done when:** a new member goes from signup to Today with habits already there, and the chat works with the keyboard and a screen reader.

### FE-6 · Register, sign-in and profile / التسجيل والدخول والملف الشخصي

![Sign in](images/2-sign-in.png)
![Register](images/25-register.png)
![Forgot password](images/21-forgot-password.png)
![Password in profile](images/22-password.png)

- [ ] Register: name, email and password. Links for an invite and for a new organization.
- [ ] Pages: sign in, confirm your email, forgot password, new password.
- [ ] Sign in also has "Email me a sign-in link", which uses the magic link.
- [ ] Profile: change the password.
- [ ] A button shows the password while typing, and password managers work.
- [ ] The demo hint is hidden on the live site.

**Done when:** a browser test registers, confirms with the Mailpit email, signs in, forgets the password, makes a new one, and signs in again.

### FE-7 · Notification center and settings / مركز الإشعارات والإعدادات

![Bell](images/7-notifications.png)
![Notification center](images/20-notification-center.png)
![Settings](images/8-notification-settings.png)

- [ ] Bell in the top bar with the newest messages, and a full page with filters: All, Unread, Coach, Ideas, Rewards.
- [ ] Each kind of news has its own icon.
- [ ] Sound is on by default. Choose the tone, turn it off, or send a test. Two open tabs play it once.
- [ ] Bell icon: number, dot only, or nothing.
- [ ] Each kind on or off for browser, email and phone. Quiet hours and the daily reminder.
- [ ] Phone: ask only after a click. On iPhone, first show how to add Cadence to the Home Screen.

**Done when:** a new message sounds once and shows in the bell, and every setting is still there after a refresh.
**Good to know:** browsers block sound until the person has clicked or typed once on the page. The bell still shows the news.

### FE-8 · Vouchers, for member and company / القسائم للعضو وللشركة

![Member](images/10-rewards.png)
![Company](images/12-company-rewards.png)

- [ ] Member: points now, my vouchers with a code to copy, vouchers to trade for, and how far the next one is.
- [ ] Member: follow each request: waiting, approved or declined.
- [ ] Member: each reward shows its last day. A closed one shows when it opens.
- [ ] Company: create and edit rewards, each with its points, number, first day and last day.
- [ ] Company: requests to approve or decline. Company admins only.

**Done when:** a browser test creates a reward with dates as the company, asks for it as a member, approves it, and shows the code. A reward past its last day cannot be asked for.

### Later · Google sign-in / الدخول عبر Google لاحقاً

A future feature, not in this round. Nothing in BE-1 blocks it.

### Later · Mystery vouchers / قسائم مفاجئة لاحقاً

![Mystery](images/14-mystery.png)

- The member sees every possible voucher before opening.
- No voucher is worth less than the points paid.

---

## Order

| Step | Fadel                 | Jeffry                | Yahya               |
| :--- | :-------------------- | :-------------------- | :------------------ |
| 0    | Shapes for BE-1, BE-2 | Shapes for BE-5, BE-6 | Phone fix from FE-2 |
| 1    | BE-1                  | BE-5                  | FE-1                |
| 2    | BE-2                  | BE-6                  | FE-2, FE-3, FE-6    |
| 3    | BE-4                  | BE-7                  | FE-4, FE-7          |
| 4    | BE-3                  | BE-8                  | FE-5, FE-8          |

**Before we start:** CI on `staging` failed at "Browser e2e tests" at our last check on 2026-12-29. Fix it first, or nobody can tell whether a new task broke something.

## How we avoid conflicts

- Fadel and Jeffry change only `apps/api`, `packages/database` and `packages/contracts`. Yahya changes only `apps/web`.
- When a shape changes and the web app no longer builds, the backend owner makes the smallest fix in `apps/web` in the same pull request.
- Fadel owns the folders for sign-in, notifications and vouchers. Jeffry owns goals, habits, check-ins, dashboard, ideas and the assistant.
- Two places meet: BE-4 reads finished check-ins from BE-6, and BE-7 tells BE-2 that new ideas are ready. Each is one small call, added by whoever merges second.
- Each task has its own database migration. Nobody edits another person's.
