'use client';

import { useCallback, useEffect, useRef } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import type {
  AiJobStatusListResponse,
  HabitAdjustmentAcceptResponse,
  HabitAdjustmentListResponse,
  HabitAdjustmentResponse,
} from '@repo/contracts';
import { apiPost, type ApiError } from '@/lib/api';

const ADJUSTMENTS_KEY = '/ai/adjustments';
const JOBS_STATUS_KEY = '/ai/jobs/status';
const POLL_MS = 2000;

function revalidateAfterAccept() {
  void globalMutate(
    (key) =>
      typeof key === 'string' &&
      (key.startsWith('/check-ins') ||
        key.startsWith('/habits') ||
        key.startsWith('/dashboard/member') ||
        key.startsWith('/history')),
    undefined,
    { revalidate: true },
  );
}

/**
 * Loads pending AI Habit Adjustment suggestions for the signed-in member and
 * polls `/ai/jobs/status` while any `HABIT_ADJUSTMENT` job is in flight so
 * newly generated banners appear automatically.
 */
export function useHabitAdjustments() {
  const { data, error, isLoading, mutate } = useSWR<
    HabitAdjustmentListResponse,
    ApiError
  >(ADJUSTMENTS_KEY);

  const seenInFlightIdsRef = useRef<Set<string>>(new Set());

  const { data: inFlight } = useSWR<AiJobStatusListResponse, ApiError>(
    JOBS_STATUS_KEY,
    {
      refreshInterval: (latest) =>
        latest?.jobs.some((job) => job.jobType === 'HABIT_ADJUSTMENT')
          ? POLL_MS
          : 0,
    },
  );

  useEffect(() => {
    if (!inFlight) return;
    const currentIds = new Set(
      inFlight.jobs
        .filter((job) => job.jobType === 'HABIT_ADJUSTMENT')
        .map((job) => job.id),
    );
    const hadFinished = [...seenInFlightIdsRef.current].some(
      (id) => !currentIds.has(id),
    );
    seenInFlightIdsRef.current = currentIds;
    if (hadFinished) {
      void mutate();
    }
  }, [inFlight, mutate]);

  const acceptAdjustment = useCallback(
    async (id: string) => {
      const result = await apiPost<HabitAdjustmentAcceptResponse>(
        `${ADJUSTMENTS_KEY}/${id}/accept`,
      );
      await mutate();
      revalidateAfterAccept();
      return result;
    },
    [mutate],
  );

  const dismissAdjustment = useCallback(
    async (id: string) => {
      const result = await apiPost<HabitAdjustmentResponse>(
        `${ADJUSTMENTS_KEY}/${id}/dismiss`,
      );
      await mutate();
      return result;
    },
    [mutate],
  );

  return {
    adjustments: data?.adjustments ?? [],
    isLoading,
    error,
    mutate,
    acceptAdjustment,
    dismissAdjustment,
  };
}
