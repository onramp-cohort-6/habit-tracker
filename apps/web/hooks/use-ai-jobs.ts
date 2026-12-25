'use client';

import useSWR from 'swr';
import type { AiJobStatusListResponse } from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { fetcher, type ApiError } from '@/lib/api';

/** Poll only while a consumer is mounted; terminal jobs leave this endpoint. */
export function useAiJobs() {
  const { user } = useUser();
  return useSWR<AiJobStatusListResponse, ApiError>(
    user ? ['/ai/jobs/status', user.id] : null,
    ([endpoint]: [string, string]) =>
      fetcher<AiJobStatusListResponse>(endpoint),
    { refreshInterval: 2000, revalidateOnMount: true },
  );
}
