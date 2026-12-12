'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/hooks/use-auth';
import { CoachConsoleShell } from '@/components/coach/coach-console-shell';

const COACH_CONSOLE_ROLES = new Set(['ORG_ADMIN', 'COACH']);

/** The coach console is for ORG_ADMIN and COACH only; members are redirected. */
export default function CoachLayout({ children }: { children: ReactNode }) {
  const { user, isLoading } = useUser();
  const router = useRouter();
  const isAllowed = !!user && COACH_CONSOLE_ROLES.has(user.role);

  useEffect(() => {
    if (!isLoading && user && !isAllowed) {
      router.replace('/dashboard');
    }
  }, [isAllowed, isLoading, router, user]);

  return isAllowed ? (
    <CoachConsoleShell user={user}>{children}</CoachConsoleShell>
  ) : null;
}
