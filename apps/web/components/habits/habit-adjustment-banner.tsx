'use client';

import { useState } from 'react';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import type { HabitAdjustmentResponse } from '@repo/contracts';
import { FrequencyPill, LifeAreaBadge } from '@/components/habits/habit-badges';
import { Button } from '@/components/ui/button';
import { useHabitAdjustments } from '@/hooks/use-habit-adjustments';
import { ApiError } from '@/lib/api';

function formatMissWindowMessage(adjustment: HabitAdjustmentResponse): string {
  const count = adjustment.missCountWindow;
  const times = count === 1 ? 'time' : 'times';
  const windowLabel = count > 7 ? 'in the last 2 weeks' : 'this week';
  return `You've missed '${adjustment.habitTitle}' ${count} ${times} ${windowLabel}. Want to switch to an easier version?`;
}

export function HabitAdjustmentBanner() {
  const { adjustments, acceptAdjustment, dismissAdjustment } =
    useHabitAdjustments();
  const [busyById, setBusyById] = useState<
    Record<string, 'accept' | 'dismiss'>
  >({});

  if (adjustments.length === 0) {
    return null;
  }

  const setBusy = (id: string, action: 'accept' | 'dismiss' | null) => {
    setBusyById((prev) => {
      if (action === null) {
        return Object.fromEntries(
          Object.entries(prev).filter(([key]) => key !== id),
        );
      }
      return { ...prev, [id]: action };
    });
  };

  const handleAccept = async (adjustment: HabitAdjustmentResponse) => {
    setBusy(adjustment.id, 'accept');
    try {
      await acceptAdjustment(adjustment.id);
      toast.success(
        `Switched to '${adjustment.suggestedTitle}'. Your previous habit was archived.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'Unable to accept this suggestion.',
      );
    } finally {
      setBusy(adjustment.id, null);
    }
  };

  const handleDismiss = async (adjustment: HabitAdjustmentResponse) => {
    setBusy(adjustment.id, 'dismiss');
    try {
      await dismissAdjustment(adjustment.id);
      toast.success("Suggestion dismissed. We won't nudge you for 14 days.");
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'Unable to dismiss this suggestion.',
      );
    } finally {
      setBusy(adjustment.id, null);
    }
  };

  return (
    <div className="flex flex-col gap-3" aria-label="AI habit adjustments">
      {adjustments.map((adjustment) => {
        const busyAction = busyById[adjustment.id];
        const isBusy = busyAction !== undefined;

        return (
          <section
            key={adjustment.id}
            role="status"
            className="rounded-md border border-ai-border bg-linear-to-br from-ai-surface to-ai-surface-end p-5"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 font-body text-label-sm font-semibold text-ai-accent">
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
                    AI Habit Adjustment Suggestion
                  </span>
                  <LifeAreaBadge
                    areaKey={adjustment.lifeArea.key}
                    name={adjustment.lifeArea.name}
                    colorHex={adjustment.lifeArea.colorHex}
                  />
                </div>

                <p className="font-body text-body-md text-on-surface">
                  {formatMissWindowMessage(adjustment)}
                </p>

                <div className="flex flex-col gap-1.5 rounded border border-ai-border/80 bg-surface-container-lowest/80 px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-ai-accent"
                      aria-hidden
                    />
                    <span className="font-body text-label-lg text-on-surface">
                      {adjustment.suggestedTitle}
                    </span>
                    <FrequencyPill habit={adjustment.suggestedFrequency} />
                  </div>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {adjustment.rationale}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void handleAccept(adjustment)}
                >
                  {busyAction === 'accept' && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  )}
                  Accept Easier Habit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void handleDismiss(adjustment)}
                >
                  {busyAction === 'dismiss' && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  )}
                  Dismiss
                </Button>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
