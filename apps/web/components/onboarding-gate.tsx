'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useUser } from '@/hooks/use-auth';
import { homeRouteFor } from '@/lib/navigation';
import { Button } from '@/components/ui/button';

/** Enforce the persisted flag on every protected navigation, including deep links. */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const { user, error, mutate } = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const isOnboarding = pathname === '/onboarding';
  const needsOnboarding =
    user && user.role !== 'SUPER_ADMIN' && !user.onboardingCompleted;
  const destination = !user
    ? null
    : needsOnboarding && !isOnboarding
      ? '/onboarding'
      : !needsOnboarding && isOnboarding
        ? user.role === 'MEMBER'
          ? '/suggestions'
          : homeRouteFor(user.role)
        : null;

  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  if (error && error.status !== 401) {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-4 p-6"
      >
        <p>We couldn’t load your account. Please try again.</p>
        <Button variant="outline" onClick={() => void mutate()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!user || error || destination) {
    return (
      <p role="status" className="p-8 text-sm text-muted-foreground">
        Loading your workspace…
      </p>
    );
  }
  return children;
}
