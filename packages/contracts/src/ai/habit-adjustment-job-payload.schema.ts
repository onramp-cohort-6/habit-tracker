import { z } from 'zod';

export const habitAdjustmentJobPayloadSchema = z.strictObject({
  habitId: z.uuid(),
});
export type HabitAdjustmentJobPayload = z.infer<
  typeof habitAdjustmentJobPayloadSchema
>;
