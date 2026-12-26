import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { SharingConsent, User } from '@repo/db';
import { SharingConsentService } from './sharing-consent.service';
import { PrismaService } from '../database/prisma.service';

type ConsentWhere = {
  organizationId: string;
  userId: string;
  revokedAt: null;
};

/** In-memory stand-in for the SharingConsent table, so history is observable. */
function createConsentTable() {
  const rows: SharingConsent[] = [];
  const isMatch = (row: SharingConsent, where: ConsentWhere) =>
    row.organizationId === where.organizationId &&
    row.userId === where.userId &&
    row.revokedAt === null;

  return {
    rows,
    findFirst: jest.fn(({ where }: { where: ConsentWhere }) =>
      Promise.resolve(
        [...rows].reverse().find((row) => isMatch(row, where)) ?? null,
      ),
    ),
    updateMany: jest.fn(
      ({ where, data }: { where: ConsentWhere; data: { revokedAt: Date } }) => {
        const matches = rows.filter((row) => isMatch(row, where));
        matches.forEach((row) => (row.revokedAt = data.revokedAt));
        return Promise.resolve({ count: matches.length });
      },
    ),
    create: jest.fn(({ data }: { data: Partial<SharingConsent> }) => {
      const row = {
        id: `consent-${rows.length + 1}`,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      } as SharingConsent;
      rows.push(row);
      return Promise.resolve(row);
    }),
  };
}

describe('SharingConsentService', () => {
  let service: SharingConsentService;
  let consents: ReturnType<typeof createConsentTable>;
  const prisma = {
    organization: { findFirst: jest.fn() },
    sharingConsent: {} as ReturnType<typeof createConsentTable>,
    withTenantContext: jest.fn(),
  };

  const member = {
    id: 'user-1',
    role: 'MEMBER',
    organizationId: 'org-1',
  } as User;

  beforeEach(async () => {
    jest.resetAllMocks();
    consents = createConsentTable();
    prisma.sharingConsent = consents;
    prisma.organization.findFirst.mockResolvedValue({ type: 'ORGANIZATION' });
    prisma.withTenantContext.mockImplementation(
      (_user: User, work: (tx: typeof prisma) => Promise<unknown>) =>
        work(prisma),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SharingConsentService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(SharingConsentService);
  });

  it('defaults to NONE', async () => {
    await expect(service.get(member)).resolves.toEqual({
      scope: 'NONE',
      grantedAt: null,
      canShare: true,
    });
  });

  it('keeps the history across grant → revoke → re-grant', async () => {
    const granted = await service.update(member, { scope: 'SUMMARY_ONLY' });
    expect(granted.scope).toBe('SUMMARY_ONLY');
    expect(granted.grantedAt).toBeInstanceOf(Date);

    const revoked = await service.update(member, { scope: 'NONE' });
    expect(revoked).toEqual({ scope: 'NONE', grantedAt: null, canShare: true });

    const regranted = await service.update(member, { scope: 'SUMMARY_ONLY' });
    expect(regranted.scope).toBe('SUMMARY_ONLY');

    // Two grants on record: the first revoked, the second active
    expect(consents.rows).toHaveLength(2);
    expect(consents.rows[0]!.revokedAt).toBeInstanceOf(Date);
    expect(consents.rows[1]!.revokedAt).toBeNull();
    await expect(service.get(member)).resolves.toMatchObject({
      scope: 'SUMMARY_ONLY',
    });
  });

  it('does not add a row when the scope is unchanged', async () => {
    await service.update(member, { scope: 'SUMMARY_ONLY' });
    await service.update(member, { scope: 'SUMMARY_ONLY' });
    await service.update(member, { scope: 'NONE' });
    await service.update(member, { scope: 'NONE' });

    expect(consents.rows).toHaveLength(1);
  });

  it('only touches rows of the caller in their organization', async () => {
    await service.update(member, { scope: 'SUMMARY_ONLY' });

    const where = {
      organizationId: 'org-1',
      userId: 'user-1',
      revokedAt: null,
    };
    expect(consents.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(prisma.withTenantContext).toHaveBeenCalledWith(
      member,
      expect.any(Function),
    );
  });

  it('rejects sharing from a PERSONAL workspace with 400', async () => {
    prisma.organization.findFirst.mockResolvedValue({ type: 'PERSONAL' });

    await expect(
      service.update(member, { scope: 'SUMMARY_ONLY' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(consents.rows).toHaveLength(0);
    await expect(service.get(member)).resolves.toMatchObject({
      canShare: false,
    });
  });

  it.each(['COACH', 'ORG_ADMIN'])('rejects sharing for a %s', async (role) => {
    await expect(
      service.update({ ...member, role } as User, { scope: 'SUMMARY_ONLY' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
