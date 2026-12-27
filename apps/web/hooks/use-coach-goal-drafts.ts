'use client';

import { useCallback, useState } from 'react';
import { apiPost, fetcher } from '@/lib/api';
import type {
  GoalDraftCreateRequest,
  GoalDraftHabitResponse,
  GoalDraftJobResponse,
} from '@repo/contracts';

const POLL_INTERVAL_MS = 1000;
const MAX_POLLS = 45;

export function useCoachGoalDrafts() {
  const [isDrafting, setIsDrafting] = useState(false);

  const generateDrafts = useCallback(
    async (body: GoalDraftCreateRequest): Promise<GoalDraftHabitResponse[]> => {
      setIsDrafting(true);
      try {
        const started = await apiPost<GoalDraftJobResponse>(
          '/coach/goal-drafts',
          body,
        );
        for (let i = 0; i < MAX_POLLS; i++) {
          const state = await fetcher<GoalDraftJobResponse>(
            `/coach/goal-drafts/${started.job.id}`,
          );
          if (state.job.status === 'SUCCEEDED') {
            return state.habits ?? [];
          }
          if (state.job.status === 'FAILED') {
            throw new Error(
              state.job.lastError ?? 'Could not generate draft habits.',
            );
          }
          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        }
        throw new Error('Draft habit generation timed out. Please try again.');
      } finally {
        setIsDrafting(false);
      }
    },
    [],
  );

  return { generateDrafts, isDrafting };
}
