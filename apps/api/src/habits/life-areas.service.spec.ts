import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import { LifeAreasService } from './life-areas.service';

describe('LifeAreasService', () => {
  const caller = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    role: 'MEMBER',
  } as User;
  const { id: userId, organizationId } = caller;
  const areaId = '33333333-3333-4333-8333-333333333333';
  const visibleToCaller = [{ userId: null }, { userId }];
  const input = { name: 'Music', colorHex: '#DB2777' } as const;

  const prisma = {
    lifeArea: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    withTenantContext: jest.fn(),
  };
  let service: LifeAreasService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.lifeArea.findMany.mockResolvedValue([
      { name: 'Career', isArchived: false, sortOrder: 1 },
      { name: 'Learning', isArchived: false, sortOrder: 4 },
      { name: 'Old Hobby', isArchived: true, sortOrder: 5 },
    ]);
    prisma.lifeArea.create.mockResolvedValue({ id: areaId });
    prisma.lifeArea.update.mockResolvedValue({ id: areaId });
    service = new LifeAreasService(prisma as unknown as PrismaService);
  });

  it.each([true, false])(
    'lists shared and own areas with archived=%s',
    async (archived) => {
      await service.list(caller, { archived });
      expect(prisma.lifeArea.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId, isArchived: archived, OR: visibleToCaller },
        }),
      );
    },
  );

  it('rejects a user without an organization', async () => {
    await expect(
      service.list({ ...caller, organizationId: null }, { archived: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a private area after the existing ones', async () => {
    await service.create(caller, input);
    expect(prisma.lifeArea.create).toHaveBeenCalledWith({
      data: { organizationId, userId, ...input, sortOrder: 6 },
    });
  });

  it.each([
    ['career', 'You already have a life area called "Career"'],
    ['old  HOBBY', 'You archived a life area called "Old Hobby"'],
  ])('rejects the taken name "%s"', async (name, message) => {
    const attempt = service.create(caller, { ...input, name });
    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
    await expect(attempt).rejects.toThrow(message);
    expect(prisma.lifeArea.create).not.toHaveBeenCalled();
  });

  it('reports a concurrent duplicate as the same conflict', async () => {
    prisma.lifeArea.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(service.create(caller, input)).rejects.toThrow(
      new ConflictException('You already have a life area called "Music"'),
    );
  });

  it.each([true, false])(
    "sets isArchived=%s on the caller's own area",
    async (isArchived) => {
      prisma.lifeArea.findFirst.mockResolvedValue({ userId });
      await service.setArchived(caller, areaId, { isArchived });
      expect(prisma.lifeArea.update).toHaveBeenCalledWith({
        where: { id: areaId, organizationId, userId },
        data: { isArchived },
      });
    },
  );

  it.each([
    ['a shared area', { userId: null }, ForbiddenException],
    ['an area the caller cannot see', null, NotFoundException],
  ])('does not archive %s', async (_, found, error) => {
    prisma.lifeArea.findFirst.mockResolvedValue(found);
    await expect(
      service.setArchived(caller, areaId, { isArchived: true }),
    ).rejects.toBeInstanceOf(error);
    expect(prisma.lifeArea.update).not.toHaveBeenCalled();
  });
});
