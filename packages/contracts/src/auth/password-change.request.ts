import { z } from 'zod';
import { currentPasswordSchema, newPasswordSchema } from './password.schema';

// Request for POST /auth/password/change
export const passwordChangeRequestSchema = z.object({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
});
export type PasswordChangeRequest = z.infer<typeof passwordChangeRequestSchema>;
