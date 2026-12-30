import type { PrismaService } from '../database/prisma.service';
import { DailyRemindersService } from './daily-reminders.service';
import type { NotifierService } from './notifier.service';

const day = (date: string) => new Date(`${date}T00:00:00Z`);

describe('DailyRemindersService', () => {
  const prisma = {
    notificationPreference: { findMany: jest.fn() },
    habit: { findMany: jest.fn() },
  };
  const notifier = { notify: jest.fn() };
  const service = new DailyRemindersService(
    prisma as unknown as PrismaService,
    notifier as unknown as NotifierService,
  );

  const preference = (reminderAt: string, timezone: string) => ({
    id: 'pref-1',
    userId: 'user-1',
    organizationId: 'org-1',
    reminderAt,
    user: { timezone },
  });
  const habit = (overrides: object = {}) => ({
    id: 'habit-1',
    lifeAreaId: 'area-1',
    isArchived: false,
    frequencyType: 'DAILY',
    frequencyConfig: null,
    checkIns: [],
    ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.notificationPreference.findMany.mockResolvedValue([
      preference('19:00', 'Asia/Beirut'),
    ]);
    prisma.habit.findMany.mockResolvedValue([habit()]);
  });

  it('reminds at the local time, once for the local day', async () => {
    // 19:00 in Beirut is 17:00 UTC in winter
    await service.sendDue(new Date('2026-12-30T17:00:00Z'));
    await service.sendDue(new Date('2026-12-30T17:15:00Z'));

    expect(notifier.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'DAILY_REMINDER',
        userId: 'user-1',
        title: 'One habit is still open today',
        eventKey: '2026-12-30',
      }),
    );
    // Both checks name the same event, so only one is delivered
    const keys = (notifier.notify.mock.calls as [{ eventKey: string }][]).map(
      ([news]) => news.eventKey,
    );
    expect(new Set(keys).size).toBe(1);
  });

  it.each(['2026-12-30T16:45:00Z', '2026-12-30T17:30:00Z'])(
    'stays quiet at another time (%s)',
    async (now) => {
      expect(await service.sendDue(new Date(now))).toBe(0);
    },
  );

  it('counts 23:50 for the day before when checked at midnight', async () => {
    prisma.notificationPreference.findMany.mockResolvedValue([
      preference('23:50', 'UTC'),
    ]);
    await service.sendDue(new Date('2026-12-31T00:00:00Z'));
    expect(notifier.notify).toHaveBeenCalledWith(
      expect.objectContaining({ eventKey: '2026-12-30' }),
    );
  });

  it.each([
    ['there is no habit', []],
    [
      'today is already recorded',
      [
        habit({
          checkIns: [{ checkInDate: day('2026-12-30'), status: 'SKIPPED' }],
        }),
      ],
    ],
    [
      'the weekly target is reached',
      [
        habit({
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 1 },
          checkIns: [{ checkInDate: day('2026-12-28'), status: 'COMPLETED' }],
        }),
      ],
    ],
    [
      // 2026-12-30 is a Wednesday
      'it is not planned today',
      [
        habit({
          frequencyType: 'CUSTOM_DAYS',
          frequencyConfig: { days: [1, 5] },
        }),
      ],
    ],
  ])('says nothing when %s', async (_reason, habits) => {
    prisma.habit.findMany.mockResolvedValue(habits);
    expect(await service.sendDue(new Date('2026-12-30T17:00:00Z'))).toBe(0);
    expect(notifier.notify).not.toHaveBeenCalled();
  });
});
