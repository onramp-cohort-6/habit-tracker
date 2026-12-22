'use client';

import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import type { HabitAdjustmentResponse } from '@repo/contracts';
import { getLifeAreaStyle } from '@/components/brand/life-areas';
import { formatFrequencyLabel } from '@/components/habits/frequency-utils';
import { useHabitAdjustments } from '@/hooks/use-habit-adjustments';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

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
    <section
      aria-label="AI Habit Adjustment Suggestion"
      className="flex flex-col gap-3"
    >
      {adjustments.map((adjustment) => {
        const busyAction = busyById[adjustment.id];
        const isBusy = busyAction !== undefined;
        const areaStyle = getLifeAreaStyle(
          adjustment.lifeArea.key,
          adjustment.lifeArea.colorHex,
          adjustment.lifeArea.name,
        );
        const count = adjustment.missCountWindow;
        const times = count === 1 ? 'time' : 'times';
        const windowLabel = count > 7 ? 'in the last 2 weeks' : 'this week';

        return (
          <article
            key={adjustment.id}
            role="status"
            className="flex flex-wrap items-start justify-between gap-6 rounded-md border border-ai-border bg-linear-to-r from-ai-surface to-social-container p-5 md:flex-nowrap"
          >
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <Sparkles
                  className="h-[18px] w-[18px] shrink-0 text-ai-accent"
                  aria-hidden
                />
                <span className="font-body text-label-lg text-on-surface">
                  AI Habit Adjustment Suggestion
                </span>
              </div>

              <p className="font-body text-body-md text-on-surface">
                You&apos;ve missed{' '}
                <span className="font-semibold">
                  &apos;{adjustment.habitTitle}&apos;
                </span>{' '}
                {count} {times} {windowLabel}. Want to switch to an easier
                version?
              </p>

              <div className="inline-flex w-fit items-center gap-3 rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2">
                <span
                  className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    areaStyle.dotClass,
                  )}
                  aria-hidden
                />
                <span className="font-body text-label-lg text-on-surface">
                  {adjustment.suggestedTitle} ·{' '}
                  {formatFrequencyLabel(adjustment.suggestedFrequency)}
                </span>
              </div>

              <p className="font-body text-body-sm text-on-secondary-container">
                {adjustment.rationale}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleAccept(adjustment)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-primary px-3.5 py-2 whitespace-nowrap text-on-primary transition-opacity duration-state-change hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busyAction === 'accept' && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                )}
                <span className="font-body text-label-lg">
                  Accept Easier Habit
                </span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDismiss(adjustment)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded px-3 py-2 text-on-secondary-container transition-colors duration-state-change hover:bg-surface-container-lowest/70 hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busyAction === 'dismiss' && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                )}
                <span className="font-body text-label-lg">Dismiss</span>
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
