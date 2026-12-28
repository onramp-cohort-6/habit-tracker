'use client';

import { useMemo, useState } from 'react';
import { Plus, Target, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { GoalCreateRequest, GoalResponse } from '@repo/contracts';
import { GoalCard } from '@/components/goals/goal-card';
import { GoalModal } from '@/components/goals/goal-modal';
import { useHabitModal } from '@/components/habits/habit-modal-context';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { useGoals } from '@/hooks/use-goals';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function GoalsPage() {
  const { openCreateModalForGoal } = useHabitModal();
  const [showArchived, setShowArchived] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState<string>('ALL');
  const [selectedCoachId, setSelectedCoachId] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalResponse | null>(null);

  const {
    goals,
    isLoading,
    error,
    mutate,
    createGoal,
    updateGoal,
    setGoalArchived,
  } = useGoals({ archived: showArchived, scope: 'all' });

  const orgOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of goals) {
      map.set(
        g.organizationId,
        g.organizationType === 'PERSONAL'
          ? 'Personal Workspace'
          : (g.organizationName ?? 'Organisation'),
      );
    }
    return [...map.entries()];
  }, [goals]);

  const coachOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of goals) {
      if (g.coachId) {
        map.set(g.coachId, g.coachName ?? 'Coach');
      }
    }
    return [...map.entries()];
  }, [goals]);

  const filtered = useMemo(
    () =>
      goals.filter((g) => {
        if (selectedOrgId !== 'ALL' && g.organizationId !== selectedOrgId) {
          return false;
        }
        if (selectedCoachId !== 'ALL' && g.coachId !== selectedCoachId) {
          return false;
        }
        return true;
      }),
    [goals, selectedOrgId, selectedCoachId],
  );

  const personalGoals = filtered.filter((g) => g.coachId === null);
  const coachGoals = filtered.filter((g) => g.coachId !== null);

  const handleSave = async (body: GoalCreateRequest, editingId?: string) => {
    if (editingId) {
      return updateGoal(editingId, body);
    }
    return createGoal(body);
  };

  const handleToggleArchive = async (goal: GoalResponse) => {
    try {
      const result = await setGoalArchived(goal.id, {
        isArchived: !goal.isArchived,
      });
      toast.success(
        result.refreshQueued
          ? 'Refreshing your suggestions…'
          : goal.isArchived
            ? 'Goal restored.'
            : 'Goal archived.',
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not update goal.',
      );
    }
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-8 py-4">
        <div className="flex items-center gap-3">
          <SidebarTrigger className="shrink-0 text-muted-foreground" />
          <div className="flex flex-col gap-0.5">
            <h1 className="font-headline text-headline-lg text-on-surface">
              Goals
            </h1>
            <p className="text-body-sm text-on-surface-variant">
              Personal and coach-assigned goals across all your workspaces
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingGoal(null);
            setModalOpen(true);
          }}
          className="inline-flex cursor-pointer items-center gap-2 rounded bg-primary px-4 py-2.5 text-label-lg text-on-primary hover:opacity-90"
        >
          <Plus className="h-[18px] w-[18px]" aria-hidden />
          New Goal
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 p-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded border border-outline-variant bg-surface-container-lowest p-1">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={cn(
                'cursor-pointer rounded px-3 py-1 text-label-sm transition-colors',
                !showArchived
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={cn(
                'cursor-pointer rounded px-3 py-1 text-label-sm transition-colors',
                showArchived
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              Archived
            </button>
          </div>

          {orgOptions.length > 1 && (
            <select
              aria-label="Filter by organization"
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-body-sm text-on-surface"
            >
              <option value="ALL">All workspaces</option>
              {orgOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}

          {coachOptions.length > 0 && (
            <select
              aria-label="Filter by coach"
              value={selectedCoachId}
              onChange={(e) => setSelectedCoachId(e.target.value)}
              className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-body-sm text-on-surface"
            >
              <option value="ALL">All coaches</option>
              {coachOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  Coach: {label}
                </option>
              ))}
            </select>
          )}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-52 rounded-xl" />
            <Skeleton className="h-52 rounded-xl" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-10 text-center">
            <p className="font-headline text-headline-md text-on-surface">
              Unable to load goals
            </p>
            <p className="text-body-sm text-on-surface-variant">
              {error.message}
            </p>
            <button
              type="button"
              onClick={() => void mutate()}
              className="cursor-pointer rounded border border-outline-variant px-4 py-2 text-label-lg"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-4">
              <h2 className="flex items-center gap-2 font-headline text-headline-md text-on-surface">
                <UserCheck className="h-5 w-5 text-primary" aria-hidden />
                Coach-Assigned Goals ({coachGoals.length})
              </h2>
              {coachGoals.length === 0 ? (
                <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-6 text-body-sm text-on-surface-variant">
                  No coach-assigned goals match the current filters.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {coachGoals.map((goal) => (
                    <GoalCard key={goal.id} goal={goal} readOnly />
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4">
              <h2 className="flex items-center gap-2 font-headline text-headline-md text-on-surface">
                <Target className="h-5 w-5 text-health" aria-hidden />
                Personal Goals ({personalGoals.length})
              </h2>
              {personalGoals.length === 0 ? (
                <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-6 text-body-sm text-on-surface-variant">
                  No personal goals yet. Create one to group habits and track
                  rolling progress.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {personalGoals.map((goal) => (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      onEdit={(g) => {
                        setEditingGoal(g);
                        setModalOpen(true);
                      }}
                      onToggleArchive={(g) => void handleToggleArchive(g)}
                      onAddHabit={(g) => openCreateModalForGoal(g.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <GoalModal
        open={modalOpen}
        editingGoal={editingGoal}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />
    </div>
  );
}
