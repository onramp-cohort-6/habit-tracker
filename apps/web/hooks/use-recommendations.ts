'use client';

import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import type {
  AiJobStatusListResponse,
  AiRecommendationResponse,
  RecommendationAcceptResponse,
  RecommendationListResponse,
  RecommendationRefreshResponse,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { revalidateHabitCaches } from '@/hooks/use-habits';
import { apiPost, ApiError, fetcher } from '@/lib/api';

type RecommendationAction = 'accept' | 'dismiss';

export function useRecommendations() {
  const { user } = useUser();
  const [actions, setActions] = useState<Record<string, RecommendationAction>>(
    {},
  );
  const pendingIds = useRef(new Set<string>());
  const [isRequestingRefresh, setIsRequestingRefresh] = useState(false);
  const [now, setNow] = useState(Date.now);
  const { data, error, isLoading, mutate } = useSWR<
    RecommendationListResponse,
    ApiError
  >(
    user?.role === 'MEMBER' ? ['/ai/recommendations', user.id] : null,
    ([endpoint]: [string, string]) => fetcher(endpoint),
    { revalidateOnMount: true, revalidateOnFocus: true },
  );
  const job = data?.latestJob;
  const isGenerating = job?.status === 'QUEUED' || job?.status === 'PROCESSING';
  const jobs = useSWR<AiJobStatusListResponse, ApiError>(
    isGenerating && user ? ['/ai/jobs/status', user.id, job.id] : null,
    async ([endpoint]: [string, string, string]) => {
      const status = await fetcher<AiJobStatusListResponse>(endpoint);
      // Terminal jobs disappear here. Read the list to learn success vs failure.
      if (!status.jobs.some((item) => item.id === job?.id)) await mutate();
      return status;
    },
    { refreshInterval: 3000, revalidateOnMount: true },
  );
  const nextRefreshAt = data?.nextRefreshAt
    ? new Date(data.nextRefreshAt).getTime()
    : 0;

  // Release the server's cooldown locally without polling while the page is idle.
  useEffect(() => {
    if (!nextRefreshAt) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, nextRefreshAt - Date.now()) + 1,
    );
    return () => clearTimeout(timer);
  }, [nextRefreshAt]);

  async function refresh() {
    setIsRequestingRefresh(true);
    try {
      const result = await apiPost<RecommendationRefreshResponse>(
        '/ai/recommendations/refresh',
      );
      await mutate(
        (current) =>
          current && {
            ...current,
            latestJob: result.job,
            nextRefreshAt: result.nextRefreshAt,
          },
        { revalidate: false },
      );
      // The stub may already have finished before polling mounts.
      void mutate();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) void mutate();
      throw cause;
    } finally {
      setIsRequestingRefresh(false);
    }
  }

  async function act(id: string, action: RecommendationAction) {
    if (pendingIds.current.has(id)) return false;
    pendingIds.current.add(id);
    setActions((current) => ({ ...current, [id]: action }));
    try {
      if (action === 'accept') {
        const result = await apiPost<RecommendationAcceptResponse>(
          `/ai/recommendations/${id}/accept`,
        );
        await mutate(
          (current) =>
            current && {
              ...current,
              groups: current.groups.map((group) => ({
                ...group,
                recommendations: group.recommendations.map((item) =>
                  item.id === id ? result.recommendation : item,
                ),
              })),
            },
          { revalidate: false },
        );
        revalidateHabitCaches();
      } else {
        await apiPost<AiRecommendationResponse>(
          `/ai/recommendations/${id}/dismiss`,
        );
        await mutate(
          (current) =>
            current && {
              ...current,
              groups: current.groups.map((group) => ({
                ...group,
                recommendations: group.recommendations.filter(
                  (item) => item.id !== id,
                ),
              })),
            },
          { revalidate: false },
        );
      }
      return true;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) void mutate();
      throw cause;
    } finally {
      pendingIds.current.delete(id);
      setActions((current) => {
        const remaining = { ...current };
        delete remaining[id];
        return remaining;
      });
    }
  }

  return {
    // Keep optimistic UI separate from the server snapshot so failures and
    // concurrent card actions cannot roll back another card's successful update.
    groups: (data?.groups ?? []).map((group) => ({
      ...group,
      recommendations: group.recommendations
        .filter((item) => actions[item.id] !== 'dismiss')
        .map((item) =>
          actions[item.id] === 'accept'
            ? { ...item, status: 'ACCEPTED' as const }
            : item,
        ),
    })),
    isLoading,
    error: error ?? jobs.error,
    hasData: !!data,
    isRefreshing: isGenerating || isRequestingRefresh,
    hasFailed: job?.status === 'FAILED',
    nextRefreshAt,
    isCoolingDown: nextRefreshAt > now,
    isMutating: Object.keys(actions).length > 0,
    refresh,
    accept: (id: string) => act(id, 'accept'),
    dismiss: (id: string) => act(id, 'dismiss'),
    retry: () => Promise.all([mutate(), jobs.mutate()]),
  };
}
