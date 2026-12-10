import { z } from 'zod';

// The roles an invite can grant. ORG_ADMIN is never granted by invite.
export const inviteTargetRoleSchema = z.enum(['MEMBER', 'COACH']);
export type InviteTargetRole = z.infer<typeof inviteTargetRoleSchema>;
