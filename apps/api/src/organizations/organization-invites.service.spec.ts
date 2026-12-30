import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import type { User } from '@repo/db';
import { OrganizationInvitesService } from './organization-invites.service';
import { PrismaService } from '../database/prisma.service';
import { MemberJoinedService } from '../notifications/member-joined.service';
import { AuthService } from '../auth/auth.service';
import { SessionService } from '../auth/session.service';
import { MAIL_JOBS, MAIL_QUEUE } from '../mail/mail.constants';
import { hashToken } from '../common';

describe('OrganizationInvitesService', () => {
  let service: OrganizationInvitesService;
  const memberJoined = { announce: jest.fn() };

  const prisma = {
    organization: { findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
    organizationMembership: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    coachMemberAssignment: {
      upsert: jest.fn(),
    },
    organizationInvite: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    withTenantContext: jest.fn(),
    $transaction: jest.fn(),
  };
  const authService = { getCurrentUser: jest.fn() };
  const sessionService = { setActiveOrganization: jest.fn() };
  const mailQueue = { add: jest.fn() };

  const admin = {
    id: 'admin-1',
    name: 'Sarah',
    role: 'ORG_ADMIN',
    organizationId: 'org-1',
  } as User;
  const coach = { ...admin, id: 'coach-1', role: 'COACH' } as User;

  const storedInvite = (overrides: Record<string, unknown> = {}) => ({
    id: 'invite-1',
    organizationId: 'org-1',
    tokenHash: 'hash',
    targetRole: 'MEMBER',
    email: null,
    coachId: null,
    expiresAt: new Date(Date.now() + 60_000),
    acceptedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    process.env.APP_URL = 'http://app.test';
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.organization.findFirst.mockResolvedValue({
      name: 'TechCorp',
      status: 'ACTIVE',
    });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.organizationMembership.findFirst.mockResolvedValue(null);
    prisma.organizationInvite.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(storedInvite(data)),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationInvitesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthService, useValue: authService },
        { provide: SessionService, useValue: sessionService },
        { provide: MemberJoinedService, useValue: memberJoined },
        { provide: getQueueToken(MAIL_QUEUE), useValue: mailQueue },
      ],
    }).compile();

    service = module.get(OrganizationInvitesService);
  });

  describe('create', () => {
    it('stores only the token hash and returns the raw link once', async () => {
      const { inviteUrl, invite } = await service.create(admin, {
        targetRole: 'COACH',
      });

      const token = new URL(inviteUrl).searchParams.get('invite')!;
      expect(inviteUrl.startsWith('http://app.test/login?invite=')).toBe(true);
      expect(prisma.organizationInvite.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizationId: 'org-1',
          tokenHash: hashToken(token),
          targetRole: 'COACH',
        }) as unknown,
      });
      expect(
        JSON.stringify(prisma.organizationInvite.create.mock.calls),
      ).not.toContain(token);
      expect(invite.status).toBe('PENDING');
      // No email address, so nothing is mailed: the caller copies the link
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('expires the invite after 7 days', async () => {
      const { invite } = await service.create(admin, { targetRole: 'MEMBER' });

      const days =
        (new Date(invite.expiresAt).getTime() - Date.now()) /
        (24 * 60 * 60 * 1000);
      expect(days).toBeGreaterThan(6.99);
      expect(days).toBeLessThanOrEqual(7);
    });

    it('emails the link when an address is given', async () => {
      const { inviteUrl } = await service.create(admin, {
        email: 'new@example.com',
        targetRole: 'MEMBER',
      });

      expect(mailQueue.add).toHaveBeenCalledWith(MAIL_JOBS.SEND_INVITE, {
        email: 'new@example.com',
        inviteUrl,
        organizationName: 'TechCorp',
        inviterName: 'Sarah',
        role: 'MEMBER',
      });
    });

    it('lets a coach invite members and sets coachId to caller', async () => {
      const { invite } = await service.create(coach, { targetRole: 'MEMBER' });
      expect(invite.coachId).toBe(coach.id);
      expect(prisma.organizationInvite.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          coachId: coach.id,
        }) as unknown,
      });
    });

    it('auto-assigns member to invite coachId on accept', async () => {
      const member = {
        ...admin,
        id: 'member-2',
        email: 'newmember@example.com',
        role: 'MEMBER',
        organizationId: 'personal-org',
      } as User;
      prisma.organizationInvite.findUnique.mockResolvedValue({
        ...storedInvite({
          organizationId: 'org-2',
          targetRole: 'MEMBER',
          coachId: 'coach-9',
        }),
        organization: { status: 'ACTIVE' },
      });
      prisma.organizationMembership.findUnique.mockResolvedValue(null);
      prisma.organizationMembership.findFirst.mockResolvedValue({
        userId: 'coach-9',
      });
      prisma.organizationInvite.updateMany.mockResolvedValue({ count: 1 });
      prisma.organizationMembership.upsert.mockResolvedValue({
        id: 'm-new',
        organizationId: 'org-2',
        role: 'MEMBER',
        status: 'ACTIVE',
        joinedAt: new Date(),
        leftAt: null,
        organization: {
          id: 'org-2',
          name: 'Org 2',
          type: 'ORGANIZATION',
          status: 'ACTIVE',
        },
      });
      authService.getCurrentUser.mockResolvedValue({
        id: member.id,
        organizationId: 'org-2',
        role: 'MEMBER',
      });

      await service.accept(member, 'sess-1', { inviteToken: 'raw-token' });

      expect(prisma.coachMemberAssignment.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            organizationId: 'org-2',
            coachId: 'coach-9',
            memberId: member.id,
          }) as unknown,
        }),
      );
    });

    it('forbids a coach from inviting another coach', async () => {
      await expect(
        service.create(coach, { targetRole: 'COACH' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.organizationInvite.create).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'SUSPENDED', 'REJECTED'])(
      'forbids inviting while the organization is %s',
      async (status) => {
        prisma.organization.findFirst.mockResolvedValue({ name: 'X', status });

        await expect(
          service.create(admin, { targetRole: 'MEMBER' }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(prisma.organizationInvite.create).not.toHaveBeenCalled();
      },
    );

    it('allows inviting an existing user who is not yet a member of this organization', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'someone' });
      prisma.organizationMembership.findFirst.mockResolvedValue(null);

      await expect(
        service.create(admin, {
          email: 'existing@example.com',
          targetRole: 'MEMBER',
        }),
      ).resolves.toBeDefined();
    });

    it('rejects inviting an email that is already an active member of this organization', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'someone' });
      prisma.organizationMembership.findFirst.mockResolvedValue({
        id: 'membership-1',
      });

      await expect(
        service.create(admin, {
          email: 'taken@example.com',
          targetRole: 'MEMBER',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('accept', () => {
    const member = {
      ...admin,
      id: 'member-1',
      email: 'existing@example.com',
      role: 'MEMBER',
      organizationId: 'personal-org',
    } as User;

    it('creates an active membership and switches the active session', async () => {
      const invite = storedInvite({
        organizationId: 'org-2',
        email: member.email,
        targetRole: 'COACH',
      });
      prisma.organizationInvite.findUnique.mockResolvedValue({
        ...invite,
        organization: { status: 'ACTIVE' },
      });
      prisma.organizationMembership.findUnique.mockResolvedValue(null);
      prisma.organizationInvite.updateMany.mockResolvedValue({ count: 1 });
      const createdMembership = {
        id: 'm-new',
        organizationId: 'org-2',
        role: 'COACH',
        status: 'ACTIVE',
        joinedAt: new Date(),
        leftAt: null,
        organization: {
          id: 'org-2',
          name: 'Org 2',
          type: 'ORGANIZATION',
          status: 'ACTIVE',
        },
      };
      prisma.organizationMembership.upsert.mockResolvedValue(createdMembership);
      authService.getCurrentUser.mockResolvedValue({
        id: member.id,
        organizationId: 'org-2',
        role: 'COACH',
      });

      const result = await service.accept(member, 'sess-1', {
        inviteToken: 'raw-token',
      });

      expect(result.membership.organizationId).toBe('org-2');
      expect(sessionService.setActiveOrganization).toHaveBeenCalledWith(
        'sess-1',
        'org-2',
      );
    });

    it('rejects an invite restricted to another email', async () => {
      prisma.organizationInvite.findUnique.mockResolvedValue({
        ...storedInvite({ email: 'other@example.com' }),
        organization: { status: 'ACTIVE' },
      });

      await expect(
        service.accept(member, 'sess-1', { inviteToken: 'raw-token' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('list', () => {
    it("only queries the caller's organization and derives each status", async () => {
      prisma.organizationInvite.findMany.mockResolvedValue([
        storedInvite({ id: 'pending' }),
        storedInvite({ id: 'accepted', acceptedAt: new Date() }),
        storedInvite({ id: 'expired', expiresAt: new Date(Date.now() - 1) }),
      ]);

      const { invites } = await service.list(coach);

      expect(prisma.organizationInvite.findMany).toHaveBeenCalledWith({
        where: { organizationId: 'org-1' },
        orderBy: { createdAt: 'desc' },
      });
      expect(invites.map((i) => [i.id, i.status])).toEqual([
        ['pending', 'PENDING'],
        ['accepted', 'ACCEPTED'],
        ['expired', 'EXPIRED'],
      ]);
      // The token hash never leaves the API
      expect(JSON.stringify(invites)).not.toContain('hash');
    });
  });
});
