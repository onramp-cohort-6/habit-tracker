import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { Queue, Job, JobsOptions } from 'bullmq';
import type { AiJob, User, Prisma } from '@repo/db';
import type { AiQueueJob, AiJobResponse } from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AiJobsService } from './ai-jobs.service';
import { AiCoachingProcessor } from './ai-coaching.processor';
import { AiHandlerRegistry } from './ai-handler-registry.service';
import { AI_JOB_OPTIONS } from './ai-coaching.constants';

const ORG = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const ID = '33333333-3333-4333-8333-333333333333';
type NewJob = Pick<
  AiJob,
  'organizationId' | 'userId' | 'jobType' | 'idempotencyKey' | 'payload'
>;

describe('AI job lifecycle', () => {
  let row: AiJob | null;
  let jobs: AiJobsService;
  const prisma = {
    aiJob: {
      createMany: jest.fn<
        Promise<{ count: number }>,
        [{ data: NewJob; skipDuplicates: boolean }]
      >(),
      findFirst: jest.fn<
        Promise<AiJob | null>,
        [{ where: Prisma.AiJobWhereInput }]
      >(),
      updateMany: jest.fn<
        Promise<{ count: number }>,
        [{ where: Prisma.AiJobWhereInput; data: Partial<AiJob> }]
      >(),
      findMany: jest.fn<Promise<AiJobResponse[]>, [Prisma.AiJobFindManyArgs]>(),
    },
    withTenantContext: jest.fn(),
  };
  const queue = {
    add: jest.fn<Promise<{ id: string }>, [string, AiQueueJob, JobsOptions]>(),
    getJob: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    row = null;
    prisma.withTenantContext.mockImplementation(
      (_context: unknown, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.aiJob.createMany.mockImplementation(({ data }) => {
      if (row) return Promise.resolve({ count: 0 });
      row = {
        id: ID,
        ...data,
        result: null,
        status: 'QUEUED',
        bullmqJobId: null,
        attempts: 0,
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        processedAt: null,
      };
      return Promise.resolve({ count: 1 });
    });
    prisma.aiJob.findFirst.mockImplementation(({ where }) =>
      Promise.resolve(
        row && row.organizationId === where.organizationId ? { ...row } : null,
      ),
    );
    prisma.aiJob.updateMany.mockImplementation(({ data }) => {
      Object.assign(row!, data);
      return Promise.resolve({ count: 1 });
    });
    queue.add.mockResolvedValue({ id: 'demo-key' });
    prisma.aiJob.findMany.mockResolvedValue([]);
    jobs = new AiJobsService(
      prisma as unknown as PrismaService,
      queue as unknown as Queue<AiQueueJob>,
    );
  });

  it('deduplicates a repeated enqueue and sends references only to Redis', async () => {
    const first = await jobs.enqueue(
      'RECOMMENDATIONS',
      ORG,
      USER,
      { context: 'private' },
      'demo-key',
    );
    const second = await jobs.enqueue(
      'RECOMMENDATIONS',
      ORG,
      USER,
      { context: 'private' },
      'demo-key',
    );
    expect(first.id).toBe(second.id);
    expect(prisma.aiJob.createMany.mock.results).toHaveLength(2);
    expect(await prisma.aiJob.createMany.mock.results[1]!.value).toEqual({
      count: 0,
    });
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      'RECOMMENDATIONS',
      { aiJobId: ID, organizationId: ORG },
      { ...AI_JOB_OPTIONS, jobId: 'demo-key' },
    );
    expect(prisma.aiJob.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
  });

  it('writes and tracks jobs under RLS, without a coach or admin role', async () => {
    await jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key');
    const owner = { id: USER, organizationId: ORG, role: null };
    // Once to save the row, once to record its queue id
    expect(
      prisma.withTenantContext.mock.calls.map(([c]) => c as unknown),
    ).toEqual([owner, owner]);

    prisma.withTenantContext.mockClear();
    await jobs.start(ID, ORG, 1);
    await jobs.fail(ID, ORG, new Error('Model offline'), false);
    await jobs.succeed(ID, ORG);
    const worker = { id: null, organizationId: ORG, role: null };
    expect(
      prisma.withTenantContext.mock.calls.map(([c]) => c as unknown),
    ).toEqual([worker, worker, worker]);
  });

  it("reserves inside the caller's transaction instead of opening its own", async () => {
    await jobs.reserve(
      'RECOMMENDATIONS',
      ORG,
      USER,
      {},
      'demo-key',
      prisma as unknown as Prisma.TransactionClient,
    );
    expect(prisma.withTenantContext).not.toHaveBeenCalled();
  });

  it('reserves a job without publishing until enqueue runs after commit', async () => {
    const reserved = await jobs.reserve(
      'RECOMMENDATIONS',
      ORG,
      USER,
      {},
      'demo-key',
      prisma as unknown as Prisma.TransactionClient,
    );
    expect(reserved).toMatchObject({
      id: ID,
      status: 'QUEUED',
      bullmqJobId: null,
    });
    expect(queue.add).not.toHaveBeenCalled();
    await jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key');
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('repairs a Redis enqueue failure using the same persisted record', async () => {
    queue.add.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(
      jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key'),
    ).rejects.toThrow('Redis unavailable');
    expect(row?.bullmqJobId).toBeNull();
    await expect(
      jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key'),
    ).resolves.toMatchObject({ id: ID, bullmqJobId: 'demo-key' });
  });

  it('explicitly resets a failed job and republishes the same weekly identity', async () => {
    await jobs.enqueue('WEEKLY_INSIGHT', ORG, USER, {}, 'weekly-key');
    await jobs.fail(ID, ORG, new Error('Model offline'), true);
    const removed = jest.fn().mockResolvedValue(undefined);
    queue.getJob.mockResolvedValue({
      getState: () => Promise.resolve('failed'),
      remove: removed,
    });
    await jobs.resetFailed(row!, prisma as unknown as Prisma.TransactionClient);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(prisma.aiJob.updateMany).toHaveBeenLastCalledWith({
      where: { id: ID, organizationId: ORG, userId: USER, status: 'FAILED' },
      data: {
        status: 'QUEUED',
        bullmqJobId: null,
        attempts: 0,
        lastError: null,
        processedAt: null,
      },
    });
    await jobs.enqueue('WEEKLY_INSIGHT', ORG, USER, {}, 'weekly-key');
    expect(queue.add).toHaveBeenCalledTimes(2);
    expect(row?.id).toBe(ID);
  });

  it('does not remove a job while its worker is still finishing', async () => {
    await jobs.enqueue('WEEKLY_INSIGHT', ORG, USER, {}, 'weekly-key');
    await jobs.fail(ID, ORG, new Error('Model offline'), true);
    const removed = jest.fn();
    queue.getJob.mockResolvedValue({
      getState: () => Promise.resolve('active'),
      remove: removed,
    });
    await expect(
      jobs.resetFailed(row!, prisma as unknown as Prisma.TransactionClient),
    ).rejects.toThrow(ConflictException);
    expect(removed).not.toHaveBeenCalled();
    expect(row?.status).toBe('FAILED');
  });

  it('does not reuse a key for another tenant, user, type or payload', async () => {
    await jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key');
    await expect(
      jobs.enqueue('RECOMMENDATIONS', USER, USER, {}, 'demo-key'),
    ).rejects.toThrow(ConflictException);
    await expect(
      jobs.enqueue('RECOMMENDATIONS', ORG, ID, {}, 'demo-key'),
    ).rejects.toThrow(ConflictException);
    await expect(
      jobs.enqueue('WEEKLY_INSIGHT', ORG, USER, {}, 'demo-key'),
    ).rejects.toThrow(ConflictException);
    await expect(
      jobs.enqueue('RECOMMENDATIONS', ORG, USER, { changed: true }, 'demo-key'),
    ).rejects.toThrow(ConflictException);
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it.each(['', '123', 'org:recommendations', 'a'.repeat(201)])(
    'rejects invalid BullMQ id %s before writing',
    async (key) => {
      await expect(
        jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, key),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.aiJob.createMany).not.toHaveBeenCalled();
    },
  );

  it('rejects missing personal owners and malformed payloads', async () => {
    await expect(
      jobs.enqueue('RECOMMENDATIONS', ORG, null, {}, 'demo-key'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      jobs.enqueue('RECOMMENDATIONS', ORG, USER, undefined, 'demo-key'),
    ).rejects.toThrow(BadRequestException);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('allows coach-scoped PROGRAM_INSIGHT jobs with a userId', async () => {
    await expect(
      jobs.enqueue('PROGRAM_INSIGHT', ORG, USER, {}, 'coach-insight-key'),
    ).resolves.toMatchObject({ userId: USER, jobType: 'PROGRAM_INSIGHT' });
  });

  it('ends FAILED with lastError only after three failing handler attempts', async () => {
    await jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key');
    const registry = new AiHandlerRegistry();
    const handler = jest
      .fn()
      .mockRejectedValue(new Error('Generation unavailable'));
    registry.register('RECOMMENDATIONS', handler);
    const processor = new AiCoachingProcessor(jobs, registry);
    for (let attemptsMade = 0; attemptsMade < 3; attemptsMade++) {
      const job = {
        data: { aiJobId: ID, organizationId: ORG },
        attemptsMade,
        opts: { attempts: 3 },
      } as Job<AiQueueJob>;
      await expect(processor.process(job)).rejects.toThrow(
        'Generation unavailable',
      );
      expect(row?.status).toBe(attemptsMade === 2 ? 'FAILED' : 'QUEUED');
      expect(row?.attempts).toBe(attemptsMade + 1);
    }
    expect(handler).toHaveBeenCalledTimes(3);
    expect(row?.lastError).toBe('Generation unavailable');
    expect(row?.processedAt).toBeInstanceOf(Date);
  });

  it('marks success, clears errors, and skips terminal redeliveries', async () => {
    await jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key');
    const registry = new AiHandlerRegistry();
    const handler = jest.fn().mockResolvedValue(undefined);
    registry.register('RECOMMENDATIONS', handler);
    const processor = new AiCoachingProcessor(jobs, registry);
    const job = {
      data: { aiJobId: ID, organizationId: ORG },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as Job<AiQueueJob>;
    await processor.process(job);
    await processor.process(job);
    expect(row).toMatchObject({
      status: 'SUCCEEDED',
      lastError: null,
      attempts: 1,
    });
    expect(handler).toHaveBeenCalledTimes(1);
    await jobs.enqueue('RECOMMENDATIONS', ORG, USER, {}, 'demo-key');
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(
      prisma.aiJob.updateMany.mock.calls.every(
        ([arg]) => arg.where.organizationId === ORG,
      ),
    ).toBe(true);
  });

  it('requires an organization and scopes polling to the caller and permitted program jobs', async () => {
    await expect(
      jobs.inFlight({
        id: USER,
        organizationId: null,
        role: 'SUPER_ADMIN',
      } as User),
    ).rejects.toThrow(ForbiddenException);
    await jobs.inFlight({
      id: USER,
      organizationId: ORG,
      role: 'MEMBER',
    } as User);
    expect(prisma.aiJob.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          organizationId: ORG,
          status: { in: ['QUEUED', 'PROCESSING'] },
          OR: [{ userId: USER }],
        },
      }),
    );
    await jobs.inFlight({
      id: USER,
      organizationId: ORG,
      role: 'COACH',
    } as User);
    expect(prisma.aiJob.findMany.mock.lastCall![0].where?.OR).toEqual([
      { userId: USER },
    ]);
    await jobs.inFlight({
      id: USER,
      organizationId: ORG,
      role: 'ORG_ADMIN',
    } as User);
    expect(prisma.aiJob.findMany.mock.lastCall![0].where?.OR).toEqual([
      { userId: USER },
      { userId: null, jobType: 'PROGRAM_INSIGHT' },
    ]);
  });

  it('rejects duplicate handler registrations and fails explicitly when a handler is missing', async () => {
    const registry = new AiHandlerRegistry();
    registry.register('RECOMMENDATIONS', () => Promise.resolve());
    expect(() =>
      registry.register('RECOMMENDATIONS', () => Promise.resolve()),
    ).toThrow('already registered');
    await jobs.enqueue('WEEKLY_INSIGHT', ORG, USER, {}, 'demo-key');
    await expect(registry.handle(row!)).rejects.toThrow(
      'No AI handler registered',
    );
  });
});
