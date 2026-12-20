import type { User } from '@repo/db';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

describe('DashboardController', () => {
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    timezone: 'UTC',
  } as User;

  const getMemberDashboard = jest.fn();
  const service = {
    getMemberDashboard,
  } as unknown as DashboardService;

  const controller = new DashboardController(service);

  it('delegates GET /dashboard/member to DashboardService.getMemberDashboard', async () => {
    getMemberDashboard.mockResolvedValue({
      asOfDate: '2026-12-19',
      overallScore: 0,
      currentStreak: 0,
      bestStreak: 0,
      todayProgress: { completed: 0, scheduled: 0 },
      totalActiveHabits: 0,
      lifeAreaCompletions: [],
      heatmap: [],
    });

    const result = await controller.getMemberDashboard(user);
    expect(getMemberDashboard).toHaveBeenCalledWith(user);
    expect(result.asOfDate).toBe('2026-12-19');
  });
});
