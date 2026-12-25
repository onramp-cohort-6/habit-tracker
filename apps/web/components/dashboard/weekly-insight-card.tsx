'use client';

import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { AiCard } from '@/components/cadence/ai-card';
import { LifeAreaBadge } from '@/components/cadence/life-area-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useWeeklyInsight } from '@/hooks/use-weekly-insight';
import { formatShortDate } from '@/components/habits/frequency-utils';
import { cn } from '@/lib/utils';

export function WeeklyInsightCard() {
  const {
    insight,
    weekStartDate,
    isLoading,
    isRefreshing,
    hasFailed,
    error,
    refresh,
    retry,
  } = useWeeklyInsight();

  async function refreshInsight() {
    try {
      const result = await refresh();
      if (result.job.status === 'SUCCEEDED')
        toast.info('This week’s insight is already available.');
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : 'Could not refresh your weekly insight. Please try again.',
      );
    }
  }

  async function retryConnection() {
    try {
      await retry();
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : 'Could not reconnect. Please try again.',
      );
    }
  }

  return (
    <AiCard
      title="AI Weekly Coaching Insight · Past 7 Days"
      badge={
        insight && (
          <LifeAreaBadge area={insight.weakestLifeArea}>
            Focus nudge:{' '}
            {insight.weakestLifeArea.charAt(0).toUpperCase() +
              insight.weakestLifeArea.slice(1)}{' '}
            ·{' '}
            {
              insight.metricsSnapshot.areaCompletionRates[
                insight.weakestLifeArea
              ]
            }
            %
          </LifeAreaBadge>
        )
      }
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={refreshInsight}
          disabled={isLoading || isRefreshing || (!!error && !insight)}
        >
          <RefreshCw
            className={cn(isRefreshing && 'motion-safe:animate-spin')}
            aria-hidden
          />
          {isRefreshing ? 'Refreshing insight…' : 'Refresh insight'}
        </Button>
      }
      footer={
        insight && (
          <span>
            {insight.weekStartDate !== weekStartDate
              ? 'Previous weekly insight. '
              : ''}
            Snapshot: {formatShortDate(insight.metricsSnapshot.periodStart)} –{' '}
            {formatShortDate(insight.metricsSnapshot.periodEnd)}. One insight
            per week.
          </span>
        )
      }
    >
      {isLoading || (isRefreshing && !insight) ? (
        <div
          role="status"
          aria-label="Generating weekly insight"
          className="space-y-2"
        >
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <span className="sr-only">Loading your weekly insight…</span>
        </div>
      ) : insight ? (
        <p>{insight.summaryParagraph}</p>
      ) : (
        <p className="text-muted-foreground">
          Generate a short coaching nudge from your last seven days of habit
          progress.
        </p>
      )}
      <div role="status" aria-live="polite">
        {isRefreshing && insight && (
          <p className="mt-3 text-ai-accent">Refreshing your weekly insight…</p>
        )}
      </div>
      {hasFailed && (
        <p role="alert" className="mt-3 text-error">
          We couldn’t generate this week’s insight. Please try Refresh insight
          again.
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center gap-3 text-error"
        >
          <p>Could not check your weekly insight.</p>
          <Button variant="outline" size="sm" onClick={retryConnection}>
            Retry connection
          </Button>
        </div>
      )}
    </AiCard>
  );
}
