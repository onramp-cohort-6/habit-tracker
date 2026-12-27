import { createHash } from 'node:crypto';
import type { Faker } from '@faker-js/faker' with {
  'resolution-mode': 'import',
};
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client';
import {
  DAY_MS,
  GOALS,
  HABIT_IDEAS,
  frequencyConfig,
  isScheduled,
  loadFaker,
  randomFrequency,
  type DemoFrequency,
} from './demo-data';

/**
 * Demo data for the "Run the demo" walkthrough (README, Docs/demo-script.md).
 *
 * Fills the TechCorp Wellbeing Program with members, profiles, habits, ~6 weeks
 * of check-ins and a few sharing consents, so the coach console clears its
 * 5-member privacy threshold, and gives the personal user their own history.
 *
 * Part of `npm run db:seed`, so it is additive and safe to re-run: it creates
 * what is missing, tops check-ins up to today, and never deletes anything.
 */

const COACH_ORG_ADMIN_EMAIL = 'admin@techcorp.example.com';
const TECHCORP_DOMAIN = 'techcorp.example.com';
const GENERATED_MEMBER_COUNT = 7; // plus Maya: 8 members
const HISTORY_DAYS = 42;
const FAKER_SEED = 20261225;

const DAILY: DemoFrequency = {
  frequencyType: 'DAILY',
  days: null,
  target: null,
};
const WEEKDAYS: DemoFrequency = {
  frequencyType: 'WEEKDAYS',
  days: null,
  target: null,
};

interface HabitSeed {
  areaKey: string;
  title: string;
  frequency: DemoFrequency;
  /** Chance (0..1) that a scheduled day was completed. */
  consistency: number;
  /** No check-ins in the last 7 days. */
  lapsed?: boolean;
}

interface PersonSeed {
  email: string;
  profile: {
    jobTitle: string;
    goals: string[];
    stressLevel: number;
    sleepHours: number;
    dateOfBirth: Date;
  };
  habits: HabitSeed[];
  /** Leave today empty, so the demo can check in live. */
  leaveTodayOpen?: boolean;
  sharesSummary?: boolean;
}

const MAYA: PersonSeed = {
  email: `member@${TECHCORP_DOMAIN}`,
  profile: {
    jobTitle: 'Product Designer',
    goals: ['Reduce burnout', 'Improve sleep', 'Read more'],
    stressLevel: 7,
    sleepHours: 6.5,
    dateOfBirth: new Date('1994-04-12'),
  },
  habits: [
    {
      areaKey: 'career',
      title: 'Plan tomorrow in 5 minutes',
      frequency: DAILY,
      consistency: 0.85,
    },
    {
      areaKey: 'health',
      title: 'Walk 8,000 steps',
      frequency: DAILY,
      consistency: 0.8,
    },
    {
      // Missed all week: checking it in triggers an AI adjustment suggestion
      areaKey: 'health',
      title: 'Lights out by 23:00',
      frequency: DAILY,
      consistency: 0.5,
      lapsed: true,
    },
    {
      areaKey: 'social',
      title: 'Message a friend',
      frequency: DAILY,
      consistency: 0.4,
    },
    {
      areaKey: 'learning',
      title: 'Read 20 pages',
      frequency: DAILY,
      consistency: 0.7,
    },
  ],
  leaveTodayOpen: true,
  sharesSummary: true,
};

const PAT: PersonSeed = {
  email: 'personal@example.com',
  profile: {
    jobTitle: 'Freelance Writer',
    goals: ['Exercise regularly', 'Learn a new skill'],
    stressLevel: 4,
    sleepHours: 7.5,
    dateOfBirth: new Date('1990-09-03'),
  },
  habits: [
    {
      areaKey: 'career',
      title: 'Deep work block (90 min)',
      frequency: WEEKDAYS,
      consistency: 0.75,
    },
    {
      areaKey: 'health',
      title: 'Stretch for 10 minutes',
      frequency: DAILY,
      consistency: 0.8,
    },
    {
      areaKey: 'learning',
      title: 'Practice a language for 15 minutes',
      frequency: DAILY,
      consistency: 0.6,
    },
  ],
  leaveTodayOpen: true,
};

