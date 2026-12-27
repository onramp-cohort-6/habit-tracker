'use client';

import { useCallback } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import { toast } from 'sonner';
import { ApiError, apiPut } from '@/lib/api';
import type {
  CheckInResponse,
  CheckInsForDayResponse,
  CheckInStatus,
  IsoDateString,
} from '@repo/contracts';

function applyOptimisticCheckIn(
  current: CheckInsForDayResponse,
  habitId: string,
  nextStatus: CheckInStatus | null,
  nextNote?: string | null,
): CheckInsForDayResponse {
  let totalCompleted = 0;
  const groups = current.groups.map((group) => {
    let completedCount = 0;
    const habits = group.habits.map((item) => {
      if (item.habitId !== habitId) {
        if (item.status === 'COMPLETED') completedCount++;
        return item;
      }
      const wasCompleted = item.status === 'COMPLETED';
      const nowCompleted = nextStatus === 'COMPLETED';
      if (nowCompleted) completedCount++;
      const streakDelta =
        nowCompleted === wasCompleted ? 0 : nowCompleted ? 1 : -1;
      return {
        ...item,
        status: nextStatus,
        note: nextNote !== undefined ? nextNote : item.note,
        currentStreak: Math.max(0, item.currentStreak + streakDelta),
      };
    });
    totalCompleted += completedCount;
    return { ...group, completedCount, habits };
  });

  return { ...current, totalCompleted, groups };
}

function revalidateAnalyticsCaches() {
  void globalMutate(
    (key) =>
      typeof key === 'string' &&
      (key.startsWith('/dashboard/member') ||
        key.startsWith('/habits') ||
        key.startsWith('/goals') ||
        key.startsWith('/history') ||
        key.startsWith('/ai/adjustments') ||
        key.startsWith('/ai/jobs/status')),
    undefined,
    { revalidate: true },
  );
}

export function useCheckInsForDay(date?: IsoDateString) {
  const endpoint = date ? `/check-ins?date=${date}` : '/check-ins';
  const { data, error, isLoading, mutate } = useSWR<
    CheckInsForDayResponse,
    ApiError
  >(endpoint);

  const updateCheckIn = useCallback(
    async (
      habitId: string,
      targetDate: IsoDateString,
      status: CheckInStatus | null,
      note?: string | null,
    ) => {
      const previous = data;
      if (data) {
        void mutate(applyOptimisticCheckIn(data, habitId, status, note), {
          revalidate: false,
        });
      }

      try {
        const result = await apiPut<CheckInResponse>(
          `/habits/${habitId}/check-ins/${targetDate}`,
          note !== undefined ? { status, note } : { status },
        );
        void mutate();
        revalidateAnalyticsCaches();
        return result;
      } catch (err) {
        if (previous) {
          void mutate(previous, { revalidate: false });
        }
        toast.error(
          err instanceof ApiError
            ? err.message
            : 'Could not save your check-in. Please try again.',
        );
        throw err;
      }
    },
    [data, mutate],
  );

  const toggleCheckIn = useCallback(
    async (
      habitId: string,
      targetDate: IsoDateString,
      currentStatus: CheckInStatus | null,
    ) => {
      const nextStatus: CheckInStatus | null =
        currentStatus === 'COMPLETED' ? null : 'COMPLETED';
      return updateCheckIn(habitId, targetDate, nextStatus);
    },
    [updateCheckIn],
  );

  return {
    checkInsDay: data,
    isLoading,
    error,
    mutate,
    toggleCheckIn,
    updateCheckIn,
  };
}
