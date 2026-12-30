import { z } from 'zod';

export const notificationKindSchema = z.enum([
  'COACH_UPDATE',
  'IDEAS_READY',
  'WEEKLY_INSIGHT',
  'EASIER_VERSION',
  'VOUCHER',
  'DAILY_REMINDER',
  'APPROVAL_WAITING',
  'MEMBER_JOINED',
]);
export type NotificationKind = z.infer<typeof notificationKindSchema>;
