import type Redis from 'ioredis';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import { SessionService } from './session.service';

const baseUser: User = {
  id: 'u-1',
  email: 'maya@example.com',
  name: 'Maya',
  role: 'MEMBER',
  organizationId: 'org-personal',
  isConfirmed: true,
  onboardingCompleted: true,
  timezone: 'UTC',
  sidebarColor: 'GREEN',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

function makeHarness() {
  const prisma = {
    user: { findUnique: jest.fn() },
    organizationMembership: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    session: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const redis = {
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    quit: jest.fn(),
  };

  const service = new SessionService(
    prisma as unknown as PrismaService,
    redis as unknown as Redis,
  );
  return { service, prisma, redis };
}

describe('SessionService', () => {
  it('returns an immutable user scoped to the active membership role without mutating the source row', async () => {
    const { service, prisma, redis } = makeHarness();
    const expiresAt = new Date(Date.now() + 60_000);
    redis.get.mockResolvedValue(
      JSON.stringify({
        userId: baseUser.id,
        activeOrganizationId: 'org-b',
        expiresAt,
      }),
    );
    const dbUser = { ...baseUser };
    prisma.user.findUnique.mockResolvedValue(dbUser);
    prisma.organizationMembership.findUnique.mockResolvedValue({
      organizationId: 'org-b',
      role: 'COACH',
      status: 'ACTIVE',
    });

    const result = await service.validateSession('sess-1');
    expect(result?.organizationId).toBe('org-b');
    expect(result?.role).toBe('COACH');
    expect(dbUser.organizationId).toBe('org-personal');
    expect(dbUser.role).toBe('MEMBER');
  });

  it('falls back immediately when the cached active membership is LEFT', async () => {
    const { service, prisma, redis } = makeHarness();
    const expiresAt = new Date(Date.now() + 60_000);
    redis.get.mockResolvedValue(
      JSON.stringify({
        userId: baseUser.id,
        activeOrganizationId: 'org-left',
        expiresAt,
      }),
    );
    prisma.user.findUnique.mockResolvedValue(baseUser);
    prisma.organizationMembership.findUnique.mockResolvedValue({
      organizationId: 'org-left',
      role: 'MEMBER',
      status: 'LEFT',
    });
    prisma.organizationMembership.findMany.mockResolvedValue([
      {
        organizationId: 'org-personal',
        role: 'MEMBER',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
        organization: { type: 'PERSONAL' },
      },
    ]);

    const result = await service.validateSession('sess-1');
    expect(result?.organizationId).toBe('org-personal');
    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      data: { activeOrganizationId: 'org-personal' },
    });
    expect(redis.setex).toHaveBeenCalled();
  });

  it('signs out every other device and keeps the given session', async () => {
    const { service, prisma, redis } = makeHarness();
    prisma.session.findMany.mockResolvedValue([{ id: 's1' }, { id: 's2' }]);

    await service.deleteAllUserSessions(baseUser.id, 'keep-me');

    const where = { userId: baseUser.id, id: { not: 'keep-me' } };
    expect(prisma.session.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where });
    expect(redis.del).toHaveBeenCalledWith('session:s1', 'session:s2');
  });

  it('switches every session pointing at a departed org and deletes their Redis cache keys', async () => {
    const { service, prisma, redis } = makeHarness();
    prisma.session.findMany.mockResolvedValue([{ id: 's1' }, { id: 's2' }]);

    await service.switchUserSessionsFromOrganization(
      baseUser.id,
      'org-left',
      'org-personal',
    );

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { userId: baseUser.id, activeOrganizationId: 'org-left' },
      data: { activeOrganizationId: 'org-personal' },
    });
    expect(redis.del).toHaveBeenCalledWith('session:s1', 'session:s2');
  });
});
