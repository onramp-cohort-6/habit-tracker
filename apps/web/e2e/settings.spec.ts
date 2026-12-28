import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import type { UserResponse } from '@repo/contracts';
import { readMagicLink, snapshotMailpitMessageIds } from './mailpit';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const MEMBER_EMAIL = 'member@techcorp.example.com';
const ADMIN_EMAIL = 'admin@bootcamp-starter.local';

async function signInWithMagicLink(
  page: Page,
  request: APIRequestContext,
  email: string,
): Promise<void> {
  const existingIds = await snapshotMailpitMessageIds(request, email);
  await page.goto('/login');

  const welcomeHeading = page.getByRole('heading', { name: 'Welcome back' });
  if (!(await welcomeHeading.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(welcomeHeading).toBeVisible();
  }

  await page.getByLabel('Email', { exact: true }).fill(email);
  await page
    .locator('form')
    .getByRole('button', { name: 'Sign In', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Check your email' }),
  ).toBeVisible();

  await page.goto(await readMagicLink(request, email, existingIds));
}

async function restoreTimezone(
  playwrightRequest: APIRequestContext,
  email: string,
  timezone: string,
): Promise<void> {
  const existingIds = await snapshotMailpitMessageIds(playwrightRequest, email);
  await playwrightRequest.post(`${API_URL}/auth/magic-link`, {
    data: { email },
  });
  const link = new URL(
    await readMagicLink(playwrightRequest, email, existingIds),
  );
  const verified = await playwrightRequest.post(
    `${API_URL}/auth/magic-link/verify`,
    {
      data: { token: link.searchParams.get('token') },
    },
  );
  if (verified.ok()) {
    await playwrightRequest.patch(`${API_URL}/auth/me`, {
      data: { timezone },
    });
  }
}

test('member updates timezone from Settings, sees Today day change, and signs out', async ({
  page,
  request,
  playwright,
}) => {
  const memberApi = await playwright.request.newContext();
  const adminApi = await playwright.request.newContext();
  let originalMemberTz = 'UTC';
  let originalAdminTz = 'UTC';

  try {
    await test.step('member views read-only account details on /settings', async () => {
      await signInWithMagicLink(page, request, MEMBER_EMAIL);
      await expect(page).toHaveURL(/\/today/);

      const meRes = await page.request.get(`${API_URL}/auth/me`);
      expect(meRes.ok()).toBe(true);
      const me = (await meRes.json()) as UserResponse;
      originalMemberTz = me.timezone;

      await page.goto('/settings');
      const main = page.locator('#main-content');
      await expect(
        main.getByRole('heading', { name: 'Settings' }),
      ).toBeVisible();
      await expect(main.getByText('Coming Soon')).toHaveCount(0);
      await expect(main.getByText(me.name, { exact: true })).toBeVisible();
      await expect(main.getByText(me.email, { exact: true })).toBeVisible();
      await expect(main.getByText('Member', { exact: true })).toBeVisible();
      await expect(
        main.getByText(me.organization?.name ?? '', { exact: true }),
      ).toBeVisible();
    });

    await test.step('changing timezone changes the day Today shows', async () => {
      const tzInput = page.getByLabel('Time zone');
      const saveBtn = page.getByRole('button', { name: 'Save time zone' });

      await tzInput.fill('Pacific/Kiritimati');
      await saveBtn.click();
      await expect(page.getByText('Time zone updated.')).toBeVisible();

      await page.goto('/today');
      const kiritimatiLabel = await page
        .getByText(/^Today, /)
        .first()
        .innerText();

      await page.goto('/settings');
      await tzInput.fill('Pacific/Niue');
      await saveBtn.click();
      await expect(page.getByText('Time zone updated.')).toBeVisible();

      await page.goto('/today');
      const niueLabel = await page
        .getByText(/^Today, /)
        .first()
        .innerText();

      expect(niueLabel).not.toBe(kiritimatiLabel);
    });

    await test.step('member signs out from Settings', async () => {
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page).toHaveURL(/\/login/);
    });

    await test.step('SUPER_ADMIN can view and save timezone on Settings', async () => {
      await signInWithMagicLink(page, request, ADMIN_EMAIL);
      await expect(page).toHaveURL(/\/organizations/);

      const meRes = await page.request.get(`${API_URL}/auth/me`);
      expect(meRes.ok()).toBe(true);
      const me = (await meRes.json()) as UserResponse;
      originalAdminTz = me.timezone;

      await page.goto('/settings');
      const main = page.locator('#main-content');
      await expect(main.getByText('Coming Soon')).toHaveCount(0);
      await expect(
        main.getByText('Platform Admin', { exact: true }),
      ).toBeVisible();
      await expect(
        main.getByText('Platform Administration', { exact: true }),
      ).toBeVisible();

      const nextTz = originalAdminTz === 'Asia/Beirut' ? 'UTC' : 'Asia/Beirut';
      await page.getByLabel('Time zone').fill(nextTz);
      await page.getByRole('button', { name: 'Save time zone' }).click();
      await expect(page.getByText('Time zone updated.')).toBeVisible();
    });
  } finally {
    await restoreTimezone(memberApi, MEMBER_EMAIL, originalMemberTz);
    await restoreTimezone(adminApi, ADMIN_EMAIL, originalAdminTz);
    await memberApi.dispose();
    await adminApi.dispose();
  }
});
