'use client';

import useSWR from 'swr';
import { useCallback } from 'react';
import { apiPut } from '@/lib/api';
import type {
  SharingConsentResponse,
  SharingConsentUpdateRequest,
} from '@repo/contracts';

const SHARING_CONSENT_ENDPOINT = '/profile/sharing-consent';

/**
 * The signed-in member's consent to share a weekly summary with their coaches.
 */
export function useSharingConsent() {
  const { data, error, isLoading, mutate } = useSWR<SharingConsentResponse>(
    SHARING_CONSENT_ENDPOINT,
  );

  const updateScope = useCallback(
    async (scope: SharingConsentUpdateRequest['scope']) => {
      const result = await apiPut<SharingConsentResponse>(
        SHARING_CONSENT_ENDPOINT,
        { scope },
      );
      await mutate(result, { revalidate: false });
      return result;
    },
    [mutate],
  );

  return { consent: data, isLoading, error, updateScope };
}
