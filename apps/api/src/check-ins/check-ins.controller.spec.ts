import type { User } from '@repo/db';
import { CheckInsController } from './check-ins.controller';
import { CheckInsService } from './check-ins.service';

describe('CheckInsController', () => {
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    timezone: 'UTC',
  } as User;

  const getCheckInsForDay = jest.fn();
  const upsertCheckIn = jest.fn();
  const getHistory = jest.fn();

  const service = {
    getCheckInsForDay,
    upsertCheckIn,
    getHistory,
  } as unknown as CheckInsService;

  const controller = new CheckInsController(service);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('delegates GET /check-ins to CheckInsService.getCheckInsForDay', async () => {
    getCheckInsForDay.mockResolvedValue({
      date: '2026-12-19',
      totalCompleted: 0,
      totalScheduled: 0,
      groups: [],
    });
    await expect(
      controller.getForDay(user, { date: '2026-12-19' }),
    ).resolves.toMatchObject({ date: '2026-12-19' });
    expect(getCheckInsForDay).toHaveBeenCalledWith(user, {
      date: '2026-12-19',
    });
  });

  it('delegates PUT /habits/:id/check-ins/:date to CheckInsService.upsertCheckIn', async () => {
    const habitId = '44444444-4444-4444-8444-444444444401';
    upsertCheckIn.mockResolvedValue({
      id: null,
      habitId,
      checkInDate: '2026-12-19',
      status: null,
      note: null,
      recordedAt: null,
      updatedAt: null,
    });
    await controller.upsert(user, habitId, '2026-12-19', {
      status: null,
    });
    expect(upsertCheckIn).toHaveBeenCalledWith(user, habitId, '2026-12-19', {
      status: null,
    });
  });

  it('delegates GET /history to CheckInsService.getHistory', async () => {
    getHistory.mockResolvedValue({
      from: '2026-12-01',
      to: '2026-12-07',
      days: [],
    });
    await controller.history(user, { from: '2026-12-01', to: '2026-12-07' });
    expect(getHistory).toHaveBeenCalledWith(user, {
      from: '2026-12-01',
      to: '2026-12-07',
    });
  });
});
