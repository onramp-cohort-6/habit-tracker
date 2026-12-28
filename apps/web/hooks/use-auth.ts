'use client';

import useSWR, { useSWRConfig, type KeyedMutator } from 'swr';
import { useCallback, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { apiPatch, apiPost, ApiError } from '@/lib/api';
import type {
  AccountSettingsUpdateRequest,
  LogoutResponse,
  MagicLinkRequest,
  MagicLinkResponse,
  MagicLinkVerifyRequest,
  MagicLinkVerifyResponse,
  RegisterOrganizationRequest,
  RegisterRequest,
  RegisterResponse,
  UserResponse,
} from '@repo/contracts';

interface UseUserOptions {
  redirectOnUnauthenticated?: boolean;
}

interface UseUserReturn {
  user: UserResponse | undefined;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: ApiError | undefined;
  mutate: KeyedMutator<UserResponse>;
}

// Routes where we should NOT redirect on 401
const AUTH_ROUTES = ['/login', '/auth'];

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export function useUser(options: UseUserOptions = {}): UseUserReturn {
  const { redirectOnUnauthenticated = true } = options;
  const router = useRouter();
  const pathname = usePathname();
  const { data, error, isLoading, mutate } = useSWR<UserResponse, ApiError>(
    '/auth/me',
  );

  // Redirect to login if session is invalid (401 Unauthorized)
  // Skip redirect if already on an auth route
  useEffect(() => {
    if (
      redirectOnUnauthenticated &&
      error?.status === 401 &&
      !isAuthRoute(pathname)
    ) {
      router.replace('/login');
    }
  }, [error, redirectOnUnauthenticated, router, pathname]);

  return {
    user: data,
    isLoading,
    isAuthenticated: !!data && !error,
    error,
    mutate,
  };
}

export function useAuth() {
  const { mutate } = useUser();
  const { mutate: mutateCache } = useSWRConfig();

  const requestMagicLink = useCallback(async (data: MagicLinkRequest) => {
    return apiPost<MagicLinkResponse>('/auth/magic-link', data);
  }, []);

  const register = useCallback(async (data: RegisterRequest) => {
    return apiPost<RegisterResponse>('/auth/register', data);
  }, []);

  const registerOrganization = useCallback(
    async (data: RegisterOrganizationRequest) => {
      return apiPost<RegisterResponse>('/auth/register-organization', data);
    },
    [],
  );

  const verifyMagicLink = useCallback(
    async (data: MagicLinkVerifyRequest) => {
      const result = await apiPost<MagicLinkVerifyResponse>(
        '/auth/magic-link/verify',
        data,
      );
      mutate();
      return result;
    },
    [mutate],
  );

  const updateSettings = useCallback(
    async (data: AccountSettingsUpdateRequest) => {
      const updated = await apiPatch<UserResponse>('/auth/me', data);
      await mutate(updated, { revalidate: false });
      void mutateCache(
        (key) =>
          (typeof key === 'string' &&
            (key.startsWith('/check-ins') || key.startsWith('/dashboard'))) ||
          (Array.isArray(key) && key[0] === '/profile'),
        undefined,
        { revalidate: true },
      );
      return updated;
    },
    [mutate, mutateCache],
  );

  const logout = useCallback(async () => {
    await apiPost<LogoutResponse>('/auth/logout');
    mutate();
  }, [mutate]);

  return {
    requestMagicLink,
    register,
    registerOrganization,
    verifyMagicLink,
    updateSettings,
    logout,
  };
}
