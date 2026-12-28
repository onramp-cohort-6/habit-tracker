'use client';

import { useCallback } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import { useUser } from '@/hooks/use-auth';
import { apiPatch, apiPost, apiPut, type ApiError } from '@/lib/api';
import type {
  GoalArchiveRequest,
  GoalCreateRequest,
  GoalListResponse,
  GoalMutationResponse,
  GoalUpdateRequest,
} from '@repo/contracts';

export interface UseGoalsOptions {
  archived?: boolean;
  organizationId?: string;
  coachId?: string;
  scope?: 'all' | 'current';
}

export function revalidateGoalCaches() {
  void globalMutate(
    (key) => typeof key === 'string' && key.startsWith('/goals'),
    undefined,
    { revalidate: true },
  );
}

function revalidateAfterGoalMutation(refreshQueued: boolean, userId?: string) {
  revalidateGoalCaches();
  void globalMutate(
    (key) =>
      Array.isArray(key) &&
      key[0] === '/profile' &&
      (!userId || key[1] === userId),
    undefined,
    { revalidate: true },
  );
  if (refreshQueued) {
    void globalMutate(
      (key) =>
        Array.isArray(key) &&
        key[0] === '/ai/recommendations' &&
        (!userId || key[1] === userId),
      undefined,
      { revalidate: true },
    );
  }
}

export function useGoals(options: UseGoalsOptions = {}) {
  const { user } = useUser();
  const params = new URLSearchParams();
  if (options.archived) params.set('archived', 'true');
  if (options.organizationId)
    params.set('organizationId', options.organizationId);
  if (options.coachId) params.set('coachId', options.coachId);
  if (options.scope) params.set('scope', options.scope);
  const qs = params.toString();
  const key = qs ? `/goals?${qs}` : '/goals';

  const { data, error, isLoading, mutate } = useSWR<GoalListResponse, ApiError>(
    key,
  );

  const createGoal = useCallback(
    async (body: GoalCreateRequest) => {
      const result = await apiPost<GoalMutationResponse>('/goals', body);
      revalidateAfterGoalMutation(result.refreshQueued, user?.id);
      return result;
    },
    [user?.id],
  );

  const updateGoal = useCallback(
    async (id: string, body: GoalUpdateRequest) => {
      const result = await apiPut<GoalMutationResponse>(`/goals/${id}`, body);
      revalidateAfterGoalMutation(result.refreshQueued, user?.id);
      return result;
    },
    [user?.id],
  );

  const setGoalArchived = useCallback(
    async (id: string, body: GoalArchiveRequest) => {
      const result = await apiPatch<GoalMutationResponse>(
        `/goals/${id}/archive`,
        body,
      );
      revalidateAfterGoalMutation(result.refreshQueued, user?.id);
      return result;
    },
    [user?.id],
  );

  return {
    goals: data?.goals ?? [],
    isLoading,
    error,
    mutate,
    createGoal,
    updateGoal,
    setGoalArchived,
  };
}
