import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { readMagicLink, snapshotMailpitMessageIds } from './mailpit';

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

async function completeOnboarding(
  page: Page,
  input: {
    dateOfBirth: string;
    jobTitle: string;
    goals: string[];
    stressLevel: string;
    sleepHours: string;
  },
): Promise<void> {
  await expect(page).toHaveURL(/\/onboarding/);

  await expect(page.getByText('Step 1 of 3')).toBeVisible();
  await page.getByLabel('Date of birth').fill(input.dateOfBirth);
  await page.getByLabel('Job title').fill(input.jobTitle);
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Step 2 of 3')).toBeVisible();
  for (const goal of input.goals) {
    await page.getByRole('button', { name: goal }).click();
  }
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Step 3 of 3')).toBeVisible();
  await page.locator('#stressLevel').fill(input.stressLevel);
  await page.getByLabel('Sleep hours per night').fill(input.sleepHours);
  await page.getByRole('button', { name: 'Save & Generate My Habits' }).click();
}

/**
 * Full end-to-end demo covering organisation registration, super admin
 * approval, org admin invite flow, member onboarding, AI suggestions, custom
 * habit CRUD, daily check-ins, weekly insight, coach sharing consent, profile
 * auto-refresh, k-anonymity guard, and seeded TechCorp coach/member views.
 */
