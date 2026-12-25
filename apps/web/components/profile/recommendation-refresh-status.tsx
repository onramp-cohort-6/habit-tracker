'use client';

import { Loader2 } from 'lucide-react';
import { useAiJobs } from '@/hooks/use-ai-jobs';
import { AiCard } from '@/components/cadence/ai-card';
import { Button } from '@/components/ui/button';

export function RecommendationRefreshStatus() {
  const { data, error, isLoading, mutate } = useAiJobs();
  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm"
      >
        We couldn’t check your suggestion refresh.
        <Button variant="outline" size="sm" onClick={() => void mutate()}>
          Try again
        </Button>
      </div>
    );
  }
  if (isLoading)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Checking your suggestions…
      </p>
    );
  if (!data?.jobs.some((job) => job.jobType === 'RECOMMENDATIONS')) return null;
  return (
    <div role="status" aria-live="polite">
      <AiCard title="Refreshing suggestions…">
        <span className="flex items-center gap-2">
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          We’re finding small habits that fit your latest goals and wellbeing.
        </span>
      </AiCard>
    </div>
  );
}
