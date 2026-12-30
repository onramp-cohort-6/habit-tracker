import { NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { SessionService } from './session.service';
import { PrismaService } from '../database/prisma.service';
import { MAIL_QUEUE } from '../mail/mail.constants';

describe('AuthService', () => {
  let service: AuthService;
  const prisma = {
    user: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    passwordCredential: { deleteMany: jest.fn() },
    $transaction: jest.fn(),
    organizationMembership: { findMany: jest.fn() },
    magicLink: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
  };
  const sessionService = {
    createSession: jest.fn(),
    resolveDefaultActiveMembership: jest.fn(),
  };
  const mailQueue = { add: jest.fn() };
  const rateLimit = { countEmail: jest.fn() };

  const user = {
    id: 'user-1',
    email: 'user@example.com',
    name: 'User',
    role: 'MEMBER',
    organizationId: null,
    isConfirmed: true,
  };
  const magicLink = {
    id: 'link-1',
    userId: user.id,
    usedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user,
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: SessionService, useValue: sessionService },
        { provide: AuthRateLimitService, useValue: rateLimit },
        { provide: getQueueToken(MAIL_QUEUE), useValue: mailQueue },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('requestMagicLink', () => {
    it('does not reveal that an email is unknown', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.requestMagicLink('nobody@example.com'),
      ).resolves.toEqual({ success: true });
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('stops at the email limit before looking the account up', async () => {
      rateLimit.countEmail.mockRejectedValue(new Error('limit'));

      await expect(service.requestMagicLink(user.email)).rejects.toThrow(
        'limit',
      );
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('queues an email for a known user', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await service.requestMagicLink(user.email);

      expect(prisma.magicLink.create).toHaveBeenCalledTimes(1);
      expect(mailQueue.add).toHaveBeenCalledTimes(1);
    });
  });

  describe('verifyMagicLink', () => {
    it('creates a session for a valid link', async () => {
      prisma.magicLink.findUnique.mockResolvedValue(magicLink);
      prisma.magicLink.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findUniqueOrThrow.mockResolvedValue({
        ...user,
        organization: null,
      });
      prisma.organizationMembership.findMany.mockResolvedValue([]);
      sessionService.createSession.mockResolvedValue('session-1');
      sessionService.resolveDefaultActiveMembership.mockResolvedValue(null);

      await expect(service.verifyMagicLink('token')).resolves.toEqual({
        sessionId: 'session-1',
        user: {
          ...user,
          organization: null,
          memberships: [],
          onboardingCompleted: undefined,
          timezone: undefined,
        },
      });
    });

    it.each([
      ['unknown', null],
      ['used', { ...magicLink, usedAt: new Date() }],
      ['expired', { ...magicLink, expiresAt: new Date(0) }],
    ])('rejects an %s link', async (_label, link) => {
      prisma.magicLink.findUnique.mockResolvedValue(link);

      await expect(service.verifyMagicLink('token')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(sessionService.createSession).not.toHaveBeenCalled();
    });

    it('rejects when a concurrent request claims the link first', async () => {
      prisma.magicLink.findUnique.mockResolvedValue(magicLink);
      prisma.magicLink.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.verifyMagicLink('token')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(sessionService.createSession).not.toHaveBeenCalled();
    });
  });

  describe('updateSettings', () => {
    it('updates timezone and returns the current user for an org member', async () => {
      prisma.user.update.mockResolvedValue({
        ...user,
        timezone: 'Pacific/Kiritimati',
      });
      prisma.user.findUniqueOrThrow.mockResolvedValue({
        ...user,
        timezone: 'Pacific/Kiritimati',
        organization: null,
      });
      prisma.organizationMembership.findMany.mockResolvedValue([]);

      const result = await service.updateSettings(user as never, {
        timezone: 'Pacific/Kiritimati',
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: user.id },
        data: { timezone: 'Pacific/Kiritimati' },
      });
      expect(result.timezone).toBe('Pacific/Kiritimati');
    });

    it('updates timezone for a SUPER_ADMIN without an organization', async () => {
      const superAdmin = {
        ...user,
        role: 'SUPER_ADMIN' as const,
        organizationId: null,
      };
      prisma.user.update.mockResolvedValue({
        ...superAdmin,
        timezone: 'Asia/Beirut',
      });
      prisma.user.findUniqueOrThrow.mockResolvedValue({
        ...superAdmin,
        timezone: 'Asia/Beirut',
        organization: null,
      });

      const result = await service.updateSettings(superAdmin as never, {
        timezone: 'Asia/Beirut',
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: superAdmin.id },
        data: { timezone: 'Asia/Beirut' },
      });
      expect(result).toMatchObject({
        role: 'SUPER_ADMIN',
        organizationId: null,
        organization: null,
        memberships: [],
        timezone: 'Asia/Beirut',
      });
    });
  });
});
