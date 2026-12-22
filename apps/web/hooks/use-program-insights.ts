'use client';

import { useCallback, useEffect } from 'react';
import useSWR from 'swr';
import type {
  AiJobStatusListResponse,
  ProgramInsightGenerateResponse,
  ProgramInsightListResponse,
} from '@repo/contracts';
import { apiPost, type ApiError } from '@/lib/api';

const INSIGHTS_KEY = '/ai/program-insights';
const POLL_MS = 2000;

/**
 * AI Program Insights for the coach console (F7). While a generation job is
 * queued or running, polls `/ai/jobs/status` (Y2) and reloads the insights
 * once the job leaves the in-flight list.
 */
export function useProgramInsights() {
  const { data, error, isLoading, mutate } = useSWR<
    ProgramInsightListResponse,
    ApiError
  >(INSIGHTS_KEY);

  const latestJob = data?.latestJob ?? null;
  const isGenerating =
    latestJob?.status === 'QUEUED' || latestJob?.status === 'PROCESSING';

  const { data: inFlight } = useSWR<AiJobStatusListResponse, ApiError>(
    isGenerating ? '/ai/jobs/status' : null,
    { refreshInterval: POLL_MS },
  );

  useEffect(() => {
    if (!isGenerating || !inFlight || !latestJob) return;
    if (!inFlight.jobs.some((job) => job.id === latestJob.id)) void mutate();
  }, [isGenerating, inFlight, latestJob, mutate]);

  const generate = useCallback(async () => {
    const result = await apiPost<ProgramInsightGenerateResponse>(
      `${INSIGHTS_KEY}/generate`,
    );
    await mutate();
    return result;
  }, [mutate]);

  return {
    insights: data?.insights ?? [],
    latestJob,
    nextGenerationAt: data?.nextGenerationAt ?? null,
    isGenerating,
    isLoading,
    error,
    mutate,
    generate,
  };
}
