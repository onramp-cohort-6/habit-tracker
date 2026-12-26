import { ConflictException, ForbiddenException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import type { User } from '@repo/db';
import { OrganizationInvitesService } from './organization-invites.service';
import { PrismaService } from '../database/prisma.service';
import { MAIL_JOBS, MAIL_QUEUE } from '../mail/mail.constants';
import { hashToken } from '../common';

describe('OrganizationInvitesService', () => {
  let service: OrganizationInvitesService;

  const prisma = {
    organization: { findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
    organizationInvite: { create: jest.fn(), findMany: jest.fn() },
    withTenantContext: jest.fn(),
  };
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
    prisma.organization.findFirst.mockResolvedValue({
      name: 'TechCorp',
      status: 'ACTIVE',
    });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.organizationInvite.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(storedInvite(data)),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationInvitesService,
        { provide: PrismaService, useValue: prisma },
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

    it('lets a coach invite members', async () => {
      await expect(
        service.create(coach, { targetRole: 'MEMBER' }),
      ).resolves.toBeDefined();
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

    it('rejects inviting an email that already has an account', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'someone' });

      await expect(
        service.create(admin, {
          email: 'taken@example.com',
          targetRole: 'MEMBER',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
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
