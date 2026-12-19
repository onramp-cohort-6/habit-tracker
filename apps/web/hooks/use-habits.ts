'use client';

import { useCallback } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import { apiPatch, apiPost, apiPut, type ApiError } from '@/lib/api';
import type {
  HabitArchiveRequest,
  HabitCreateRequest,
  HabitListResponse,
  HabitResponse,
  HabitUpdateRequest,
} from '@repo/contracts';

export interface UseHabitsFilters {
  archived?: boolean;
  lifeAreaId?: string;
  q?: string;
}

export function revalidateHabitCaches() {
  void globalMutate(
    (key) =>
      typeof key === 'string' &&
      (key.startsWith('/habits') ||
        key.startsWith('/check-ins') ||
        key.startsWith('/dashboard/member') ||
        key.startsWith('/history')),
    undefined,
    { revalidate: true },
  );
}

function buildHabitsEndpoint(filters: UseHabitsFilters): string {
  const params = new URLSearchParams();
  params.set('archived', String(filters.archived ?? false));
  if (filters.lifeAreaId) {
    params.set('lifeAreaId', filters.lifeAreaId);
  }
  if (filters.q?.trim()) {
    params.set('q', filters.q.trim());
  }
  return `/habits?${params.toString()}`;
}

export function useHabits(filters: UseHabitsFilters = {}) {
  const endpoint = buildHabitsEndpoint(filters);
  const { data, error, isLoading, mutate } = useSWR<
    HabitListResponse,
    ApiError
  >(endpoint);

  const createHabit = useCallback(async (payload: HabitCreateRequest) => {
    const created = await apiPost<HabitResponse>('/habits', payload);
    revalidateHabitCaches();
    return created;
  }, []);

  const updateHabit = useCallback(
    async (habitId: string, payload: HabitUpdateRequest) => {
      const updated = await apiPut<HabitResponse>(
        `/habits/${habitId}`,
        payload,
      );
      revalidateHabitCaches();
      return updated;
    },
    [],
  );

  const setHabitArchived = useCallback(
    async (habitId: string, payload: HabitArchiveRequest) => {
      const updated = await apiPatch<HabitResponse>(
        `/habits/${habitId}/archive`,
        payload,
      );
      revalidateHabitCaches();
      return updated;
    },
    [],
  );

  return {
    habits: data?.habits ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    mutate,
    createHabit,
    updateHabit,
    setHabitArchived,
  };
}
