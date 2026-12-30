import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, type AiJob, type User, type UserProfile } from '@repo/db';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { PrismaService } from '../database/prisma.service';
import { ProfilesService } from './profiles.service';
import { computeTriggerHash } from './trigger-hash';

const ORG = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const user: User = {
  id: ID,
  organizationId: ORG,
  email: 'profile@example.com',
  name: 'Profile member',
  role: 'MEMBER',
  isConfirmed: true,
  timezone: 'UTC',
  sidebarColor: 'GREEN',
  onboardingCompleted: false,
  createdAt: new Date(),
  updatedAt: new Date(),
};
const profile: UserProfile = {
  id: '33333333-3333-4333-8333-333333333333',
  organizationId: ORG,
  userId: ID,
  dateOfBirth: new Date('1998-01-10T00:00:00Z'),
  jobTitle: 'Designer',
  goals: ['Read more', 'Stay active'],
  stressLevel: 4,
  sleepHours: new Prisma.Decimal('7.25'),
  bio: null,
  phoneNumber: null,
  street1: null,
  street2: null,
  city: null,
  state: null,
  postalCode: null,
  country: null,
  profilePictureUrl: null,
  triggerHash: computeTriggerHash({
    jobTitle: 'Designer',
    goals: ['Read more', 'Stay active'],
    stressLevel: 4,
  }),
  createdAt: new Date(),
  updatedAt: new Date(),
};
const job: AiJob = {
  id: '44444444-4444-4444-8444-444444444444',
  organizationId: ORG,
  userId: ID,
  jobType: 'RECOMMENDATIONS',
  idempotencyKey: `${ID}-${profile.triggerHash}`,
  payload: { triggerHash: profile.triggerHash },
  result: null,
  status: 'QUEUED',
  bullmqJobId: null,
  attempts: 0,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  processedAt: null,
};

