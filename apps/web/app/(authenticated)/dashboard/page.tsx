'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flame, Plus, Sparkles } from 'lucide-react';
import type { HeatmapIntensityLevel } from '@repo/contracts';
import { getLifeAreaStyle } from '@/components/brand/life-areas';
import {
  formatLongDate,
  formatShortDate,
} from '@/components/habits/frequency-utils';
import { useHabitModal } from '@/components/habits/habit-modal-context';
import { Skeleton } from '@/components/ui/skeleton';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useUser } from '@/hooks/use-auth';
import { useMemberDashboard } from '@/hooks/use-member-dashboard';
import { cn } from '@/lib/utils';

const HEATMAP_INTENSITY_CLASSES: Record<HeatmapIntensityLevel, string> = {
  0: 'bg-surface-container-low',
  1: 'bg-health/20',
  2: 'bg-health/40',
  3: 'bg-health/75',
  4: 'bg-health',
};

const RING_CIRCUMFERENCE = 163.36; // 2 * pi * 26

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useUser();
  const { openCreateModal } = useHabitModal();
  const { dashboard, isLoading, error, mutate } = useMemberDashboard();
  const [selectedCellDate, setSelectedCellDate] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      router.replace('/organizations');
    }
  }, [user, router]);

  if (user?.role === 'SUPER_ADMIN') {
    return null;
  }

  if (isLoading) {
    return (
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
          <Skeleton className="h-8 w-52" />
          <Skeleton className="h-10 w-32" />
        </header>
        <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 p-8">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-36 rounded-md" />
            <Skeleton className="h-36 rounded-md" />
            <Skeleton className="h-36 rounded-md" />
            <Skeleton className="h-36 rounded-md" />
          </div>
          <Skeleton className="h-28 rounded-md" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Skeleton className="h-72 rounded-md" />
            <Skeleton className="h-72 rounded-md" />
          </div>
        </main>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
          <div className="flex items-center gap-3">
            <SidebarTrigger className="shrink-0 text-muted-foreground" />
            <h1 className="font-headline text-headline-lg text-on-surface">
              Member Dashboard
            </h1>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded bg-primary px-4 py-2.5 whitespace-nowrap text-on-primary hover:opacity-90"
          >
            <Plus className="h-[18px] w-[18px]" aria-hidden />
            <span className="font-body text-label-lg">New Habit</span>
          </button>
        </header>
        <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col items-center justify-center p-8">
          <div className="flex max-w-md flex-col items-center gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-10 text-center">
            <p className="font-headline text-headline-md text-on-surface">
              Unable to load dashboard
            </p>
            <p className="font-body text-body-sm text-on-surface-variant">
              {error?.message || 'Please try again in a moment.'}
            </p>
            <button
              type="button"
              onClick={() => void mutate()}
              className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
            >
              Retry
            </button>
          </div>
        </main>
      </div>
    );
  }

  const todayPct =
    dashboard.todayProgress.scheduled > 0
      ? Math.round(
          (dashboard.todayProgress.completed /
            dashboard.todayProgress.scheduled) *
            100,
        )
      : 0;
  const strokeDashoffset =
    RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * dashboard.overallScore) / 100;

  const heatmap = dashboard.heatmap;
  const activeCell =
    heatmap.find((cell) => cell.date === selectedCellDate) ??
    heatmap[heatmap.length - 1];
  const heatmapStartLabel = heatmap[0] ? formatShortDate(heatmap[0].date) : '';
  const heatmapEndLabel = heatmap[heatmap.length - 1]
    ? formatShortDate(heatmap[heatmap.length - 1]!.date)
    : '';

  const areaCount = dashboard.lifeAreaCompletions.length;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Top Header Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
        <div className="flex items-center gap-3">
          <SidebarTrigger className="shrink-0 text-muted-foreground" />
          <div className="flex flex-col gap-0.5">
            <h1 className="font-headline text-headline-lg text-on-surface">
              Member Dashboard
            </h1>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {formatLongDate(dashboard.asOfDate)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded bg-primary px-4 py-2.5 whitespace-nowrap text-on-primary transition-opacity duration-state-change hover:opacity-90 active:opacity-80"
        >
          <Plus className="h-[18px] w-[18px]" aria-hidden />
          <span className="font-body text-label-lg">New Habit</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 p-8">
        {dashboard.totalActiveHabits === 0 ? (
          <section className="flex flex-col items-center gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-12 text-center">
            <h2 className="font-headline text-headline-lg text-on-surface">
              Start building your cadence
            </h2>
            <p className="max-w-lg font-body text-body-md text-on-surface-variant">
              Add your first habit across Career, Health, Social, or Learning to
              track your weekly balance score, streaks, and 30-day activity
              heatmap.
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex cursor-pointer items-center gap-2 rounded bg-primary px-4 py-2.5 font-body text-label-lg text-on-primary hover:opacity-90"
              >
                <Plus className="h-[18px] w-[18px]" aria-hidden />
                Create Your First Habit
              </button>
              <Link
                href="/today"
                className="inline-flex items-center rounded border border-outline-variant bg-surface-container-lowest px-4 py-2.5 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
              >
                Go to Today
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* 1. Top KPI Row (4 cards) */}
            <section
              aria-label="Key metrics"
              className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-4"
            >
              {/* KPI 1: Overall Score */}
              <article className="flex h-full items-center justify-between gap-4 rounded-md border border-outline-variant bg-surface-container-lowest p-6">
                <div className="flex flex-col gap-1">
                  <span className="font-body text-body-sm text-on-surface-variant">
                    Overall Score
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span className="font-headline text-display-md tabular-nums text-on-surface">
                      {dashboard.overallScore}
                    </span>
                    <span className="font-body text-body-md tabular-nums text-on-surface-variant">
                      /100
                    </span>
                  </div>
                  <span className="font-body text-label-sm text-on-health-container">
                    Balanced 7-day score
                  </span>
                </div>
                <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                  <svg
                    className="h-16 w-16 -rotate-90"
                    viewBox="0 0 64 64"
                    aria-hidden="true"
                  >
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="6"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={strokeDashoffset}
                    />
                  </svg>
                  <span className="absolute font-mono text-label-sm tabular-nums text-on-surface">
                    {dashboard.overallScore}%
                  </span>
                </div>
              </article>

              {/* KPI 2: Current Streak */}
              <article className="flex h-full flex-col justify-between gap-2 rounded-md border border-outline-variant bg-surface-container-lowest p-6">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-variant">
                    Current Streak
                  </span>
                  <Flame
                    className="h-5 w-5 fill-social text-social"
                    aria-hidden
                  />
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-headline text-display-md tabular-nums text-on-surface">
                    {dashboard.currentStreak}
                  </span>
                  <span className="font-body text-title-md text-on-surface-variant">
                    days
                  </span>
                </div>
                <span className="font-body text-body-sm tabular-nums text-on-surface-variant">
                  Best: {dashboard.bestStreak} days
                </span>
              </article>

              {/* KPI 3: Today's Progress */}
              <article className="flex h-full flex-col justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-6">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-variant">
                    Today&apos;s Progress
                  </span>
                  <span className="rounded-full bg-surface-container-low px-2 py-0.5 font-mono text-label-sm tabular-nums text-on-secondary-container">
                    {todayPct}%
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-headline text-headline-lg tabular-nums text-on-surface">
                    {dashboard.todayProgress.completed} of{' '}
                    {dashboard.todayProgress.scheduled}
                  </span>
                  <span className="font-body text-body-md text-on-surface-variant">
                    completed
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-low">
                  <div
                    className="h-full rounded-full bg-health transition-all duration-surface-enter"
                    style={{ width: `${todayPct}%` }}
                  />
                </div>
              </article>

              {/* KPI 4: Active Habits */}
              <article className="flex h-full flex-col justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-6">
                <span className="font-body text-body-sm text-on-surface-variant">
                  Active Habits
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-headline text-display-md tabular-nums text-on-surface">
                    {dashboard.totalActiveHabits}
                  </span>
                  <span className="font-body text-body-md text-on-surface-variant">
                    across {areaCount} {areaCount === 1 ? 'area' : 'areas'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {dashboard.lifeAreaCompletions.map((area) => {
                    const cfg = getLifeAreaStyle(
                      area.key,
                      area.colorHex,
                      area.name,
                    );
                    return (
                      <span
                        key={area.lifeAreaId}
                        title={`${cfg.label}: ${area.activeHabitCount}`}
                        className="inline-flex items-center gap-1.5 font-mono text-label-sm tabular-nums text-on-surface-variant"
                      >
                        <span
                          className={cn(
                            'h-2.5 w-2.5 rounded-full',
                            cfg.dotClass,
                          )}
                          aria-hidden
                        />
                        {area.activeHabitCount}
                      </span>
                    );
                  })}
                </div>
              </article>
            </section>

            {/* 2. Reserved AI Weekly Coaching Insight slot (OHT-32 / Y8) */}
            <section
              id="ai-weekly-insight-slot"
              aria-label="AI Weekly Coaching Insight"
            >
              <article className="flex flex-col gap-3 rounded-md border border-ai-border bg-gradient-to-r from-ai-surface to-ai-surface-end p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-ai-border bg-surface-container-lowest px-2.5 py-1 text-ai-accent">
                    <Sparkles className="h-[15px] w-[15px]" aria-hidden />
                    <span className="font-body text-label-sm">
                      AI Weekly Coaching Insight · Past 7 Days
                    </span>
                  </span>
                  <span className="rounded-full bg-surface-container-lowest/80 px-2.5 py-0.5 font-body text-label-sm text-on-surface-variant">
                    Coming soon
                  </span>
                </div>
                <p className="max-w-4xl font-body text-body-md text-pretty text-on-surface-variant">
                  Your personalised weekly coaching summary will highlight your
                  strongest momentum and gently nudge the life area that needs
                  attention most.
                </p>
              </article>
            </section>

            {/* 3. Two-Column Analytics Row */}
            <section
              aria-label="Weekly analytics"
              className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2"
            >
              {/* Left Card: Weekly Completion by Life Area */}
              <article className="flex h-full flex-col justify-between gap-5 rounded-md border border-outline-variant bg-surface-container-lowest p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    Weekly Completion by Life Area
                  </h2>
                  <span className="font-body text-body-sm text-on-surface-variant">
                    Past 7 days
                  </span>
                </div>

                <div className="flex flex-col gap-5">
                  {dashboard.lifeAreaCompletions.map((area) => {
                    const cfg = getLifeAreaStyle(
                      area.key,
                      area.colorHex,
                      area.name,
                    );
                    return (
                      <div
                        key={area.lifeAreaId}
                        className="flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                'h-2.5 w-2.5 rounded-full',
                                cfg.dotClass,
                              )}
                              aria-hidden
                            />
                            <span className="font-body text-title-md text-on-surface">
                              {cfg.label}
                            </span>
                          </div>
                          <span className="font-mono text-mono-md tabular-nums text-on-surface">
                            {area.completionPercent}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-container-low">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all duration-surface-enter',
                              cfg.dotClass,
                            )}
                            style={{ width: `${area.completionPercent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>

              {/* Right Card: 30-Day Activity Heatmap */}
              <article className="flex h-full flex-col justify-between gap-5 rounded-md border border-outline-variant bg-surface-container-lowest p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    30-Day Activity Heatmap
                  </h2>
                  <span className="font-body text-body-sm tabular-nums text-on-surface-variant">
                    {heatmapStartLabel} – {heatmapEndLabel}
                  </span>
                </div>

                <div className="relative flex flex-col gap-3">
                  <div
                    className="grid grid-cols-10 gap-2"
                    role="grid"
                    aria-label="30-day habit completion grid"
                  >
                    {heatmap.map((cell) => {
                      const selected = cell.date === activeCell?.date;
                      const label = formatShortDate(cell.date);
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          onMouseEnter={() => setSelectedCellDate(cell.date)}
                          onFocus={() => setSelectedCellDate(cell.date)}
                          onClick={() =>
                            router.push(`/today?date=${cell.date}`)
                          }
                          title={`${label} · ${cell.completedCount}/${cell.scheduledCount} habits completed`}
                          aria-label={`${label}: ${cell.completedCount} of ${cell.scheduledCount} habits completed`}
                          className={cn(
                            'h-7 cursor-pointer rounded-sm transition-transform',
                            HEATMAP_INTENSITY_CLASSES[cell.intensityLevel],
                            selected
                              ? 'ring-2 ring-primary ring-offset-1'
                              : 'hover:opacity-85',
                          )}
                        />
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-outline-variant pt-2">
                    {activeCell && (
                      <div className="inline-flex items-center gap-2 rounded bg-primary px-2.5 py-1 text-on-primary">
                        <span className="font-mono text-label-sm tabular-nums">
                          {formatShortDate(activeCell.date)}
                        </span>
                        <span className="font-body text-label-sm tabular-nums">
                          {activeCell.completedCount}/
                          {activeCell.scheduledCount} habits completed
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <span className="font-body text-label-sm text-on-surface-variant">
                        Less
                      </span>
                      <span className="h-3.5 w-3.5 rounded-sm border border-outline-variant bg-surface-container-low" />
                      <span className="h-3.5 w-3.5 rounded-sm bg-health/20" />
                      <span className="h-3.5 w-3.5 rounded-sm bg-health/40" />
                      <span className="h-3.5 w-3.5 rounded-sm bg-health/75" />
                      <span className="h-3.5 w-3.5 rounded-sm bg-health" />
                      <span className="font-body text-label-sm text-on-surface-variant">
                        More
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
