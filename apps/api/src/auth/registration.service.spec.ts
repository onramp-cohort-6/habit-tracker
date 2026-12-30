import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@repo/db';
import { RegistrationService } from './registration.service';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { MemberJoinedService } from '../notifications/member-joined.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { PrismaService } from '../database/prisma.service';
import { hashToken } from '../common';

/** The `data` argument of a mocked Prisma write's first call. */
function firstWriteData(mock: jest.Mock): unknown {
  const [args] = mock.mock.calls[0] as [{ data: unknown }];
  return args.data;
}

describe('RegistrationService', () => {
  let service: RegistrationService;

  // Writes made inside the transaction go through `tx`
  const tx = {
    user: { create: jest.fn(), update: jest.fn() },
    organization: { create: jest.fn() },
    organizationMembership: { create: jest.fn(), findFirst: jest.fn() },
    coachMemberAssignment: { upsert: jest.fn() },
    lifeArea: { createMany: jest.fn() },
    organizationInvite: { findUnique: jest.fn(), updateMany: jest.fn() },
    passwordCredential: { create: jest.fn() },
  };
  const prisma = {
    user: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };
  const authService = { sendMagicLink: jest.fn() };
  const passwordService = { hashNewPassword: jest.fn(), sendLink: jest.fn() };
  const rateLimit = { countEmail: jest.fn() };
  const memberJoined = { announce: jest.fn() };

  const personal = { name: 'Pat', email: 'pat@example.com' };
  const orgSignup = {
    name: 'Olivia',
    email: 'olivia@acme.example.com',
    organizationName: 'Acme Health',
    website: '',
  };
  const activeInvite = {
    id: 'invite-1',
    organizationId: 'org-9',
    targetRole: 'COACH',
    email: null,
    acceptedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    organization: { status: 'ACTIVE' },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(
      (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    );
    tx.user.create.mockImplementation(({ data }: { data: { email: string } }) =>
      Promise.resolve({ id: 'user-1', email: data.email }),
    );
    tx.organization.create.mockResolvedValue({ id: 'org-1' });
    authService.sendMagicLink.mockResolvedValue({ success: true });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegistrationService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthService, useValue: authService },
        { provide: PasswordService, useValue: passwordService },
        { provide: AuthRateLimitService, useValue: rateLimit },
        { provide: MemberJoinedService, useValue: memberJoined },
      ],
    }).compile();

    service = module.get(RegistrationService);
  });

  describe('register (personal)', () => {
    it('creates an ACTIVE PERSONAL org, a MEMBER and 4 life areas, then emails a link', async () => {
      await expect(service.register(personal)).resolves.toEqual({
        success: true,
      });

      expect(tx.user.create).toHaveBeenCalledWith({
        data: { ...personal, role: 'MEMBER' },
      });
      expect(firstWriteData(tx.organization.create)).toMatchObject({
        type: 'PERSONAL',
        status: 'ACTIVE',
        createdById: 'user-1',
      });
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { organizationId: 'org-1' },
      });
      expect(tx.organizationMembership.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          organizationId: 'org-1',
          role: 'MEMBER',
          status: 'ACTIVE',
        },
      });
      expect(firstWriteData(tx.lifeArea.createMany)).toHaveLength(4);
      expect(authService.sendMagicLink).toHaveBeenCalledWith(personal.email);
    });

    it('saves the password hash with the account and emails a confirm link', async () => {
      passwordService.hashNewPassword.mockResolvedValue('hash');

      await service.register({ ...personal, password: 'a long sentence' });

      expect(tx.passwordCredential.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', hash: 'hash' },
      });
      expect(passwordService.sendLink).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1' }),
        'CONFIRM_EMAIL',
      );
      expect(authService.sendMagicLink).not.toHaveBeenCalled();
    });

    it('rejects a duplicate email with 409 before writing anything', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(service.register(personal)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(authService.sendMagicLink).not.toHaveBeenCalled();
    });

    it('maps a unique-constraint race inside the transaction to 409', async () => {
      tx.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(service.register(personal)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(authService.sendMagicLink).not.toHaveBeenCalled();
    });

    it('propagates a failure inside the transaction and sends no email (rollback)', async () => {
      tx.lifeArea.createMany.mockRejectedValue(new Error('db down'));

      await expect(service.register(personal)).rejects.toThrow('db down');
      // Every write ran on the transaction client, so Prisma rolls all of them back
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(authService.sendMagicLink).not.toHaveBeenCalled();
    });
  });

  describe('register (with invite)', () => {
    const withInvite = { ...personal, inviteToken: 'raw-token' };

    it('looks the invite up by token hash and joins with its role', async () => {
      tx.organizationInvite.findUnique.mockResolvedValue(activeInvite);
      tx.organizationInvite.updateMany.mockResolvedValue({ count: 1 });

      await service.register(withInvite);

      expect(tx.organizationInvite.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tokenHash: hashToken('raw-token') },
        }),
      );
      expect(tx.user.create).toHaveBeenCalledWith({
        data: {
          ...personal,
          role: 'COACH',
          organizationId: 'org-9',
        },
      });
      expect(tx.organizationMembership.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          organizationId: 'org-9',
          role: 'COACH',
          status: 'ACTIVE',
        },
      });
      expect(tx.organization.create).not.toHaveBeenCalled();
      expect(authService.sendMagicLink).toHaveBeenCalledWith(personal.email);
    });

    it('auto-assigns member to invite coachId when joining with a MEMBER invite', async () => {
      tx.organizationInvite.findUnique.mockResolvedValue({
        ...activeInvite,
        targetRole: 'MEMBER',
        coachId: 'coach-9',
      });
      tx.organizationInvite.updateMany.mockResolvedValue({ count: 1 });
      tx.organizationMembership.findFirst.mockResolvedValue({
        userId: 'coach-9',
      });

      await service.register(withInvite);

      expect(tx.coachMemberAssignment.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            organizationId: 'org-9',
            coachId: 'coach-9',
            memberId: 'user-1',
          }) as unknown,
        }),
      );
    });

    it.each([
      ['unknown', null],
      ['expired', { ...activeInvite, expiresAt: new Date(Date.now() - 1) }],
      ['already accepted', { ...activeInvite, acceptedAt: new Date() }],
      [
        'for a non-active org',
        { ...activeInvite, organization: { status: 'SUSPENDED' } },
      ],
      ['for another email', { ...activeInvite, email: 'someone@else.com' }],
    ])('rejects an invite that is %s', async (_label, invite) => {
      tx.organizationInvite.findUnique.mockResolvedValue(invite);

      await expect(service.register(withInvite)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(authService.sendMagicLink).not.toHaveBeenCalled();
    });

    it('rejects an invite claimed by a concurrent signup', async () => {
      tx.organizationInvite.findUnique.mockResolvedValue(activeInvite);
      tx.organizationInvite.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.register(withInvite)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(tx.user.create).not.toHaveBeenCalled();
    });
  });

  describe('registerOrganization', () => {
    it('creates a PENDING ORGANIZATION, its ORG_ADMIN and life areas', async () => {
      await service.registerOrganization(orgSignup);

      expect(tx.user.create).toHaveBeenCalledWith({
        data: {
          name: orgSignup.name,
          email: orgSignup.email,
          role: 'ORG_ADMIN',
        },
      });
      expect(firstWriteData(tx.organization.create)).toMatchObject({
        name: 'Acme Health',
        type: 'ORGANIZATION',
        status: 'PENDING',
        website: null,
        createdById: 'user-1',
      });
      expect(tx.lifeArea.createMany).toHaveBeenCalledTimes(1);
      expect(authService.sendMagicLink).toHaveBeenCalledWith(orgSignup.email);
    });

    it('rejects a duplicate email with 409', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        service.registerOrganization(orgSignup),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