/** Same input, same person: each member has their own Faker seed. */
function generateMember(
  faker: Faker,
  index: number,
): PersonSeed & { name: string } {
  faker.seed(FAKER_SEED + index);
  const consistency = faker.number.float({ min: 0.45, max: 0.95 });
  const areaKeys = faker.helpers.arrayElements(Object.keys(HABIT_IDEAS), {
    min: 3,
    max: 4,
  });
  return {
    email: `member${index + 2}@${TECHCORP_DOMAIN}`,
    name: `${faker.person.firstName()} ${faker.person.lastName()}`,
    profile: {
      jobTitle: faker.person.jobTitle(),
      goals: faker.helpers.arrayElements(GOALS, { min: 2, max: 4 }),
      stressLevel: faker.number.int({ min: 2, max: 9 }),
      sleepHours: faker.number.float({ min: 5, max: 9, fractionDigits: 1 }),
      dateOfBirth: faker.date.birthdate({
        mode: 'year',
        min: 1970,
        max: 2002,
      }),
    },
    habits: areaKeys.map((areaKey) => ({
      areaKey,
      title: faker.helpers.arrayElement(HABIT_IDEAS[areaKey]!),
      frequency: randomFrequency(faker),
      consistency,
      // One member stopped this week, so "inactive members" is not zero
      lapsed: index === GENERATED_MEMBER_COUNT - 1,
    })),
    sharesSummary: index < 2,
  };
}

/** Mirrors computeTriggerHash in apps/api, so seeded profiles can refresh. */
function triggerHash(profile: PersonSeed['profile']): string {
  const normalize = (value: string) =>
    value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return createHash('sha256')
    .update(
      JSON.stringify([
        normalize(profile.jobTitle),
        profile.goals.map(normalize).sort(),
        profile.stressLevel,
      ]),
    )
    .digest('hex');
}

/** The demo runs in a browser on this machine, so share its time zone. */
const localTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Today's local date as UTC midnight, the way check-in dates are stored. */
function localToday(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

async function seedPerson(
  prisma: PrismaClient,
  faker: Faker,
  person: PersonSeed,
  coachId: string | null = null,
): Promise<number> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email: person.email },
  });
  if (!user.organizationId) {
    throw new Error(`${person.email} has no organization. Seed it first.`);
  }
  const { organizationId } = user;
  const scope = { organizationId, userId: user.id };
  const today = localToday();

  if (!user.onboardingCompleted) {
    await prisma.user.update({
      where: { id: user.id },
      data: { onboardingCompleted: true, timezone: localTimezone },
    });
  }
  await prisma.userProfile.upsert({
    where: { userId_organizationId: scope },
    update: {},
    create: {
      ...scope,
      ...person.profile,
      triggerHash: triggerHash(person.profile),
    },
  });

  // Ensure first-class Goal rows exist for each seeded profile goal (idempotent)
  for (const title of person.profile.goals) {
    const existingGoal = await prisma.goal.findFirst({
      where: { ...scope, coachId: null, title },
      select: { id: true },
    });
    if (!existingGoal) {
      await prisma.goal.create({
        data: { ...scope, coachId: null, title },
      });
    }
  }

  let checkInCount = 0;
  for (const seed of person.habits) {
    let habit = await prisma.habit.findFirst({
      where: { ...scope, title: seed.title },
    });
    if (!habit) {
      const lifeArea = await prisma.lifeArea.findFirstOrThrow({
        where: { organizationId, key: seed.areaKey },
      });
      habit = await prisma.habit.create({
        data: {
          ...scope,
          lifeAreaId: lifeArea.id,
          title: seed.title,
          frequencyType: seed.frequency.frequencyType,
          frequencyConfig: frequencyConfig(seed.frequency),
          createdAt: new Date(today - (HISTORY_DAYS + 3) * DAY_MS),
        },
      });
    }
    if (habit.isArchived) continue;

    const checkIns: Prisma.HabitCheckInCreateManyInput[] = [];
    for (let daysAgo = 0; daysAgo < HISTORY_DAYS; daysAgo++) {
      if (daysAgo === 0 && person.leaveTodayOpen) continue;
      if (daysAgo < 7 && seed.lapsed) continue;
      const checkInDate = new Date(today - daysAgo * DAY_MS);
      if (!isScheduled(seed.frequency, checkInDate)) continue;
      // Seeded per habit and day, so a re-run makes the same choices
      const key = `${person.email}|${seed.title}|${checkInDate.toISOString()}`;
      faker.seed(createHash('sha256').update(key).digest().readUInt32BE(0));
      if (!faker.datatype.boolean(seed.consistency)) continue;
      checkIns.push({
        ...scope,
        habitId: habit.id,
        checkInDate,
        status: faker.datatype.boolean(0.94) ? 'COMPLETED' : 'SKIPPED',
      });
    }
    const { count } = await prisma.habitCheckIn.createMany({
      data: checkIns,
      skipDuplicates: true,
    });
    checkInCount += count;
  }

  // Only for members who never touched sharing, so a revoked consent stays so
  if (person.sharesSummary && coachId) {
    const consent = await prisma.sharingConsent.findFirst({
      where: { ...scope, coachId },
    });
    if (!consent) {
      await prisma.sharingConsent.create({
        data: {
          ...scope,
          coachId,
          scope: 'SUMMARY_ONLY',
          grantedAt: new Date(),
        },
      });
    }
  }
  return checkInCount;
}

