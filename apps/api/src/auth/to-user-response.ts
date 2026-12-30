import type { Organization, OrganizationMembership, User } from '@repo/db';
import type { MembershipResponse, UserResponse } from '@repo/contracts';

/** The organization fields `toUserResponse` and `toMembershipResponse` need. */
export const userOrganizationSelect = {
  id: true,
  name: true,
  type: true,
  status: true,
} as const;

export const userMembershipSelect = {
  id: true,
  organizationId: true,
  role: true,
  status: true,
  joinedAt: true,
  leftAt: true,
  organization: { select: userOrganizationSelect },
} as const;

export type SelectedOrganization = Pick<
  Organization,
  'id' | 'name' | 'type' | 'status'
>;

export type MembershipWithOrganization = Pick<
  OrganizationMembership,
  'id' | 'organizationId' | 'role' | 'status' | 'joinedAt' | 'leftAt'
> & {
  organization: SelectedOrganization;
};

export type UserWithOrganization = User & {
  organization: SelectedOrganization | null;
  memberships?: readonly MembershipWithOrganization[];
};

export function toMembershipResponse(
  membership: MembershipWithOrganization,
): MembershipResponse {
  return {
    id: membership.id,
    organizationId: membership.organizationId,
    role: membership.role,
    status: membership.status,
    joinedAt: membership.joinedAt,
    leftAt: membership.leftAt,
    organization: membership.organization,
  };
}

/** Sorts Personal Workspace first, then other workspaces by join date ascending. */
export function sortMemberships(
  memberships: readonly MembershipWithOrganization[],
): MembershipWithOrganization[] {
  return [...memberships].sort((a, b) => {
    const aPersonal = a.organization.type === 'PERSONAL' ? 0 : 1;
    const bPersonal = b.organization.type === 'PERSONAL' ? 0 : 1;
    if (aPersonal !== bPersonal) {
      return aPersonal - bPersonal;
    }
    return a.joinedAt.getTime() - b.joinedAt.getTime();
  });
}

/**
 * Maps a database user to the shape exposed on the wire.
 */
export function toUserResponse(user: UserWithOrganization): UserResponse {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    organization: user.organization,
    memberships: (user.memberships ?? []).map(toMembershipResponse),
    isConfirmed: user.isConfirmed,
    onboardingCompleted: user.onboardingCompleted,
    timezone: user.timezone,
    sidebarColor: user.sidebarColor,
  };
}
