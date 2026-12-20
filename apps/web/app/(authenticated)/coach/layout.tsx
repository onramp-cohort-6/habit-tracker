'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useUser } from '@/hooks/use-auth';
import { buttonVariants } from '@/components/ui/button';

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
    <div className="space-y-6">
      <nav aria-label="Coach navigation" className="flex flex-wrap gap-2">
        <Link
          href="/coach"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Program Overview
        </Link>
        <Link
          href="/coach/invites"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Team Invites
        </Link>
      </nav>
      {children}
    </div>
  ) : null;
}
