'use client';

import { useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
  CoachGoalCreateRequest,
  FrequencyType,
  GoalTemplateResponse,
  HabitCreateRequest,
  LifeAreaResponse,
} from '@repo/contracts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCoachGoalDrafts } from '@/hooks/use-coach-goal-drafts';
import { ApiError } from '@/lib/api';

interface DraftHabitRow {
  title: string;
  lifeAreaId: string;
  frequencyType: FrequencyType;
  target: number;
  notes: string;
}

function toHabitInput(row: DraftHabitRow): HabitCreateRequest {
  const base = {
    title: row.title.trim(),
    lifeAreaId: row.lifeAreaId,
    notes: row.notes.trim() || null,
  };
  if (row.frequencyType === 'X_PER_WEEK') {
    return {
      ...base,
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: Math.min(7, Math.max(1, row.target)) },
    };
  }
  if (row.frequencyType === 'CUSTOM_DAYS') {
    return {
      ...base,
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 3, 5] },
    };
  }
  return {
    ...base,
    frequencyType: row.frequencyType,
    frequencyConfig: null,
  };
}

export function CoachGoalDialog({
  open,
  onClose,
  sharedLifeAreas,
  templates,
  onCreateGoal,
}: {
  open: boolean;
  onClose: () => void;
  sharedLifeAreas: LifeAreaResponse[];
  templates: GoalTemplateResponse[];
  onCreateGoal: (body: CoachGoalCreateRequest) => Promise<void>;
}) {
  const defaultAreaId =
    sharedLifeAreas.find((a) => a.key === 'health')?.id ??
    sharedLifeAreas[0]?.id ??
    '';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [habits, setHabits] = useState<DraftHabitRow[]>([
    {
      title: '',
      lifeAreaId: defaultAreaId,
      frequencyType: 'DAILY',
      target: 3,
      notes: '',
    },
  ]);
  const [saving, setSaving] = useState(false);
  const { generateDrafts, isDrafting } = useCoachGoalDrafts();

  const applyTemplate = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    setTitle(tpl.title);
    setDescription(tpl.description ?? '');
    setHabits(
      tpl.habits.map((h) => ({
        title: h.title,
        lifeAreaId: h.lifeAreaId,
        frequencyType: h.frequencyType,
        target: h.frequencyType === 'X_PER_WEEK' ? h.frequencyConfig.target : 3,
        notes: h.notes ?? '',
      })),
    );
  };

  const handleGenerateDrafts = async () => {
    if (title.trim().length < 2) {
      toast.error('Enter a goal title first so AI can draft habits.');
      return;
    }
    try {
      const drafted = await generateDrafts({
        goalTitle: title.trim(),
        goalDescription: description.trim() || null,
        habitCount: 3,
      });
      setHabits(
        drafted.map((d) => ({
          title: d.title,
          lifeAreaId: d.lifeAreaId || defaultAreaId,
          frequencyType: d.frequencyType,
          target:
            d.frequencyType === 'X_PER_WEEK' ? d.frequencyConfig.target : 3,
          notes: d.rationale,
        })),
      );
      toast.success(`Drafted ${drafted.length} habit suggestions.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not draft habits.',
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      toast.error('Goal title must be at least 2 characters.');
      return;
    }
    const validHabits = habits.filter((h) => h.title.trim().length >= 2);
    setSaving(true);
    try {
      await onCreateGoal({
        title: title.trim(),
        description: description.trim() || null,
        habits: validHabits.map(toHabitInput),
      });
      toast.success('Goal assigned to member.');
      setTitle('');
      setDescription('');
      setHabits([
        {
          title: '',
          lifeAreaId: defaultAreaId,
          frequencyType: 'DAILY',
          target: 3,
          notes: '',
        },
      ]);
      onClose();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not assign goal.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-headline text-headline-md">
            Assign Goal &amp; Habits
          </DialogTitle>
          <DialogDescription>
            Author a goal directly, apply a reusable template, or draft habits
            with AI Co-Pilot and edit before assigning.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {templates.length > 0 && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Apply template (optional)</span>
              <select
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
                className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm"
              >
                <option value="">Choose a template…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.habits.length} habits)
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Goal title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Improve sleep consistency"
              required
              className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Description (optional)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Focus on wind-down habits for the next 30 days"
              className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Habits</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isDrafting}
                  onClick={() => void handleGenerateDrafts()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-ai-border bg-ai-surface px-3 py-1.5 text-xs font-medium text-ai-accent hover:opacity-90 disabled:opacity-60"
                >
                  {isDrafting ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Sparkles className="size-3.5" aria-hidden />
                  )}
                  {isDrafting ? 'Drafting…' : 'AI Draft Habits'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHabits((prev) => [
                      ...prev,
                      {
                        title: '',
                        lifeAreaId: defaultAreaId,
                        frequencyType: 'DAILY',
                        target: 3,
                        notes: '',
                      },
                    ])
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-outline-variant px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container-low"
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add row
                </button>
              </div>
            </div>

            {habits.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2 rounded-lg border border-outline-variant bg-surface/30 p-3 sm:grid-cols-12"
              >
                <input
                  type="text"
                  value={row.title}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, title: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Habit title"
                  className="rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-sm sm:col-span-5"
                />
                <select
                  value={row.lifeAreaId}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, lifeAreaId: e.target.value }
                          : item,
                      ),
                    )
                  }
                  className="rounded border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm sm:col-span-3"
                >
                  {sharedLifeAreas.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name}
                    </option>
                  ))}
                </select>
                <select
                  value={row.frequencyType}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              frequencyType: e.target.value as FrequencyType,
                            }
                          : item,
                      ),
                    )
                  }
                  className="rounded border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm sm:col-span-3"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKDAYS">Weekdays</option>
                  <option value="X_PER_WEEK">X / week</option>
                  <option value="CUSTOM_DAYS">Mon/Wed/Fri</option>
                </select>
                <button
                  type="button"
                  aria-label="Remove habit row"
                  onClick={() =>
                    setHabits((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="flex cursor-pointer items-center justify-center rounded border border-outline-variant p-1.5 text-error hover:bg-error-container/30 sm:col-span-1"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
                <input
                  type="text"
                  value={row.notes}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, notes: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Coach note / cue (optional)"
                  className="rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-xs sm:col-span-12"
                />
              </div>
            ))}
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded border border-outline-variant px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:opacity-90 disabled:opacity-60"
            >
              {saving ? 'Assigning…' : 'Assign Goal'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
