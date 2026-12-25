import { expect, test } from '@playwright/test';
import { readMagicLink } from './mailpit';

/**
 * The core member journey: personal signup → magic link → onboarding → accept
 * an AI suggestion → check in on Today → the dashboard reflects it.
 */
test('a new member signs up, accepts a suggestion and checks it in', async ({
  page,
  request,
}) => {
  // .test is reserved: never a real inbox, and not listed as a demo account
  const email = `journey-${Date.now()}@cadence.test`;

  await test.step('sign up with a magic link', async () => {
    await page.goto('/login');
    await page.getByLabel('Full Name').fill('Jamie Journey');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(
      page.getByRole('heading', { name: 'Check your email' }),
    ).toBeVisible();

    await page.goto(await readMagicLink(request, email));
    await expect(page).toHaveURL(/\/onboarding/);
  });

  await test.step('complete onboarding', async () => {
    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    await page.getByLabel('Date of birth').fill('1994-04-12');
    await page.getByLabel('Job title').fill('Product Designer');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByText('Step 2 of 3')).toBeVisible();
    await page.getByRole('button', { name: 'Reduce burnout' }).click();
    await page.getByRole('button', { name: 'Read more' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByText('Step 3 of 3')).toBeVisible();
    // High stress makes the stub suggest daily habits, so one is due today
    await page.locator('#stressLevel').fill('8');
    await page.getByLabel('Sleep hours per night').fill('6.5');
    await page
      .getByRole('button', { name: 'Save & Generate My Habits' })
      .click();
    await expect(page).toHaveURL(/\/suggestions/);
  });

  const title = await test.step('accept an AI suggestion', async () => {
    const card = page
      .getByRole('article')
      .filter({ hasText: 'Daily' })
      .filter({ has: page.getByRole('button', { name: 'Accept Habit' }) })
      .first();
    await expect(card).toBeVisible();
    const suggestion = await card.getByRole('heading').innerText();
    await card.getByRole('button', { name: 'Accept Habit' }).click();
    await expect(page.getByText('Habit added to your routine')).toBeVisible();
    return suggestion;
  });

  await test.step('check it in on Today', async () => {
    await page.getByRole('link', { name: 'Go to Today' }).click();
    await expect(page).toHaveURL(/\/today/);
    await expect(page.getByText('0 of 1 scheduled completed')).toBeVisible();
    await page.getByRole('button', { name: `Complete ${title}` }).click();
    await expect(
      page.getByRole('button', { name: `Mark ${title} incomplete` }),
    ).toBeVisible();
    await expect(page.getByText('1 of 1 scheduled completed')).toBeVisible();
  });

  await test.step('see it on the dashboard', async () => {
    await page.goto('/dashboard');
    const metrics = page.getByRole('region', { name: 'Key metrics' });
    await expect(
      metrics.getByRole('article').filter({ hasText: "Today's Progress" }),
    ).toContainText('1 of 1');
    await expect(
      metrics.getByRole('article').filter({ hasText: 'Active Habits' }),
    ).toContainText(/Active Habits\s*1/);
  });
});
