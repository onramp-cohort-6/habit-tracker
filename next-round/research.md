# Research for the meeting notes / بحث حول ملاحظات الاجتماع

Date: 2026-12-29. Checked on `staging` at `2f8d940`, in the code and in the running app.
Updated on 2026-12-30 with the second list of notes. Those are in section 7.
Tasks: [tasks.md](tasks.md) · Backend: [backend-plan.md](backend-plan.md) · Clickable design: [preview.html](preview.html)

## What we have today

| Note                              | Today                                   | What is missing                                                                |
| :-------------------------------- | :-------------------------------------- | :----------------------------------------------------------------------------- |
| 1. OAuth or password              | Sign-in by email link only              | A faster way in                                                                |
| 2. AI every 60 min, see all ideas | One refresh per 10 minutes              | New ideas **replace** the ones you have not answered                           |
| 3. Habits and goals               | One goal per habit at most              | Several goals per habit. Ideas you accept get **no goal**, so goals stay at 0% |
| 4. Better screens and flow        | 5 menu items                            | **On a phone, Today does not show habit names**                                |
| 5. Notifications                  | Nothing. Only sign-in and invite emails | Everything                                                                     |

![Today on a phone, now](images/now/today-m.png)

## 1. Google sign-in or password?

**Decided on 2026-12-30: a password. Members register on our own site. Google sign-in is a future feature.**

|                       | Google                        | Password                                                   |
| :-------------------- | :---------------------------- | :--------------------------------------------------------- |
| For the member        | One click                     | One more password to remember                              |
| For us                | One new table, two API routes | Hashing, reset emails, leaked-password check, login limits |
| If our database leaks | No secret to steal            | Password hashes are exposed                                |

