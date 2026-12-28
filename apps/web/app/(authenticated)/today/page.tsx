'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  MoreHorizontal,
  Plus,
  StickyNote,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DailyHabitCheckInItem, IsoDateString } from '@repo/contracts';
import { getLifeAreaStyle } from '@/components/brand/life-areas';
import {
  AdaptedFromAiBadge,
  FrequencyPill,
  StreakPill,
} from '@/components/habits/habit-badges';
import { HabitAdjustmentBanner } from '@/components/habits/habit-adjustment-banner';
import {
  formatShortTodayLabel,
  getLocalTodayIso,
  shiftIsoDate,
} from '@/components/habits/frequency-utils';
import { useHabitModal } from '@/components/habits/habit-modal-context';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useUser } from '@/hooks/use-auth';
import { useCheckInsForDay } from '@/hooks/use-check-ins';
import { useHabits } from '@/hooks/use-habits';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function TodayContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useUser();
  const { openCreateModal, openEditModal } = useHabitModal();
  const { habits: allActiveHabits, setHabitArchived } = useHabits({
    archived: false,
  });

  const todayIso = useMemo(
    () => getLocalTodayIso(user?.timezone),
    [user?.timezone],
  );
  const paramDate = searchParams.get('date');
  const validParamDate =
    paramDate && ISO_DATE_RE.test(paramDate) && paramDate <= todayIso
      ? paramDate
      : todayIso;

  const [pendingDate, setPendingDate] = useState<{
    forToday: IsoDateString;
    forParam: string | null;
    value: IsoDateString;
  } | null>(null);
  const selectedDate =
    pendingDate &&
    pendingDate.forToday === todayIso &&
    pendingDate.forParam === paramDate
      ? pendingDate.value
      : validParamDate;
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [collapsedAreaIds, setCollapsedAreaIds] = useState<
    Record<string, boolean>
  >({});
  const [noteTarget, setNoteTarget] = useState<DailyHabitCheckInItem | null>(
    null,
  );
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      router.replace('/organizations');
    }
  }, [user, router]);

  const {
    checkInsDay,
    isLoading,
    error,
    mutate,
    toggleCheckIn,
    updateCheckIn,
  } = useCheckInsForDay(selectedDate);

  const changeDate = (nextDate: IsoDateString) => {
    const clamped = nextDate > todayIso ? todayIso : nextDate;
    setPendingDate({ forToday: todayIso, forParam: paramDate, value: clamped });
    router.replace(clamped === todayIso ? '/today' : `/today?date=${clamped}`, {
      scroll: false,
    });
  };

  const toggleAreaCollapse = (areaId: string) => {
    setCollapsedAreaIds((prev) => ({ ...prev, [areaId]: !prev[areaId] }));
  };

  const openNoteDialog = (item: DailyHabitCheckInItem) => {
    setNoteTarget(item);
    setNoteDraft(item.note ?? '');
  };

  const handleSaveNote = async () => {
    if (!noteTarget) return;
    setSavingNote(true);
    try {
      await updateCheckIn(
        noteTarget.habitId,
        selectedDate,
        noteTarget.status ?? 'COMPLETED',
        noteDraft.trim() ? noteDraft.trim() : null,
      );
      toast.success('Check-in note saved.');
      setNoteTarget(null);
    } catch {
      // useCheckInsForDay already rolls back and shows an error toast
    } finally {
      setSavingNote(false);
    }
  };

  const handleEditHabit = (habitId: string) => {
    const fullHabit = allActiveHabits.find((h) => h.id === habitId);
    if (fullHabit) {
      openEditModal(fullHabit);
      return;
    }
    router.push('/habits');
  };

  const handleArchiveHabit = async (habitId: string) => {
    try {
      await setHabitArchived(habitId, { isArchived: true });
      toast.success('Habit archived.');
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Unable to archive habit.',
      );
    }
  };

  const totalCompleted = checkInsDay?.totalCompleted ?? 0;
  const totalScheduled = checkInsDay?.totalScheduled ?? 0;
  const completionPct =
    totalScheduled > 0
      ? Math.round((totalCompleted / totalScheduled) * 100)
      : 0;
  const allDone = totalScheduled > 0 && totalCompleted === totalScheduled;
  const groups = useMemo(() => checkInsDay?.groups ?? [], [checkInsDay]);
  const isAtToday = selectedDate >= todayIso;

  const sourceKeyFor = (item: DailyHabitCheckInItem) =>
    item.coachId
      ? `${item.organizationId}:${item.coachId}`
      : item.organizationType === 'PERSONAL'
        ? 'PERSONAL'
        : `${item.organizationId}:personal`;

  const sourceLabelFor = (item: DailyHabitCheckInItem) => {
    if (item.organizationType === 'PERSONAL') return 'Personal';
    if (item.coachId) {
      return `${item.organizationName} · Coach ${item.coachName ?? 'Assigned'}`;
    }
    return item.organizationName;
  };

  const sourceOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      for (const item of g.habits) {
        const key = sourceKeyFor(item);
        if (!map.has(key)) {
          map.set(key, sourceLabelFor(item));
        }
      }
    }
    return [...map.entries()];
  }, [groups]);

  const effectiveSourceFilter =
    sourceFilter !== 'ALL' && sourceOptions.some(([k]) => k === sourceFilter)
      ? sourceFilter
      : 'ALL';

  const visibleGroups = useMemo(() => {
    if (effectiveSourceFilter === 'ALL') return groups;
    return groups
      .map((g) => {
        const habits = g.habits.filter(
          (item) => sourceKeyFor(item) === effectiveSourceFilter,
        );
        const completedCount = habits.filter(
          (item) => item.status === 'COMPLETED',
        ).length;
        return {
          ...g,
          habits,
          completedCount,
          scheduledCount: habits.length,
        };
      })
      .filter((g) => g.habits.length > 0);
  }, [groups, effectiveSourceFilter]);

  if (user?.role === 'SUPER_ADMIN') {
    return null;
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Top Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
        <div className="flex items-center gap-4">
          <SidebarTrigger className="shrink-0 text-muted-foreground" />
          <h1 className="font-headline text-headline-lg text-on-surface">
            Today
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-health-container px-3 py-1 tabular-nums text-on-health-container">
            <CheckCircle2 className="h-[15px] w-[15px]" aria-hidden />
            <span className="font-body text-label-sm whitespace-nowrap">
              {totalCompleted} of {totalScheduled} scheduled completed
            </span>
          </span>
        </div>

        {/* Center Date Switcher */}
        <div className="inline-flex items-center gap-1 rounded border border-outline-variant bg-surface p-1">
          <button
            type="button"
            onClick={() => changeDate(shiftIsoDate(selectedDate, -1))}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 text-on-surface-variant transition-colors duration-state-change hover:bg-surface-container-lowest hover:text-on-surface"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            <span className="font-body text-label-sm">Prev</span>
          </button>

          <label className="relative inline-flex cursor-pointer items-center gap-2 rounded border border-outline-variant bg-surface-container-lowest px-3 py-1 text-on-surface shadow-sm">
            <CalendarDays
              className="h-4 w-4 text-on-surface-variant"
              aria-hidden
            />
            <span className="font-body text-label-lg whitespace-nowrap tabular-nums">
              {formatShortTodayLabel(selectedDate, todayIso)}
            </span>
            <input
              type="date"
              aria-label="Select date"
              max={todayIso}
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  changeDate(e.target.value);
                }
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>

          <button
            type="button"
            disabled={isAtToday}
            onClick={() => changeDate(shiftIsoDate(selectedDate, 1))}
            className={cn(
              'inline-flex items-center gap-1 rounded px-2.5 py-1 transition-colors duration-state-change',
              isAtToday
                ? 'cursor-not-allowed text-outline opacity-60'
                : 'cursor-pointer text-on-surface-variant hover:bg-surface-container-lowest hover:text-on-surface',
            )}
          >
            <span className="font-body text-label-sm">Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
          {!isAtToday && (
            <button
              type="button"
              onClick={() => changeDate(todayIso)}
              className="cursor-pointer rounded bg-primary-100 px-2.5 py-1 font-body text-label-sm text-on-primary-container transition-colors hover:opacity-90"
            >
              Today
            </button>
          )}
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
      <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-6 p-8">
        {totalScheduled > 0 && (
          <div className="flex flex-col gap-2">
            <Progress
              value={completionPct}
              aria-label={`Daily completion: ${completionPct}%`}
              className="h-2"
            />
            {allDone && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-health/30 bg-health-container/40 px-4 py-3 text-on-health-container">
                <span className="inline-flex items-center gap-2 font-body text-body-sm font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                  All done for{' '}
                  {isAtToday
                    ? 'today'
                    : formatShortTodayLabel(selectedDate, todayIso)}
                  ! Great work keeping your streak alive.
                </span>
                <Link
                  href="/dashboard"
                  className="font-body text-label-sm underline underline-offset-4 hover:opacity-80"
                >
                  View dashboard
                </Link>
              </div>
            )}
          </div>
        )}

        {/* OHT-24 (J8) AI Habit Adjustment Suggestion banner */}
        <div id="ai-adjustment-banner-slot">
          <HabitAdjustmentBanner />
        </div>

        {/* Cross-org source filter pills (OHT-51) */}
        {sourceOptions.length > 1 && (
          <div
            role="group"
            aria-label="Filter habits by source"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setSourceFilter('ALL')}
              className={cn(
                'cursor-pointer rounded-full px-3 py-1 text-label-sm transition-colors',
                effectiveSourceFilter === 'ALL'
                  ? 'bg-primary text-on-primary'
                  : 'border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface',
              )}
            >
              All ({totalScheduled})
            </button>
            {sourceOptions.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceFilter(key)}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 text-label-sm transition-colors',
                  effectiveSourceFilter === key
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Habits Grouped by Colour-Coded Life Area */}
        <div className="flex flex-col gap-5">
          {isLoading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-36 w-full rounded-md" />
              <Skeleton className="h-36 w-full rounded-md" />
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-10 text-center">
              <p className="font-headline text-headline-md text-on-surface">
                Unable to load check-ins
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                {error.message}
              </p>
              <button
                type="button"
                onClick={() => void mutate()}
                className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
              >
                Retry
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-10 text-center">
              <p className="font-headline text-headline-md text-on-surface">
                No habits scheduled yet
              </p>
              <p className="max-w-md font-body text-body-md text-on-surface-variant">
                Create your first habit or manage your schedule on the Habits
                page. AI suggestions will also appear here once enabled.
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex cursor-pointer items-center gap-2 rounded bg-primary px-4 py-2 text-on-primary hover:opacity-90"
                >
                  <Plus className="h-[18px] w-[18px]" aria-hidden />
                  <span className="font-body text-label-lg">Create Habit</span>
                </button>
                <Link
                  href="/habits"
                  className="inline-flex items-center rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
                >
                  Manage Habits
                </Link>
              </div>
            </div>
          ) : (
            visibleGroups.map((group) => {
              const cfg = getLifeAreaStyle(
                group.lifeArea.key,
                group.lifeArea.colorHex,
                group.lifeArea.name,
              );
              const isCollapsed = !!collapsedAreaIds[group.lifeArea.id];

              return (
                <section
                  key={group.lifeArea.id}
                  className="overflow-visible rounded-md border border-outline-variant bg-surface-container-lowest"
                >
                  <header
                    onClick={() => toggleAreaCollapse(group.lifeArea.id)}
                    className="flex cursor-pointer select-none items-center justify-between rounded-t-md border-b border-outline-variant bg-surface/50 px-5 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={cn('h-5 w-1.5 rounded-full', cfg.dotClass)}
                        aria-hidden
                      />
                      <h2 className="font-headline text-headline-md text-on-surface">
                        {cfg.label}
                      </h2>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 font-mono text-label-sm tabular-nums',
                          cfg.containerClass,
                          cfg.textClass,
                        )}
                      >
                        {group.completedCount}/{group.scheduledCount}
                      </span>
                    </div>
                    {isCollapsed ? (
                      <ChevronDown
                        className="h-5 w-5 text-on-surface-variant"
                        aria-hidden
                      />
                    ) : (
                      <ChevronUp
                        className="h-5 w-5 text-on-surface-variant"
                        aria-hidden
                      />
                    )}
                  </header>

                  {!isCollapsed && (
                    <div className="divide-y divide-outline-variant">
                      {group.habits.map((item) => {
                        const completed = item.status === 'COMPLETED';
                        const displayNote = item.note || item.notes;
                        const canManageHabit =
                          item.organizationId === user?.organizationId &&
                          !item.coachId;

                        return (
                          <div
                            key={item.habitId}
                            className={cn(
                              'flex items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-state-change',
                              completed
                                ? 'bg-health-container/20'
                                : 'hover:bg-surface/60',
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void toggleCheckIn(
                                    item.habitId,
                                    selectedDate,
                                    item.status,
                                  )
                                }
                                aria-label={
                                  completed
                                    ? `Mark ${item.title} incomplete`
                                    : `Complete ${item.title}`
                                }
                                className={cn(
                                  'flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors duration-state-change',
                                  completed
                                    ? 'bg-health text-on-primary'
                                    : 'border-2 border-outline bg-surface-container-lowest hover:border-primary',
                                )}
                              >
                                {completed && (
                                  <Check className="h-4 w-4" aria-hidden />
                                )}
                              </button>

                              <div className="flex min-w-0 flex-col">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={cn(
                                      'truncate font-body text-body-md',
                                      completed
                                        ? 'text-on-surface-variant line-through'
                                        : 'text-on-surface',
                                    )}
                                  >
                                    {item.title}
                                  </span>
                                  <span
                                    className={cn(
                                      'shrink-0 rounded-full px-2 py-0.5 text-label-sm whitespace-nowrap',
                                      item.coachId
                                        ? 'bg-primary-100 text-on-primary-container'
                                        : 'bg-surface-container-low text-on-surface-variant',
                                    )}
                                  >
                                    {sourceLabelFor(item)}
                                  </span>
                                  {item.goalTitle && (
                                    <span className="hidden shrink-0 rounded-full border border-outline-variant bg-surface px-2 py-0.5 text-label-sm whitespace-nowrap text-on-surface-variant sm:inline-flex">
                                      {item.goalTitle}
                                    </span>
                                  )}
                                  {item.parentHabitId && <AdaptedFromAiBadge />}
                                  <button
                                    type="button"
                                    onClick={() => openNoteDialog(item)}
                                    title={
                                      item.note
                                        ? `Check-in note: ${item.note}`
                                        : 'Add check-in note'
                                    }
                                    aria-label={`Edit note for ${item.title}`}
                                    className={cn(
                                      'shrink-0 cursor-pointer rounded p-0.5 transition-colors hover:bg-surface-container-low',
                                      item.note
                                        ? 'text-on-surface'
                                        : 'text-on-surface-variant/60 hover:text-on-surface',
                                    )}
                                  >
                                    <StickyNote
                                      className="h-4 w-4"
                                      aria-hidden
                                    />
                                  </button>
                                </div>
                                {displayNote && !completed && (
                                  <span className="truncate font-body text-body-sm text-on-surface-variant">
                                    Note: {displayNote}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="relative flex shrink-0 items-center gap-2.5">
                              <FrequencyPill habit={item} />
                              <StreakPill
                                streak={item.currentStreak}
                                frequencyType={item.frequencyType}
                                highlight={completed}
                              />

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label={`Habit options for ${item.title}`}
                                    className="cursor-pointer rounded p-1 text-on-surface-variant hover:bg-surface-container-low"
                                  >
                                    <MoreHorizontal
                                      className="h-[18px] w-[18px]"
                                      aria-hidden
                                    />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-48"
                                >
                                  <DropdownMenuItem
                                    onClick={() => openNoteDialog(item)}
                                  >
                                    Add / Edit Check-in Note
                                  </DropdownMenuItem>
                                  {canManageHabit && (
                                    <>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleEditHabit(item.habitId)
                                        }
                                      >
                                        Edit Habit
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        variant="destructive"
                                        onClick={() =>
                                          void handleArchiveHabit(item.habitId)
                                        }
                                      >
                                        Archive Habit
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </main>

      {/* Daily Check-in Note Dialog */}
      <Dialog
        open={noteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setNoteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline text-headline-md text-on-surface">
              Check-in Note
            </DialogTitle>
            <DialogDescription className="font-body text-body-sm text-on-surface-variant">
              {noteTarget?.title} ·{' '}
              {formatShortTodayLabel(selectedDate, todayIso)}
            </DialogDescription>
          </DialogHeader>
          <textarea
            rows={3}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="How did this go today?"
            maxLength={500}
            className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setNoteTarget(null)}
              className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body text-label-lg text-on-surface hover:bg-surface-container-low"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingNote}
              onClick={() => void handleSaveNote()}
              className="cursor-pointer rounded bg-primary px-4 py-2 font-body text-label-lg text-on-primary hover:opacity-90 disabled:opacity-60"
            >
              {savingNote ? 'Saving...' : 'Save Note'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function TodayPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 flex-col gap-4 p-8">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <TodayContent />
    </Suspense>
  );
}
