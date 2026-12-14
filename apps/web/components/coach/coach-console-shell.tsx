'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { UserResponse } from '@repo/contracts';
import { useAuth } from '@/hooks/use-auth';
import { CadenceLogo } from '@/components/brand/cadence-logo';
import { cn } from '@/lib/utils';

type ConsoleSection = {
  title: string;
  icon: LucideIcon;
  /** Undefined until the section is built (F6/F7). */
  href?: string;
};

const SECTIONS: ConsoleSection[] = [
  { title: 'Program Overview', icon: BarChart3 },
  { title: 'Program Insights', icon: Sparkles },
  { title: 'Team Invites', icon: UserPlus, href: '/coach/invites' },
  { title: 'Tenant Settings', icon: SlidersHorizontal },
];

const ROLE_LABELS: Record<string, string> = {
  ORG_ADMIN: 'Org admin',
  COACH: 'Coach',
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

const NAV_ITEM_CLASS =
  'flex items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150';

/** The Coach Console frame from the design: its own sidebar and page header. */
export function CoachConsoleShell({
  user,
  children,
}: {
  user: UserResponse;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout } = useAuth();
  const current = SECTIONS.find((s) => s.href && pathname.startsWith(s.href));
  const today = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const signOut = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface md:flex-row">
      <aside className="flex shrink-0 flex-col justify-between gap-6 border-b border-outline-variant bg-surface-container-lowest p-4 md:min-h-screen md:w-60 md:border-r md:border-b-0">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 px-2 pt-1">
            <div className="flex items-center gap-2.5">
              <CadenceLogo size={24} />
              <span className="font-headline text-headline-md text-on-surface">
                Cadence
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="truncate text-label-lg text-on-surface">
                {user.organization?.name}
              </span>
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-container px-2.5 py-1 text-label-sm text-on-primary-container">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                Coach Console
              </span>
            </div>
          </div>

          <nav aria-label="Coach navigation" className="flex flex-col gap-1">
            {SECTIONS.map((section) => {
              const active = section === current;
              const content = (
                <>
                  <section.icon
                    className="h-[18px] w-[18px] shrink-0"
                    aria-hidden
                  />
                  <span
                    className={cn(
                      'whitespace-nowrap',
                      active ? 'text-label-lg' : 'text-body-md',
                    )}
                  >
                    {section.title}
                  </span>
                </>
              );
              return section.href ? (
                <Link
                  key={section.title}
                  href={section.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    NAV_ITEM_CLASS,
                    active
                      ? 'bg-surface-container-low font-semibold text-on-surface'
                      : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
                  )}
                >
                  {content}
                </Link>
              ) : (
                <span
                  key={section.title}
                  aria-disabled="true"
                  className={cn(
                    NAV_ITEM_CLASS,
                    'cursor-not-allowed text-outline',
                  )}
                >
                  {content}
                  <span className="ml-auto rounded bg-surface-container-low px-1.5 py-0.5 text-[10px] leading-4 font-semibold text-on-surface-variant">
                    Soon
                  </span>
                </span>
              );
            })}

            <Link
              href="/dashboard"
              className={cn(
                NAV_ITEM_CLASS,
                'mt-2 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
              )}
            >
              <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden />
              <span className="text-body-md">My Personal Habits</span>
            </Link>
          </nav>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-outline-variant px-1 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary-container text-label-sm text-on-secondary-container">
              {initialsOf(user.name)}
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-label-lg text-on-surface">
                {user.name}
              </span>
              <span className="truncate font-mono text-label-sm text-on-surface-variant">
                {ROLE_LABELS[user.role] ?? user.role}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            title="Sign out"
            className="cursor-pointer rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-col gap-0.5 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
          <h1 className="font-headline text-headline-lg text-on-surface">
            {current?.title ?? 'Coach Console'}
          </h1>
          <p className="text-body-sm tabular-nums text-on-surface-variant">
            {user.organization?.name} · {today}
          </p>
        </header>
        <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
