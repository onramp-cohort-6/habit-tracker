'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BarChart3, Sparkles, UserPlus, type LucideIcon } from 'lucide-react';
import { useUser } from '@/hooks/use-auth';
import { homeRouteFor } from '@/lib/navigation';
import { cn } from '@/lib/utils';

const COACH_CONSOLE_ROLES = new Set(['ORG_ADMIN', 'COACH']);

const COACH_NAVIGATION: readonly {
  title: string;
  href: string;
  icon: LucideIcon;
}[] = [
  { title: 'Program Overview', href: '/coach', icon: BarChart3 },
  { title: 'Program Insights', href: '/coach/insights', icon: Sparkles },
  { title: 'Team Invites', href: '/coach/invites', icon: UserPlus },
];

/** The coach console is for ORG_ADMIN and COACH only; others go to their home. */
export default function CoachLayout({ children }: { children: ReactNode }) {
  const { user, isLoading } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const isAllowed = !!user && COACH_CONSOLE_ROLES.has(user.role);

  useEffect(() => {
    if (!isLoading && user && !isAllowed) {
      router.replace(homeRouteFor(user.role));
    }
  }, [isAllowed, isLoading, router, user]);

  if (!isAllowed) return null;

  return (
    <div className="space-y-6">
      <nav
        aria-label="Coach console"
        className="flex flex-wrap gap-1 rounded-lg border bg-card p-1 sm:w-fit"
      >
        {COACH_NAVIGATION.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors',
                active
                  ? 'bg-primary-100 font-semibold text-on-primary-container'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <item.icon className="size-4" aria-hidden />
              {item.title}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
