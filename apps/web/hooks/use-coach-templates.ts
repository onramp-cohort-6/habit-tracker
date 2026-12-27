'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { apiPatch, apiPost, apiPut, type ApiError } from '@/lib/api';
import type {
  GoalArchiveRequest,
  GoalTemplateAssignRequest,
  GoalTemplateAssignResponse,
  GoalTemplateCreateRequest,
  GoalTemplateListResponse,
  GoalTemplateResponse,
  GoalTemplateUpdateRequest,
} from '@repo/contracts';
import { revalidateCoachMemberCaches } from './use-coach-members';

export function useCoachTemplates(archived = false) {
  const key = archived
    ? '/coach/goal-templates?archived=true'
    : '/coach/goal-templates';
  const { data, error, isLoading, mutate } = useSWR<
    GoalTemplateListResponse,
    ApiError
  >(key);

  const createTemplate = useCallback(
    async (body: GoalTemplateCreateRequest) => {
      const res = await apiPost<GoalTemplateResponse>(
        '/coach/goal-templates',
        body,
      );
      await mutate();
      return res;
    },
    [mutate],
  );

  const updateTemplate = useCallback(
    async (id: string, body: GoalTemplateUpdateRequest) => {
      const res = await apiPut<GoalTemplateResponse>(
        `/coach/goal-templates/${id}`,
        body,
      );
      await mutate();
      return res;
    },
    [mutate],
  );

  const setArchived = useCallback(
    async (id: string, body: GoalArchiveRequest) => {
      const res = await apiPatch<GoalTemplateResponse>(
        `/coach/goal-templates/${id}/archive`,
        body,
      );
      await mutate();
      return res;
    },
    [mutate],
  );

  const assignTemplate = useCallback(
    async (id: string, body: GoalTemplateAssignRequest) => {
      const res = await apiPost<GoalTemplateAssignResponse>(
        `/coach/goal-templates/${id}/assign`,
        body,
      );
      revalidateCoachMemberCaches();
      return res;
    },
    [],
  );

  return {
    templates: data?.templates ?? [],
    isLoading,
    error,
    mutate,
    createTemplate,
    updateTemplate,
    setArchived,
    assignTemplate,
  };
}
