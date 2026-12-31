# Gmail for Cadence / بريد Gmail لمشروع Cadence

The code is ready. It needs only an account and five lines in `apps/api/.env`.
الكود جاهز. نحتاج فقط إلى حساب وخمسة أسطر في `apps/api/.env`.

## 1. Create the account / أنشئ الحساب

1. Open https://accounts.google.com/signup in a private window.
   افتح الرابط في نافذة خاصة.
2. First name: `Cadence`. People see this name. Choose an address, for example `cadence.habits.app@gmail.com`.
   الاسم الأول `Cadence`، ثم اختر عنواناً.
3. Confirm your phone number when Google asks.
   أكد رقم هاتفك عندما يطلب Google ذلك.

## 2. Turn on 2-Step Verification / فعّل التحقق بخطوتين

Open https://myaccount.google.com/signinoptions/twosv and turn it on. App passwords do not exist without it.
بدونه لا توجد كلمات مرور للتطبيقات.

## 3. Make an app password / أنشئ كلمة مرور للتطبيق

1. Open https://myaccount.google.com/apppasswords. Check at the top right that it is the new account.
   تأكد أنك في الحساب الجديد.
2. Name: `Cadence`. Press Create.
3. Copy the 16 letters. Google shows them once. Write them without spaces.
   انسخ الأحرف الـ16 بلا فراغات. تظهر مرة واحدة فقط.

## 4. Put it in `apps/api/.env` / ضعها في الملف

```
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_USER="your-new-address@gmail.com"
SMTP_PASS="the16lettershere"
SMTP_FROM="Cadence <your-new-address@gmail.com>"
```

- Use the same address in `SMTP_USER` and `SMTP_FROM`.
- Never put the password in Git, Slack or a chat. / لا تضع كلمة المرور في Git أو Slack أو أي محادثة.

## 5. Check it / تحقق

```bash
cd apps/api
node --env-file=.env -e "const e=process.env;require('nodemailer').createTransport({host:e.SMTP_HOST,port:+e.SMTP_PORT,auth:{user:e.SMTP_USER,pass:e.SMTP_PASS}}).verify().then(()=>console.log('Gmail works'),x=>console.log('Problem:',x.message))"
```

Then restart `npm run dev` and register with your own email. The message must arrive. Look in Spam too.
ثم أعد تشغيل `npm run dev` وسجّل ببريدك. ابحث في الرسائل غير المرغوبة أيضاً.

## Good to know / معلومات

- Demo addresses (`example.com`) always go to Mailpit, never to Gmail.
- `Username and Password not accepted`: use the app password, not the normal one.
- If Gmail fails on your computer, the email goes to Mailpit: http://localhost:8025.
- A normal Gmail account can write to about 500 people a day.
- Changing the Google password removes the app password. Then make a new one.
