'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { apiPost, type ApiError } from '@/lib/api';
import type {
  HabitAdjustmentAcceptResponse,
  HabitAdjustmentListResponse,
  HabitAdjustmentResponse,
} from '@repo/contracts';
import { revalidateCoachMemberCaches } from './use-coach-members';

export function useCoachAdjustments(memberId?: string) {
  const key = memberId
    ? `/coach/adjustments?memberId=${memberId}`
    : '/coach/adjustments';
  const { data, error, isLoading, mutate } = useSWR<
    HabitAdjustmentListResponse,
    ApiError
  >(key);

  const approve = useCallback(
    async (id: string) => {
      const res = await apiPost<HabitAdjustmentAcceptResponse>(
        `/coach/adjustments/${id}/approve`,
      );
      await mutate();
      revalidateCoachMemberCaches(memberId);
      return res;
    },
    [memberId, mutate],
  );

  const dismiss = useCallback(
    async (id: string) => {
      const res = await apiPost<HabitAdjustmentResponse>(
        `/coach/adjustments/${id}/dismiss`,
      );
      await mutate();
      revalidateCoachMemberCaches(memberId);
      return res;
    },
    [memberId, mutate],
  );

  return {
    adjustments: data?.adjustments ?? [],
    isLoading,
    error,
    mutate,
    approve,
    dismiss,
  };
}
