'use client';

import type { ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  Lock,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  OrganizationDashboardResponse,
  SharedMemberSummary,
} from '@repo/contracts';
import { EmptyState } from '@/components/cadence/empty-state';
import { KpiCard } from '@/components/cadence/kpi-card';
import { NeedsAttentionCard } from '@/components/coach/needs-attention-card';
import { ProgramInsightCard } from '@/components/coach/program-insight-card';
import { PageHeader } from '@/components/cadence/page-header';
import {
  LifeAreaCompletionChart,
  OrganizationTrendChart,
  ScoreDistributionChart,
} from '@/components/coach/organization-charts';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/hooks/use-auth';
import { useOrganizationDashboard } from '@/hooks/use-organization-dashboard';
import { cn } from '@/lib/utils';

const formatAsOf = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

export default function CoachOverviewPage() {
  const { user } = useUser();
  const { dashboard, isLoading, error, mutate } = useOrganizationDashboard();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Program Overview"
        description={
          dashboard
            ? `${user?.organization?.name ?? 'Your organisation'} · as of ${formatAsOf(dashboard.asOfDate)}`
            : (user?.organization?.name ?? undefined)
        }
      />

      <div
        role="note"
        className="flex items-start gap-3 rounded-lg border bg-secondary-container px-4 py-3 text-sm text-on-secondary-container"
      >
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <span className="font-semibold">Privacy Protected</span> — Showing
          anonymised, aggregated organisation metrics only. Individual habit
          entries are never displayed unless explicitly shared by a member.
        </p>
      </div>

      {error ? (
        <EmptyState
          icon={AlertTriangle}
          title="We couldn't load your program overview"
          description={error.message}
          action={
            <Button variant="outline" onClick={() => void mutate()}>
              Try again
            </Button>
          }
        />
      ) : isLoading || !dashboard ? (
        <OverviewSkeleton />
      ) : (
        <Overview dashboard={dashboard} isCoach={user?.role === 'COACH'} />
      )}
    </div>
  );
}

function Overview({
  dashboard,
  isCoach,
}: {
  dashboard: OrganizationDashboardResponse;
  isCoach: boolean;
}) {
  const {
    suppressed,
    minimumParticipants,
    suppressionReason,
    lifeAreas,
    trend,
    scoreDistribution,
    mostImprovedArea,
    averageScore,
  } = dashboard;

  const suppressedNote = (
    <SuppressedState
      reason={suppressionReason}
      minimum={minimumParticipants}
      active={dashboard.activeMembers}
    />
  );

  return (
    <>
      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="Active Members"
          icon={Users}
          value={
            <>
              {dashboard.activeMembers}
              <span className="ml-1.5 text-base font-normal text-muted-foreground">
                / {dashboard.totalMembers} members
              </span>
            </>
          }
          description="Checked in at least once in the last 7 days"
        />
        <KpiCard
          label="7-Day Participation"
          icon={Activity}
          value={`${dashboard.participationRate}%`}
          description={
            <Delta value={dashboard.participationDelta} suffix=" pts" />
          }
        />
        <KpiCard
          label="Organisation Average Score"
          icon={Trophy}
          value={
            averageScore === null ? (
              <HiddenValue />
            ) : (
              <>
                {averageScore}
                <span className="ml-1.5 text-base font-normal text-muted-foreground">
                  / 100
                </span>
              </>
            )
          }
          description={
            averageScore === null
              ? `Needs ${minimumParticipants}+ active members`
              : 'Across all shared life areas'
          }
        />
        <KpiCard
          label="Most Improved Area"
          icon={TrendingUp}
          value={
            mostImprovedArea ? (
              <span className="flex items-center gap-2 text-2xl">
                <span
                  className="size-3 shrink-0 rounded-full"
                  style={{ backgroundColor: mostImprovedArea.colorHex }}
                  aria-hidden
                />
                {mostImprovedArea.name}
              </span>
            ) : (
              <HiddenValue />
            )
          }
          description={
            mostImprovedArea ? (
              <Delta value={mostImprovedArea.deltaPercent} suffix=" pts" />
            ) : suppressed ? (
              `Needs ${minimumParticipants}+ active members`
            ) : (
              'No area improved vs. last week'
            )
          }
        />
      </section>

      {isCoach && <NeedsAttentionCard />}

      <ProgramInsightCard />

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Average Weekly Completion by Life Area"
          description="This week (solid) vs. last week (faded)"
        >
          {suppressed || !lifeAreas ? (
            suppressedNote
          ) : lifeAreas.length === 0 ? (
            <NoData text="No shared life areas have active habits yet." />
          ) : (
            <LifeAreaCompletionChart lifeAreas={lifeAreas} />
          )}
        </ChartCard>
        <ChartCard
          title="30-Day Organisation Trendline"
          description="Share of scheduled check-ins completed each day"
        >
          {suppressed || !trend ? (
            suppressedNote
          ) : (
            <OrganizationTrendChart trend={trend} />
          )}
        </ChartCard>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Member Score Distribution"
          description="Members grouped by overall score"
          footer={`k-anonymity enforced (minimum ${minimumParticipants} active members required for breakdowns)`}
        >
          {suppressed || !scoreDistribution ? (
            suppressedNote
          ) : (
            <ScoreDistributionChart distribution={scoreDistribution} />
          )}
        </ChartCard>
        <SharedWithYouCard members={dashboard.sharedWithYou} />
      </section>
    </>
  );
}

