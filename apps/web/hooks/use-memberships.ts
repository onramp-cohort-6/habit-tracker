'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { apiPost } from '@/lib/api';
import type {
  MembershipLeaveRequest,
  MembershipLeaveResponse,
  OrganizationInviteAcceptResponse,
  UserResponse,
} from '@repo/contracts';

/**
 * Mutations for managing the caller's organization memberships.
 * Every mutation updates `/auth/me` immediately and clears/revalidates all
 * other SWR cache entries so no stale data from a previous workspace renders.
 */
export function useMemberships() {
  const { mutate } = useSWRConfig();

  const applyActiveUser = useCallback(
    async (user: UserResponse) => {
      await mutate('/auth/me', user, { revalidate: false });
      await mutate((key) => key !== '/auth/me', undefined, {
        revalidate: true,
      });
    },
    [mutate],
  );

  const switchWorkspace = useCallback(
    async (organizationId: string): Promise<UserResponse> => {
      const user = await apiPost<UserResponse>('/memberships/switch', {
        organizationId,
      });
      await applyActiveUser(user);
      return user;
    },
    [applyActiveUser],
  );

  const acceptInvite = useCallback(
    async (inviteToken: string): Promise<OrganizationInviteAcceptResponse> => {
      const result = await apiPost<OrganizationInviteAcceptResponse>(
        '/organizations/invites/accept',
        { inviteToken },
      );
      await applyActiveUser(result.user);
      return result;
    },
    [applyActiveUser],
  );

  const leaveOrganization = useCallback(
    async (
      organizationId: string,
      input: MembershipLeaveRequest,
    ): Promise<MembershipLeaveResponse> => {
      const result = await apiPost<MembershipLeaveResponse>(
        `/memberships/${organizationId}/leave`,
        input,
      );
      await applyActiveUser(result.user);
      return result;
    },
    [applyActiveUser],
  );

  return { switchWorkspace, acceptInvite, leaveOrganization };
}
