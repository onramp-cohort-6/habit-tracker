'use client';

import { useState } from 'react';
import { Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import type { ProgramInsightResponse } from '@repo/contracts';
import { AiCard } from '@/components/cadence/ai-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrganizationDashboard } from '@/hooks/use-organization-dashboard';
import { useProgramInsights } from '@/hooks/use-program-insights';
import { ApiError } from '@/lib/api';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

/** "2026-11-22" as a local calendar date, not UTC midnight. */
function calendarDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year!, month! - 1, day);
}

export function formatInsightPeriod(insight: ProgramInsightResponse): string {
  return `${dateFormat.format(calendarDate(insight.periodStart))} – ${dateFormat.format(calendarDate(insight.periodEnd))}`;
}

/** The AI returns a few Markdown bullets. Render them without a Markdown library. */
export function InsightSummary({ markdown }: { markdown: string }) {
  const lines = markdown
    .split('\n')
    .map((line) => line.trim().replaceAll('**', ''))
    .filter(Boolean);
  const bullets = lines.filter((line) => /^[-*•]\s+/.test(line));
  const paragraphs = lines.filter((line) => !/^[-*•]\s+/.test(line));

  return (
    <div className="space-y-2">
      {paragraphs.map((line, index) => (
        <p key={`p-${index}`}>{line}</p>
      ))}
      {bullets.length > 0 && (
        <ul className="list-disc space-y-1.5 pl-5">
          {bullets.map((line, index) => (
            <li key={`li-${index}`}>{line.replace(/^[-*•]\s+/, '')}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * "AI Program Insights · Organisation Trends" (F7): the newest AI summary of
 * the organisation's aggregate numbers, and the button that requests one.
 */
export function ProgramInsightCard() {
  const {
    insights,
    latestJob,
    nextGenerationAt,
    isGenerating,
    isLoading,
    error,
    mutate,
    generate,
  } = useProgramInsights();
  const { dashboard } = useOrganizationDashboard();
  const [isRequesting, setIsRequesting] = useState(false);

  const latest = insights[0];
  const suppressed = dashboard?.suppressed ?? false;
  const nextAt = nextGenerationAt ? new Date(nextGenerationAt) : null;
  const rateLimited = nextAt !== null && nextAt.getTime() > Date.now();
  const lastJobFailed =
    latestJob?.status === 'FAILED' &&
    (!latest ||
      new Date(latestJob.createdAt).getTime() >
        new Date(latest.createdAt).getTime());

  async function handleGenerate() {
    setIsRequesting(true);
    try {
      await generate();
      toast.success('Summary requested. It will appear here shortly.');
    } catch (cause) {
      toast.error(
        cause instanceof ApiError
          ? cause.message
          : 'Could not request a summary',
      );
    } finally {
      setIsRequesting(false);
    }
  }

  const busy = isRequesting || isGenerating;
  const action = (
    <Button
      size="sm"
      onClick={handleGenerate}
      disabled={busy || suppressed || rateLimited || isLoading || !!error}
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Sparkles className="size-4" aria-hidden />
      )}
      {busy ? 'Generating…' : 'Generate Summary'}
    </Button>
  );

  const footer = (
    <>
      <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
      <span>Generated from anonymised aggregate metrics only (zero PII)</span>
      {rateLimited && nextAt && (
        <span className="sm:ml-auto">
          Next summary available at {timeFormat.format(nextAt)}
        </span>
      )}
    </>
  );

  return (
    <AiCard
      title="AI Program Insights · Organisation Trends"
      action={action}
      footer={footer}
    >
      {isLoading ? (
        <div className="space-y-2" aria-label="Loading program insights">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-10/12" />
          <Skeleton className="h-4 w-8/12" />
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground">
            Program insights could not be loaded.
          </p>
          <Button size="sm" variant="outline" onClick={() => void mutate()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="space-y-4" aria-live="polite">
          {isGenerating && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Writing a summary of this month&apos;s anonymised numbers…
            </p>
          )}
          {lastJobFailed && !isGenerating && (
            <p className="text-error">
              The last summary could not be generated. You can try again
              {rateLimited && nextAt
                ? ` after ${timeFormat.format(nextAt)}`
                : ''}
              .
            </p>
          )}
          {suppressed && (
            <p className="text-muted-foreground">
              Fewer than {dashboard?.minimumParticipants ?? 5} members were
              active this week, so a summary could identify someone. Summaries
              unlock once more members check in.
            </p>
          )}
          {latest ? (
            <div className="space-y-3">
              <InsightSummary markdown={latest.summaryMarkdown} />
              <p className="text-xs text-muted-foreground">
                {formatInsightPeriod(latest)} · {latest.activeMemberCount}{' '}
                active members · generated{' '}
                {dateTimeFormat.format(new Date(latest.createdAt))}
              </p>
            </div>
          ) : (
            !isGenerating &&
            !suppressed && (
              <p className="text-muted-foreground">
                No summary yet. Generate one to see this month&apos;s trends
                across Career, Health, Social and Learning.
              </p>
            )
          )}
        </div>
      )}
    </AiCard>
  );
}
