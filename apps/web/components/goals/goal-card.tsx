'use client';

import {
  Archive,
  ArchiveRestore,
  Pencil,
  Plus,
  Target,
  UserCheck,
} from 'lucide-react';
import type { GoalResponse } from '@repo/contracts';
import {
  FrequencyPill,
  LifeAreaBadge,
  StreakPill,
} from '@/components/habits/habit-badges';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

export function GoalCard({
  goal,
  onEdit,
  onToggleArchive,
  onAddHabit,
  readOnly = false,
}: {
  goal: GoalResponse;
  onEdit?: (goal: GoalResponse) => void;
  onToggleArchive?: (goal: GoalResponse) => void;
  onAddHabit?: (goal: GoalResponse) => void;
  readOnly?: boolean;
}) {
  const isCoachAssigned = goal.coachId !== null;
  const progress = goal.progress;
  const weeklyPct = progress?.weeklyCompletionRate ?? 0;

  return (
    <article
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5',
        goal.isArchived && 'opacity-75',
      )}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-low px-2.5 py-0.5 text-label-sm text-on-surface-variant">
              {goal.organizationType === 'PERSONAL'
                ? 'Personal Workspace'
                : (goal.organizationName ?? 'Organisation')}
            </span>
            {isCoachAssigned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-2.5 py-0.5 text-label-sm text-on-primary-container">
                <UserCheck className="h-3 w-3" aria-hidden />
                Coach: {goal.coachName ?? 'Assigned'}
              </span>
            )}
          </div>
          <h3 className="flex items-center gap-2 font-headline text-headline-md text-on-surface">
            <Target className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="truncate">{goal.title}</span>
          </h3>
          {goal.description && (
            <p className="text-body-sm text-on-surface-variant">
              {goal.description}
            </p>
          )}
        </div>

        {!readOnly && !isCoachAssigned && (onEdit || onToggleArchive) && (
          <div className="flex shrink-0 items-center gap-1">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(goal)}
                aria-label={`Edit goal ${goal.title}`}
                className="cursor-pointer rounded p-1.5 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
              >
                <Pencil className="h-4 w-4" aria-hidden />
              </button>
            )}
            {onToggleArchive && (
              <button
                type="button"
                onClick={() => onToggleArchive(goal)}
                aria-label={
                  goal.isArchived
                    ? `Restore goal ${goal.title}`
                    : `Archive goal ${goal.title}`
                }
                className="cursor-pointer rounded p-1.5 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
              >
                {goal.isArchived ? (
                  <ArchiveRestore className="h-4 w-4" aria-hidden />
                ) : (
                  <Archive className="h-4 w-4" aria-hidden />
                )}
              </button>
            )}
          </div>
        )}
      </header>

      {progress && (
        <div className="flex flex-col gap-2 rounded-lg border border-outline-variant/70 bg-surface/40 p-3.5">
          <div className="flex items-center justify-between gap-2 text-label-sm">
            <span className="text-on-surface-variant">7-day completion</span>
            <span className="font-mono font-semibold tabular-nums text-on-surface">
              {weeklyPct}%
            </span>
          </div>
          <Progress value={weeklyPct} className="h-2" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-on-surface-variant tabular-nums">
            <span>
              Today: {progress.completedTodayCount}/
              {progress.scheduledTodayCount} done
            </span>
            <span>
              {progress.activeHabitsCount} active habit
              {progress.activeHabitsCount === 1 ? '' : 's'} ·{' '}
              {progress.totalCheckInsLast7Days} check-ins (7d)
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-sm text-on-surface-variant">
            Linked habits ({goal.habits.length})
          </span>
          {!readOnly && !isCoachAssigned && !goal.isArchived && onAddHabit && (
            <button
              type="button"
              onClick={() => onAddHabit(goal)}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-label-sm text-primary transition-colors hover:bg-primary-100"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add habit
            </button>
          )}
        </div>
        {goal.habits.length === 0 ? (
          <p className="rounded-lg border border-dashed border-outline-variant px-3 py-2 text-body-sm text-on-surface-variant">
            No habits linked yet.
          </p>
        ) : (
          <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant">
            {goal.habits.map((habit) => (
              <li
                key={habit.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'truncate text-body-sm font-medium',
                      habit.isArchived
                        ? 'text-on-surface-variant line-through'
                        : 'text-on-surface',
                    )}
                  >
                    {habit.title}
                  </span>
                  {habit.lifeArea && (
                    <LifeAreaBadge
                      areaKey={habit.lifeArea.key}
                      name={habit.lifeArea.name}
                      colorHex={habit.lifeArea.colorHex}
                    />
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <FrequencyPill habit={habit} />
                  {habit.currentStreak !== undefined && (
                    <StreakPill
                      streak={habit.currentStreak}
                      frequencyType={habit.frequencyType}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
