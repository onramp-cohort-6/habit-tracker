import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import type {
  CoachMemberListResponse,
  GoalListResponse,
  GoalTemplateListResponse,
  UserResponse,
} from '@repo/contracts';
import { readMagicLink, snapshotMailpitMessageIds } from './mailpit';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const COACH_EMAIL = 'coach@techcorp.example.com';
const MEMBER_EMAIL = 'member@techcorp.example.com';
const IS_RECORDING = process.env.RECORD_VIDEO === '1';

async function pauseForVideo(page: Page, ms: number): Promise<void> {
  if (IS_RECORDING) {
    await page.waitForTimeout(ms);
  }
}

async function signOutFromSidebar(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
}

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

async function signInViaApi(api: APIRequestContext, email: string) {
  const existingIds = await snapshotMailpitMessageIds(api, email);
  await api.post(`${API_URL}/auth/magic-link`, { data: { email } });
  const link = new URL(await readMagicLink(api, email, existingIds));
  const verified = await api.post(`${API_URL}/auth/magic-link/verify`, {
    data: { token: link.searchParams.get('token') },
  });
  expect(verified.ok(), `Sign in via API as ${email}`).toBe(true);
}

/**
 * Single continuous 1280x720 UI E2E demo showcasing Epic OHT-33
 * (OHT-44 / J9, OHT-48 / J10, OHT-51 / J11):
 * 1. Coach signs in -> Program Overview (k >= 5 charts, Needs Attention) ->
 *    Goal Templates (create with AI Draft) -> Roster -> Assign template to Maya.
 * 2. Member signs in -> unified Today (source & goal badges, complete habit) ->
 *    Goals (Coach-Assigned progress + create Personal Goal) -> Habits (badges) ->
 *    Profile & Privacy (Organizations card + per-coach sharing FULL_HABITS).
 * 3. Coach signs back in -> Maya's detail page (updated goal progress +
 *    Personal Habits visible after opt-in).
 */
