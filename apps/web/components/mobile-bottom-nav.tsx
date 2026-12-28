'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarCheck,
  LayoutDashboard,
  ListChecks,
  Sparkles,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { useUser } from '@/hooks/use-auth';
import { isRouteActive } from '@/lib/navigation';
import { cn } from '@/lib/utils';

const MOBILE_ITEMS: readonly {
  title: string;
  href: string;
  icon: LucideIcon;
}[] = [
  { title: 'Today', href: '/today', icon: CalendarCheck },
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { title: 'Habits', href: '/habits', icon: ListChecks },
  { title: 'Goals', href: '/goals', icon: Target },
  { title: 'Ideas', href: '/suggestions', icon: Sparkles },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const { user } = useUser();

  if (user?.role !== 'MEMBER' || !user.onboardingCompleted) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-outline-variant bg-surface-container-lowest/95 backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {MOBILE_ITEMS.map((item) => {
          const active = isRouteActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 px-1 py-2.5 text-[11px] font-medium transition-colors',
                  active
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <item.icon className="size-4.5" aria-hidden />
                <span className="truncate">{item.title}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
