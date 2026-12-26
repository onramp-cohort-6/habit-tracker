import type { User } from '@repo/db';
import { HabitsController } from './habits.controller';
import { HabitsService } from './habits.service';
import { LifeAreasController } from './life-areas.controller';
import { LifeAreasService } from './life-areas.service';

describe('Habits & LifeAreas Controllers', () => {
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
  } as User;

  const listHabits = jest.fn();
  const create = jest.fn();
  const update = jest.fn();
  const setArchived = jest.fn();

  const habitsService = {
    listHabits,
    create,
    update,
    setArchived,
  } as unknown as HabitsService;

  const lifeAreas = {
    list: jest.fn(),
    create: jest.fn(),
    setArchived: jest.fn(),
  };
  const lifeAreasController = new LifeAreasController(
    lifeAreas as unknown as LifeAreasService,
  );
  const habitsController = new HabitsController(habitsService);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('delegates the /life-areas routes to LifeAreasService', async () => {
    const areaId = '33333333-3333-4333-8333-333333333333';

    await lifeAreasController.list(user, { archived: false });
    expect(lifeAreas.list).toHaveBeenCalledWith(user, { archived: false });

    const input = { name: 'Music', colorHex: '#DB2777' } as const;
    await lifeAreasController.create(user, input);
    expect(lifeAreas.create).toHaveBeenCalledWith(user, input);

    await lifeAreasController.archive(user, areaId, { isArchived: true });
    expect(lifeAreas.setArchived).toHaveBeenCalledWith(user, areaId, {
      isArchived: true,
    });
  });

  it('delegates GET /habits to HabitsService.listHabits', async () => {
    listHabits.mockResolvedValue({ habits: [], total: 0 });
    await expect(
      habitsController.list(user, { archived: false }),
    ).resolves.toEqual({ habits: [], total: 0 });
    expect(listHabits).toHaveBeenCalledWith(user, {
      archived: false,
    });
  });

  it('delegates POST /habits, PUT /habits/:id, and PATCH /habits/:id/archive', async () => {
    const habitId = '44444444-4444-4444-8444-444444444444';
    const lifeAreaId = '33333333-3333-4333-8333-333333333333';

    await habitsController.create(user, {
      lifeAreaId,
      title: 'Meditate',
      frequencyType: 'DAILY',
    });
    expect(create).toHaveBeenCalledWith(user, {
      lifeAreaId,
      title: 'Meditate',
      frequencyType: 'DAILY',
    });

    await habitsController.update(user, habitId, {
      lifeAreaId,
      title: 'Meditate 10m',
      frequencyType: 'WEEKDAYS',
    });
    expect(update).toHaveBeenCalledWith(user, habitId, {
      lifeAreaId,
      title: 'Meditate 10m',
      frequencyType: 'WEEKDAYS',
    });

    await habitsController.archive(user, habitId, { isArchived: true });
    expect(setArchived).toHaveBeenCalledWith(user, habitId, {
      isArchived: true,
    });
  });
});
