import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type PlaywrightWorkerArgs,
} from '@playwright/test';
import type {
  HabitListResponse,
  SharingConsentResponse,
  UserResponse,
} from '@repo/contracts';
import { readMagicLink, snapshotMailpitMessageIds } from './mailpit';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const COACH_EMAIL = 'coach@techcorp.example.com';
/** Everyone the seed puts in the TechCorp Wellbeing Program. */
const MEMBER_EMAILS = [
  'member@techcorp.example.com',
  ...[2, 3, 4, 5, 6, 7, 8].map((n) => `member${n}@techcorp.example.com`),
];

interface MemberSecrets {
  readonly name: string;
  readonly email: string;
  readonly isSharing: boolean;
  readonly habitTitles: string[];
}

async function getJson<T>(api: APIRequestContext, path: string): Promise<T> {
  const response = await api.get(`${API_URL}${path}`);
  expect(response.ok(), `GET ${path} → ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

/** Signs in as the member and reads what only they may see. */
async function readMemberSecrets(
  playwright: PlaywrightWorkerArgs['playwright'],
  email: string,
): Promise<MemberSecrets> {
  const api = await playwright.request.newContext();
  try {
    const existingIds = await snapshotMailpitMessageIds(api, email);
    await api.post(`${API_URL}/auth/magic-link`, { data: { email } });
    const link = new URL(await readMagicLink(api, email, existingIds));
    const verified = await api.post(`${API_URL}/auth/magic-link/verify`, {
      data: { token: link.searchParams.get('token') },
    });
    expect(verified.ok(), `Sign in as ${email}`).toBe(true);

    const user = await getJson<UserResponse>(api, '/auth/me');
    const consent = await getJson<SharingConsentResponse>(
      api,
      '/profile/sharing-consent',
    );
    const active = await getJson<HabitListResponse>(api, '/habits');
    const archived = await getJson<HabitListResponse>(
      api,
      '/habits?archived=true',
    );
    return {
      name: user.name!,
      email,
      isSharing: consent.scope !== 'NONE',
      habitTitles: [...active.habits, ...archived.habits].map((h) => h.title),
    };
  } finally {
    await api.dispose();
  }
}

/** Records the body of every page and API response the browser receives. */
function recordResponses(page: Page): () => Promise<string[]> {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    const type = response.request().resourceType();
    if (!['document', 'fetch', 'xhr'].includes(type)) return;
    // Redirects and aborted requests have no body to read
    bodies.push(
      response.text().then(
        (text) => `${response.url()}\n${text}`,
        () => '',
      ),
    );
  });
  return () => Promise.all(bodies);
}

/**
 * The coach console shows averages only. Everything the coach's browser
 * receives, on screen or in a response, is searched for the members' private
 * data, so a leak fails here even when the page does not display it.
 */
test('a coach never receives private member data', async ({
  page,
  playwright,
  request,
}) => {
  test.setTimeout(180_000);
  const members =
    await test.step('Collect the private data of every TechCorp member', () =>
      Promise.all(
        MEMBER_EMAILS.map((email) => readMemberSecrets(playwright, email)),
      ));
  const sharing = members.filter((member) => member.isSharing);
  const hidden = members.filter((member) => !member.isSharing);
  const habitTitles = members.flatMap((member) => member.habitTitles);
  // Without these there would be nothing to find, and the test would prove nothing
  expect(sharing.length).toBeGreaterThan(0);
  expect(hidden.length).toBeGreaterThan(0);
  expect(habitTitles.length).toBeGreaterThan(0);

  const receivedResponses = recordResponses(page);
  const screens: string[] = [];

  await test.step('Open every coach page', async () => {
    const existingIds = await snapshotMailpitMessageIds(request, COACH_EMAIL);
    await request.post(`${API_URL}/auth/magic-link`, {
      data: { email: COACH_EMAIL },
    });
    await page.goto(await readMagicLink(request, COACH_EMAIL, existingIds));

    await expect(page).toHaveURL(/\/coach$/);
    await expect(page.getByText('Shared With You (Opt-in)')).toBeVisible();
    await expect(page.getByText(sharing[0]!.name)).toBeVisible();
    screens.push(await page.content());

    await page.getByRole('link', { name: 'Program Insights' }).click();
    await expect(page).toHaveURL(/\/coach\/insights/);
    await expect(page.getByLabel('Loading program insights')).toBeHidden();
    await page.waitForLoadState('networkidle');
    screens.push(await page.content());

    await page.getByRole('link', { name: 'Team Invites' }).click();
    await expect(page).toHaveURL(/\/coach\/invites/);
    await expect(
      page.getByRole('button', { name: 'Create Invite' }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    screens.push(await page.content());
  });

  await test.step('Search everything the coach received', async () => {
    const received = [...screens, ...(await receivedResponses())];
    const contains = (secret: string) =>
      received.some((text) =>
        text.toLowerCase().includes(secret.toLowerCase()),
      );

    // The recording works: it holds the dashboard, with the members who opted in
    expect(
      received.some((text) =>
        text.startsWith(`${API_URL}/dashboard/organization`),
      ),
    ).toBe(true);
    for (const { name } of sharing) expect(contains(name), name).toBe(true);

    const privateData = [
      ...hidden.flatMap(({ name, email }) => [name, email]),
      // Sharing a summary never shares the email or the habits behind it
      ...sharing.map(({ email }) => email),
      ...habitTitles,
    ];
    expect(privateData.filter(contains)).toEqual([]);
  });
});