test('Epic OHT-33 continuous UI E2E demo (coach -> member -> coach)', async ({
  page,
  playwright,
  request,
}) => {
  test.setTimeout(300_000);

  const stamp = Date.now().toString(36);
  const templateTitle = `Morning Resilience ${stamp}`;
  const personalGoalTitle = `Evening Wind-Down ${stamp}`;

  const coachApi = await playwright.request.newContext();
  const memberApi = await playwright.request.newContext();

  let coachId = '';
  let memberId = '';
  let createdTemplateId = '';
  let createdGoalId = '';
  let createdPersonalGoalId = '';
  let createdHabitIds: string[] = [];
  let dailyHabitTitle = '';
  let sharingUpdated = false;

  try {
    await signInViaApi(coachApi, COACH_EMAIL);
    await signInViaApi(memberApi, MEMBER_EMAIL);

    const coachMeRes = await coachApi.get(`${API_URL}/auth/me`);
    expect(coachMeRes.ok()).toBe(true);
    const coachMe = (await coachMeRes.json()) as UserResponse;
    coachId = coachMe.id;

    const memberMeRes = await memberApi.get(`${API_URL}/auth/me`);
    expect(memberMeRes.ok()).toBe(true);
    const memberMe = (await memberMeRes.json()) as UserResponse;

    const rosterRes = await coachApi.get(`${API_URL}/coach/members`);
    expect(rosterRes.ok()).toBe(true);
    const roster = (await rosterRes.json()) as CoachMemberListResponse;
    const targetMember =
      roster.members.find((m) => m.memberId === memberMe.id) ??
      roster.members[0]!;
    memberId = targetMember.memberId;

    await test.step('1. Coach overview, AI-drafted goal template, and assignment', async () => {
      await signInWithMagicLink(page, request, COACH_EMAIL);
      await expect(page).toHaveURL(/\/coach$/);
      await expect(
        page.getByRole('heading', { name: 'Program Overview', exact: true }),
      ).toBeVisible();
      await expect(page.getByText('Privacy Protected')).toBeVisible();
      await expect(
        page.getByText('Average Weekly Completion by Life Area'),
      ).toBeVisible();
      await pauseForVideo(page, 1200);

      const needsAttention = page.getByText('Needs Attention').first();
      if (await needsAttention.isVisible().catch(() => false)) {
        await needsAttention.scrollIntoViewIfNeeded();
        await pauseForVideo(page, 1000);
      }

      const trendline = page.getByText('30-Day Organisation Trendline');
      await trendline.scrollIntoViewIfNeeded();
      await pauseForVideo(page, 1000);

      await page.getByRole('link', { name: 'Templates' }).click();
      await expect(page).toHaveURL(/\/coach\/templates$/);
      await expect(
        page.getByRole('heading', { name: 'Goal Templates', exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 800);

      await page.getByRole('button', { name: 'New Template' }).click();
      const tplDialog = page.getByRole('dialog');
      await expect(
        tplDialog.getByRole('heading', {
          name: 'New Goal Template',
          exact: true,
        }),
      ).toBeVisible();
      await tplDialog.getByPlaceholder('Template title').fill(templateTitle);
      await tplDialog.getByRole('button', { name: 'AI Draft' }).click();

      await expect(page.getByText('Draft habits generated.')).toBeVisible();
      const firstHabitInput = tplDialog.getByPlaceholder('Habit title').first();
      await expect(firstHabitInput).not.toHaveValue('');
      // Guarantee at least one habit is DAILY so it always shows up on /today
      await tplDialog.locator('select').nth(1).selectOption('DAILY');
      dailyHabitTitle = await firstHabitInput.inputValue();
      await pauseForVideo(page, 1200);

      await tplDialog.getByRole('button', { name: 'Save Template' }).click();
      await expect(page.getByText('Template saved.')).toBeVisible();
      await expect(
        page.getByText(templateTitle, { exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 1000);

      const templatesRes = await coachApi.get(
        `${API_URL}/coach/goal-templates`,
      );
      expect(templatesRes.ok()).toBe(true);
      const templatesData =
        (await templatesRes.json()) as GoalTemplateListResponse;
      createdTemplateId =
        templatesData.templates.find((t) => t.title === templateTitle)?.id ??
        '';
      expect(createdTemplateId).toBeTruthy();

      await page.getByRole('link', { name: 'Members' }).click();
      await expect(page).toHaveURL(/\/coach\/members$/);
      await expect(
        page.getByRole('heading', { name: 'My Members', exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 1000);

      const memberRow = page.getByRole('row', { name: /Maya Member/ });
      await memberRow.getByRole('link', { name: 'Open' }).click();
      await expect(page).toHaveURL(new RegExp(`/coach/members/${memberId}$`));
      await expect(
        page.getByRole('button', { name: 'Assign Goal' }),
      ).toBeVisible();
      await pauseForVideo(page, 1000);

      await page.getByRole('button', { name: 'Assign Goal' }).click();
      const goalDialog = page.getByRole('dialog');
      await expect(
        goalDialog.getByRole('heading', {
          name: 'Assign Goal & Habits',
          exact: true,
        }),
      ).toBeVisible();
      await goalDialog
        .getByLabel('Apply template (optional)')
        .selectOption(createdTemplateId);
      await expect(
        goalDialog.getByPlaceholder('Improve sleep consistency'),
      ).toHaveValue(templateTitle);
      await pauseForVideo(page, 1200);

      await goalDialog.getByRole('button', { name: 'Assign Goal' }).click();
      await expect(
        page.getByText(templateTitle, { exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 1200);

      const coachGoalsRes = await coachApi.get(
        `${API_URL}/coach/members/${memberId}/goals`,
      );
      expect(coachGoalsRes.ok()).toBe(true);
      const coachGoals = (await coachGoalsRes.json()) as GoalListResponse;
      const createdGoal = coachGoals.goals.find(
        (g) => g.title === templateTitle,
      );
      createdGoalId = createdGoal?.id ?? '';
      createdHabitIds = createdGoal?.habits.map((h) => h.id) ?? [];
      expect(createdGoalId).toBeTruthy();

      await signOutFromSidebar(page);
    });

    await test.step('2. Member unified Today, Goals, Habits, and per-coach sharing', async () => {
      await signInWithMagicLink(page, request, MEMBER_EMAIL);
      await expect(page).toHaveURL(/\/today/);
      await expect(page.getByText(dailyHabitTitle)).toBeVisible();
      await expect(page.getByText(templateTitle).first()).toBeVisible();
      await pauseForVideo(page, 1000);

      await page
        .getByRole('button', { name: `Complete ${dailyHabitTitle}` })
        .click();
      await expect(
        page.getByRole('button', {
          name: `Mark ${dailyHabitTitle} incomplete`,
        }),
      ).toBeVisible();
      await pauseForVideo(page, 1200);

      await page.getByRole('link', { name: 'Goals', exact: true }).click();
      await expect(page).toHaveURL(/\/goals$/);
      await expect(
        page.getByText(templateTitle, { exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 1000);

      await page.getByRole('button', { name: 'New Goal' }).click();
      const personalGoalDialog = page.getByRole('dialog');
      await expect(
        personalGoalDialog.getByRole('heading', {
          name: 'New Personal Goal',
          exact: true,
        }),
      ).toBeVisible();
      await personalGoalDialog
        .getByPlaceholder('Build consistent morning energy')
        .fill(personalGoalTitle);
      await personalGoalDialog
        .getByPlaceholder('What does success look like?')
        .fill('Unplug 45 minutes before bed to improve deep sleep.');
      await pauseForVideo(page, 800);
      await personalGoalDialog
        .getByRole('button', { name: 'Save Goal' })
        .click();
      // The message depends on whether saving also queued new AI suggestions
      await expect(
        page.getByText(/^(Goal created\.|Refreshing your suggestions…)$/),
      ).toBeVisible();
      await expect(
        page.getByText(personalGoalTitle, { exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 1200);

      const memberGoalsRes = await memberApi.get(`${API_URL}/goals?scope=all`);
      expect(memberGoalsRes.ok()).toBe(true);
      const memberGoals = (await memberGoalsRes.json()) as GoalListResponse;
      createdPersonalGoalId =
        memberGoals.goals.find((g) => g.title === personalGoalTitle)?.id ?? '';

      await page.getByRole('link', { name: 'Habits', exact: true }).click();
      await expect(page).toHaveURL(/\/habits$/);
      await expect(page.getByText(dailyHabitTitle)).toBeVisible();
      await expect(
        page.getByText(`Goal: ${templateTitle}`).first(),
      ).toBeVisible();
      await pauseForVideo(page, 1200);

      await page
        .getByRole('link', { name: 'Profile & Privacy', exact: true })
        .click();
      await expect(page).toHaveURL(/\/profile$/);

      const visibilityHeading = page.getByRole('heading', {
        name: 'Coach Visibility & Privacy',
        exact: true,
      });
      await visibilityHeading.scrollIntoViewIfNeeded();
      await expect(visibilityHeading).toBeVisible();
      await pauseForVideo(page, 1000);

      const fullHabitsRadio = page.getByRole('radio', {
        name: /Share Full Personal Habits/,
      });
      await fullHabitsRadio.scrollIntoViewIfNeeded();
      await fullHabitsRadio.click();
      sharingUpdated = true;
      await expect(fullHabitsRadio).toBeChecked();
      await expect(
        page.getByText(/Full personal habits are now shared with/),
      ).toBeVisible();
      await pauseForVideo(page, 1400);

      await signOutFromSidebar(page);
    });

    await test.step('3. Coach verifies updated progress and opted-in personal habits', async () => {
      await signInWithMagicLink(page, request, COACH_EMAIL);
      await expect(page).toHaveURL(/\/coach$/);

      await page.getByRole('link', { name: 'Members' }).click();
      await expect(page).toHaveURL(/\/coach\/members$/);
      const memberRow = page.getByRole('row', { name: /Maya Member/ });
      await memberRow.getByRole('link', { name: 'Open' }).click();
      await expect(page).toHaveURL(new RegExp(`/coach/members/${memberId}$`));

      await expect(
        page.getByText('Personal sharing: Full personal habits'),
      ).toBeVisible();
      await expect(
        page.getByText(templateTitle, { exact: true }),
      ).toBeVisible();
      await pauseForVideo(page, 1200);

      const personalHabitsHeading = page.getByText(/Personal Habits \(\d+\)/);
      await personalHabitsHeading.scrollIntoViewIfNeeded();
      await expect(personalHabitsHeading).toBeVisible();
      await pauseForVideo(page, 1800);
    });
  } finally {
    if (sharingUpdated && coachId) {
      await memberApi.put(`${API_URL}/profile/sharing-consent`, {
        data: { coachId, scope: 'SUMMARY_ONLY' },
      });
    }
    for (const habitId of createdHabitIds) {
      await memberApi.patch(`${API_URL}/habits/${habitId}/archive`, {
        data: { isArchived: true },
      });
    }
    if (createdPersonalGoalId) {
      await memberApi.patch(
        `${API_URL}/goals/${createdPersonalGoalId}/archive`,
        { data: { isArchived: true } },
      );
    }
    if (createdGoalId && memberId) {
      await coachApi.patch(
        `${API_URL}/coach/members/${memberId}/goals/${createdGoalId}/archive`,
        { data: { isArchived: true } },
      );
    }
    if (createdTemplateId) {
      await coachApi.patch(
        `${API_URL}/coach/goal-templates/${createdTemplateId}/archive`,
        { data: { isArchived: true } },
      );
    }
    await coachApi.dispose();
    await memberApi.dispose();
  }
});
