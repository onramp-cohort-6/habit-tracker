'use client';

import useSWR from 'swr';
import type { OrganizationDashboardResponse } from '@repo/contracts';
import type { ApiError } from '@/lib/api';

/** Anonymised organisation aggregates for the coach console (F5 API). */
export function useOrganizationDashboard() {
  const { data, error, isLoading, mutate } = useSWR<
    OrganizationDashboardResponse,
    ApiError
  >('/dashboard/organization');

  return {
    dashboard: data,
    isLoading,
    error,
    mutate,
  };
}