describe('ProfilesService', () => {
  const tx = {
    organizationMembership: {
      findFirst: jest.fn(),
      updateMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.OrganizationMembershipUpdateManyArgs]
      >(),
    },
    user: {
      findUnique: jest.fn<Promise<User | null>, [Prisma.UserFindUniqueArgs]>(),
      findUniqueOrThrow: jest.fn<
        Promise<User>,
        [Prisma.UserFindUniqueOrThrowArgs]
      >(),
      update: jest.fn<Promise<User>, [Prisma.UserUpdateArgs]>(),
    },
    userProfile: {
      findFirst: jest.fn<
        Promise<UserProfile | null>,
        [Prisma.UserProfileFindFirstArgs]
      >(),
      upsert: jest.fn<Promise<UserProfile>, [Prisma.UserProfileUpsertArgs]>(),
    },
    aiJob: {
      findFirst: jest.fn<Promise<AiJob | null>, [Prisma.AiJobFindFirstArgs]>(),
    },
    goal: {
      findMany: jest.fn<
        Promise<Array<{ id: string; title: string }>>,
        [Prisma.GoalFindManyArgs]
      >(),
      updateMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.GoalUpdateManyArgs]
      >(),
      create: jest.fn(),
    },
  };
  const db = tx as unknown as Prisma.TransactionClient;
  const prisma = {
    withTenantContext: jest.fn(
      (
        _caller: User,
        fn: (client: Prisma.TransactionClient) => Promise<unknown>,
      ) => fn(db),
    ),
  };
  const jobs = {
    reserve: jest.fn<
      ReturnType<AiJobsService['reserve']>,
      Parameters<AiJobsService['reserve']>
    >(),
    enqueue: jest.fn<
      ReturnType<AiJobsService['enqueue']>,
      Parameters<AiJobsService['enqueue']>
    >(),
  };
  let service: ProfilesService;

  beforeEach(() => {
    jest.clearAllMocks();
    tx.organizationMembership.findFirst.mockResolvedValue({ id: 'mem-1' });
    tx.organizationMembership.updateMany.mockResolvedValue({ count: 1 });
    tx.user.findUnique.mockResolvedValue(user);
    tx.user.findUniqueOrThrow.mockResolvedValue(user);
    tx.user.update.mockResolvedValue(user);
    tx.userProfile.findFirst.mockResolvedValue(profile);
    tx.userProfile.upsert.mockResolvedValue(profile);
    tx.aiJob.findFirst.mockResolvedValue(null);
    tx.goal.findMany.mockResolvedValue([]);
    tx.goal.updateMany.mockResolvedValue({ count: 0 });
    tx.goal.create.mockResolvedValue({ id: 'goal-1' });
    jobs.reserve.mockResolvedValue(job);
    jobs.enqueue.mockResolvedValue(job);
    service = new ProfilesService(
      prisma as unknown as PrismaService,
      jobs as unknown as AiJobsService,
    );
  });

  it('returns private fields with date-only DOB and numeric sleep, scoped to the caller', async () => {
    expect(await service.get(user)).toMatchObject({
      dateOfBirth: '1998-01-10',
      sleepHours: 7.25,
      timezone: 'UTC',
      onboardingCompleted: false,
    });
    expect(tx.userProfile.findFirst).toHaveBeenCalledWith({
      where: { organizationId: ORG, userId: ID },
    });
    expect(tx.organizationMembership.findFirst).toHaveBeenCalledWith({
      where: { organizationId: ORG, userId: ID, status: 'ACTIVE' },
      select: { id: true },
    });
    expect(tx.user.findUnique).toHaveBeenCalledWith({
      where: { id: ID },
    });
  });

  it('returns an unfinished profile without creating a row on GET', async () => {
    tx.userProfile.findFirst.mockResolvedValue(null);
    expect(await service.get(user)).toMatchObject({
      jobTitle: null,
      goals: [],
      stressLevel: null,
      sleepHours: null,
      onboardingCompleted: false,
    });
    expect(tx.userProfile.upsert).not.toHaveBeenCalled();
  });

  it.each([
    { jobTitle: 'Engineer' },
    { goals: ['Learn French'] },
    { stressLevel: 5 },
  ])(
    'reserves and enqueues only when a coaching trigger changes',
    async (body) => {
      const hash = computeTriggerHash({ ...profile, ...body });
      expect(await service.update(user, body)).toMatchObject({
        refreshQueued: true,
      });
      expect(jobs.reserve).toHaveBeenCalledWith(
        'RECOMMENDATIONS',
        ORG,
        ID,
        { triggerHash: hash },
        `rec-${ORG}-${ID}-${hash}`,
        db,
      );
      expect(jobs.enqueue).toHaveBeenCalledWith(
        'RECOMMENDATIONS',
        ORG,
        ID,
        { triggerHash: hash },
        `rec-${ORG}-${ID}-${hash}`,
      );
      expect(tx.userProfile.upsert.mock.lastCall![0].where).toEqual({
        userId_organizationId: { organizationId: ORG, userId: ID },
      });
      expect(prisma.withTenantContext.mock.invocationCallOrder[0]).toBeLessThan(
        jobs.enqueue.mock.invocationCallOrder[0]!,
      );
    },
  );

  it.each([
    { jobTitle: '  DESIGNER  ', goals: [' stay ACTIVE ', ' READ MORE '] },
    { bio: 'A new bio' },
    { sleepHours: 0 },
    { phoneNumber: '+961123456' },
    { dateOfBirth: '1999-01-01' },
    { timezone: 'Asia/Beirut' },
  ])(
    'does not enqueue for equivalent triggers or unrelated edits',
    async (body) => {
      expect(await service.update(user, body)).toMatchObject({
        refreshQueued: false,
      });
      expect(jobs.reserve).not.toHaveBeenCalled();
      expect(jobs.enqueue).not.toHaveBeenCalled();
    },
  );

  it('does not touch Goal rows or profile goals when saving profile details without goals', async () => {
    expect(
      await service.update(user, {
        bio: 'New bio',
        phoneNumber: '+15551234',
        jobTitle: 'Designer',
        stressLevel: 4,
      }),
    ).toMatchObject({
      refreshQueued: false,
    });
    expect(tx.goal.findMany).not.toHaveBeenCalled();
    expect(tx.goal.updateMany).not.toHaveBeenCalled();
    expect(tx.goal.create).not.toHaveBeenCalled();
    expect(tx.userProfile.upsert.mock.lastCall![0].update).not.toHaveProperty(
      'goals',
    );
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('preserves existing profile goals when jobTitle and stressLevel change without goals', async () => {
    const hash = computeTriggerHash({
      jobTitle: 'Staff Engineer',
      goals: profile.goals,
      stressLevel: 2,
    });
    expect(
      await service.update(user, {
        jobTitle: 'Staff Engineer',
        stressLevel: 2,
      }),
    ).toMatchObject({
      refreshQueued: true,
    });
    expect(tx.goal.findMany).not.toHaveBeenCalled();
    expect(tx.goal.updateMany).not.toHaveBeenCalled();
    expect(tx.goal.create).not.toHaveBeenCalled();
    expect(tx.userProfile.upsert.mock.lastCall![0].update).not.toHaveProperty(
      'goals',
    );
    expect(jobs.reserve).toHaveBeenCalledWith(
      'RECOMMENDATIONS',
      ORG,
      ID,
      { triggerHash: hash },
      `rec-${ORG}-${ID}-${hash}`,
      db,
    );
  });

  it('initializes a missing hash without refreshing for an unrelated edit', async () => {
    tx.userProfile.findFirst.mockResolvedValue({
      ...profile,
      triggerHash: null,
    });
    expect(await service.update(user, { bio: 'Updated' })).toMatchObject({
      refreshQueued: false,
    });
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('completes onboarding and requests a refresh even for unchanged triggers', async () => {
    tx.user.findUniqueOrThrow.mockResolvedValue({
      ...user,
      timezone: 'Asia/Beirut',
      onboardingCompleted: true,
    });
    const result = await service.completeOnboarding(user, {
      dateOfBirth: '1998-01-10',
      jobTitle: 'Designer',
      goals: profile.goals,
      stressLevel: 4,
      sleepHours: 7.25,
      timezone: 'Asia/Beirut',
    });
    expect(result).toMatchObject({
      refreshQueued: true,
      profile: { timezone: 'Asia/Beirut', onboardingCompleted: true },
    });
    expect(
      tx.organizationMembership.updateMany.mock.lastCall![0],
    ).toMatchObject({
      where: { userId: ID, organizationId: ORG, status: 'ACTIVE' },
    });
    expect(tx.user.update.mock.lastCall![0]).toMatchObject({
      where: { id: ID },
      data: { timezone: 'Asia/Beirut', onboardingCompleted: true },
    });
    expect(jobs.reserve).toHaveBeenCalledTimes(1);
  });

  it('repairs a reserved but unpublished refresh when the same update is retried', async () => {
    jobs.enqueue.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(
      service.update(user, { jobTitle: 'Engineer' }),
    ).rejects.toThrow(ServiceUnavailableException);
    tx.userProfile.findFirst.mockResolvedValue({
      ...profile,
      jobTitle: 'Engineer',
      triggerHash: computeTriggerHash({ ...profile, jobTitle: 'Engineer' }),
    });
    tx.aiJob.findFirst.mockResolvedValue(job);
    expect(await service.update(user, { jobTitle: 'Engineer' })).toMatchObject({
      refreshQueued: true,
    });
    expect(jobs.reserve).toHaveBeenCalledTimes(1);
    expect(jobs.enqueue).toHaveBeenCalledTimes(2);
  });

  it('does not report a deduplicated terminal job as queued', async () => {
    jobs.enqueue.mockResolvedValue({ ...job, status: 'SUCCEEDED' });
    expect(await service.update(user, { stressLevel: 5 })).toMatchObject({
      refreshQueued: false,
    });
  });

  it('does not publish when the transactional job reservation fails', async () => {
    jobs.reserve.mockRejectedValueOnce(new Error('Database unavailable'));
    await expect(service.update(user, { stressLevel: 5 })).rejects.toThrow(
      'Database unavailable',
    );
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('rejects platform accounts and stale tenant membership without accessing a profile', async () => {
    await expect(
      service.get({ ...user, organizationId: null, role: 'SUPER_ADMIN' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.update({ ...user, organizationId: null }, { bio: 'Updated' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.withTenantContext).not.toHaveBeenCalled();
    tx.organizationMembership.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.update(user, { bio: 'Updated' })).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.userProfile.findFirst).not.toHaveBeenCalled();
  });
});