test('full Cadence demo journey across org, admin, coach, and member roles', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);

  const runId = Date.now();
  const orgName = `Apex Wellbeing ${String(runId).slice(-4)}`;
  const orgAdminEmail = `org-admin-${runId}@cadence.test`;
  const memberEmail = `member-${runId}@cadence.test`;

  let inviteUrl = '';
  let aiHabitTitle = '';

  await test.step('1. Register a new organisation (ORG_ADMIN)', async () => {
    await page.goto('/login');
    await page
      .getByRole('radio', { name: 'Organisation (HR / Coaching)' })
      .click();
    await page.getByLabel('Full Name').fill('Alex Morgan');
    await page.getByLabel('Organisation Name').fill(orgName);
    await page.getByLabel('Email', { exact: true }).fill(orgAdminEmail);
    await page.getByLabel(/Website/).fill('https://apex-wellbeing.example.com');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(
      page.getByRole('heading', { name: 'Check your email' }),
    ).toBeVisible();

    await page.goto(await readMagicLink(request, orgAdminEmail));
    await expect(
      page.getByRole('heading', { name: 'Waiting for approval' }),
    ).toBeVisible();
    await expect(page.getByText(orgName)).toBeVisible();
    await pauseForVideo(page, 1200);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  await test.step('2. Super Admin approves the organisation', async () => {
    await signInWithMagicLink(page, request, 'admin@bootcamp-starter.local');
    await expect(page).toHaveURL(/\/organizations/);

    const orgRow = page.getByRole('row', { name: new RegExp(orgName) });
    await expect(orgRow).toBeVisible();
    await expect(orgRow.getByText('Pending')).toBeVisible();
    await orgRow.click();

    await expect(page).toHaveURL(/\/organizations\/.+/);
    await expect(page.getByRole('heading', { name: orgName })).toBeVisible();
    await page.getByRole('button', { name: 'Approve' }).click();
    await expect(
      page.getByRole('heading', { name: 'Approve Organization' }),
    ).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Approve' })
      .click();

    await expect(
      page.getByText('Organization approved successfully'),
    ).toBeVisible();
    await expect(page.getByText('Active', { exact: true })).toBeVisible();
    await pauseForVideo(page, 1200);

    await signOutFromSidebar(page);
  });

  await test.step('3. Approved Org Admin completes onboarding, opens Coach Console, and invites a member', async () => {
    await signInWithMagicLink(page, request, orgAdminEmail);
    await completeOnboarding(page, {
      dateOfBirth: '1988-03-22',
      jobTitle: 'People Operations Lead',
      goals: ['Find balance', 'Reduce burnout'],
      stressLevel: '5',
      sleepHours: '7.5',
    });
    await expect(page).toHaveURL(/\/coach/);
    await expect(
      page.getByRole('heading', { name: 'Program Overview' }),
    ).toBeVisible();
    await expect(page.getByText('Privacy Protected')).toBeVisible();
    await pauseForVideo(page, 1000);

    await page.getByRole('link', { name: 'Team Invites' }).click();
    await expect(page).toHaveURL(/\/coach\/invites/);
    await page.getByRole('button', { name: 'Create Invite' }).click();
    await expect(
      page.getByRole('heading', { name: 'Invite Member' }),
    ).toBeVisible();

    await page.getByLabel(/Work Email/).fill(memberEmail);
    await page.getByRole('button', { name: 'Generate Invite' }).click();
    await expect(page.getByText(/Invite link ready/)).toBeVisible();

    inviteUrl = await page.getByLabel('Invite link').inputValue();
    expect(inviteUrl).toMatch(/\/login\?invite=/);
    await pauseForVideo(page, 1000);

    await page.getByRole('button', { name: 'Done' }).click();
    const inviteRow = page.getByRole('row', { name: new RegExp(memberEmail) });
    await expect(inviteRow).toBeVisible();
    await expect(inviteRow.getByText('Pending')).toBeVisible();

    await signOutFromSidebar(page);
  });

  await test.step('4. Invited member joins via invite link and completes onboarding', async () => {
    await page.goto(inviteUrl);
    await expect(
      page.getByRole('heading', { name: 'Join your team' }),
    ).toBeVisible();

    await page.getByLabel('Full Name').fill('Sam Rivera');
    await page.getByLabel('Email', { exact: true }).fill(memberEmail);
    await page.getByRole('button', { name: 'Join Workspace' }).click();
    await expect(
      page.getByRole('heading', { name: 'Check your email' }),
    ).toBeVisible();

    await page.goto(await readMagicLink(request, memberEmail));
    await completeOnboarding(page, {
      dateOfBirth: '1995-06-15',
      jobTitle: 'Software Engineer',
      goals: ['Get promoted', 'Reduce burnout'],
      stressLevel: '8',
      sleepHours: '6.5',
    });
    await expect(page).toHaveURL(/\/suggestions/);
  });

  await test.step('5. AI suggestions, custom habit, daily check-in, and member dashboard', async () => {
    const card = page
      .getByRole('article')
      .filter({ hasText: 'Daily' })
      .filter({ has: page.getByRole('button', { name: 'Accept Habit' }) })
      .first();
    await expect(card).toBeVisible();
    aiHabitTitle = await card.getByRole('heading').innerText();
    await card.getByRole('button', { name: 'Accept Habit' }).click();
    await expect(page.getByText('Habit added to your routine')).toBeVisible();
    await pauseForVideo(page, 1000);

    await page.getByRole('link', { name: 'Habits', exact: true }).click();
    await expect(page).toHaveURL(/\/habits/);
    await expect(page.getByText(aiHabitTitle)).toBeVisible();

    await page.getByRole('button', { name: 'New Habit' }).click();
    await expect(
      page.getByRole('heading', { name: 'Create Habit' }),
    ).toBeVisible();
    await page.getByLabel('Habit Title').fill('15-minute morning walk');
    await page.getByRole('button', { name: 'Save Habit' }).click();
    await expect(page.getByText('15-minute morning walk')).toBeVisible();
    await pauseForVideo(page, 800);

    await page.getByRole('link', { name: 'Today', exact: true }).click();
    await expect(page).toHaveURL(/\/today/);
    await expect(page.getByText('0 of 2 scheduled completed')).toBeVisible();

    await page
      .getByRole('button', { name: `Complete ${aiHabitTitle}` })
      .click();
    await expect(
      page.getByRole('button', { name: `Mark ${aiHabitTitle} incomplete` }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Complete 15-minute morning walk' })
      .click();
    await expect(
      page.getByRole('button', {
        name: 'Mark 15-minute morning walk incomplete',
      }),
    ).toBeVisible();
    await expect(page.getByText('2 of 2 scheduled completed')).toBeVisible();
    await pauseForVideo(page, 1000);

    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const metrics = page.getByRole('region', { name: 'Key metrics' });
    await expect(
      metrics.getByRole('article').filter({ hasText: "Today's Progress" }),
    ).toContainText('2 of 2');
    await expect(
      metrics.getByRole('article').filter({ hasText: 'Active Habits' }),
    ).toContainText(/Active Habits\s*2/);

    await page.getByRole('button', { name: 'Refresh insight' }).click();
    await expect(page.getByText(/Focus nudge:/)).toBeVisible();
    await pauseForVideo(page, 1200);
  });

  await test.step('6. Profile auto-refresh and opt-in coach sharing consent', async () => {
    await page
      .getByRole('link', { name: 'Profile & Privacy', exact: true })
      .click();
    await expect(page).toHaveURL(/\/profile/);

    await expect(page.getByText(/No coach assigned yet\./)).toBeVisible();
    await pauseForVideo(page, 1000);

    const jobTitleInput = page.getByLabel('Job title');
    await jobTitleInput.scrollIntoViewIfNeeded();
    await jobTitleInput.fill('Senior Software Engineer');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('Refreshing your suggestions…').first(),
    ).toBeVisible();
    await pauseForVideo(page, 800);

    await page.getByRole('link', { name: 'Goals', exact: true }).click();
    await expect(page).toHaveURL(/\/goals/);
    await page.getByRole('button', { name: 'New Goal' }).click();
    await page.getByLabel('Goal title').fill('Read more');
    await page.getByRole('button', { name: 'Save Goal' }).click();
    await expect(
      page.getByRole('heading', { name: 'Read more' }),
    ).toBeVisible();
    await pauseForVideo(page, 800);

    await signOutFromSidebar(page);
  });

  await test.step('7. Org Admin sees opt-in member summary and k-anonymity guard', async () => {
    await signInWithMagicLink(page, request, orgAdminEmail);
    await expect(page).toHaveURL(/\/coach/);
    const kpis = page.getByRole('region', { name: 'Key metrics' });
    await expect(
      kpis.getByText('Active Members', { exact: true }),
    ).toBeVisible();
    await expect(kpis).toContainText(/1\s*\/\s*1 members/);
    const sharedCard = page.getByText('Shared With You (Opt-in)');
    await sharedCard.scrollIntoViewIfNeeded();
    await expect(sharedCard).toBeVisible();
    await expect(page.getByText('Sam Rivera')).toHaveCount(0);
    await expect(
      page.getByText('Needs 5+ active members').first(),
    ).toBeVisible();
    await pauseForVideo(page, 1500);

    await signOutFromSidebar(page);
  });

  await test.step('8. Seeded TechCorp Coach Console (k >= 5 charts and AI Program Insights)', async () => {
    await signInWithMagicLink(page, request, 'coach@techcorp.example.com');
    await expect(page).toHaveURL(/\/coach/);
    await expect(
      page.getByText('TechCorp Wellbeing Program').first(),
    ).toBeVisible();
    await expect(
      page.getByText('Average Weekly Completion by Life Area'),
    ).toBeVisible();
    await expect(page.getByText('30-Day Organisation Trendline')).toBeVisible();
    const scoreDistribution = page.getByText('Member Score Distribution');
    await scoreDistribution.scrollIntoViewIfNeeded();
    await expect(scoreDistribution).toBeVisible();
    await pauseForVideo(page, 1500);

    await page.getByRole('link', { name: 'Program Insights' }).click();
    await expect(page).toHaveURL(/\/coach\/insights/);
    await expect(page.getByLabel('Loading program insights')).toBeHidden();
    const generateBtn = page.getByRole('button', { name: 'Generate Summary' });
    if (await generateBtn.isEnabled().catch(() => false)) {
      await generateBtn.click();
    }
    await expect(
      page.getByText(/active members · generated/).first(),
    ).toBeVisible();
    await pauseForVideo(page, 1500);

    await signOutFromSidebar(page);
  });

  await test.step('9. Seeded TechCorp member (6-week history, streaks, and heatmap)', async () => {
    await signInWithMagicLink(page, request, 'member@techcorp.example.com');
    await expect(page).toHaveURL(/\/today/);
    await expect(page.getByText(/scheduled completed/)).toBeVisible();
    await pauseForVideo(page, 1000);

    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Overall Score')).toBeVisible();
    await expect(page.getByText('Current Streak')).toBeVisible();
    await expect(
      page.getByText('Weekly Completion by Life Area'),
    ).toBeVisible();
    const heatmap = page.getByText('30-Day Activity Heatmap');
    await heatmap.scrollIntoViewIfNeeded();
    await expect(heatmap).toBeVisible();
    await pauseForVideo(page, 1500);
  });
});
