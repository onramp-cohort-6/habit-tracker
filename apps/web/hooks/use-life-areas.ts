'use client';

import { useCallback } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import type {
  LifeAreaArchiveRequest,
  LifeAreaCreateRequest,
  LifeAreaListResponse,
  LifeAreaResponse,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { revalidateHabitCaches } from '@/hooks/use-habits';
import { apiPatch, apiPost, type ApiError } from '@/lib/api';

function revalidateLifeAreaCaches() {
  void globalMutate(
    (key) => typeof key === 'string' && key.startsWith('/life-areas'),
    undefined,
    { revalidate: true },
  );
  // The dashboard lists the areas too
  revalidateHabitCaches();
}

export function useLifeAreas({ archived = false } = {}) {
  // Life areas are only used to edit habits, which belong to members
  const { user } = useUser();
  const endpoint = archived ? '/life-areas?archived=true' : '/life-areas';
  const { data, error, isLoading, mutate } = useSWR<
    LifeAreaListResponse,
    ApiError
  >(user?.role === 'MEMBER' ? endpoint : null);

  const createLifeArea = useCallback(async (payload: LifeAreaCreateRequest) => {
    const created = await apiPost<LifeAreaResponse>('/life-areas', payload);
    revalidateLifeAreaCaches();
    return created;
  }, []);

  const setLifeAreaArchived = useCallback(
    async (lifeAreaId: string, payload: LifeAreaArchiveRequest) => {
      const updated = await apiPatch<LifeAreaResponse>(
        `/life-areas/${lifeAreaId}/archive`,
        payload,
      );
      revalidateLifeAreaCaches();
      return updated;
    },
    [],
  );

  return {
    lifeAreas: data?.lifeAreas ?? [],
    isLoading,
    error,
    mutate,
    createLifeArea,
    setLifeAreaArchived,
  };
}
