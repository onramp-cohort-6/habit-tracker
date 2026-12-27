import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas } from '@repo/db';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/database/prisma.service';

// Database-level guarantees from the ERD review: foreign keys that carry
// organizationId, and delete rules that never wipe other people's data.
// Needs Postgres and Redis: run `npm run services:init` first
describe('Tenant integrity (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];

  /** A user who owns an ACTIVE organization with the default life areas. */
  async function tenant(label: string) {
    const user = await prisma.user.create({
      data: {
        name: `Tenant ${label}`,
        email: `e2e-tenant-${label}-${runId}@example.com`,
        isConfirmed: true,
      },
    });
    userIds.push(user.id);
    const org = await prisma.organization.create({
      data: {
        name: `Tenant ${label}`,
        slug: `e2e-tenant-${label}-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: org.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(prisma, org.id);
    const lifeArea = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: org.id, key: 'health' },
    });
    return { userId: user.id, organizationId: org.id, lifeAreaId: lifeArea.id };
  }

  /** A second member of an existing organization. */
  async function member(label: string, organizationId: string) {
    const user = await prisma.user.create({
      data: {
        name: `Member ${label}`,
        email: `e2e-tenant-${label}-${runId}@example.com`,
        isConfirmed: true,
        organizationId,
      },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    userIds.push(user.id);
    return user.id;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  }, 30_000);

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it("rejects a habit that uses another organization's life area", async () => {
    const a = await tenant('a1');
    const b = await tenant('b1');

    await expect(
      prisma.habit.create({
        data: {
          organizationId: a.organizationId,
          userId: a.userId,
          lifeAreaId: b.lifeAreaId,
          title: 'Cross-tenant',
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects a habit for a user from another organization', async () => {
    const a = await tenant('a2');
    const b = await tenant('b2');

    await expect(
      prisma.habit.create({
        data: {
          organizationId: a.organizationId,
          userId: b.userId,
          lifeAreaId: a.lifeAreaId,
          title: 'Cross-tenant',
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects a check-in that does not match its habit's owner", async () => {
    const a = await tenant('a3');
    const otherMemberId = await member('a3-other', a.organizationId);
    const habit = await prisma.habit.create({
      data: {
        organizationId: a.organizationId,
        userId: a.userId,
        lifeAreaId: a.lifeAreaId,
        title: 'Walk',
      },
    });

    await expect(
      prisma.habitCheckIn.create({
        data: {
          organizationId: a.organizationId,
          habitId: habit.id,
          userId: otherMemberId,
          checkInDate: new Date('2026-12-01'),
        },
      }),
    ).rejects.toThrow();
  });

  it('refuses to delete a life area that has habits, but allows archiving', async () => {
    const a = await tenant('a4');
    await prisma.habit.create({
      data: {
        organizationId: a.organizationId,
        userId: a.userId,
        lifeAreaId: a.lifeAreaId,
        title: 'Stretch',
      },
    });

    await expect(
      prisma.lifeArea.delete({ where: { id: a.lifeAreaId } }),
    ).rejects.toThrow();
    await expect(
      prisma.lifeArea.update({
        where: { id: a.lifeAreaId },
        data: { isArchived: true },
      }),
    ).resolves.toMatchObject({ isArchived: true });
    await expect(
      prisma.habit.count({ where: { lifeAreaId: a.lifeAreaId } }),
    ).resolves.toBe(1);
  });

  it('keeps a member-added life area private to its owner organization', async () => {
    const a = await tenant('a5');
    const b = await tenant('b5');

    // A private area must belong to a user of the same organization
    await expect(
      prisma.lifeArea.create({
        data: {
          organizationId: a.organizationId,
          userId: b.userId,
          name: 'Music',
          colorHex: '#000000',
          sortOrder: 10,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.lifeArea.create({
        data: {
          organizationId: a.organizationId,
          userId: a.userId,
          name: 'Music',
          colorHex: '#000000',
          sortOrder: 10,
        },
      }),
    ).resolves.toMatchObject({ userId: a.userId, key: null });
  });

  it('refuses to delete an organization that still has members', async () => {
    const a = await tenant('a6');
    await member('a6-other', a.organizationId);

    await expect(
      prisma.organization.delete({ where: { id: a.organizationId } }),
    ).rejects.toThrow();
    // Deleting the creator would take the org with it, so it is refused too
    await expect(
      prisma.user.delete({ where: { id: a.userId } }),
    ).rejects.toThrow();
    await expect(
      prisma.user.count({ where: { organizationId: a.organizationId } }),
    ).resolves.toBe(2);
  });

  it('deletes a sole owner together with their organization and its data', async () => {
    const a = await tenant('a7');
    await prisma.habit.create({
      data: {
        organizationId: a.organizationId,
        userId: a.userId,
        lifeAreaId: a.lifeAreaId,
        title: 'Read',
      },
    });

    await prisma.user.delete({ where: { id: a.userId } });

    await expect(
      prisma.organization.count({ where: { id: a.organizationId } }),
    ).resolves.toBe(0);
    await expect(
      prisma.lifeArea.count({ where: { organizationId: a.organizationId } }),
    ).resolves.toBe(0);
  });
});
