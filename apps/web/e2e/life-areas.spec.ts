import { expect, test } from '@playwright/test';
import { readMagicLink } from './mailpit';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const HABIT = 'Practice guitar for 10 minutes';

test('a member adds a private life area, uses it, archives and restores it', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  await test.step('sign in as a new, onboarded member', async () => {
    const email = `areas-${Date.now()}@cadence.test`;
    await request.post(`${API_URL}/auth/register`, {
      data: { name: 'Ari Areas', email },
    });
    await page.goto(await readMagicLink(request, email));
    await expect(page).toHaveURL(/\/onboarding/);
    const onboarded = await page.request.post(`${API_URL}/profile/onboarding`, {
      data: {
        dateOfBirth: '1994-04-12',
        jobTitle: 'Musician',
        goals: ['Read more'],
        stressLevel: 5,
        sleepHours: 7,
        timezone: 'UTC',
      },
    });
    expect(onboarded.ok()).toBe(true);
    await page.goto('/habits');
  });

  const dialog = page.getByRole('dialog', { name: 'Your Life Areas' });
  const musicFilter = page.getByRole('button', { name: 'Music', exact: true });
  const habitRow = page.getByRole('row', { name: new RegExp(HABIT) });

  await test.step('add an area; a repeated name is explained', async () => {
    await page.getByRole('button', { name: 'Manage areas' }).click();
    await dialog.getByLabel('New area name').fill('Music');
    // Click the swatch, as a person does: the radio itself is visually hidden
    const cyan = page.getByRole('radio', { name: 'Cyan' });
    await dialog.locator('label').filter({ has: cyan }).click();
    await expect(cyan).toBeChecked();
    await dialog.getByRole('button', { name: 'Add Area' }).click();
    await expect(
      dialog.getByRole('button', { name: 'Archive Music' }),
    ).toBeVisible();

    await dialog.getByLabel('New area name').fill('music');
    await dialog.getByRole('button', { name: 'Add Area' }).click();
    await expect(
      dialog.getByText('You already have a life area called "Music"'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  await test.step('use it for a habit and filter by it', async () => {
    await page.getByRole('button', { name: 'New Habit' }).click();
    await page.getByLabel('Habit Title').fill(HABIT);
    await page.getByRole('radio', { name: 'Music' }).click();
    await page.getByRole('button', { name: 'Save Habit' }).click();
    await expect(habitRow).toBeVisible();
    await musicFilter.click();
    await expect(habitRow).toBeVisible();
  });

  await test.step('archive it: the habit stays, and can still be edited', async () => {
    await page.getByRole('button', { name: 'Manage areas' }).click();
    await dialog.getByRole('button', { name: 'Archive Music' }).click();
    await expect(
      dialog.getByRole('button', { name: 'Restore Music' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(musicFilter).toBeHidden();
    await expect(habitRow).toBeVisible();

    await habitRow.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('radio', { name: 'Music' })).toBeChecked();
    await page.getByLabel('Notes (optional)').fill('After dinner');
    await page.getByRole('button', { name: 'Save Habit' }).click();
    await expect(habitRow).toContainText('After dinner');

    await page.getByRole('button', { name: 'New Habit' }).click();
    await expect(page.getByRole('radio', { name: 'Health' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Music' })).toBeHidden();
    await page.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('its habit still shows on Today and the dashboard', async () => {
    await page.goto('/today');
    await expect(page.getByText(HABIT)).toBeVisible();
    await expect(page.getByText('Music', { exact: true })).toBeVisible();
    await page.goto('/dashboard');
    await expect(page.getByText('Music', { exact: true })).toBeVisible();
  });

  await test.step('restore it', async () => {
    await page.goto('/habits');
    await page.getByRole('button', { name: 'Manage areas' }).click();
    await dialog.getByRole('button', { name: 'Restore Music' }).click();
    await expect(
      dialog.getByRole('button', { name: 'Archive Music' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(musicFilter).toBeVisible();
  });
});
