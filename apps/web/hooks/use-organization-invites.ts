'use client';

import useSWR from 'swr';
import { useCallback } from 'react';
import { apiPost } from '@/lib/api';
import type {
  OrganizationInviteCreateRequest,
  OrganizationInviteCreateResponse,
  OrganizationInviteListResponse,
} from '@repo/contracts';

const INVITES_ENDPOINT = '/organizations/invites';

/**
 * Invites of the caller's organization (ORG_ADMIN and COACH only).
 */
export function useOrganizationInvites() {
  const { data, error, isLoading, mutate } =
    useSWR<OrganizationInviteListResponse>(INVITES_ENDPOINT);

  const createInvite = useCallback(
    async (input: OrganizationInviteCreateRequest) => {
      const result = await apiPost<OrganizationInviteCreateResponse>(
        INVITES_ENDPOINT,
        input,
      );
      await mutate();
      return result;
    },
    [mutate],
  );

  return {
    invites: data?.invites,
    isLoading,
    error,
    createInvite,
  };
}
