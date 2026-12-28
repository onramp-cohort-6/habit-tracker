'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import type { HabitResponse } from '@repo/contracts';
import { getLifeAreaStyle } from '@/components/brand/life-areas';
import {
  AdaptedFromAiBadge,
  FrequencyPill,
  LifeAreaBadge,
  StreakPill,
} from '@/components/habits/habit-badges';
import {
  formatLongDate,
  getLocalTodayIso,
} from '@/components/habits/frequency-utils';
import { useHabitModal } from '@/components/habits/habit-modal-context';
import { LifeAreasDialog } from '@/components/habits/life-areas-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useUser } from '@/hooks/use-auth';
import { useHabits } from '@/hooks/use-habits';
import { useLifeAreas } from '@/hooks/use-life-areas';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function HabitsPage() {
  const router = useRouter();
  const { user } = useUser();
  const { lifeAreas } = useLifeAreas();
  const { openCreateModal, openEditModal } = useHabitModal();

  const [statusFilter, setStatusFilter] = useState<'active' | 'archived'>(
    'active',
  );
  const [isManagingAreas, setIsManagingAreas] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string | undefined>(
    undefined,
  );
  // Archiving the selected area removes its filter
  const areaFilterId = lifeAreas.some((area) => area.id === selectedAreaId)
    ? selectedAreaId
    : undefined;
  const [selectedGoalId, setSelectedGoalId] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<
    'ALL' | 'PERSONAL' | 'COACH'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      router.replace('/organizations');
    }
  }, [user, router]);

  const activeList = useHabits({
    archived: false,
    lifeAreaId: statusFilter === 'active' ? areaFilterId : undefined,
    q: statusFilter === 'active' ? searchQuery : undefined,
  });
  const archivedList = useHabits({
    archived: true,
    lifeAreaId: statusFilter === 'archived' ? areaFilterId : undefined,
    q: statusFilter === 'archived' ? searchQuery : undefined,
  });

  const activeCounts = useHabits({ archived: false });
  const archivedCounts = useHabits({ archived: true });

  const currentList = statusFilter === 'active' ? activeList : archivedList;
  const rawHabits = useMemo(() => currentList.habits, [currentList.habits]);
  const goalOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of rawHabits) {
      if (h.goalId && h.goalTitle && !map.has(h.goalId)) {
        map.set(h.goalId, h.goalTitle);
      }
    }
    return [...map.entries()];
  }, [rawHabits]);
  const hasCoachHabits = rawHabits.some((h) => h.coachId !== null);
  const effectiveGoalFilter =
    selectedGoalId !== 'ALL' &&
    goalOptions.some(([id]) => id === selectedGoalId)
      ? selectedGoalId
      : 'ALL';
  const effectiveSourceFilter = hasCoachHabits ? sourceFilter : 'ALL';
  const habits = useMemo(
    () =>
      rawHabits.filter((h) => {
        if (effectiveGoalFilter !== 'ALL' && h.goalId !== effectiveGoalFilter) {
          return false;
        }
        if (effectiveSourceFilter === 'PERSONAL' && h.coachId !== null) {
          return false;
        }
        if (effectiveSourceFilter === 'COACH' && h.coachId === null) {
          return false;
        }
        return true;
      }),
    [rawHabits, effectiveGoalFilter, effectiveSourceFilter],
  );
  const hasActiveFilters =
    Boolean(areaFilterId) ||
    Boolean(searchQuery.trim()) ||
    effectiveGoalFilter !== 'ALL' ||
    effectiveSourceFilter !== 'ALL';
  const todayLabel = formatLongDate(getLocalTodayIso(user?.timezone));

  const handleToggleArchive = async (habit: HabitResponse) => {
    try {
      await currentList.setHabitArchived(habit.id, {
        isArchived: !habit.isArchived,
      });
      toast.success(habit.isArchived ? 'Habit restored.' : 'Habit archived.');
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Unable to update habit.',
      );
    }
  };

  if (user?.role === 'SUPER_ADMIN') {
    return null;
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
        <div className="flex items-center gap-3">
          <SidebarTrigger className="shrink-0 text-muted-foreground" />
          <div className="flex flex-col gap-0.5">
            <h1 className="font-headline text-headline-lg text-on-surface">
              Habits
            </h1>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {todayLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded bg-primary px-4 py-2.5 whitespace-nowrap text-on-primary transition-opacity duration-state-change hover:opacity-90"
        >
          <Plus className="h-[18px] w-[18px]" aria-hidden />
          <span className="font-body text-label-lg">New Habit</span>
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-5 p-8">
        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded border border-outline-variant bg-surface-container-lowest p-1">
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className={cn(
                  'cursor-pointer rounded px-3 py-1 font-body text-label-sm transition-colors',
                  statusFilter === 'active'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface',
                )}
              >
                Active ({activeCounts.total})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('archived')}
                className={cn(
                  'cursor-pointer rounded px-3 py-1 font-body text-label-sm transition-colors',
                  statusFilter === 'archived'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface',
                )}
              >
                Archived ({archivedCounts.total})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {lifeAreas.map((area) => {
                const cfg = getLifeAreaStyle(
                  area.key,
                  area.colorHex,
                  area.name,
                );
                const selected = areaFilterId === area.id;
                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() =>
                      setSelectedAreaId(selected ? undefined : area.id)
                    }
                    className={cn(
                      'cursor-pointer rounded-full px-2.5 py-1 font-body text-label-sm transition-all',
                      cfg.containerClass,
                      cfg.textClass,
                      selected
                        ? 'ring-2 ring-primary ring-offset-1'
                        : 'opacity-90 hover:opacity-100',
                    )}
                  >
                    {cfg.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsManagingAreas(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-outline-variant px-2.5 py-1 font-body text-label-sm text-on-surface-variant transition-colors hover:text-on-surface"
              >
                <Settings2 className="h-3.5 w-3.5" aria-hidden />
                Manage areas
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {goalOptions.length > 0 && (
              <select
                aria-label="Filter by goal"
                value={effectiveGoalFilter}
                onChange={(e) => setSelectedGoalId(e.target.value)}
                className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm text-on-surface"
              >
                <option value="ALL">All goals</option>
                {goalOptions.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            )}
            {hasCoachHabits && (
              <select
                aria-label="Filter by source"
                value={effectiveSourceFilter}
                onChange={(e) =>
                  setSourceFilter(
                    e.target.value as 'ALL' | 'PERSONAL' | 'COACH',
                  )
                }
                className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm text-on-surface"
              >
                <option value="ALL">All sources</option>
                <option value="PERSONAL">Personal</option>
                <option value="COACH">Coach-assigned</option>
              </select>
            )}
            <div className="relative flex w-64 items-center">
              <Search
                className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-on-surface-variant"
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search habits..."
                aria-label="Search habits"
                className="w-full rounded border border-outline-variant bg-surface-container-lowest py-2 pr-3.5 pl-10 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Habits Table */}
        <section className="overflow-x-auto rounded-md border border-outline-variant bg-surface-container-lowest">
          {currentList.isLoading ? (
            <div className="flex flex-col gap-3 p-6">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : currentList.error ? (
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <p className="font-headline text-headline-md text-on-surface">
                Unable to load habits
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                {currentList.error.message}
              </p>
              <button
                type="button"
                onClick={() => void currentList.mutate()}
                className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
              >
                Retry
              </button>
            </div>
          ) : habits.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center">
              <p className="font-headline text-headline-md text-on-surface">
                No matching habits
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Try adjusting your filters or create a new habit to get started.
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAreaId(undefined);
                      setSelectedGoalId('ALL');
                      setSourceFilter('ALL');
                      setSearchQuery('');
                    }}
                    className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
                  >
                    Clear filters
                  </button>
                )}
                {statusFilter === 'active' && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex cursor-pointer items-center gap-2 rounded bg-primary px-4 py-2 text-on-primary hover:opacity-90"
                  >
                    <Plus className="h-[18px] w-[18px]" aria-hidden />
                    <span className="font-body text-label-lg">
                      Create Habit
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant bg-surface">
                  <th className="px-5 py-3 font-body text-label-sm text-on-surface-variant">
                    Habit
                  </th>
                  <th className="px-4 py-3 font-body text-label-sm text-on-surface-variant">
                    Life Area
                  </th>
                  <th className="px-4 py-3 font-body text-label-sm text-on-surface-variant">
                    Goal &amp; Source
                  </th>
                  <th className="px-4 py-3 font-body text-label-sm text-on-surface-variant">
                    Frequency
                  </th>
                  <th className="px-4 py-3 font-body text-label-sm text-on-surface-variant">
                    Streak
                  </th>
                  <th className="px-4 py-3 font-body text-label-sm text-on-surface-variant">
                    Notes
                  </th>
                  <th className="px-5 py-3 text-right font-body text-label-sm text-on-surface-variant">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {habits.map((habit) => {
                  const cfg = getLifeAreaStyle(
                    habit.lifeArea?.key,
                    habit.lifeArea?.colorHex,
                    habit.lifeArea?.name,
                  );
                  return (
                    <tr
                      key={habit.id}
                      className="transition-colors hover:bg-surface/40"
                    >
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={cn(
                              'h-2.5 w-2.5 shrink-0 rounded-full',
                              cfg.dotClass,
                            )}
                            aria-hidden
                          />
                          <span className="font-body text-title-md text-on-surface">
                            {habit.title}
                          </span>
                          {habit.parentHabitId && <AdaptedFromAiBadge />}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        {habit.lifeArea ? (
                          <LifeAreaBadge
                            areaKey={habit.lifeArea.key}
                            name={habit.lifeArea.name}
                            colorHex={habit.lifeArea.colorHex}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {habit.coachId ? (
                            <span className="rounded-full bg-primary-100 px-2 py-0.5 text-label-sm text-on-primary-container">
                              Coach: {habit.coachName ?? 'Assigned'}
                            </span>
                          ) : (
                            <span className="rounded-full bg-surface-container-low px-2 py-0.5 text-label-sm text-on-surface-variant">
                              Personal
                            </span>
                          )}
                          {habit.goalTitle && (
                            <span className="rounded-full border border-outline-variant bg-surface px-2 py-0.5 text-label-sm text-on-surface">
                              Goal: {habit.goalTitle}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <FrequencyPill habit={habit} />
                      </td>
                      <td className="px-4 py-4">
                        <StreakPill
                          streak={habit.currentStreak ?? 0}
                          frequencyType={habit.frequencyType}
                        />
                      </td>
                      <td className="max-w-xs truncate px-4 py-4 font-body text-body-sm text-on-surface-variant">
                        {habit.notes || '—'}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(habit)}
                          className="cursor-pointer rounded px-2.5 py-1 text-label-sm text-on-surface hover:bg-surface-container-low"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleArchive(habit)}
                          className="cursor-pointer rounded px-2.5 py-1 text-label-sm text-on-surface-variant hover:bg-surface-container-low"
                        >
                          {habit.isArchived ? 'Restore' : 'Archive'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>

      <LifeAreasDialog
        open={isManagingAreas}
        onOpenChange={setIsManagingAreas}
      />
    </div>
  );
}
