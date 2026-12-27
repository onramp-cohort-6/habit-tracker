'use client';

import { useState } from 'react';
import {
  Archive,
  ClipboardList,
  Plus,
  Send,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { FrequencyType, GoalTemplateResponse } from '@repo/contracts';
import { PageHeader } from '@/components/cadence/page-header';
import { EmptyState } from '@/components/cadence/empty-state';
import { FrequencyPill, LifeAreaBadge } from '@/components/habits/habit-badges';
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
import { useCoachMembers } from '@/hooks/use-coach-members';
import { useCoachTemplates } from '@/hooks/use-coach-templates';
import { useCoachGoalDrafts } from '@/hooks/use-coach-goal-drafts';
import { useLifeAreas } from '@/hooks/use-life-areas';
import { ApiError } from '@/lib/api';

export default function CoachTemplatesPage() {
  const { templates, isLoading, createTemplate, setArchived, assignTemplate } =
    useCoachTemplates(false);
  const { members } = useCoachMembers();
  const { lifeAreas } = useLifeAreas();
  const { generateDrafts, isDrafting } = useCoachGoalDrafts();

  const sharedAreas = lifeAreas.filter((a) => a.userId === null);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [habits, setHabits] = useState<
    Array<{ title: string; lifeAreaId: string; frequencyType: FrequencyType }>
  >([]);
  const [saving, setSaving] = useState(false);

  const [assignTarget, setAssignTarget] = useState<GoalTemplateResponse | null>(
    null,
  );
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);

  const openCreate = () => {
    setTitle('');
    setDescription('');
    setHabits([
      {
        title: '',
        lifeAreaId: sharedAreas[0]?.id ?? '',
        frequencyType: 'DAILY',
      },
    ]);
    setCreateOpen(true);
  };

  const handleAiDraft = async () => {
    if (title.trim().length < 2) {
      toast.error('Enter a template title first.');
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
          lifeAreaId: d.lifeAreaId,
          frequencyType: d.frequencyType,
        })),
      );
      toast.success('Draft habits generated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Draft failed.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = habits.filter((h) => h.title.trim().length >= 2);
    if (valid.length === 0) {
      toast.error('Add at least one habit.');
      return;
    }
    setSaving(true);
    try {
      await createTemplate({
        title: title.trim(),
        description: description.trim() || null,
        habits: valid.map((h) => {
          const base = {
            title: h.title.trim(),
            lifeAreaId: h.lifeAreaId || sharedAreas[0]!.id,
          };
          if (h.frequencyType === 'X_PER_WEEK') {
            return {
              ...base,
              frequencyType: 'X_PER_WEEK' as const,
              frequencyConfig: { target: 3 },
            };
          }
          if (h.frequencyType === 'CUSTOM_DAYS') {
            return {
              ...base,
              frequencyType: 'CUSTOM_DAYS' as const,
              frequencyConfig: { days: [1, 3, 5] },
            };
          }
          return {
            ...base,
            frequencyType: h.frequencyType,
            frequencyConfig: null,
          };
        }),
      });
      toast.success('Template saved.');
      setCreateOpen(false);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not save template.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || selectedMemberIds.length === 0) return;
    setAssigning(true);
    try {
      const res = await assignTemplate(assignTarget.id, {
        memberIds: selectedMemberIds,
      });
      toast.success(`Assigned template to ${res.assignedCount} member(s).`);
      setAssignTarget(null);
      setSelectedMemberIds([]);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not assign template.',
      );
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Goal Templates"
          description="Create reusable coaching plans once and assign them to any member on your roster."
        />
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex cursor-pointer items-center gap-2 rounded bg-primary px-4 py-2.5 text-sm font-medium text-on-primary hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden />
          New Template
        </button>
      </div>

      {isLoading ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : templates.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No goal templates yet"
          description="Save a reusable goal and habit bundle to assign across your coaching roster."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {templates.map((tpl) => (
            <Card key={tpl.id} className="shadow-none">
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{tpl.title}</CardTitle>
                  {tpl.description && (
                    <CardDescription>{tpl.description}</CardDescription>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAssignTarget(tpl);
                      setSelectedMemberIds([]);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary px-2.5 py-1 text-xs font-medium text-on-primary"
                  >
                    <Send className="size-3" aria-hidden />
                    Assign
                  </button>
                  <button
                    type="button"
                    aria-label={`Archive ${tpl.title}`}
                    onClick={async () => {
                      await setArchived(tpl.id, { isArchived: true });
                      toast.success('Template archived.');
                    }}
                    className="cursor-pointer rounded border border-outline-variant p-1.5 text-muted-foreground hover:text-foreground"
                  >
                    <Archive className="size-3.5" aria-hidden />
                  </button>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-outline-variant">
                  {tpl.habits.map((h) => (
                    <li
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span>{h.title}</span>
                        <LifeAreaBadge
                          areaKey={h.lifeArea.key}
                          name={h.lifeArea.name}
                          colorHex={h.lifeArea.colorHex}
                        />
                      </div>
                      <FrequencyPill habit={h} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>New Goal Template</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Template title"
              className="w-full rounded border border-outline-variant px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description (optional)"
              className="w-full rounded border border-outline-variant px-3 py-2 text-sm"
            />
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Habits</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isDrafting}
                  onClick={() => void handleAiDraft()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-ai-border bg-ai-surface px-2.5 py-1 text-xs text-ai-accent"
                >
                  {isDrafting ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                  ) : (
                    <Sparkles className="size-3" aria-hidden />
                  )}
                  AI Draft
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHabits((prev) => [
                      ...prev,
                      {
                        title: '',
                        lifeAreaId: sharedAreas[0]?.id ?? '',
                        frequencyType: 'DAILY',
                      },
                    ])
                  }
                  className="cursor-pointer rounded border border-outline-variant px-2.5 py-1 text-xs"
                >
                  + Add habit
                </button>
              </div>
            </div>
            {habits.map((h, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={h.title}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, title: e.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Habit title"
                  className="rounded border border-outline-variant px-2.5 py-1.5 text-sm"
                />
                <select
                  value={h.lifeAreaId}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, lifeAreaId: e.target.value }
                          : row,
                      ),
                    )
                  }
                  className="rounded border border-outline-variant px-2 py-1.5 text-sm"
                >
                  {sharedAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <select
                  value={h.frequencyType}
                  onChange={(e) =>
                    setHabits((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? {
                              ...row,
                              frequencyType: e.target.value as FrequencyType,
                            }
                          : row,
                      ),
                    )
                  }
                  className="rounded border border-outline-variant px-2 py-1.5 text-sm"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKDAYS">Weekdays</option>
                  <option value="X_PER_WEEK">3x / week</option>
                </select>
              </div>
            ))}
            <DialogFooter>
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded bg-primary px-4 py-2 text-sm font-medium text-on-primary"
              >
                {saving ? 'Saving…' : 'Save Template'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={assignTarget !== null}
        onOpenChange={(next) => !next && setAssignTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Assign &ldquo;{assignTarget?.title}&rdquo;
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssign} className="space-y-3">
            {members.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No members assigned to your roster yet.
              </p>
            ) : (
              <ul className="max-h-60 space-y-2 overflow-y-auto">
                {members.map((m) => (
                  <li key={m.memberId}>
                    <label className="flex cursor-pointer items-center gap-2 rounded border border-outline-variant px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedMemberIds.includes(m.memberId)}
                        onChange={(e) =>
                          setSelectedMemberIds((prev) =>
                            e.target.checked
                              ? [...prev, m.memberId]
                              : prev.filter((id) => id !== m.memberId),
                          )
                        }
                      />
                      <span>{m.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <DialogFooter>
              <button
                type="submit"
                disabled={assigning || selectedMemberIds.length === 0}
                className="cursor-pointer rounded bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-50"
              >
                {assigning ? 'Assigning…' : 'Assign to Selected'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