function ChartCard({
  title,
  description,
  footer,
  className,
  children,
}: {
  title: string;
  description: string;
  footer?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('shadow-none', className)}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
      {footer && (
        <CardFooter className="text-xs text-muted-foreground">
          <ShieldCheck className="mr-1.5 size-3.5 shrink-0" aria-hidden />
          {footer}
        </CardFooter>
      )}
    </Card>
  );
}

function SuppressedState({
  reason,
  minimum,
  active,
}: {
  reason: string | null;
  minimum: number;
  active: number;
}) {
  return (
    <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/40 px-6 text-center">
      <Lock className="size-5 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">
        {reason ?? 'Insufficient participants for anonymised breakdown'}
      </p>
      <p className="max-w-xs text-xs text-muted-foreground">
        Breakdowns appear once at least {minimum} members are active this week (
        {active} so far), so no individual can be singled out.
      </p>
    </div>
  );
}

function SharedWithYouCard({
  members,
}: {
  members: readonly SharedMemberSummary[];
}) {
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-base">Shared With You (Opt-in)</CardTitle>
        <CardDescription>
          Members who chose to share their weekly summary
        </CardDescription>
      </CardHeader>
      <CardContent>
        {members.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-muted/40 px-4 py-8 text-center">
            <ShieldCheck className="size-5 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">No one is sharing yet</p>
            <p className="text-xs text-muted-foreground">
              Habits are private by default. Members can opt in from Profile &
              Privacy, and can stop sharing at any time.
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {members.map((member) => (
              <li key={member.userId} className="space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm font-medium">
                    {member.name ?? 'Unnamed member'}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {member.overallScore}
                    <span className="font-normal text-muted-foreground">
                      {' '}
                      / 100
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {member.lifeAreas.map((area) => (
                    <span
                      key={area.lifeAreaId}
                      className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums"
                    >
                      <span
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: area.colorHex }}
                        aria-hidden
                      />
                      {area.name} {area.completionPercent}%
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Delta({ value, suffix }: { value: number; suffix: string }) {
  return (
    <span
      className={cn(
        'font-medium tabular-nums',
        value > 0 && 'text-on-health-container',
        value < 0 && 'text-error',
      )}
    >
      {signed(value)}
      {suffix} vs last week
    </span>
  );
}

function HiddenValue() {
  return (
    <span className="flex items-center gap-2 text-2xl text-muted-foreground">
      <Lock className="size-5" aria-hidden />
      Hidden
    </span>
  );
}

function NoData({ text }: { text: string }) {
  return (
    <p className="flex h-56 items-center justify-center text-center text-sm text-muted-foreground">
      {text}
    </p>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}
