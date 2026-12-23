import type { User } from '@repo/db';
import { HabitAdjustmentsController } from './habit-adjustments.controller';
import type { HabitAdjustmentsService } from './habit-adjustments.service';

describe('HabitAdjustmentsController', () => {
  const caller = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    role: 'MEMBER',
  } as User;
  const adjustmentId = '55555555-5555-4555-8555-555555555555';

  const service = {
    listPending: jest.fn(),
    accept: jest.fn(),
    dismiss: jest.fn(),
  };

  const controller = new HabitAdjustmentsController(
    service as unknown as HabitAdjustmentsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('delegates listPending to service', async () => {
    service.listPending.mockResolvedValue({ adjustments: [] });
    await expect(controller.listPending(caller)).resolves.toEqual({
      adjustments: [],
    });
    expect(service.listPending).toHaveBeenCalledWith(caller);
  });

  it('delegates accept to service', async () => {
    const response = { adjustment: { id: adjustmentId }, habit: { id: 'h-1' } };
    service.accept.mockResolvedValue(response);
    await expect(controller.accept(caller, adjustmentId)).resolves.toEqual(
      response,
    );
    expect(service.accept).toHaveBeenCalledWith(caller, adjustmentId);
  });

  it('delegates dismiss to service', async () => {
    const response = { id: adjustmentId, status: 'DISMISSED' };
    service.dismiss.mockResolvedValue(response);
    await expect(controller.dismiss(caller, adjustmentId)).resolves.toEqual(
      response,
    );
    expect(service.dismiss).toHaveBeenCalledWith(caller, adjustmentId);
  });
});
