'use client';

import useSWR, { mutate } from 'swr';
import { useCallback } from 'react';
import { apiPost } from '@/lib/api';
import type {
  DevAccountListResponse,
  DevLoginRequest,
  MagicLinkVerifyResponse,
} from '@repo/contracts';

/**
 * Development-only quick sign-in for seeded demo accounts. The API answers
 * 404 unless DEV_LOGIN_ENABLED=true, so `accounts` stays empty everywhere else.
 */
export function useDevLogin() {
  const { data } = useSWR<DevAccountListResponse>('/auth/dev/accounts');

  const signInAs = useCallback(async (body: DevLoginRequest) => {
    const result = await apiPost<MagicLinkVerifyResponse>(
      '/auth/dev/login',
      body,
    );
    await mutate('/auth/me');
    return result;
  }, []);

  return { accounts: data?.data ?? [], signInAs };
}
