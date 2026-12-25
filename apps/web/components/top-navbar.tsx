'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useHabitModal } from '@/components/habits/habit-modal-context';
import { useUser } from '@/hooks/use-auth';
import { getPageTitle } from '@/lib/navigation';
import { Button } from '@/components/ui/button';
import { SidebarTrigger } from '@/components/ui/sidebar';

export function TopNavbar() {
  const pathname = usePathname();
  const { user } = useUser();
  const { openCreateModal } = useHabitModal();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const interval = window.setInterval(update, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const date =
    now && user?.timezone
      ? new Intl.DateTimeFormat('en', {
          dateStyle: 'long',
          timeZone: user.timezone,
        }).format(now)
      : null;

  return (
    <header className="flex min-h-18 items-center justify-between gap-4 border-b bg-card px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <SidebarTrigger className="shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {getPageTitle(pathname)}
          </p>
          <p className="min-h-4 text-xs tabular-nums text-muted-foreground">
            {date && <time dateTime={now?.toISOString()}>{date}</time>}
          </p>
        </div>
      </div>
      {/* Only members own habits (Docs/02) */}
      {user?.role === 'MEMBER' && user.onboardingCompleted && (
        <Button className="rounded-lg" onClick={openCreateModal}>
          <Plus aria-hidden />
          New Habit
        </Button>
      )}
    </header>
  );
}
