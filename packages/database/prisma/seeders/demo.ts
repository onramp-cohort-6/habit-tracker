/**
 * Demo data for local testing, generated with Faker (https://fakerjs.dev/).
 *
 *   npm run db:seed:demo            create (or recreate) the demo organization
 *   npm run db:seed:demo -- --clean remove it
 *
 * Creates one active ORGANIZATION with an org admin, a coach and 12 members,
 * each with habits across the four life areas, ~6 weeks of check-ins, a
 * profile, and a few sharing consents. Big enough (k >= 5) for the coach
 * console breakdowns. Everything is deterministic (faker.seed), and every
 * email is on demo.example.com, so dev login accepts it and it never targets
 * a real person. Safe to re-run: it removes the previous demo data first.
 */
import 'dotenv/config';
import type { Faker } from '@faker-js/faker' with {
  'resolution-mode': 'import',
};
import type {
  FrequencyType,
  Prisma,
  SharingScope,
} from '../../src/generated/prisma/client';
import { prisma } from '../../src/client';
import { createDefaultLifeAreas } from '../../src/life-areas';

// Faker is ESM-only; this seeder runs as CommonJS, so load it dynamically
let faker: Faker;

const DEMO_DOMAIN = 'demo.example.com';
const DEMO_SLUG = 'demo-wellbeing-program';
const MEMBER_COUNT = 12;
const HISTORY_DAYS = 42;
const DAY_MS = 86_400_000;

const HABIT_IDEAS: Record<string, string[]> = {
  career: [
    'Plan tomorrow in 5 minutes',
    'Deep work block (90 min)',
    'Clear inbox to zero',
    'Write a daily standup note',
    'Learn one keyboard shortcut',
  ],
  health: [
    'Walk 8,000 steps',
    'Drink 2L of water',
    'Stretch for 10 minutes',
    'Lights out by 23:00',
    'Strength training session',
  ],
  social: [
    'Message a friend',
    'Lunch away from the desk with a colleague',
    'Call family',
    'Thank someone for their help',
  ],
  learning: [
    'Read 20 pages',
    'Practice a language for 15 minutes',
    'Watch one conference talk',
    'Write a short learning journal entry',
  ],
};

const GOALS = [
  'Reduce burnout',
  'Get promoted',
  'Read more',
  'Improve sleep',
  'Exercise regularly',
  'Spend more time with family',
  'Learn a new skill',
  'Eat healthier',
];

const TIMEZONES = ['UTC', 'Asia/Beirut', 'Europe/London', 'America/New_York'];

type DemoFrequency =
  | { frequencyType: 'DAILY' | 'WEEKDAYS'; days: null; target: null }
  | { frequencyType: 'CUSTOM_DAYS'; days: number[]; target: null }
  | { frequencyType: 'X_PER_WEEK'; days: null; target: number };

function randomFrequency(): DemoFrequency {
  const type = faker.helpers.weightedArrayElement<FrequencyType>([
    { weight: 4, value: 'DAILY' },
    { weight: 2, value: 'WEEKDAYS' },
    { weight: 2, value: 'CUSTOM_DAYS' },
    { weight: 2, value: 'X_PER_WEEK' },
  ]);
  if (type === 'CUSTOM_DAYS') {
    const days = faker.helpers
      .arrayElements([1, 2, 3, 4, 5, 6, 7], { min: 2, max: 4 })
      .sort((a, b) => a - b);
    return { frequencyType: type, days, target: null };
  }
  if (type === 'X_PER_WEEK') {
    return {
      frequencyType: type,
      days: null,
      target: faker.number.int({ min: 2, max: 5 }),
    };
  }
  return { frequencyType: type, days: null, target: null };
}

function frequencyConfig(
  frequency: DemoFrequency,
): Prisma.InputJsonValue | undefined {
  if (frequency.frequencyType === 'CUSTOM_DAYS')
    return { days: frequency.days };
  if (frequency.frequencyType === 'X_PER_WEEK') {
    return { target: frequency.target };
  }
  return undefined;
}

/** ISO weekday 1 (Mon) .. 7 (Sun) of a UTC-midnight date. */
const isoWeekday = (date: Date) => ((date.getUTCDay() + 6) % 7) + 1;

function isScheduled(frequency: DemoFrequency, date: Date): boolean {
  const weekday = isoWeekday(date);
  switch (frequency.frequencyType) {
    case 'DAILY':
      return true;
    case 'WEEKDAYS':
      return weekday <= 5;
    case 'CUSTOM_DAYS':
      return frequency.days.includes(weekday);
    case 'X_PER_WEEK':
      // Spread the weekly target over the week
      return weekday <= frequency.target + 1;
  }
}

