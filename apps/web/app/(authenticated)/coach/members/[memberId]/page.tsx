'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { FrequencyType, GoalResponse } from '@repo/contracts';
import { CoachGoalDialog } from '@/components/coach/coach-goal-dialog';
import { GoalCard } from '@/components/goals/goal-card';
import { EmptyState } from '@/components/cadence/empty-state';
import {
  FrequencyPill,
  LifeAreaBadge,
  StreakPill,
} from '@/components/habits/habit-badges';
import { ISO_WEEKDAYS } from '@/components/habits/frequency-utils';
import { cn } from '@/lib/utils';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useCoachMemberDetail } from '@/hooks/use-coach-members';
import { useCoachTemplates } from '@/hooks/use-coach-templates';
import { useCoachAdjustments } from '@/hooks/use-coach-adjustments';
import { ApiError } from '@/lib/api';

export default function CoachMemberDetailPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = use(params);
  const { detail, isLoading, error, createGoal, addHabit, mutate } =
    useCoachMemberDetail(memberId);
  const { templates } = useCoachTemplates(false);
  const { approve, dismiss } = useCoachAdjustments(memberId);

  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [addHabitGoal, setAddHabitGoal] = useState<GoalResponse | null>(null);
  const [habitTitle, setHabitTitle] = useState('');
  const [habitAreaId, setHabitAreaId] = useState('');
  const [habitFreq, setHabitFreq] = useState<FrequencyType>('DAILY');
  const [habitTarget, setHabitTarget] = useState(3);
  const [habitDays, setHabitDays] = useState<number[]>([1, 3, 5]);
  const [savingHabit, setSavingHabit] = useState(false);

  const toggleHabitDay = (dayValue: number) => {
    setHabitDays((prev) => {
      if (prev.includes(dayValue)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayValue) : prev;
      }
      return [...prev, dayValue].sort((a, b) => a - b);
    });
  };

  const resetHabitDialog = () => {
    setHabitTitle('');
    setHabitFreq('DAILY');
    setHabitTarget(3);
    setHabitDays([1, 3, 5]);
    setAddHabitGoal(null);
  };

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addHabitGoal || !habitTitle.trim()) return;
    const lifeAreaId = habitAreaId || detail?.sharedLifeAreas[0]?.id || '';
    setSavingHabit(true);
    try {
      const base = { title: habitTitle.trim(), lifeAreaId };
      const freqPayload =
        habitFreq === 'X_PER_WEEK'
          ? {
              ...base,
              frequencyType: 'X_PER_WEEK' as const,
              frequencyConfig: { target: habitTarget },
            }
          : habitFreq === 'CUSTOM_DAYS'
            ? {
                ...base,
                frequencyType: 'CUSTOM_DAYS' as const,
                frequencyConfig: { days: habitDays },
              }
            : {
                ...base,
                frequencyType: habitFreq,
                frequencyConfig: null,
              };
      await addHabit(addHabitGoal.id, freqPayload);
      toast.success('Habit added to goal.');
      resetHabitDialog();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not add habit.',
      );
    } finally {
      setSavingHabit(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Member not available"
        description={
          error?.message ?? 'This member is not assigned to your roster.'
        }
        action={
          <Link
            href="/coach/members"
            className="inline-flex items-center gap-1 rounded border border-outline-variant px-4 py-2 text-sm"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back to members
          </Link>
        }
      />
    );
  }

  const {
    member,
    assignedGoals,
    personalSummary,
    personalGoals,
    personalHabits,
    pendingAdjustments,
    sharedLifeAreas,
  } = detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/coach/members"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to members
          </Link>
          <h1 className="font-headline text-headline-lg text-on-surface">
            {member.name}
          </h1>
          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 text-health" aria-hidden />
            Personal sharing:{' '}
            {member.sharingScope === 'NONE'
              ? 'Private (assigned goals only)'
              : member.sharingScope === 'SUMMARY_ONLY'
                ? 'Weekly summary only'
                : 'Full personal habits'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGoalDialogOpen(true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded bg-primary px-4 py-2.5 text-sm font-medium text-on-primary hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden />
          Assign Goal
        </button>
      </div>

      {pendingAdjustments.length > 0 && (
        <Card className="border-ai-border bg-ai-surface/30 shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-ai-accent" aria-hidden />
              Pending AI Adjustment Reviews ({pendingAdjustments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingAdjustments.map((adj) => (
              <div
                key={adj.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-outline-variant bg-surface-container-lowest p-4"
              >
                <div className="space-y-1">
                  <p className="text-sm font-medium">
                    {adj.habitTitle} → {adj.suggestedTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {adj.rationale}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await approve(adj.id);
                      await mutate();
                      toast.success('Adjustment approved.');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary px-3 py-1.5 text-xs font-medium text-on-primary"
                  >
                    <Check className="size-3.5" aria-hidden />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await dismiss(adj.id);
                      await mutate();
                      toast.success('Adjustment dismissed.');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-outline-variant px-3 py-1.5 text-xs"
                  >
                    <X className="size-3.5" aria-hidden />
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <section className="space-y-4">
        <h2 className="font-headline text-headline-md">
          Assigned Goals ({assignedGoals.length})
        </h2>
        {assignedGoals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-6 text-sm text-muted-foreground">
            No goals assigned yet. Click &ldquo;Assign Goal&rdquo; to create one
            manually, from a template, or with AI Draft Habits.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {assignedGoals.map((goal) => (
              <div key={goal.id} className="flex flex-col gap-2">
                <GoalCard goal={goal} readOnly />
                <button
                  type="button"
                  onClick={() => {
                    setAddHabitGoal(goal);
                    setHabitAreaId(sharedLifeAreas[0]?.id ?? '');
                  }}
                  className="inline-flex w-fit cursor-pointer items-center gap-1 rounded border border-outline-variant px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-container-low"
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add habit to &ldquo;{goal.title}&rdquo;
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="font-headline text-headline-md">
          Personal Progress (Opt-in)
        </h2>
        {member.sharingScope === 'NONE' ? (
          <Card className="shadow-none">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              This member keeps their personal habits private. You always see
              the goals and habits you assign above.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {personalSummary && (
              <Card className="shadow-none">
                <CardHeader>
                  <CardTitle className="text-base">
                    Weekly Summary — {personalSummary.overallScore} / 100
                  </CardTitle>
                  <CardDescription>
                    Shared life-area completion rates
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {personalSummary.lifeAreas.map((area) => (
                    <span
                      key={area.lifeAreaId}
                      className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs tabular-nums"
                    >
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: area.colorHex }}
                        aria-hidden
                      />
                      {area.name}: {area.completionPercent}%
                    </span>
                  ))}
                </CardContent>
              </Card>
            )}

            {member.sharingScope === 'FULL_HABITS' && (
              <>
                {personalGoals.length > 0 && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {personalGoals.map((goal) => (
                      <GoalCard key={goal.id} goal={goal} readOnly />
                    ))}
                  </div>
                )}
                <Card className="shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">
                      Personal Habits ({personalHabits.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {personalHabits.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No active personal habits.
                      </p>
                    ) : (
                      <ul className="divide-y divide-outline-variant">
                        {personalHabits.map((h) => (
                          <li
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium">
                                {h.title}
                              </span>
                              {h.lifeArea && (
                                <LifeAreaBadge
                                  areaKey={h.lifeArea.key}
                                  name={h.lifeArea.name}
                                  colorHex={h.lifeArea.colorHex}
                                />
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <FrequencyPill habit={h} />
                              <StreakPill
                                streak={h.currentStreak ?? 0}
                                frequencyType={h.frequencyType}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        )}
      </section>

      <CoachGoalDialog
        open={goalDialogOpen}
        onClose={() => setGoalDialogOpen(false)}
        sharedLifeAreas={sharedLifeAreas}
        templates={templates}
        onCreateGoal={async (body) => {
          await createGoal(body);
        }}
      />

      <Dialog
        open={addHabitGoal !== null}
        onOpenChange={(next) => !next && resetHabitDialog()}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Habit to {addHabitGoal?.title}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddHabit} className="space-y-3">
            <input
              type="text"
              required
              value={habitTitle}
              onChange={(e) => setHabitTitle(e.target.value)}
              placeholder="Habit title"
              className="w-full rounded border border-outline-variant px-3 py-2 text-sm"
            />
            <select
              value={habitAreaId}
              onChange={(e) => setHabitAreaId(e.target.value)}
              className="w-full rounded border border-outline-variant px-3 py-2 text-sm"
            >
              {sharedLifeAreas.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.name}
                </option>
              ))}
            </select>
            <select
              value={habitFreq}
              onChange={(e) => setHabitFreq(e.target.value as FrequencyType)}
              className="w-full rounded border border-outline-variant px-3 py-2 text-sm"
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKDAYS">Weekdays</option>
              <option value="X_PER_WEEK">X per week</option>
              <option value="CUSTOM_DAYS">Custom days</option>
            </select>
            {habitFreq === 'X_PER_WEEK' && (
              <div className="flex items-center justify-between rounded border border-outline-variant px-3 py-2">
                <span className="text-sm text-muted-foreground">
                  Times per week
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease target per week"
                    onClick={() =>
                      setHabitTarget((val) => Math.max(1, val - 1))
                    }
                    className="size-7 cursor-pointer rounded border border-outline-variant text-sm font-semibold hover:bg-muted"
                  >
                    −
                  </button>
                  <span className="w-6 text-center font-mono text-sm tabular-nums">
                    {habitTarget}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase target per week"
                    onClick={() =>
                      setHabitTarget((val) => Math.min(7, val + 1))
                    }
                    className="size-7 cursor-pointer rounded border border-outline-variant text-sm font-semibold hover:bg-muted"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
            {habitFreq === 'CUSTOM_DAYS' && (
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Select days"
              >
                {ISO_WEEKDAYS.map((day) => {
                  const selected = habitDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleHabitDay(day.value)}
                      className={cn(
                        'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors',
                        selected
                          ? 'bg-primary text-on-primary'
                          : 'border border-outline-variant text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            )}
            <DialogFooter className="gap-2">
              <button
                type="button"
                onClick={resetHabitDialog}
                className="cursor-pointer rounded border border-outline-variant px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingHabit}
                className="cursor-pointer rounded bg-primary px-4 py-2 text-sm font-medium text-on-primary"
              >
                {savingHabit ? 'Saving…' : 'Add Habit'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
