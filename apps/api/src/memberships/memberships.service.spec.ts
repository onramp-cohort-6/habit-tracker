import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import type { AuthService } from '../auth/auth.service';
import type { SessionService } from '../auth/session.service';
import { MembershipsService } from './memberships.service';

const baseUser: User = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'maya@example.com',
  name: 'Maya',
  role: 'MEMBER',
  organizationId: '00000000-0000-4000-8000-000000000010',
  isConfirmed: true,
  onboardingCompleted: true,
  timezone: 'UTC',
  sidebarColor: 'GREEN',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

const personalOrg = {
  id: '00000000-0000-4000-8000-000000000010',
  name: 'Personal Workspace',
  type: 'PERSONAL' as const,
  status: 'ACTIVE' as const,
};

const workOrg = {
  id: '00000000-0000-4000-8000-000000000020',
  name: 'Acme',
  type: 'ORGANIZATION' as const,
  status: 'ACTIVE' as const,
};

function makeHarness() {
  const tx = {
    organizationMembership: {
      update: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    sharingConsent: { updateMany: jest.fn() },
    coachMemberAssignment: { updateMany: jest.fn() },
    goal: { updateMany: jest.fn() },
    habit: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    lifeArea: { findMany: jest.fn(), create: jest.fn() },
    organization: { findUnique: jest.fn(), create: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
  };
  const prisma = {
    organizationMembership: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const authService = { getCurrentUser: jest.fn() };
  const sessionService = {
    setActiveOrganization: jest.fn(),
    switchUserSessionsFromOrganization: jest.fn(),
  };

  const service = new MembershipsService(
    prisma as unknown as PrismaService,
    authService as unknown as AuthService,
    sessionService as unknown as SessionService,
  );

  return { service, prisma, tx, authService, sessionService };
}

describe('MembershipsService', () => {
  it('lists active memberships sorted with Personal Workspace first', async () => {
    const { service, prisma } = makeHarness();
    prisma.organizationMembership.findMany.mockResolvedValue([
      {
        id: 'm-work',
        organizationId: workOrg.id,
        role: 'COACH',
        status: 'ACTIVE',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
        leftAt: null,
        organization: workOrg,
      },
      {
        id: 'm-personal',
        organizationId: personalOrg.id,
        role: 'MEMBER',
        status: 'ACTIVE',
        joinedAt: new Date('2026-02-01T00:00:00Z'),
        leftAt: null,
        organization: personalOrg,
      },
    ]);

    const result = await service.list(baseUser);
    expect(result.activeOrganizationId).toBe(baseUser.organizationId);
    expect(result.memberships.map((m) => m.organizationId)).toEqual([
      personalOrg.id,
      workOrg.id,
    ]);
  });

  it('rejects switching to an organization without an active membership', async () => {
    const { service, prisma, sessionService } = makeHarness();
    prisma.organizationMembership.findUnique.mockResolvedValue({
      organizationId: workOrg.id,
      role: 'MEMBER',
      status: 'LEFT',
    });

    await expect(
      service.switchWorkspace(baseUser, 'sess-1', workOrg.id),
    ).rejects.toThrow(ForbiddenException);
    expect(sessionService.setActiveOrganization).not.toHaveBeenCalled();
  });

  it('switches workspace and returns the user scoped to the target membership role', async () => {
    const { service, prisma, sessionService, authService } = makeHarness();
    prisma.organizationMembership.findUnique.mockResolvedValue({
      organizationId: workOrg.id,
      role: 'COACH',
      status: 'ACTIVE',
    });
    authService.getCurrentUser.mockResolvedValue({ id: baseUser.id });

    await service.switchWorkspace(baseUser, 'sess-1', workOrg.id);

    expect(sessionService.setActiveOrganization).toHaveBeenCalledWith(
      'sess-1',
      workOrg.id,
    );
    expect(authService.getCurrentUser).toHaveBeenCalledWith({
      ...baseUser,
      organizationId: workOrg.id,
      role: 'COACH',
    });
  });

  it('rejects leaving the personal workspace', async () => {
    const { service, prisma } = makeHarness();
    prisma.organizationMembership.findUnique.mockResolvedValue({
      id: 'm-personal',
      organizationId: personalOrg.id,
      role: 'MEMBER',
      status: 'ACTIVE',
      organization: personalOrg,
    });

    await expect(
      service.leaveOrganization(baseUser, personalOrg.id, {
        keepPersonalCopy: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects leaving as the last active ORG_ADMIN', async () => {
    const { service, prisma } = makeHarness();
    prisma.organizationMembership.findUnique.mockResolvedValue({
      id: 'm-work',
      organizationId: workOrg.id,
      role: 'ORG_ADMIN',
      status: 'ACTIVE',
      organization: workOrg,
    });
    prisma.organizationMembership.count.mockResolvedValue(0);

    await expect(
      service.leaveOrganization(baseUser, workOrg.id, {
        keepPersonalCopy: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when membership is not active', async () => {
    const { service, prisma } = makeHarness();
    prisma.organizationMembership.findUnique.mockResolvedValue(null);

    await expect(
      service.leaveOrganization(baseUser, workOrg.id, {
        keepPersonalCopy: false,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('archives habits, revokes sharing, copies to Personal, and switches sessions on leave', async () => {
    const { service, prisma, tx, sessionService, authService } = makeHarness();
    prisma.organizationMembership.findUnique.mockResolvedValue({
      id: 'm-work',
      organizationId: workOrg.id,
      role: 'MEMBER',
      status: 'ACTIVE',
      organization: workOrg,
    });
    tx.habit.findMany.mockResolvedValue([
      {
        title: 'Walk 8,000 steps',
        notes: 'Morning',
        frequencyType: 'DAILY',
        frequencyConfig: null,
        lifeArea: {
          key: 'health',
          name: 'Health',
          colorHex: '#10B981',
          sortOrder: 2,
        },
      },
    ]);
    tx.habit.updateMany.mockResolvedValue({ count: 1 });
    tx.organizationMembership.findFirst.mockResolvedValue({
      organizationId: personalOrg.id,
    });
    tx.lifeArea.findMany.mockResolvedValue([
      {
        id: 'area-personal-health',
        key: 'health',
        name: 'Health',
        sortOrder: 2,
      },
    ]);
    tx.organizationMembership.findMany.mockResolvedValue([
      {
        organizationId: personalOrg.id,
        role: 'MEMBER',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
        organization: { type: 'PERSONAL' },
      },
    ]);
    tx.user.findUnique.mockResolvedValue({ organizationId: workOrg.id });
    authService.getCurrentUser.mockResolvedValue({
      id: baseUser.id,
      organizationId: personalOrg.id,
      role: 'MEMBER',
    });

    const result = await service.leaveOrganization(
      { ...baseUser, organizationId: workOrg.id },
      workOrg.id,
      { keepPersonalCopy: true },
    );

    expect(result.archivedHabitsCount).toBe(1);
    expect(result.copiedHabitsCount).toBe(1);
    expect(tx.sharingConsent.updateMany).toHaveBeenCalled();
    expect(tx.coachMemberAssignment.updateMany).toHaveBeenCalled();
    expect(tx.goal.updateMany).toHaveBeenCalled();
    expect(tx.habit.create).toHaveBeenCalledWith({
      data: {
        organizationId: personalOrg.id,
        userId: baseUser.id,
        lifeAreaId: 'area-personal-health',
        title: 'Walk 8,000 steps',
        notes: 'Morning',
        frequencyType: 'DAILY',
        frequencyConfig: expect.anything() as unknown,
      },
    });
    expect(
      sessionService.switchUserSessionsFromOrganization,
    ).toHaveBeenCalledWith(baseUser.id, workOrg.id, personalOrg.id);
  });
});
