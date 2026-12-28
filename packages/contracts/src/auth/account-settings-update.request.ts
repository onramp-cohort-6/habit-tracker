import { z } from 'zod';
import { timezoneSchema } from '../common/timezone.schema';

export const accountSettingsUpdateRequestSchema = z.strictObject({
  timezone: timezoneSchema,
});
export type AccountSettingsUpdateRequest = z.infer<
  typeof accountSettingsUpdateRequestSchema
>;
