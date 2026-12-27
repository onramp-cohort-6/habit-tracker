'use client';

import { useCallback } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import { apiPatch, apiPost, apiPut, type ApiError } from '@/lib/api';
import type {
  CoachGoalCreateRequest,
  CoachMemberDetailResponse,
  CoachMemberListResponse,
  CoachNeedsAttentionResponse,
  GoalArchiveRequest,
  GoalMutationResponse,
  GoalUpdateRequest,
  HabitCreateRequest,
  HabitResponse,
} from '@repo/contracts';

export function revalidateCoachMemberCaches(memberId?: string) {
  void globalMutate(
    (key) =>
      typeof key === 'string' &&
      (key === '/coach/members' ||
        key === '/coach/needs-attention' ||
        (memberId
          ? key === `/coach/members/${memberId}`
          : key.startsWith('/coach/members/'))),
    undefined,
    { revalidate: true },
  );
}

export function useCoachMembers() {
  const { data, error, isLoading, mutate } = useSWR<
    CoachMemberListResponse,
    ApiError
  >('/coach/members');
  return {
    members: data?.members ?? [],
    needsAttention: data?.needsAttention ?? [],
    isLoading,
    error,
    mutate,
  };
}

export function useCoachNeedsAttention(enabled = true) {
  const { data, error, isLoading, mutate } = useSWR<
    CoachNeedsAttentionResponse,
    ApiError
  >(enabled ? '/coach/needs-attention' : null);
  return {
    members: data?.members ?? [],
    pendingAdjustmentsCount: data?.pendingAdjustmentsCount ?? 0,
    isLoading,
    error,
    mutate,
  };
}

export function useCoachMemberDetail(memberId: string | null) {
  const { data, error, isLoading, mutate } = useSWR<
    CoachMemberDetailResponse,
    ApiError
  >(memberId ? `/coach/members/${memberId}` : null);

  const createGoal = useCallback(
    async (body: CoachGoalCreateRequest) => {
      if (!memberId) throw new Error('Member ID is required');
      const res = await apiPost<GoalMutationResponse>(
        `/coach/members/${memberId}/goals`,
        body,
      );
      revalidateCoachMemberCaches(memberId);
      return res;
    },
    [memberId],
  );

  const updateGoal = useCallback(
    async (goalId: string, body: GoalUpdateRequest) => {
      if (!memberId) throw new Error('Member ID is required');
      const res = await apiPut<GoalMutationResponse>(
        `/coach/members/${memberId}/goals/${goalId}`,
        body,
      );
      revalidateCoachMemberCaches(memberId);
      return res;
    },
    [memberId],
  );

  const setGoalArchived = useCallback(
    async (goalId: string, body: GoalArchiveRequest) => {
      if (!memberId) throw new Error('Member ID is required');
      const res = await apiPatch<GoalMutationResponse>(
        `/coach/members/${memberId}/goals/${goalId}/archive`,
        body,
      );
      revalidateCoachMemberCaches(memberId);
      return res;
    },
    [memberId],
  );

  const addHabit = useCallback(
    async (goalId: string, body: HabitCreateRequest) => {
      if (!memberId) throw new Error('Member ID is required');
      const res = await apiPost<HabitResponse>(
        `/coach/members/${memberId}/goals/${goalId}/habits`,
        body,
      );
      revalidateCoachMemberCaches(memberId);
      return res;
    },
    [memberId],
  );

  return {
    detail: data,
    isLoading,
    error,
    mutate,
    createGoal,
    updateGoal,
    setGoalArchived,
    addHabit,
  };
}
