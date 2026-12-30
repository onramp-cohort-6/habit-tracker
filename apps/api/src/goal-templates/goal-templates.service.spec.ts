import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import type { NotifierService } from '../notifications/notifier.service';
import { GoalTemplatesService } from './goal-templates.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';
const MEMBER = '33333333-3333-4333-8333-333333333333';
const AREA = '44444444-4444-4444-8444-444444444444';
const coach = { id: COACH, organizationId: ORG, role: 'COACH' } as User;

function harness() {
  const tx = {
    goalTemplate: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    goalTemplateHabit: { deleteMany: jest.fn(), createMany: jest.fn() },
    lifeArea: { findMany: jest.fn() },
    coachMemberAssignment: { findMany: jest.fn() },
    goal: { create: jest.fn(), findFirstOrThrow: jest.fn() },
    habit: { create: jest.fn() },
  };
  const prisma = {
    withTenantContext: jest.fn((_u: User, fn: (c: typeof tx) => unknown) =>
      fn(tx),
    ),
  };
  return {
    service: new GoalTemplatesService(
      prisma as unknown as PrismaService,
      { notify: jest.fn() } as unknown as NotifierService,
    ),
    tx,
  };
}

describe('GoalTemplatesService', () => {
  it('rejects non-shared life areas when creating a template', async () => {
    const { service, tx } = harness();
    tx.lifeArea.findMany.mockResolvedValue([]);

    await expect(
      service.create(coach, {
        title: 'Sleep Plan',
        habits: [
          { title: 'No screens', lifeAreaId: AREA, frequencyType: 'DAILY' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects assigning a template to an unassigned member', async () => {
    const { service, tx } = harness();
    tx.goalTemplate.findFirst.mockResolvedValue({
      id: 'tpl-1',
      title: 'Sleep Plan',
      description: null,
      habits: [],
    });
    tx.coachMemberAssignment.findMany.mockResolvedValue([]);

    await expect(
      service.assign(coach, 'tpl-1', { memberIds: [MEMBER] }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when template does not exist', async () => {
    const { service, tx } = harness();
    tx.goalTemplate.findFirst.mockResolvedValue(null);

    await expect(
      service.setArchived(coach, 'missing', { isArchived: true }),
    ).rejects.toThrow(NotFoundException);
  });
});
