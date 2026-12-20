'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useUser } from '@/hooks/use-auth';
import { canOpenRoute, homeRouteFor } from '@/lib/navigation';

/**
 * Sends a user who opens a section their role can't use (e.g. a coach on
 * /today, whose habit endpoints answer 403) to their own home instead of a
 * broken page. The API stays the real authority; this only shapes the UI.
 */
export function RoleRouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  const allowed = !user || canOpenRoute(user.role, pathname);

  useEffect(() => {
    if (user && !allowed) {
      router.replace(homeRouteFor(user.role));
    }
  }, [allowed, router, user]);

  return allowed ? children : null;
}
