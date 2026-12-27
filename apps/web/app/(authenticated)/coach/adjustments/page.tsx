'use client';

import Link from 'next/link';
import { Check, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/cadence/page-header';
import { EmptyState } from '@/components/cadence/empty-state';
import { LifeAreaBadge } from '@/components/habits/habit-badges';
import { Skeleton } from '@/components/ui/skeleton';
import { useCoachAdjustments } from '@/hooks/use-coach-adjustments';
import { ApiError } from '@/lib/api';

export default function CoachAdjustmentsPage() {
  const { adjustments, isLoading, error, approve, dismiss } =
    useCoachAdjustments();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Adjustment Queue"
        description="Review AI-suggested adjustments for coach-assigned habits before they change a member's plan."
      />

      {isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : error ? (
        <EmptyState
          icon={SlidersHorizontal}
          title="Unable to load adjustments"
          description={error.message}
        />
      ) : adjustments.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="All caught up"
          description="No coach-assigned habits currently have pending AI adjustment proposals."
        />
      ) : (
        <ul className="space-y-3">
          {adjustments.map((adj) => (
            <li
              key={adj.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  {adj.memberId ? (
                    <Link
                      href={`/coach/members/${adj.memberId}`}
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      {adj.memberName ?? 'Member'}
                    </Link>
                  ) : (
                    <span className="text-sm font-semibold">Member</span>
                  )}
                  <LifeAreaBadge
                    areaKey={adj.lifeArea.key}
                    name={adj.lifeArea.name}
                    colorHex={adj.lifeArea.colorHex}
                  />
                </div>
                <p className="text-sm font-medium text-on-surface">
                  {adj.habitTitle} → {adj.suggestedTitle}
                </p>
                <p className="text-xs text-muted-foreground">{adj.rationale}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await approve(adj.id);
                      toast.success('Adjustment approved.');
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError
                          ? err.message
                          : 'Could not approve adjustment.',
                      );
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary px-3 py-1.5 text-xs font-medium text-on-primary"
                >
                  <Check className="size-3.5" aria-hidden />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await dismiss(adj.id);
                      toast.success('Adjustment dismissed.');
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError
                          ? err.message
                          : 'Could not dismiss adjustment.',
                      );
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-outline-variant px-3 py-1.5 text-xs"
                >
                  <X className="size-3.5" aria-hidden />
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
