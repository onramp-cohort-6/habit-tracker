import { z } from 'zod';

export const userRoleSchema = z.enum([
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'COACH',
  'MEMBER',
]);
export type UserRole = z.infer<typeof userRoleSchema>;
