import { z } from 'zod';
import { timezoneSchema } from '../common/timezone.schema';
import { sidebarColorSchema } from '../users/sidebar-color.schema';

export const accountSettingsUpdateRequestSchema = z
  .strictObject({
    timezone: timezoneSchema.optional(),
    sidebarColor: sidebarColorSchema.optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Send at least one setting',
  });
export type AccountSettingsUpdateRequest = z.infer<
  typeof accountSettingsUpdateRequestSchema
>;
