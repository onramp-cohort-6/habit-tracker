import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { SharingConsent, User } from '@repo/db';
import { SharingConsentService } from './sharing-consent.service';
import { PrismaService } from '../database/prisma.service';

type ConsentWhere = {
  organizationId: string;
  userId: string;
  coachId?: string | { not: null };
  revokedAt: null;
};

/** In-memory stand-in for the SharingConsent table, so history is observable. */
function createConsentTable() {
  const rows: SharingConsent[] = [];
  const matchesCoach = (
    row: SharingConsent,
    coachId: ConsentWhere['coachId'],
  ) => {
    if (coachId === undefined) return true;
    if (typeof coachId === 'string') return row.coachId === coachId;
    return row.coachId !== null;
  };
  const isMatch = (row: SharingConsent, where: ConsentWhere) =>
    row.organizationId === where.organizationId &&
    row.userId === where.userId &&
    matchesCoach(row, where.coachId) &&
    row.revokedAt === null;

  return {
    rows,
    findFirst: jest.fn(({ where }: { where: ConsentWhere }) =>
      Promise.resolve(
        [...rows].reverse().find((row) => isMatch(row, where)) ?? null,
      ),
    ),
    findMany: jest.fn(({ where }: { where: ConsentWhere }) =>
      Promise.resolve([...rows].reverse().filter((row) => isMatch(row, where))),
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
  const coachId = 'coach-1';
  const coachTwoId = 'coach-2';
  const prisma = {
    organization: { findFirst: jest.fn() },
    coachMemberAssignment: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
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
    prisma.coachMemberAssignment.findFirst.mockResolvedValue({
      id: 'assign-1',
    });
    prisma.coachMemberAssignment.findMany.mockResolvedValue([
      {
        coachId,
        coach: { name: 'Coach One' },
        assignedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ]);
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

  it('defaults to NONE with assigned coaches listed', async () => {
    await expect(service.get(member)).resolves.toEqual({
      scope: 'NONE',
      grantedAt: null,
      canShare: true,
      coaches: [
        {
          coachId,
          coachName: 'Coach One',
          scope: 'NONE',
          grantedAt: null,
        },
      ],
    });
  });

  it('keeps the history across grant → upgrade → revoke → re-grant', async () => {
    const granted = await service.update(member, {
      coachId,
      scope: 'SUMMARY_ONLY',
    });
    expect(granted.scope).toBe('SUMMARY_ONLY');
    expect(granted.grantedAt).toBeInstanceOf(Date);

    const upgraded = await service.update(member, {
      coachId,
      scope: 'FULL_HABITS',
    });
    expect(upgraded.scope).toBe('FULL_HABITS');
    expect(upgraded.coaches[0]?.scope).toBe('FULL_HABITS');

    const revoked = await service.update(member, { coachId, scope: 'NONE' });
    expect(revoked).toEqual({
      scope: 'NONE',
      grantedAt: null,
      canShare: true,
      coaches: [
        {
          coachId,
          coachName: 'Coach One',
          scope: 'NONE',
          grantedAt: null,
        },
      ],
    });

    const regranted = await service.update(member, {
      coachId,
      scope: 'SUMMARY_ONLY',
    });
    expect(regranted.scope).toBe('SUMMARY_ONLY');

    // Three grants on record: the first two revoked, the last active
    expect(consents.rows).toHaveLength(3);
    expect(consents.rows[0]!.revokedAt).toBeInstanceOf(Date);
    expect(consents.rows[1]!.revokedAt).toBeInstanceOf(Date);
    expect(consents.rows[2]!.revokedAt).toBeNull();
    await expect(service.get(member)).resolves.toMatchObject({
      scope: 'SUMMARY_ONLY',
    });
  });

  it('tracks consent independently per coach', async () => {
    prisma.coachMemberAssignment.findMany.mockResolvedValue([
      { coachId, coach: { name: 'Coach One' }, assignedAt: new Date() },
      {
        coachId: coachTwoId,
        coach: { name: 'Coach Two' },
        assignedAt: new Date(),
      },
    ]);

    const res = await service.update(member, {
      coachId,
      scope: 'FULL_HABITS',
    });
    expect(res.scope).toBe('FULL_HABITS');
    expect(res.coaches).toEqual([
      expect.objectContaining({ coachId, scope: 'FULL_HABITS' }),
      expect.objectContaining({ coachId: coachTwoId, scope: 'NONE' }),
    ]);
  });

  it('does not add a row when the scope is unchanged', async () => {
    await service.update(member, { coachId, scope: 'SUMMARY_ONLY' });
    await service.update(member, { coachId, scope: 'SUMMARY_ONLY' });
    await service.update(member, { coachId, scope: 'NONE' });
    await service.update(member, { coachId, scope: 'NONE' });

    expect(consents.rows).toHaveLength(1);
  });

  it('rejects sharing with an unassigned coach', async () => {
    prisma.coachMemberAssignment.findFirst.mockResolvedValue(null);

    await expect(
      service.update(member, { coachId: 'other-coach', scope: 'SUMMARY_ONLY' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(consents.rows).toHaveLength(0);
  });

  it('only touches rows of the caller in their organization for the selected coach', async () => {
    await service.update(member, { coachId, scope: 'SUMMARY_ONLY' });

    const where = {
      organizationId: 'org-1',
      userId: 'user-1',
      coachId,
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
      service.update(member, { coachId, scope: 'SUMMARY_ONLY' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(consents.rows).toHaveLength(0);
    await expect(service.get(member)).resolves.toMatchObject({
      canShare: false,
      coaches: [],
    });
  });

  it.each(['COACH', 'ORG_ADMIN'])('rejects sharing for a %s', async (role) => {
    await expect(
      service.update({ ...member, role } as User, {
        coachId,
        scope: 'SUMMARY_ONLY',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
