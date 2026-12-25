'use client';

import useSWR from 'swr';
import type { LifeAreaListResponse } from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import type { ApiError } from '@/lib/api';

export function useLifeAreas() {
  // Life areas are only used to edit habits, which belong to members
  const { user } = useUser();
  const { data, error, isLoading, mutate } = useSWR<
    LifeAreaListResponse,
    ApiError
  >(user?.role === 'MEMBER' ? '/life-areas' : null);

  return {
    lifeAreas: data?.lifeAreas ?? [],
    isLoading,
    error,
    mutate,
  };
}
