'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { LIFE_AREA_STYLES } from '@/components/brand/life-areas';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';
import { RecommendationCard } from './recommendation-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRecommendations } from '@/hooks/use-recommendations';
import { cn } from '@/lib/utils';

const FILTERS = [
  { key: 'all', label: 'All Areas', dot: '' },
  ...LIFE_AREA_STYLES,
];

function RecommendationSkeletons() {
  return (
    <div
      role="status"
      aria-label="Loading suggestions"
      className="grid gap-4 md:grid-cols-2"
    >
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="space-y-4 rounded-xl border bg-card p-6"
          aria-hidden
        >
          <Skeleton className="h-6 w-40 rounded-full" />
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-9 w-36" />
        </div>
      ))}
      <span className="sr-only">Loading suggestions…</span>
    </div>
  );
}

export function RecommendationsView() {
  const [filter, setFilter] = useState('all');
  const [acceptedCount, setAcceptedCount] = useState(0);
  const recommendations = useRecommendations();
  const { groups, isRefreshing, hasFailed, isLoading, error } = recommendations;
  const visibleGroups = groups.filter(
    (group) => filter === 'all' || group.lifeArea.key?.toLowerCase() === filter,
  );
  const cards = visibleGroups.flatMap((group) =>
    group.recommendations.map((item) => ({ item, lifeArea: group.lifeArea })),
  );
  const canRefresh =
    recommendations.hasData &&
    !isRefreshing &&
    !recommendations.isCoolingDown &&
    !recommendations.isMutating;

  async function refresh() {
    try {
      await recommendations.refresh();
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : 'Could not refresh suggestions. Please try again.',
      );
    }
  }

  async function act(id: string, action: 'accept' | 'dismiss') {
    try {
      if (!(await recommendations[action](id))) return;
      if (action === 'accept') {
        setAcceptedCount((count) => count + 1);
        toast.success('Habit added to your routine', {
          description: (
            <Link
              href="/today"
              className="font-medium underline underline-offset-4"
            >
              Go to Today →
            </Link>
          ),
        });
      } else toast.success('Suggestion dismissed');
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : 'Could not update this suggestion. Please try again.',
      );
    }
  }

  const retryLoad = async () => {
    try {
      await recommendations.retry();
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : 'Could not reconnect. Please try again.',
      );
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Personalised Habit Suggestions"
        description="Tailored to your goals, stress level, and role. Suggestions auto-refresh whenever your profile changes."
        className="[&>div:first-child]:max-w-xl"
        action={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-medium',
                isRefreshing
                  ? 'bg-ai-surface text-ai-accent'
                  : hasFailed || error
                    ? 'bg-warning-light text-warning-dark'
                    : 'bg-primary-100 text-on-primary-container',
              )}
            >
              {isRefreshing ? (
                <Sparkles
                  className="size-3.5 motion-safe:animate-spin"
                  aria-hidden
                />
              ) : hasFailed || error ? (
                <TriangleAlert className="size-3.5" aria-hidden />
              ) : (
                <Check className="size-3.5" aria-hidden />
              )}
              {isLoading
                ? 'Checking your suggestions…'
                : isRefreshing
                  ? 'Refreshing suggestions…'
                  : hasFailed || error
                    ? 'Suggestions need attention'
                    : 'Synced with your profile'}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {recommendations.isCoolingDown && (
                <p className="text-xs text-muted-foreground">
                  Next refresh available at{' '}
                  {new Date(recommendations.nextRefreshAt).toLocaleTimeString(
                    [],
                    {
                      hour: 'numeric',
                      minute: '2-digit',
                    },
                  )}
                  .
                </p>
              )}
              <Button
                variant="outline"
                disabled={!canRefresh}
                onClick={refresh}
              >
                <RefreshCw
                  className={cn(isRefreshing && 'motion-safe:animate-spin')}
                  aria-hidden
                />{' '}
                Refresh Now
              </Button>
            </div>
          </div>
        }
      />

      {error && recommendations.hasData && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning bg-warning-light p-4 text-sm text-warning-dark"
        >
          <p>
            Could not check the latest suggestions. Your last loaded cards are
            still available.
          </p>
          <Button variant="outline" onClick={retryLoad}>
            Retry connection
          </Button>
        </div>
      )}
      {hasFailed && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning bg-warning-light p-4 text-sm text-warning-dark"
        >
          <p>
            We couldn’t generate your suggestions. Your existing habits are
            safe. Please try again.
          </p>
          <Button variant="outline" disabled={!canRefresh} onClick={refresh}>
            <RefreshCw aria-hidden /> Retry
          </Button>
        </div>
      )}

      <Tabs value={filter} onValueChange={setFilter}>
        <div className="max-w-full overflow-x-auto pb-1">
          <TabsList
            aria-label="Filter suggestions by life area"
            className="w-max"
          >
            {FILTERS.map((area) => {
              const count = groups
                .filter(
                  (group) =>
                    area.key === 'all' ||
                    group.lifeArea.key?.toLowerCase() === area.key,
                )
                .reduce(
                  (total, group) =>
                    total +
                    group.recommendations.filter(
                      (item) => item.status === 'PENDING',
                    ).length,
                  0,
                );
              return (
                <TabsTrigger
                  key={area.key}
                  value={area.key}
                  className="gap-2 px-3"
                >
                  {area.dot && (
                    <span
                      aria-hidden
                      className={cn('size-1.5 rounded-full', area.dot)}
                    />
                  )}
                  {area.label}
                  <span className="rounded-full bg-background/80 px-1.5 text-xs tabular-nums">
                    {count}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        <TabsContent value={filter} className="mt-3">
          {isLoading || (isRefreshing && !cards.length) ? (
            <RecommendationSkeletons />
          ) : error && !recommendations.hasData ? (
            <EmptyState
              title="Couldn’t load suggestions"
              description="Please check your connection and try again."
              icon={TriangleAlert}
              action={<Button onClick={retryLoad}>Retry</Button>}
            />
          ) : cards.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {cards.map(({ item, lifeArea }) => (
                <RecommendationCard
                  key={item.id}
                  recommendation={item}
                  lifeArea={lifeArea}
                  onAccept={() => {
                    void act(item.id, 'accept');
                  }}
                  onDismiss={() => {
                    void act(item.id, 'dismiss');
                  }}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title={
                hasFailed
                  ? 'No suggestions to show yet'
                  : filter === 'all'
                    ? 'You’re all caught up'
                    : 'No suggestions in this area'
              }
              description={
                hasFailed
                  ? 'Use Retry above to generate your personalised suggestions.'
                  : 'Accepted habits are in your routine. Dismissed suggestions stay out of your next batch. Refresh to explore more ideas.'
              }
              icon={Sparkles}
            />
          )}
        </TabsContent>
      </Tabs>

      {acceptedCount > 0 && (
        <div
          role="region"
          aria-label="Next step"
          className="sticky bottom-18 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-card/95 px-5 py-3.5 shadow-md backdrop-blur md:bottom-4"
        >
          <p className="text-sm font-medium text-foreground">
            {acceptedCount} {acceptedCount === 1 ? 'habit' : 'habits'} accepted
            — ready for Today
          </p>
          <Button asChild size="sm">
            <Link href="/today">
              Start Today’s Check-in
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
