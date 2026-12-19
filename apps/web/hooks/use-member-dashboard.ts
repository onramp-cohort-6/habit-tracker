'use client';

import useSWR from 'swr';
import type { MemberDashboardResponse } from '@repo/contracts';
import type { ApiError } from '@/lib/api';

export function useMemberDashboard() {
  const { data, error, isLoading, mutate } = useSWR<
    MemberDashboardResponse,
    ApiError
  >('/dashboard/member');

  return {
    dashboard: data,
    isLoading,
    error,
    mutate,
  };
}
