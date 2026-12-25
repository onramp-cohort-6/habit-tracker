'use client';

import useSWR, { useSWRConfig } from 'swr';
import type {
  OnboardingCompleteRequest,
  ProfileResponse,
  ProfileUpdateRequest,
  ProfileUpdateResponse,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { apiPost, apiPut, fetcher, type ApiError } from '@/lib/api';

export function useProfile() {
  const { user, mutate: mutateUser } = useUser();
  const { mutate: mutateCache } = useSWRConfig();
  // Include identity so switching accounts cannot reuse another user's profile.
  const { data, error, isLoading, mutate } = useSWR<ProfileResponse, ApiError>(
    user && user.role !== 'SUPER_ADMIN' ? ['/profile', user.id] : null,
    ([endpoint]: [string, string]) => fetcher<ProfileResponse>(endpoint),
  );

  async function cacheProfile(result: ProfileUpdateResponse) {
    await mutate(result.profile, { revalidate: false });
    // The server response is authoritative; update before the layout redirects.
    await mutateUser(
      (current) =>
        current && {
          ...current,
          timezone: result.profile.timezone,
          onboardingCompleted: result.profile.onboardingCompleted,
        },
      { revalidate: false },
    );
    if (result.refreshQueued) {
      void mutateCache(
        (key) =>
          Array.isArray(key) &&
          key[0] === '/ai/recommendations' &&
          key[1] === user?.id,
        undefined,
        { revalidate: true },
      );
    }
    return result;
  }

  async function updateProfile(values: ProfileUpdateRequest) {
    return cacheProfile(
      await apiPut<ProfileUpdateResponse>('/profile', values),
    );
  }

  async function completeOnboarding(values: OnboardingCompleteRequest) {
    return cacheProfile(
      await apiPost<ProfileUpdateResponse>('/profile/onboarding', values),
    );
  }

  return {
    profile: data,
    error,
    isLoading,
    mutate,
    updateProfile,
    completeOnboarding,
  };
}
