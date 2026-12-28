'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { apiDelete, apiPost, type ApiError } from '@/lib/api';
import type {
  CoachAssignmentCreateRequest,
  CoachAssignmentListResponse,
  CoachAssignmentResponse,
} from '@repo/contracts';

export function useCoachAssignments(enabled = true) {
  const { data, error, isLoading, mutate } = useSWR<
    CoachAssignmentListResponse,
    ApiError
  >(enabled ? '/coach-assignments' : null);

  const assign = useCallback(
    async (body: CoachAssignmentCreateRequest) => {
      const res = await apiPost<CoachAssignmentResponse>(
        '/coach-assignments',
        body,
      );
      await mutate();
      return res;
    },
    [mutate],
  );

  const unassign = useCallback(
    async (coachId: string, memberId: string) => {
      await apiDelete<{ success: boolean }>(
        `/coach-assignments/${coachId}/${memberId}`,
      );
      await mutate();
    },
    [mutate],
  );

  return {
    assignments: data?.assignments ?? [],
    coaches: data?.coaches ?? [],
    members: data?.members ?? [],
    isLoading,
    error,
    mutate,
    assign,
    unassign,
  };
}