export async function seedTechCorpProgram(prisma: PrismaClient) {
  console.log('Seeding the demo program...');
  const faker = await loadFaker();

  const organization = await prisma.organization.findFirstOrThrow({
    where: { createdBy: { email: COACH_ORG_ADMIN_EMAIL } },
  });

  const members = Array.from({ length: GENERATED_MEMBER_COUNT }, (_, index) =>
    generateMember(faker, index),
  );
  await prisma.user.createMany({
    data: members.map(({ email, name }) => ({
      email,
      name,
      role: 'MEMBER' as const,
      isConfirmed: true,
      organizationId: organization.id,
    })),
    skipDuplicates: true,
  });
  const seededMembers = await prisma.user.findMany({
    where: { email: { in: members.map((m) => m.email) } },
    select: { id: true },
  });
  await prisma.organizationMembership.createMany({
    data: seededMembers.map((m) => ({
      userId: m.id,
      organizationId: organization.id,
      role: 'MEMBER' as const,
      status: 'ACTIVE' as const,
    })),
    skipDuplicates: true,
  });

  // Staff have no habits to set up, so they skip the onboarding wizard
  await prisma.user.updateMany({
    where: {
      organizationId: organization.id,
      email: { in: [COACH_ORG_ADMIN_EMAIL, `coach@${TECHCORP_DOMAIN}`] },
    },
    data: { onboardingCompleted: true },
  });

  const coach = await prisma.user.findUnique({
    where: { email: `coach@${TECHCORP_DOMAIN}` },
    select: { id: true },
  });

  // Assign the TechCorp coach to all seeded TechCorp members (idempotent)
  if (coach) {
    const techCorpMembers = await prisma.organizationMembership.findMany({
      where: {
        organizationId: organization.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
      select: { userId: true },
    });
    for (const m of techCorpMembers) {
      await prisma.coachMemberAssignment.upsert({
        where: {
          organizationId_coachId_memberId: {
            organizationId: organization.id,
            coachId: coach.id,
            memberId: m.userId,
          },
        },
        update: {},
        create: {
          organizationId: organization.id,
          coachId: coach.id,
          memberId: m.userId,
        },
      });
    }
  }

  let checkInCount = 0;
  for (const person of [MAYA, ...members]) {
    checkInCount += await seedPerson(prisma, faker, person, coach?.id ?? null);
  }
  checkInCount += await seedPerson(prisma, faker, PAT, null);

  console.log(
    `  ${organization.name}: ${members.length + 1} members, ${checkInCount} new check-ins (including the personal user)`,
  );
}
