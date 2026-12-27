import { expect, test, type APIRequestContext } from '@playwright/test';
import type {
  CoachMemberListResponse,
  GoalListResponse,
  UserResponse,
} from '@repo/contracts';
import { readMagicLink, snapshotMailpitMessageIds } from './mailpit';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const COACH_EMAIL = 'coach@techcorp.example.com';
const MEMBER_EMAIL = 'member@techcorp.example.com';

async function signInViaApi(api: APIRequestContext, email: string) {
  const existingIds = await snapshotMailpitMessageIds(api, email);
  await api.post(`${API_URL}/auth/magic-link`, { data: { email } });
  const link = new URL(await readMagicLink(api, email, existingIds));
  const verified = await api.post(`${API_URL}/auth/magic-link/verify`, {
    data: { token: link.searchParams.get('token') },
  });
  expect(verified.ok(), `Sign in as ${email}`).toBe(true);
}

/**
 * Main OHT-51 (J11) end-to-end journey:
 * 1. Coach assigns a goal + daily habit to an assigned TechCorp member.
 * 2. Member opens unified /today (with source badges) in a fresh browser context,
 *    checks in, verifies /goals progress and /habits badges.
 * 3. Cleans up the test goal and habit via API so repeated runs stay idempotent.
 */
test('coach sets goal with habit and member checks in from unified Today and sees goal progress', async ({
  page,
  browser,
  playwright,
  request,
}) => {
  test.setTimeout(180_000);
  const stamp = Date.now().toString(36);
  const goalTitle = `E2E Focus Goal ${stamp}`;
  const habitTitle = `E2E Daily Walk ${stamp}`;

  const coachApi = await playwright.request.newContext();
  const memberApi = await playwright.request.newContext();
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  let createdGoalId = '';
  let createdHabitId = '';
  let memberId = '';

  try {
    await signInViaApi(coachApi, COACH_EMAIL);
    await signInViaApi(memberApi, MEMBER_EMAIL);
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

    // Coach opens member detail page in the browser and assigns goal + habit
    const existingCoachIds = await snapshotMailpitMessageIds(
      request,
      COACH_EMAIL,
    );
    await request.post(`${API_URL}/auth/magic-link`, {
      data: { email: COACH_EMAIL },
    });
    await page.goto(
      await readMagicLink(request, COACH_EMAIL, existingCoachIds),
    );
    await expect(page).toHaveURL(/\/coach$/);

    await page.getByRole('link', { name: 'Members' }).click();
    await expect(page).toHaveURL(/\/coach\/members$/);
    await page.goto(`/coach/members/${memberId}`);
    await expect(
      page.getByRole('button', { name: 'Assign Goal' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Assign Goal' }).click();
    await page.getByPlaceholder('Improve sleep consistency').fill(goalTitle);
    await page.getByPlaceholder('Habit title').first().fill(habitTitle);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Assign Goal' }).click();
    await expect(page.getByText(goalTitle, { exact: true })).toBeVisible();

    // Locate created goal and habit ids for cleanup
    const coachGoalsRes = await coachApi.get(
      `${API_URL}/coach/members/${memberId}/goals`,
    );
    const coachGoals = (await coachGoalsRes.json()) as GoalListResponse;
    const createdGoal = coachGoals.goals.find((g) => g.title === goalTitle);
    createdGoalId = createdGoal?.id ?? '';
    createdHabitId = createdGoal?.habits[0]?.id ?? '';
    expect(createdGoalId).toBeTruthy();

    // Member logs in using an isolated browser context, checks in on /today, and verifies /goals + /habits
    const existingMemberIds = await snapshotMailpitMessageIds(
      request,
      MEMBER_EMAIL,
    );
    await request.post(`${API_URL}/auth/magic-link`, {
      data: { email: MEMBER_EMAIL },
    });
    await memberPage.goto(
      await readMagicLink(request, MEMBER_EMAIL, existingMemberIds),
    );
    await expect(memberPage).toHaveURL(/\/today/);
    await expect(memberPage.getByText(habitTitle)).toBeVisible();
    await memberPage
      .getByRole('button', { name: `Complete ${habitTitle}` })
      .click();
    await expect(
      memberPage.getByRole('button', {
        name: `Mark ${habitTitle} incomplete`,
      }),
    ).toBeVisible();

    await memberPage.getByRole('link', { name: 'Goals' }).click();
    await expect(memberPage).toHaveURL(/\/goals/);
    await expect(
      memberPage.getByText(goalTitle, { exact: true }),
    ).toBeVisible();
    await expect(memberPage.getByText('100%').first()).toBeVisible();

    await memberPage.getByRole('link', { name: 'Habits' }).click();
    await expect(memberPage).toHaveURL(/\/habits/);
    await expect(memberPage.getByText(habitTitle)).toBeVisible();
    await expect(memberPage.getByText(`Goal: ${goalTitle}`)).toBeVisible();
  } finally {
    if (createdHabitId) {
      await memberApi.patch(`${API_URL}/habits/${createdHabitId}/archive`, {
        data: { isArchived: true },
      });
    }
    if (createdGoalId && memberId) {
      await coachApi.patch(
        `${API_URL}/coach/members/${memberId}/goals/${createdGoalId}/archive`,
        { data: { isArchived: true } },
      );
    }
    await memberContext.close();
    await coachApi.dispose();
    await memberApi.dispose();
  }
});
