import type { Organization, User } from '@repo/db';
import type { UserResponse } from '@repo/contracts';

/** The organization fields `toUserResponse` needs. Load them with this select. */
export const userOrganizationSelect = {
  id: true,
  name: true,
  type: true,
  status: true,
} as const;

export type UserWithOrganization = User & {
  organization: Pick<Organization, 'id' | 'name' | 'type' | 'status'> | null;
};

/**
 * Maps a database user to the shape exposed on the wire
 */
export function toUserResponse(user: UserWithOrganization): UserResponse {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    organization: user.organization,
    isConfirmed: user.isConfirmed,
    onboardingCompleted: user.onboardingCompleted,
    timezone: user.timezone,
  };
}
