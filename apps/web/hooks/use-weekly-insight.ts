'use client';

import { useState } from 'react';
import useSWR from 'swr';
import type {
  AiJobStatusListResponse,
  WeeklyInsightGetResponse,
  WeeklyInsightRefreshResponse,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { apiPost, fetcher, type ApiError } from '@/lib/api';

export function useWeeklyInsight() {
  const { user } = useUser();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<
    WeeklyInsightGetResponse,
    ApiError
  >(
    user?.role === 'MEMBER' ? ['/ai/weekly-insight', user.id] : null,
    ([endpoint]: [string, string]) => fetcher(endpoint),
    { revalidateOnMount: true, revalidateOnFocus: true },
  );
  const job = data?.latestJob;
  const isGenerating = job?.status === 'QUEUED' || job?.status === 'PROCESSING';
  const jobs = useSWR<AiJobStatusListResponse, ApiError>(
    isGenerating && user ? ['/ai/jobs/status', user.id, job.id] : null,
    async ([endpoint]: [string, string, string]) => {
      const status = await fetcher<AiJobStatusListResponse>(endpoint);
      if (!status.jobs.some((item) => item.id === job?.id)) await mutate();
      return status;
    },
    { refreshInterval: 3000, revalidateOnMount: true },
  );

  async function refresh() {
    setIsSubmitting(true);
    try {
      const result = await apiPost<WeeklyInsightRefreshResponse>(
        '/ai/weekly-insight/refresh',
      );
      await mutate(
        (current) => current && { ...current, latestJob: result.job },
        { revalidate: false },
      );
      await mutate();
      return result;
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    insight: data?.insight,
    weekStartDate: data?.weekStartDate,
    isLoading,
    isRefreshing: isSubmitting || isGenerating,
    hasFailed: job?.status === 'FAILED',
    error: error ?? jobs.error,
    refresh,
    retry: () => Promise.all([mutate(), jobs.mutate()]),
  };
}
