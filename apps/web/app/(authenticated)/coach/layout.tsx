'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  ClipboardList,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useUser } from '@/hooks/use-auth';
import { useCoachNeedsAttention } from '@/hooks/use-coach-members';
import { homeRouteFor } from '@/lib/navigation';
import { cn } from '@/lib/utils';

const COACH_CONSOLE_ROLES = new Set(['ORG_ADMIN', 'COACH']);

const COACH_NAVIGATION: readonly {
  title: string;
  href: string;
  icon: LucideIcon;
  coachOnly?: boolean;
  adminLabel?: string;
}[] = [
  { title: 'Program Overview', href: '/coach', icon: BarChart3 },
  {
    title: 'Members',
    href: '/coach/members',
    icon: Users,
    adminLabel: 'Roster',
  },
  {
    title: 'Templates',
    href: '/coach/templates',
    icon: ClipboardList,
    coachOnly: true,
  },
  {
    title: 'Adjustments',
    href: '/coach/adjustments',
    icon: SlidersHorizontal,
    coachOnly: true,
  },
  { title: 'Program Insights', href: '/coach/insights', icon: Sparkles },
  { title: 'Team Invites', href: '/coach/invites', icon: UserPlus },
];

/** The coach console is for ORG_ADMIN and COACH only; others go to their home. */
export default function CoachLayout({ children }: { children: ReactNode }) {
  const { user, isLoading } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const isAllowed = !!user && COACH_CONSOLE_ROLES.has(user.role);
  const { members: attentionMembers, pendingAdjustmentsCount } =
    useCoachNeedsAttention(user?.role === 'COACH');

  useEffect(() => {
    if (!isLoading && user && !isAllowed) {
      router.replace(homeRouteFor(user.role));
    }
  }, [isAllowed, isLoading, router, user]);

  if (!isAllowed || !user) return null;

  const items = COACH_NAVIGATION.filter(
    (item) => !item.coachOnly || user.role === 'COACH',
  );

  return (
    <div className="space-y-6">
      <nav
        aria-label="Coach console"
        className="flex flex-wrap gap-1 rounded-lg border bg-card p-1 sm:w-fit"
      >
        {items.map((item) => {
          const active =
            item.href === '/coach'
              ? pathname === '/coach'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const label =
            user.role === 'ORG_ADMIN' && item.adminLabel
              ? item.adminLabel
              : item.title;
          const badgeCount =
            user.role === 'COACH'
              ? item.href === '/coach/members'
                ? attentionMembers.length
                : item.href === '/coach/adjustments'
                  ? pendingAdjustmentsCount
                  : 0
              : 0;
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
              {label}
              {badgeCount > 0 && (
                <span className="rounded-full bg-warning-light px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-warning-dark">
                  {badgeCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
