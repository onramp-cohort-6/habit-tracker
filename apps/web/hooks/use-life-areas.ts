'use client';

import useSWR from 'swr';
import type { LifeAreaListResponse } from '@repo/contracts';
import type { ApiError } from '@/lib/api';

export function useLifeAreas() {
  const { data, error, isLoading, mutate } = useSWR<
    LifeAreaListResponse,
    ApiError
  >('/life-areas');

  return {
    lifeAreas: data?.lifeAreas ?? [],
    isLoading,
    error,
    mutate,
  };
}