- OWASP asks for at least 15 characters when a password is used alone, and a check against leaked passwords. [[1]](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- Google says to identify a person by `sub`, never by email. [[2]](https://developers.google.com/identity/openid-connect/openid-connect)
- Joining Google to an existing account by email is safe only when Google controls that address: `@gmail.com`, or a verified Workspace account. Otherwise we confirm with an email link first. [[3]](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
- The two points above about Google are for later, when we add it.
- A password also lets in people without a Google account. The cost is more work for us, as the table shows.
- A reset link must be hard to guess, work once, and be stored safely. [[10]](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- Confirming an email and "Forgot password" need real email on the live site. We use nodemailer, which is already in the project. Demo emails keep going to Mailpit.

## 2. AI ideas every 12 hours

**Decided: a new set at 08:00 and 20:00, when a goal changes, and when the member asks, at most 3 times per hour. Each idea leaves after 12 hours, or when dismissed.**

- One run makes 12 to 20 ideas, so two automatic runs make 24 to 40 a day for each member. The local model is slow, so it runs only for members active in the last 7 days.
- Set times (08:00 and 20:00, member's own time) are easier to expect than 12 hours after a random moment.
- An idea made on request also lives for 12 hours, so two sets can be on the page together. Today a new run removes the old set. That must stop.
- Three runs in an hour can bring up to 60 ideas, so older sets should be folded. Today's limit uses clock blocks: I asked at 08:31 and could ask again at 08:40. We must count the last 60 minutes instead.
- Today a **failed** run also uses up the wait. It must not count as one of the three.

## 3. A habit can have several goals

**Decided: several goals, one, or none.**

- Today `Habit.goalId` holds one goal at most, so this needs a new link table. About 31 files use the single goal.
- One check-in counts in every linked goal, but only once in the total on Progress.
- Ideas have no goal today: accepting one returned `goalId = null` in my test.
- **Privacy:** a coach must not learn that a habit also serves a member's personal goal, for example a health goal. The link needs its own database rule.

## 4. Screens and flow

![The path, now and next](images/1-flow.png)

This path comes from using the app. It is not from interviews. Showing the images to 3 to 5 people first would be worth it.

| Problem found                                                               | Fix                                           |
| :-------------------------------------------------------------------------- | :-------------------------------------------- |
| Phone: habit names are 0 pixels wide on Today                               | Name first, details below it                  |
| Goals and Habits are two pages about one thing                              | One page: **Plan**                            |
| 5 habits sit in 4 separate boxes                                            | One list: left to do, then done               |
| Four pages draw their own top bar                                           | One shared top bar, which also holds the bell |
| White text on our green is hard to read (contrast 3.2, the standard is 4.5) | Darker green `#1a7f5a` (contrast 5.0)         |

### What makes the design feel alive

- Four moving lines on Today, one for each life area. They grow with the week's check-ins, so the picture means something.
- A finished habit gives a small burst and moves to Done. New ideas slide in. The bell rings.
- On every page, cards rise in, bars and rings fill, and numbers count up. It takes under one second and only happens when a page opens.
- The sidebar takes one of the four logo colors.
- Pages use the full width. Text lines stay short enough to read.
- People who ask their device for less motion get a still page.

## 5. Notifications

**Decided: with sound. First in the open browser, then on the phone.**

- **Sound in the browser.** Browsers allow sound only after the person has clicked, tapped or typed on the site. [[8]](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay) So the first alert after opening a page can be silent. The bell still shows it.
- **Sound on the phone.** We can ask for a normal alert, but the device settings decide if it makes a sound. [[9]](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification) If the phone is on silent, we cannot change that.
- News must arrive live. Checking every 60 seconds would make the sound come late.
- **One** daily reminder, only if habits are still open. Guides warn that too many messages make people turn them all off. [[4]](https://www.braze.com/resources/articles/push-notifications-best-practices.md)
- Quiet hours in the member's own time zone. We already store the time zone.
- On iPhone the member must first add the app to the Home Screen. [[5]](https://developer.apple.com/tutorials/data/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers.md)

## 6. Points and rewards

**Decided: now part of this round. Each company sets its own rewards and points.**

![Company view](images/12-company-rewards.png)

- **Privacy.** We promised that a company sees only group numbers of 5 people or more. So points stay private, and the company sees only a name and a reward when someone asks. One thing remains: asking for a 1,000 point reward shows that the person had at least 1,000 points.
- **Honesty.** Members tick their own habits, and real rewards invite false ticks. That is why old days cannot earn and the company approves each request.
- **Motivation.** A review of 128 studies found that expected, tangible rewards lowered people's own motivation. [[6]](https://pubmed.ncbi.nlm.nih.gov/10589297/) A 2024 trial with 161 students did not find that loss, and rewards tied to a set time worked best. [[7]](https://pubmed.ncbi.nlm.nih.gov/38704776/) The evidence is mixed, so try it with one company first.
- **Mystery rewards** come later. The member should see every possible reward first, and none should be worth less than the points paid.

## 7. The second list of notes

### What the code has today

| Note                | Today                                                         |
| :------------------ | :------------------------------------------------------------ |
| Goal icon and color | A goal has a title and a description only                     |
| Partly done         | A check-in is done or skipped. There is no percent            |
| Full, small, tiny   | The AI can offer one easier version, which replaces the habit |
| Comeback score      | Only streaks                                                  |
| Assistant           | The AI writes ideas and insights, but there is no chat        |
| Charts              | `recharts` is already installed                               |

### Sizes and partly done are two different things

![Shrink mode](images/15-shrink-mode.png)

- **A smaller size** is a plan: I chose the small version, and I finished it. It counts as done.
- **Partly done** is a result: I wanted 20 pages and read 6. It counts as 30%.
- If 30% counted as done, one page would always be enough, and the tiny size would have no use. So a part keeps the streak but does not add a day.
- **Points follow the same idea:** full 5, small 3, tiny 1. A part earns its percent of 5, from 1 to 4. A small day still earns something, and the full size stays worth it.

### Comeback score

- In a study of 96 people, missing one day did not really harm a new habit. People who were very inconsistent did not form one. [[11]](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit) So what matters is to come back soon, and this score shows that.
- Our formula is simple, and it is our own: back at the next planned time gives 100, and each extra miss takes 20 away. The score is the average for 60 days.
- Example: misses of 1, 1 and 3 days give 100, 100 and 60. The score is 87.
- A low score can hurt. So the page uses kind words, and shows no score before the first miss.

### Charts

- A pie chart works here because there are only four life areas, and together they make a whole. Similar slices are hard to compare, so the numbers are always beside it.
- The bars also show the week before. The lines show six weeks.
- Gradients go from light to dark in one color. In the heat map this has a meaning: darker is more.

### Assistant

![Assistant](images/19-assistant.png)

- The local AI is slow, so the answer should appear while it is being written.
- It reads only the member's own data, and it changes nothing without a click.
- It competes with ideas for the same AI. A person who is waiting should come before the automatic runs.

### Vouchers

- A voucher is what the member gets for points. It has a code and an end date.
- The rules from section 6 stay the same: points are private, and the company approves.

## ملخص بالعربية

1. **الدخول:** التسجيل في موقعنا بكلمة مرور. الدخول عبر Google ميزة لاحقة. رسائل الحسابات التجريبية تصل إلى Mailpit.
2. **أفكار الذكاء الاصطناعي:** مجموعة جديدة مرتين في اليوم، أو عند تغيير هدف، أو عند الطلب، بحد أقصى 3 مرات في الساعة. تختفي بعد 12 ساعة أو عند رفضها.
3. **العادة والهدف:** يمكن أن تنتمي العادة إلى عدة أهداف، أو هدف واحد، أو لا شيء.
4. **الشاشات:** عرض كامل وحركة خفيفة. نصلح أسماء العادات على الهاتف، ونجمع الأهداف والعادات في صفحة واحدة.
5. **الإشعارات:** مع صوت. في المتصفح أولاً ثم على الهاتف. تذكير واحد في اليوم.
6. **النقاط والقسائم:** كل شركة تحدد قسائمها ونقاطها. العضو يبادل نقاطه بقسيمة. الحجم الأصغر يعطي نقاطاً أقل. القسيمة المفاجئة لاحقاً.
7. **حجم العادة:** كاملة أو صغيرة أو صغيرة جداً، وكلها تُحتسب. ويمكن تسجيل جزء مثل 30%.
8. **نتيجة العودة:** تقيس سرعة رجوعك بعد يوم فائت، وليس طول السلسلة.
9. **المساعد الذكي:** زر عائم في كل صفحة، يقرأ بيانات العضو فقط ولا يغير شيئاً دون موافقته.
10. **الرسوم:** دائري أولاً، ثم أعمدة أو خطوط.
