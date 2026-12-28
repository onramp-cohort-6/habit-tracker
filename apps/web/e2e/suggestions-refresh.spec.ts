import { expect, test } from '@playwright/test';
import { readMagicLink } from './mailpit';

/**
 * Verifies the Profile / Goals split (OHT-40) and AI suggestion auto-refresh:
 * - Editing only phone/bio on /profile does NOT refresh pending suggestions.
 * - Editing goals on /goals preserves /profile fields.
 * - Editing job title and stress level on /profile preserves /goals AND
 *   replaces old pending suggestions with new ones (using the stub AI provider).
 */
test('updating goals, stress level, and job title replaces old pending suggestions', async ({
  page,
  request,
}) => {
  const email = `refresh-${Date.now()}@cadence.test`;

  await test.step('sign up and complete onboarding with high stress', async () => {
    await page.goto('/login');
    await page.getByLabel('Full Name').fill('Riley Refresh');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(
      page.getByRole('heading', { name: 'Check your email' }),
    ).toBeVisible();

    await page.goto(await readMagicLink(request, email));
    await expect(page).toHaveURL(/\/onboarding/);

    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    await page.getByLabel('Date of birth').fill('1993-05-20');
    await page.getByLabel('Job title').fill('Product Designer');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByText('Step 2 of 3')).toBeVisible();
    await page.getByRole('button', { name: 'Reduce burnout' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByText('Step 3 of 3')).toBeVisible();
    await page.locator('#stressLevel').fill('8');
    await page.getByLabel('Sleep hours per night').fill('7');
    await page
      .getByRole('button', { name: 'Save & Generate My Habits' })
      .click();
    await expect(page).toHaveURL(/\/suggestions/);
  });

  await test.step('initial pending suggestions reflect high stress', async () => {
    await expect(page.getByText('Synced with your profile')).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: 'Take 1 minute to plan your top priority',
      }),
    ).toBeVisible();
    await expect(
      page
        .getByText(
          'Keep the effort small while stress is high or sleep is limited.',
        )
        .first(),
    ).toBeVisible();
  });

  await test.step('editing only phone and bio on /profile does not refresh suggestions or show goals', async () => {
    await page.getByRole('link', { name: 'Profile & Privacy' }).click();
    await expect(page).toHaveURL(/\/profile/);
    await expect(
      page.getByRole('button', { name: 'Reduce burnout' }),
    ).toHaveCount(0);

    await page.getByLabel(/Phone number/).fill('+1 555 0100');
    await page.getByLabel(/Bio/).fill('Quiet morning routine');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await expect(page.getByText('Refreshing your suggestions…')).toHaveCount(0);

    await page.getByRole('link', { name: 'AI Suggestions' }).click();
    await expect(page).toHaveURL(/\/suggestions/);
    await expect(
      page.getByRole('heading', {
        name: 'Take 1 minute to plan your top priority',
      }),
    ).toBeVisible();
    await expect(
      page
        .getByText(
          'Keep the effort small while stress is high or sleep is limited.',
        )
        .first(),
    ).toBeVisible();
  });

  await test.step('replace goal on /goals without clearing profile fields', async () => {
    await page.getByRole('link', { name: 'Goals', exact: true }).click();
    await expect(page).toHaveURL(/\/goals/);
    await expect(
      page.getByRole('heading', { name: 'Reduce burnout' }),
    ).toBeVisible();

    await page
      .getByRole('button', { name: 'Archive goal Reduce burnout' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Reduce burnout' }),
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'New Goal' }).click();
    await page.getByLabel('Goal title').fill('Master TypeScript');
    await page.getByRole('button', { name: 'Save Goal' }).click();
    await expect(
      page.getByRole('heading', { name: 'Master TypeScript' }),
    ).toBeVisible();
  });

  await test.step('edit job title and stress level on /profile and verify new suggestions replace old ones', async () => {
    await page.getByRole('link', { name: 'Profile & Privacy' }).click();
    await expect(page).toHaveURL(/\/profile/);

    await expect(page.getByLabel(/Phone number/)).toHaveValue('+1 555 0100');
    await expect(page.getByLabel(/Bio/)).toHaveValue('Quiet morning routine');

    await page.getByLabel('Job title').fill('Staff Engineer');
    await page.locator('#stressLevel').fill('3');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('Refreshing your suggestions…').first(),
    ).toBeVisible();

    await page.getByRole('link', { name: 'AI Suggestions' }).click();
    await expect(page).toHaveURL(/\/suggestions/);

    await expect(
      page.getByRole('heading', {
        name: 'Take 5 minutes to plan your top priority',
      }),
    ).toBeVisible();
    await expect(
      page.getByText('A steady routine supports Master TypeScript.').first(),
    ).toBeVisible();
    await expect(page.getByText('Synced with your profile')).toBeVisible();

    await expect(
      page.getByRole('heading', {
        name: 'Take 1 minute to plan your top priority',
      }),
    ).toHaveCount(0);
    await expect(
      page.getByText(
        'Keep the effort small while stress is high or sleep is limited.',
      ),
    ).toHaveCount(0);

    await page.getByRole('link', { name: 'Goals', exact: true }).click();
    await expect(page).toHaveURL(/\/goals/);
    await expect(
      page.getByRole('heading', { name: 'Master TypeScript' }),
    ).toBeVisible();
  });
});