async function clean() {
  const users = await prisma.user.findMany({
    where: { email: { endsWith: `@${DEMO_DOMAIN}` } },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);
  const org = await prisma.organization.findUnique({
    where: { slug: DEMO_SLUG },
    select: { id: true },
  });

  // Delete the users first (their habits, check-ins and profiles cascade),
  // then the organization, which members reference
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  if (org) {
    await prisma.organization.deleteMany({ where: { id: org.id } });
  }

  console.log(
    `Removed demo data: ${org ? 1 : 0} organization, ${userIds.length} users`,
  );
}

async function seed() {
  faker.seed(20261220);
  await clean();

  const today = new Date();
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  const daysAgo = (n: number) => new Date(todayUtc - n * DAY_MS);

  const admin = await prisma.user.create({
    data: {
      email: `admin@${DEMO_DOMAIN}`,
      name: faker.person.fullName(),
      role: 'ORG_ADMIN',
      isConfirmed: true,
      onboardingCompleted: true,
    },
  });
  const org = await prisma.organization.create({
    data: {
      name: `${faker.company.name()} Wellbeing Program`,
      slug: DEMO_SLUG,
      type: 'ORGANIZATION',
      status: 'ACTIVE',
      createdById: admin.id,
    },
  });
  await prisma.user.update({
    where: { id: admin.id },
    data: { organizationId: org.id },
  });
  await createDefaultLifeAreas(prisma, org.id);
  const areas = await prisma.lifeArea.findMany({
    where: { organizationId: org.id, userId: null },
  });

  await prisma.user.create({
    data: {
      email: `coach@${DEMO_DOMAIN}`,
      name: faker.person.fullName(),
      role: 'COACH',
      isConfirmed: true,
      onboardingCompleted: true,
      organizationId: org.id,
    },
  });

  const usedEmails = new Set<string>();
  let habitCount = 0;
  let checkInCount = 0;
  const consents: { name: string; scope: SharingScope }[] = [];

  for (let i = 0; i < MEMBER_COUNT; i++) {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    let email = faker.internet
      .email({ firstName, lastName, provider: DEMO_DOMAIN })
      .toLowerCase();
    while (usedEmails.has(email)) {
      email = `${faker.string.alphanumeric(4).toLowerCase()}.${email}`;
    }
    usedEmails.add(email);

    const member = await prisma.user.create({
      data: {
        email,
        name: `${firstName} ${lastName}`,
        role: 'MEMBER',
        isConfirmed: true,
        onboardingCompleted: true,
        timezone: faker.helpers.arrayElement(TIMEZONES),
        organizationId: org.id,
      },
    });

    await prisma.userProfile.create({
      data: {
        userId: member.id,
        organizationId: org.id,
        dateOfBirth: faker.date.birthdate({ mode: 'age', min: 22, max: 60 }),
        jobTitle: faker.person.jobTitle(),
        goals: faker.helpers.arrayElements(GOALS, { min: 2, max: 4 }),
        stressLevel: faker.number.int({ min: 2, max: 9 }),
        sleepHours: faker.number.float({ min: 5, max: 9, fractionDigits: 1 }),
        bio: faker.person.bio(),
      },
    });

    // How consistent this member is, and whether they lapsed this week
    const consistency = faker.number.float({ min: 0.25, max: 0.95 });
    const inactiveThisWeek = i >= MEMBER_COUNT - 2;

    const memberAreas = faker.helpers.arrayElements(areas, { min: 2, max: 4 });
    for (const area of memberAreas) {
      const titles = faker.helpers.arrayElements(
        HABIT_IDEAS[area.key ?? ''] ?? ['Small daily step'],
        { min: 1, max: 2 },
      );
      for (const title of titles) {
        const frequency = randomFrequency();
        const habit = await prisma.habit.create({
          data: {
            organizationId: org.id,
            userId: member.id,
            lifeAreaId: area.id,
            title,
            notes: faker.datatype.boolean(0.3) ? faker.lorem.sentence() : null,
            frequencyType: frequency.frequencyType,
            frequencyConfig: frequencyConfig(frequency),
            createdAt: daysAgo(HISTORY_DAYS + 3),
          },
        });
        habitCount++;

        const checkIns: Prisma.HabitCheckInCreateManyInput[] = [];
        for (let d = 0; d < HISTORY_DAYS; d++) {
          if (d < 7 && inactiveThisWeek) continue;
          const date = daysAgo(d);
          if (!isScheduled(frequency, date)) continue;
          if (!faker.datatype.boolean(consistency)) continue;
          checkIns.push({
            organizationId: org.id,
            userId: member.id,
            habitId: habit.id,
            checkInDate: date,
            status: faker.datatype.boolean(0.92) ? 'COMPLETED' : 'SKIPPED',
            note: faker.datatype.boolean(0.15)
              ? faker.lorem.sentence({ min: 3, max: 8 })
              : null,
          });
        }
        await prisma.habitCheckIn.createMany({ data: checkIns });
        checkInCount += checkIns.length;
      }
    }

    // A few members opt in to sharing with their coach
    if (i < 3) {
      // SUMMARY_ONLY is the only scope the app offers (FULL_HABITS isn't yet)
      const scope: SharingScope = 'SUMMARY_ONLY';
      await prisma.sharingConsent.create({
        data: {
          organizationId: org.id,
          userId: member.id,
          scope,
          grantedAt: daysAgo(faker.number.int({ min: 1, max: 20 })),
        },
      });
      consents.push({ name: member.name, scope });
    }
  }

  console.log(`Seeded "${org.name}" (${DEMO_SLUG})`);
  console.log(
    `  ${MEMBER_COUNT} members, ${habitCount} habits, ${checkInCount} check-ins over ${HISTORY_DAYS} days`,
  );
  console.log(
    `  sharing: ${consents.map((c) => `${c.name} (${c.scope})`).join(', ')}`,
  );
  console.log(
    `  sign in (dev login): admin@${DEMO_DOMAIN}, coach@${DEMO_DOMAIN}, or any member email listed on /login`,
  );
}

const run = process.argv.includes('--clean') ? clean : seed;

import('@faker-js/faker')
  .then((module) => {
    faker = module.faker;
    return run();
  })
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
